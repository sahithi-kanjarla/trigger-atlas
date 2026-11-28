"""Picking IMD grid values at our points (uses a tiny fake grid, no download)."""
import math

import numpy as np
import pandas as pd
import xarray as xr

from app.pipeline.imd import values_at
from app.pipeline.locations import Point


def _fake_grid():
    # 2 days x 2 lats x 2 lons on a 0.25-degree grid around Hyderabad.
    values = np.array(
        [
            [[10.0, 20.0], [30.0, math.nan]],
            [[1.0, 2.0], [3.0, 4.0]],
        ]
    )
    return xr.DataArray(
        values,
        dims=("time", "lat", "lon"),
        coords={
            "time": pd.to_datetime(["2020-10-13", "2020-10-14"]),
            "lat": [17.25, 17.5],
            "lon": [78.25, 78.5],
        },
    )


def test_point_takes_value_of_nearest_cell():
    # Madhapur (17.4474, 78.3962) is nearest to the cell centred at 17.5N, 78.5E.
    rows = values_at(_fake_grid(), [Point(17.4474, 78.3962, "500081")])
    assert [r["rain_mm"] for r in rows] == [None, 4.0]  # day 1 is NaN in that cell
    assert rows[0]["lat"] == 17.4474  # we store the point we asked for, not the cell centre


def test_nan_becomes_none_and_other_values_survive():
    rows = values_at(_fake_grid(), [Point(17.25, 78.25), Point(17.5, 78.5)])
    by_key = {(r["date"].isoformat(), r["lat"]): r["rain_mm"] for r in rows}
    assert by_key[("2020-10-13", 17.25)] == 10.0
    assert by_key[("2020-10-13", 17.5)] is None
    assert all(r["source"] == "imd" and r["temp_c"] is None for r in rows)
