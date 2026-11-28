"""Where the map's values come from.

Rule (same for the whole map and the click panel, so they always agree):
1. Recent days: the India-grid readings the daily pipeline stored in Postgres
   (0.5 degree points; IMD for rain, Open-Meteo for temperature and cloud cover).
2. Older rain days: straight from imdlib's cached IMD files (0.25 degree grid):
   archive/rain/<year>.grd (whole year) or realtime/rain/<date>.grd (one day).
3. No file for that day (the hosted demo has none): the same 0.25 degree grid, saved
   in the demo_cache table for a few key days by app/demo/build.py.
Temperature and cloud cover exist only for the days the pipeline fetched (no files).
Readings the validate step flagged are left out, like the payout engine does.

Grids are plain Python lists (None = no data), not numpy arrays: the hosted demo
imports this module, and numpy is loaded only when an IMD file is actually read.
"""
import os
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.demo import store as demo_store
from app.imd_cells import LAT0, LON0, NLAT, NLON, NO_DATA, STEP
from app.models import Reading
from app.pipeline.validate import RAIN_MAX_MM

# layer -> (source in the readings table, column, unit)
LAYERS = {
    "rain": ("imd", "rain_mm", "mm"),
    "temp": ("open_meteo", "temp_c", "°C"),
    "cloud": ("open_meteo", "cloud_pct", "%"),
}
DB_STEP = 0.5  # spacing of the stored India grid (app/data/india_grid_0p5.csv)
# The 0.5 degree grid starts at the same corner as IMD's, so every stored point is an IMD cell centre.
DB_NLAT, DB_NLON = round((NLAT - 1) * STEP / DB_STEP) + 1, round((NLON - 1) * STEP / DB_STEP) + 1


@dataclass
class Grid:
    """One day of one layer as a regular grid. values[i][j] is at (lat0 + i*step, lon0 + j*step);
    None = no data (sea, outside India, missing or flagged)."""
    values: list[list[float | None]]
    step: float
    source: str      # "imd" or "open_meteo"
    data_from: str   # "postgres", "imd_files" or "demo_cache"


def _db_rows(session: Session, layer: str, day_from: date, day_to: date, near=None):
    source, column, _ = LAYERS[layer]
    query = select(Reading.date, Reading.lat, Reading.lon, getattr(Reading, column)).where(
        Reading.source == source,
        Reading.pincode.is_(None),  # India-grid points only
        Reading.date.between(day_from, day_to),
        Reading.qc_status != "flagged",
    )
    if near:  # only the stored point nearest to (lat, lon)
        query = query.where(Reading.lat == near[0], Reading.lon == near[1])
    return session.execute(query).all()


def nearest_db_point(lat: float, lon: float) -> tuple[float, float]:
    return LAT0 + round((lat - LAT0) / DB_STEP) * DB_STEP, LON0 + round((lon - LON0) / DB_STEP) * DB_STEP


def db_grid(session: Session, layer: str, day: date) -> Grid | None:
    rows = _db_rows(session, layer, day, day)
    if not rows:
        return None
    values: list[list[float | None]] = [[None] * DB_NLON for _ in range(DB_NLAT)]
    for _, lat, lon, value in rows:
        values[round((float(lat) - LAT0) / DB_STEP)][round((float(lon) - LON0) / DB_STEP)] = value
    return Grid(values, DB_STEP, LAYERS[layer][0], "postgres")


def _cache_dir() -> Path:
    return Path(os.environ.get("IMDLIB_CACHE", ""))


@lru_cache(maxsize=64)
def _file_day(cache_dir: Path, day: date) -> list[list[float | None]] | None:
    """The whole 129 x 135 IMD grid for one day, or None if no cached file has it.
    Cached in memory: IMD files don't change once downloaded."""
    year_file = cache_dir / "archive" / "rain" / f"{day.year}.grd"
    day_file = cache_dir / "realtime" / "rain" / f"{day.isoformat()}.grd"
    if not year_file.exists() and not day_file.exists():
        return None  # checked first, so the hosted demo (no files) never loads numpy

    import numpy as np  # only needed to read the binary files, so loaded only here

    if year_file.exists():
        days = year_file.stat().st_size // (4 * NLAT * NLON)
        grid = np.memmap(year_file, dtype="<f4", mode="r", shape=(days, NLAT, NLON))
        rain = np.array(grid[(day - date(day.year, 1, 1)).days], dtype=np.float64)
    else:
        rain = np.fromfile(day_file, dtype="<f4").reshape(NLAT, NLON).astype(np.float64)
    # Same plausibility rule as the validate step and imd_grid.read_box: never trust these.
    bad = (rain == NO_DATA) | (rain < 0) | (rain > RAIN_MAX_MM)
    return [[None if b else v for v, b in zip(row, bad_row)] for row, bad_row in zip(rain.tolist(), bad.tolist())]


def imd_day(session: Session, day: date) -> tuple[list[list[float | None]] | None, str]:
    """The full 0.25 degree IMD grid for one day and where it came from:
    the IMD files if we have them, else the demo cache, else (None, "")."""
    rain = _file_day(_cache_dir(), day)
    if rain is not None:
        return rain, "imd_files"
    rain = demo_store.rain_day(session, day)
    return (rain, "demo_cache") if rain is not None else (None, "")


def day_grid(session: Session, layer: str, day: date) -> Grid | None:
    """Postgres first; for rain, fall back to the IMD files (or the demo cache)."""
    grid = db_grid(session, layer, day)
    if grid is None and layer == "rain":
        rain, data_from = imd_day(session, day)
        grid = None if rain is None else Grid(rain, STEP, "imd", data_from)
    return grid


def latest_day(session: Session, layer: str) -> date | None:
    """The newest day the map can show for this layer."""
    newest = session.scalar(
        select(func.max(Reading.date)).where(Reading.source == LAYERS[layer][0], Reading.pincode.is_(None))
    )
    if newest is None and layer == "rain":
        realtime = sorted((_cache_dir() / "realtime" / "rain").glob("*.grd"))
        newest = date.fromisoformat(realtime[-1].stem) if realtime else None
    return newest


def point_values(session: Session, layer: str, lat: float, lon: float,
                 day_from: date, day_to: date) -> dict[date, tuple[float | None, str]]:
    """{day: (value, data_from)} at one point, using the same rule as day_grid():
    the nearest stored 0.5 degree point if Postgres has that day, else the IMD file cell,
    else (hosted demo) that cell from the demo cache."""
    out = {}
    for day, _, _, value in _db_rows(session, layer, day_from, day_to, near=nearest_db_point(lat, lon)):
        out[day] = (value, "postgres")
    if layer == "rain":
        i, j = round((lat - LAT0) / STEP), round((lon - LON0) / STEP)
        not_in_files = []
        for n in range((day_to - day_from).days + 1):
            day = date.fromordinal(day_from.toordinal() + n)
            if day in out:
                continue
            rain = _file_day(_cache_dir(), day)
            if rain is not None:
                out[day] = (rain[i][j], "imd_files")
            else:
                not_in_files.append(day)
        # One query for all remaining days, fetching just this one cell of each stored map.
        for day, value in demo_store.rain_at(session, not_in_files, i, j).items():
            out[day] = (value, "demo_cache")
    return out
