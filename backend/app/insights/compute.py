"""The insights calculations behind GET /backtest, /mismatch and /rules/compare.

This module uses pandas and xarray. api.py imports it only when it really has to
compute (never in demo mode), so the hosted demo API never loads those libraries.
app/demo/build.py and the Airflow refresh_insights task call these same functions,
so the demo shows exactly the numbers the local app computes.

Errors: OutsideGridError (point not on the IMD grid), FileNotFoundError (IMD files
missing), NoDataError (sea / no policies). api.py turns them into HTTP errors.
"""
import pandas as pd
import xarray as xr
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.insights import era5_compare, imd_grid
from app.insights.backtest import backtest
from app.insights.mismatch import area_mismatch
from app.insights.rules import compare_rules, load_policy_rain, own_cell_rain, policy_area_box
from app.models import Policy
from app.pipeline.locations import pincode_coords
from app.seed import TIERED_TIERS

HOW_MISSED_IS_DEFINED = (
    "We have no real loss data. The yardstick is a home-rain estimate: rain at the policy's exact "
    "PIN-code location, blended from the 4 nearest IMD cell centres (bilinear interpolation). "
    "Missed = estimate >= 80 mm but the rule paid nothing. Extra = rule paid but estimate < 80 mm. "
    "This measures disagreement between measurements, not actual damage."
)


class NoDataError(ValueError):
    """Nothing to compute: a sea cell, or no policies yet."""


def pin_backtest(session: Session, pincode: str, threshold: float) -> dict:
    """20-year backtest for one of our PIN codes, on the validated readings in Postgres
    (the same readings the payout engine uses)."""
    dates = pd.date_range(f"{imd_grid.FIRST_YEAR}-01-01", f"{imd_grid.LAST_YEAR}-12-31", freq="D")
    rain = own_cell_rain(session, [pincode], dates)[pincode]
    return backtest(rain, TIERED_TIERS, threshold_mm=threshold)


def cell_backtest(i: int, j: int, threshold: float) -> dict:
    """20-year backtest for one IMD cell, read from the IMD files."""
    lat, lon = imd_grid.cell_centre(i, j)
    rain = imd_grid.read_box(i, i, j, j).sel(lat=lat, lon=lon).to_series()
    if not imd_grid.has_data(rain):
        raise NoDataError(f"No IMD rain data at ({lat}, {lon}): sea or outside India?")
    return backtest(rain, TIERED_TIERS, threshold_mm=threshold)


def mismatch_answer(box: xr.DataArray, home: list[tuple[float, float]], threshold: float,
                    area: str, pins_per_cell: dict | None = None) -> dict:
    """The /mismatch response body for home cells inside an already-read box."""
    result = area_mismatch(box, home, threshold)
    years = box.time.to_index().year
    return {
        **result,
        "area": area,
        "first_year": int(years.min()),
        "last_year": int(years.max()),
        "home_cells": [{"lat": c[0], "lon": c[1]} for c in home],
        "pincodes_per_cell": None if pins_per_cell is None
        else {f"{c[0]},{c[1]}": p for c, p in pins_per_cell.items()},
    }


def point_mismatch(lat: float, lon: float, threshold: float) -> dict:
    """Mismatch between the cell containing (lat, lon) and its 8 adjacent cells."""
    home = imd_grid.cell_centre(*imd_grid.cell_index(lat, lon))
    box = imd_grid.box_around(lat, lon, radius=1)
    if box.sel(lat=home[0], lon=home[1]).isnull().all():
        raise NoDataError(f"No IMD rain data at ({lat}, {lon}): sea or outside India?")
    return mismatch_answer(box, [home], threshold, area=f"around ({lat}, {lon})")


def area_mismatch_for_policies(session: Session, threshold: float) -> dict:
    """Mismatch over every cell that holds one of our policies, and its neighbours."""
    coords = pincode_coords()
    pins = sorted(set(session.scalars(select(Policy.pincode))) & coords.keys())
    if not pins:
        raise NoDataError("No policies yet, so no Hyderabad area to analyse")
    pins_per_cell: dict[tuple[float, float], list[str]] = {}
    for pin in pins:
        c = imd_grid.cell_centre(*imd_grid.cell_index(coords[pin].lat, coords[pin].lon))
        pins_per_cell.setdefault(c, []).append(pin)
    box = policy_area_box(pins)
    return mismatch_answer(box, sorted(pins_per_cell), threshold, "Hyderabad policy area", pins_per_cell)


def rules_compare(session: Session, neighbour_levels: tuple[float, ...]) -> dict:
    """The rule-comparison table for every policy in the database (see rules.py)."""
    policies = load_policy_rain(session)
    if not policies:
        raise NoDataError("No policies with known PIN codes to compare rules on")
    return {
        **compare_rules(policies, neighbour_levels),
        "how_missed_is_defined": HOW_MISSED_IS_DEFINED,
        "era5_comparison": era5_compare.compare(session),
    }
