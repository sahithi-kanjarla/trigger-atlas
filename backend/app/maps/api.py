"""Map endpoints: GET /grid (a whole layer for one day), GET /weather (one point),
GET /places (city search). All read-only."""
from datetime import date, timedelta
from typing import Literal

import numpy as np
import requests
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.config import DEMO_MODE
from app.db import get_session
from app.demo.store import KEY_DAYS
from app.insights.imd_grid import LAT0, LON0, NLAT, NLON, STEP
from app.maps import places, sources
from app.maps.schemas import GridOut, Place, WeatherOut

router = APIRouter(tags=["map"])

TRIGGER_MM = 80.0
LAT_MAX, LON_MAX = LAT0 + (NLAT - 1) * STEP, LON0 + (NLON - 1) * STEP

DAY_DEFINITIONS = {
    "imd": "IMD day D = rain from 08:30 IST on D-1 to 08:30 IST on D",
    "open_meteo": "Open-Meteo day D = midnight to midnight IST (daily mean)",
}


def _check_in_grid(lat: float, lon: float) -> None:
    if not (LAT0 <= lat <= LAT_MAX and LON0 <= lon <= LON_MAX):
        raise HTTPException(422, f"({lat}, {lon}) is outside the India grid")


def _round(value) -> float | None:
    return None if value is None or np.isnan(value) else round(float(value), 1)


@router.get("/grid", response_model=GridOut)
def get_grid(
    layer: Literal["rain", "temp", "cloud"] = Query("rain"),
    day: date | None = Query(None, alias="date", description="Leave empty for the newest day"),
    session: Session = Depends(get_session),
):
    """One day of one layer over all of India, as a regular grid the map turns into an image."""
    day = day or sources.latest_day(session, layer)
    grid = sources.day_grid(session, layer, day) if day else None
    if grid is None:
        if layer == "rain" and DEMO_MODE:
            key_days = ", ".join(d.strftime("%d %b %Y").lstrip("0") for d in KEY_DAYS)
            hint = (f"the live demo keeps rain maps for {key_days} and the most recent days only. "
                    "Run the project locally for every day since 2006")
        elif layer == "rain":
            hint = "rain is available from 2006 (cached IMD files)"
        else:
            hint = "temperature and cloud cover are only stored for days the daily pipeline fetched"
        raise HTTPException(404, f"No {layer} data for {day}: {hint}")
    valid = grid.values[~np.isnan(grid.values)]
    return GridOut(
        layer=layer, date=day, unit=sources.LAYERS[layer][2], source=grid.source,
        data_from=grid.data_from, day_definition=DAY_DEFINITIONS[grid.source],
        lat0=LAT0, lon0=LON0, step=grid.step,
        values=[[_round(v) for v in row] for row in grid.values],
        min=_round(valid.min()) if valid.size else None,
        max=_round(valid.max()) if valid.size else None,
    )


@router.get("/weather", response_model=WeatherOut)
def get_weather(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    days: int = Query(30, ge=1, le=90),
    day: date | None = Query(None, alias="date", description="Last day of the series; empty = newest"),
    session: Session = Depends(get_session),
):
    """Rain on each of the last `days` days at a point (same values the map shows),
    plus temperature and cloud cover on the selected day when stored."""
    _check_in_grid(lat, lon)
    day = day or sources.latest_day(session, "rain")
    if day is None:
        raise HTTPException(404, "No rain data stored yet")
    start = day - timedelta(days=days - 1)
    rain = sources.point_values(session, "rain", lat, lon, start, day)
    temp = sources.point_values(session, "temp", lat, lon, day, day).get(day, (None, None))[0]
    cloud = sources.point_values(session, "cloud", lat, lon, day, day).get(day, (None, None))[0]

    series = []
    for n in range(days):
        d = start + timedelta(days=n)
        value, data_from = rain.get(d, (None, None))
        series.append({"date": d, "rain_mm": _round(value), "data_from": data_from})
    today_rain = series[-1]["rain_mm"]
    return {
        "lat": lat, "lon": lon, "days": days,
        "selected": {
            "date": day, "rain_mm": today_rain, "temp_c": _round(temp), "cloud_pct": _round(cloud),
            "trigger_mm": TRIGGER_MM,
            "trigger_fired": today_rain is not None and today_rain >= TRIGGER_MM,
        },
        "rain": series,
        "note": f"{DAY_DEFINITIONS['imd']}. Temperature and cloud cover are Open-Meteo daily means.",
    }


@router.get("/places", response_model=list[Place])
def get_places(q: str = Query(..., min_length=2, max_length=60, description="City or town name")):
    """Search Indian cities and towns (via Open-Meteo geocoding, cached)."""
    try:
        return list(places.search(q.strip().lower()))
    except requests.RequestException:
        raise HTTPException(503, "City search is unavailable right now; try again later")
