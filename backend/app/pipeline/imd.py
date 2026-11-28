"""Daily rainfall from IMD's official 0.25-degree gridded data, via the imdlib package.

IMD publishes two kinds of files, and imdlib downloads and caches both for us:
- "archive":  one file per year, quality-checked. Published after the year ends.
- "realtime": one file per day, provisional. Usually out about one day later.
IMD's value for date D is the rain in the 24 hours ENDING 08:30 IST on D, while
Open-Meteo's date D is midnight to midnight IST. Checked on real data: the Hyderabad
flood on the night of 13 Oct 2020 is in IMD's "14 Oct" (190-227 mm) but Open-Meteo's
"13 Oct". We store each source's own date label unchanged.

Project decision: IMD is the OFFICIAL source for payouts, and a policy's "rain day" D
is IMD's day D (08:30 IST on D-1 to 08:30 IST on D). Open-Meteo/ERA5 is only a
comparison source, used to measure disagreement (basis risk), never to pay.

imdlib keeps downloaded files in the folder named by the IMDLIB_CACHE environment
variable, so asking for the same period again doesn't download it again.
"""
import math
from datetime import date

import imdlib
import xarray as xr

from app.pipeline.locations import Point

SOURCE = "imd"


def load_rain(start: date, end: date, realtime: bool) -> xr.DataArray:
    """Rain in mm as a (time, lat, lon) array. Raises imdlib.DataNotAvailableError if
    IMD hasn't published the period yet."""
    # Archive files are whole years, but imdlib accepts days and cuts that range out.
    data = imdlib.load(
        "rain", start.isoformat(), end.isoformat(),
        source="realtime" if realtime else "archive",
        progress=False,
    )
    return data.get_xarray()["rain"]


def values_at(rain: xr.DataArray, points: list[Point]) -> list[dict]:
    """Rain at each point on each day, as reading dicts for store.upsert_readings().

    Each point takes the value of the grid cell it falls in (the nearest cell centre).
    India-grid points sit exactly on cell centres; PIN-code points fall inside a cell.
    """
    # Pick all points in one step: lat/lon lists of equal length are matched pairwise.
    lats = xr.DataArray([p.lat for p in points], dims="point")
    lons = xr.DataArray([p.lon for p in points], dims="point")
    picked = rain.sel(lat=lats, lon=lons, method="nearest")  # shape (time, point)

    rows = []
    for t, day in enumerate(picked.time.values):
        day_date = date.fromisoformat(str(day)[:10])
        for i, point in enumerate(points):
            value = float(picked.values[t, i])
            rows.append(
                {
                    "source": SOURCE,
                    "lat": point.lat,
                    "lon": point.lon,
                    "pincode": point.pincode,
                    "date": day_date,
                    # IMD marks missing cells, which imdlib turns into NaN. Store NaN as
                    # NULL: Postgres would accept NaN, and NaN > 80 is silently False.
                    "rain_mm": None if math.isnan(value) else round(value, 2),
                    "temp_c": None,  # IMD gives only rain here; temperature comes from Open-Meteo
                    "cloud_pct": None,
                }
            )
    return rows
