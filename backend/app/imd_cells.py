"""The shape of IMD's 0.25-degree India rain grid, in plain Python (no numpy).

Kept separate from insights/imd_grid.py (which reads the big files with numpy and
xarray) so the API can answer "which cell is this point in?" without loading those
libraries. That keeps the hosted demo small and quick to start (see api/index.py).
"""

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
