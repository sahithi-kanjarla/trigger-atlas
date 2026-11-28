"""Insights endpoints: GET /backtest, GET /mismatch, GET /rules/compare.

All three are read-only. They combine validated PIN-code readings from Postgres with
small boxes read from the cached IMD yearly files (see imd_grid.py).

Without the IMD files (the hosted demo), the answers that need them come from the
demo_cache table instead, pre-computed by app/demo/build.py with these same functions.
"""
import logging
from contextlib import contextmanager
from typing import Annotated

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_session
from app.demo import store as demo_store
from app.insights import era5_compare, imd_grid
from app.insights.backtest import backtest
from app.insights.mismatch import area_mismatch
from app.insights.rules import (
    NEIGHBOUR_LEVELS_MM,
    compare_rules,
    load_policy_rain,
    own_cell_rain,
    policy_area_box,
)
from app.insights.schemas import BacktestOut, MismatchOut, RulesCompareOut
from app.models import Policy, Reading
from app.pipeline.locations import pincode_coords
from app.seed import TIERED_TIERS

router = APIRouter(tags=["insights"])
log = logging.getLogger(__name__)

HOW_MISSED_IS_DEFINED = (
    "We have no real loss data. The yardstick is a home-rain estimate: rain at the policy's exact "
    "PIN-code location, blended from the 4 nearest IMD cell centres (bilinear interpolation). "
    "Missed = estimate >= 80 mm but the rule paid nothing. Extra = rule paid but estimate < 80 mm. "
    "This measures disagreement between measurements, not actual damage."
)


@contextmanager
def _grid_errors():
    """Turn grid problems into clear HTTP errors instead of a 500."""
    try:
        yield
    except imd_grid.OutsideGridError as e:
        raise HTTPException(422, str(e))
    except FileNotFoundError as e:
        raise HTTPException(503, str(e))


def _point(pincode: str | None, lat: float | None, lon: float | None) -> tuple[float, float]:
    if pincode:
        coords = pincode_coords()
        if pincode not in coords:
            raise HTTPException(422, f"Unknown PIN {pincode}. Supported: {', '.join(sorted(coords))}")
        return coords[pincode].lat, coords[pincode].lon
    if lat is None or lon is None:
        raise HTTPException(422, "Give either pincode, or both lat and lon")
    return lat, lon


DEMO_THRESHOLD_MM = 80.0  # the only trigger level the demo cache was built for


def _from_demo_cache(session: Session, key: str, threshold: float,
                     missing: str = "No IMD rain data here: sea or outside India?"):
    """The pre-computed answer for `key`, used when the IMD files are missing.
    The demo cache has an answer for every IMD cell with data, at the 80 mm trigger."""
    if threshold != DEMO_THRESHOLD_MM:
        raise HTTPException(
            503,
            "This needs the 20-year IMD files, which the live demo doesn't host; it has "
            f"pre-computed answers for the {DEMO_THRESHOLD_MM:g} mm trigger only. Run the project locally for others.",
        )
    payload = demo_store.get(session, key)
    if payload is None:
        raise HTTPException(422, missing)
    return payload


@router.get("/backtest", response_model=BacktestOut)
def get_backtest(
    pincode: str | None = Query(None, pattern=r"^\d{6}$", description="A Hyderabad policy PIN code"),
    lat: float | None = Query(None, ge=-90, le=90),
    lon: float | None = Query(None, ge=-180, le=180),
    threshold: float = Query(80, gt=0, le=1000, description="Extra trigger level to test, in mm"),
    session: Session = Depends(get_session),
):
    """How often would the tiered product (and a `threshold` mm trigger) have paid here,
    in each of the last 20 complete years? Plus the rough fair premium."""
    lat, lon = _point(pincode, lat, lon)
    with _grid_errors():
        i, j = imd_grid.cell_index(lat, lon)
        cell_lat, cell_lon = imd_grid.cell_centre(i, j)
        if pincode:
            # Our own PIN codes: use the validated readings the payout engine uses.
            dates = pd.date_range(f"{imd_grid.FIRST_YEAR}-01-01", f"{imd_grid.LAST_YEAR}-12-31", freq="D")
            rain = own_cell_rain(session, [pincode], dates)[pincode]
            data_from = "postgres"
        else:
            try:
                rain = imd_grid.read_box(i, i, j, j).sel(lat=cell_lat, lon=cell_lon).to_series()
                data_from = "imd_files"
            except FileNotFoundError:
                rain, data_from = None, "demo_cache"
    if rain is None:
        result = dict(_from_demo_cache(session, demo_store.backtest_key(i, j), threshold))
    elif not imd_grid.has_data(rain):
        raise HTTPException(422, f"No IMD rain data at ({lat}, {lon}): sea or outside India?")
    else:
        result = backtest(rain, TIERED_TIERS, threshold_mm=threshold)
    result["location"] = {"lat": lat, "lon": lon, "pincode": pincode,
                          "cell_lat": cell_lat, "cell_lon": cell_lon, "data_from": data_from}
    return result


@router.get("/mismatch", response_model=MismatchOut)
def get_mismatch(
    lat: float | None = Query(None, ge=-90, le=90, description="Leave lat/lon empty for the Hyderabad policy area"),
    lon: float | None = Query(None, ge=-180, le=180),
    threshold: float = Query(80, gt=0, le=1000, description="Trigger level, in mm"),
    session: Session = Depends(get_session),
):
    """Of the days a trigger fired in at least one of two adjacent IMD cells, on what
    percentage did it fire in only one? (20 complete years; see mismatch.py.)"""
    pins_per_cell = None
    with _grid_errors():
        if lat is not None and lon is not None:
            area = f"around ({lat}, {lon})"
            i, j = imd_grid.cell_index(lat, lon)
            try:
                box = imd_grid.box_around(lat, lon, radius=1)
            except FileNotFoundError:
                return {**_from_demo_cache(session, demo_store.mismatch_key(i, j), threshold), "area": area}
            home = [imd_grid.cell_centre(i, j)]
        elif lat is None and lon is None:
            area = "Hyderabad policy area"
            coords = pincode_coords()
            pins = sorted(set(session.scalars(select(Policy.pincode))) & coords.keys())
            if not pins:
                raise HTTPException(422, "No policies yet, so no Hyderabad area to analyse")
            pins_per_cell = {}
            for pin in pins:
                c = imd_grid.cell_centre(*imd_grid.cell_index(coords[pin].lat, coords[pin].lon))
                pins_per_cell.setdefault(c, []).append(pin)
            home = sorted(pins_per_cell)
            try:
                box = policy_area_box(pins)
            except FileNotFoundError:
                return _from_demo_cache(session, demo_store.AREA_MISMATCH_KEY, threshold,
                                        missing="The demo cache has no Hyderabad mismatch yet; run app.demo.build")
        else:
            raise HTTPException(422, "Give both lat and lon, or neither")

    if box.sel(lat=home[0][0], lon=home[0][1]).isnull().all():
        raise HTTPException(422, f"No IMD rain data at ({lat}, {lon}): sea or outside India?")
    return mismatch_answer(box, home, threshold, area, pins_per_cell)


def mismatch_answer(box, home, threshold, area, pins_per_cell=None) -> dict:
    """The /mismatch response body. Also used by app/demo/build.py."""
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


@router.get("/rules/compare", response_model=RulesCompareOut)
def get_rules_compare(
    # The limits go on each item (Field), not on Query, which would apply them to the list.
    neighbour_level: list[Annotated[float, Field(gt=0, le=1000)]] = Query(
        list(NEIGHBOUR_LEVELS_MM),
        description="Levels N (mm) for the 'neighbour only counts from N mm' rule; repeat to add more",
    ),
    session: Session = Depends(get_session),
):
    """Flat 80 mm vs tiered vs tiered + neighbour check vs local 1-in-5-year thresholds,
    plus one "neighbour only counts from N mm" row per N, on every policy in the
    database, over 20 complete years (see rules.py)."""
    # Replaying 20 years takes several seconds, but the answer only changes when the
    # policies or the stored readings change. So we remember it, keyed on exactly those.
    key = (
        tuple(neighbour_level),
        tuple(session.execute(select(Policy.id, Policy.pincode).order_by(Policy.id)).all()),
        session.scalar(select(func.max(Reading.fetched_at))),
    )
    if key not in _compare_cache:
        _compare_cache.clear()  # keep only the latest answer, so memory never grows
        _compare_cache[key] = _compute_rules_compare(session, tuple(neighbour_level))
    return _compare_cache[key]


_compare_cache: dict[tuple, dict] = {}


def warm_rules_compare() -> None:
    """Fill the cache once at API start-up (run in a background thread from main.py),
    so the first visitor doesn't wait for the 20-year replay."""
    from app.db import SessionLocal  # imported here: only needed when warming

    try:
        with SessionLocal() as session:
            get_rules_compare(neighbour_level=list(NEIGHBOUR_LEVELS_MM), session=session)
        log.info("Rule comparison cached")
    except Exception:  # e.g. no IMD files yet: the endpoint will explain when asked
        log.warning("Could not pre-compute the rule comparison", exc_info=True)


def _compute_rules_compare(session: Session, neighbour_level: tuple[float, ...]) -> dict:
    try:
        policies = load_policy_rain(session)
    except FileNotFoundError:
        # Hosted demo: only the default levels were pre-computed.
        if neighbour_level == NEIGHBOUR_LEVELS_MM and (cached := demo_store.get(session, demo_store.RULES_COMPARE_KEY)):
            return cached
        raise HTTPException(503, "The rule comparison needs the 20-year IMD files, which the live demo "
                                 "only has pre-computed for the default neighbour levels")
    except imd_grid.OutsideGridError as e:
        raise HTTPException(422, str(e))
    if not policies:
        raise HTTPException(422, "No policies with known PIN codes to compare rules on")
    return {
        **compare_rules(policies, neighbour_level),
        "how_missed_is_defined": HOW_MISSED_IS_DEFINED,
        "era5_comparison": era5_compare.compare(session),
    }
