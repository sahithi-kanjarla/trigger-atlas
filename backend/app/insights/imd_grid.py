"""Read small boxes of IMD's 0.25-degree rain grid straight from imdlib's cached files.

Why not Postgres? The whole India grid is 129 x 135 = 17,415 cells x 365 days x 20
years, about 127 million values. We only ever need a few cells at a time, so we read
them from the yearly files imdlib already downloaded (backfill.py), instead of copying
the whole grid into the database.

Why not imdlib.load(...).get_xarray()? It reads the WHOLE India grid for each year
(~0.5 s per year, ~11 s for 20 years) even if we want 9 cells. The file format is
simple, so we open it with numpy.memmap, which reads only the bytes we slice:
- one file per year: <cache>/archive/rain/<year>.grd
- little-endian float32 values, ordered (day, lat, lon): 365 or 366 x 129 x 135
- cell centres: lat 6.5 to 38.5, lon 66.5 to 100.0, every 0.25 degrees
- -999 means "no data" (sea, outside India, or missing)
We checked this against imdlib on the real 2020 file: every value matches.
"""
import os
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd
import xarray as xr

from app.pipeline.validate import RAIN_MAX_MM

LAT0, LON0, STEP = 6.5, 66.5, 0.25  # centre of the first cell, and the cell size
NLAT, NLON = 129, 135
NO_DATA = -999.0

# The 20 COMPLETE years we analyse. The current year is left out on purpose: a part
# year would look like a "year with no payout" just because the monsoon isn't over.
FIRST_YEAR, LAST_YEAR = 2006, 2025


class OutsideGridError(ValueError):
    """The point is outside the IMD grid, or has no IMD data (e.g. over the sea)."""


def cell_index(lat: float, lon: float) -> tuple[int, int]:
    """Row and column of the grid cell containing (lat, lon) = the nearest cell centre.

    Same rule imd.values_at() uses when it stores PIN-code readings.
    """
    i, j = round((lat - LAT0) / STEP), round((lon - LON0) / STEP)
    if not (0 <= i < NLAT and 0 <= j < NLON):
        raise OutsideGridError(f"({lat}, {lon}) is outside the IMD India grid")
    return i, j


def cell_centre(i: int, j: int) -> tuple[float, float]:
    return LAT0 + i * STEP, LON0 + j * STEP


def read_box(i0: int, i1: int, j0: int, j1: int) -> xr.DataArray:
    """Daily rain (mm) for rows i0..i1 and columns j0..j1 (inclusive), FIRST_YEAR to
    LAST_YEAR, as a (time, lat, lon) array. No-data and implausible values become NaN."""
    # Read at call time (not import time), so tests can point these at a small fake cache.
    cache_dir = os.environ.get("IMDLIB_CACHE", "")
    return _read_box_cached(cache_dir, i0, i1, j0, j1, FIRST_YEAR, LAST_YEAR)


def box_around(lat: float, lon: float, radius: int = 1) -> xr.DataArray:
    """The cell containing (lat, lon) plus `radius` cells on every side
    (radius=1 -> a 3 x 3 box: the cell and its 8 adjacent cells)."""
    i, j = cell_index(lat, lon)
    return read_box(max(i - radius, 0), min(i + radius, NLAT - 1),
                    max(j - radius, 0), min(j + radius, NLON - 1))


@lru_cache(maxsize=128)
def _read_box_cached(cache_dir: str, i0: int, i1: int, j0: int, j1: int,
                     first_year: int, last_year: int) -> xr.DataArray:
    """Cached in memory: the yearly files never change, so the same box is read once.
    Callers must not modify the returned array."""
    years = []
    for year in range(first_year, last_year + 1):
        path = Path(cache_dir) / "archive" / "rain" / f"{year}.grd"
        if not path.exists():
            raise FileNotFoundError(
                f"IMD file for {year} not in the cache ({path}). Run: python -m app.pipeline.backfill"
            )
        days = path.stat().st_size // (4 * NLAT * NLON)  # 365, or 366 in a leap year
        grid = np.memmap(path, dtype="<f4", mode="r", shape=(days, NLAT, NLON))
        # Slicing a memmap reads only these cells from disk; np.array copies them into memory.
        years.append(np.array(grid[:, i0:i1 + 1, j0:j1 + 1], dtype=np.float64))
    rain = np.concatenate(years)
    # Same plausibility rule as the daily validate step: never trust these values.
    rain[(rain == NO_DATA) | (rain < 0) | (rain > RAIN_MAX_MM)] = np.nan

    lats = [cell_centre(i, 0)[0] for i in range(i0, i1 + 1)]
    lons = [cell_centre(0, j)[1] for j in range(j0, j1 + 1)]
    times = pd.date_range(f"{first_year}-01-01", periods=rain.shape[0], freq="D")
    return xr.DataArray(rain, coords={"time": times, "lat": lats, "lon": lons},
                        dims=("time", "lat", "lon"), name="rain")


def cell_series(box: xr.DataArray, lat: float, lon: float) -> pd.Series:
    """Daily rain of the one cell containing (lat, lon), as a pandas Series by date."""
    lat_c, lon_c = cell_centre(*cell_index(lat, lon))
    return box.sel(lat=lat_c, lon=lon_c).to_series()


def has_data(series: pd.Series) -> bool:
    """Sea and outside-India cells are no-data (NaN) on every day."""
    return bool(series.notna().any())
