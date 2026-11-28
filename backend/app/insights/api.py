"""Insights endpoints: GET /backtest, GET /mismatch, GET /rules/compare.

All three are read-only, and each answers in one of two ways:
- Normally: compute it (compute.py) from Postgres readings and the cached IMD files.
- In demo mode (DEMO_MODE=1, the hosted demo, which has no IMD files): read the answer
  that app/demo/build.py pre-computed with those same functions into demo_cache.

compute.py needs pandas and xarray, which are big and slow to import. So it is
imported inside the functions, only when we really compute. In demo mode these
libraries are never loaded, which keeps the hosted API small and quick to start.
"""
import logging
from contextlib import contextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import config
from app.db import get_session
from app.demo import store as demo_store
from app.imd_cells import OutsideGridError, cell_centre, cell_index
from app.insights.constants import NEIGHBOUR_LEVELS_MM
from app.insights.schemas import BacktestOut, MismatchOut, RulesCompareOut
from app.models import Policy, Reading
from app.pipeline.locations import pincode_coords

router = APIRouter(tags=["insights"])
log = logging.getLogger(__name__)

DEMO_THRESHOLD_MM = 80.0  # the only trigger level the demo cache was built for


@contextmanager
def _compute_errors():
    """Turn the calculation's problems into clear HTTP errors instead of a 500."""
    from app.insights.compute import NoDataError

    try:
        yield
    except (OutsideGridError, NoDataError) as e:
        raise HTTPException(422, str(e))
    except FileNotFoundError as e:  # IMD files not downloaded yet
        raise HTTPException(503, str(e))


def _from_demo_cache(session: Session, key: str, threshold: float,
                     missing: str = "No IMD rain data here: sea or outside India?") -> dict:
    """The pre-computed answer for `key` (demo mode). The cache has an answer for every
    IMD cell with data and every policy PIN code, at the 80 mm trigger."""
    if threshold != DEMO_THRESHOLD_MM:
        raise HTTPException(
            503,
            "This needs the 20-year IMD files, which the live demo doesn't host; it has "
            f"pre-computed answers for the {DEMO_THRESHOLD_MM:g} mm trigger only. Run the project locally for others.",
        )
    payload = demo_store.get(session, key)
    if payload is None:
        raise HTTPException(422, missing)
    return dict(payload)  # a copy, so adding fields never changes the stored dict


def _point(pincode: str | None, lat: float | None, lon: float | None) -> tuple[float, float]:
    if pincode:
        coords = pincode_coords()
        if pincode not in coords:
            raise HTTPException(422, f"Unknown PIN {pincode}. Supported: {', '.join(sorted(coords))}")
        return coords[pincode].lat, coords[pincode].lon
    if lat is None or lon is None:
        raise HTTPException(422, "Give either pincode, or both lat and lon")
    return lat, lon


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
    try:
        i, j = cell_index(lat, lon)
    except OutsideGridError as e:
        raise HTTPException(422, str(e))

    if config.DEMO_MODE:
        key = demo_store.pin_backtest_key(pincode) if pincode else demo_store.backtest_key(i, j)
        result = _from_demo_cache(session, key, threshold,
                                  missing=f"No pre-computed backtest for PIN {pincode}" if pincode
                                  else "No IMD rain data here: sea or outside India?")
        data_from = "demo_cache"
    else:
        from app.insights import compute  # pandas/xarray: only loaded when computing

        with _compute_errors():
            if pincode:  # our own PIN codes: the validated readings the payout engine uses
                result, data_from = compute.pin_backtest(session, pincode, threshold), "postgres"
            else:
                result, data_from = compute.cell_backtest(i, j, threshold), "imd_files"

    cell_lat, cell_lon = cell_centre(i, j)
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
    if (lat is None) != (lon is None):
        raise HTTPException(422, "Give both lat and lon, or neither")
    one_point = lat is not None

    if config.DEMO_MODE:
        if not one_point:
            return _from_demo_cache(session, demo_store.AREA_MISMATCH_KEY, threshold,
                                    missing="The demo cache has no Hyderabad mismatch yet; run app.demo.build")
        try:
            i, j = cell_index(lat, lon)
        except OutsideGridError as e:
            raise HTTPException(422, str(e))
        # The cached answer is per cell; the "area" label names the point that was asked for.
        return {**_from_demo_cache(session, demo_store.mismatch_key(i, j), threshold),
                "area": f"around ({lat}, {lon})"}

    from app.insights import compute  # pandas/xarray: only loaded when computing

    with _compute_errors():
        if one_point:
            return compute.point_mismatch(lat, lon, threshold)
        return compute.area_mismatch_for_policies(session, threshold)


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
    if config.DEMO_MODE:
        if tuple(neighbour_level) != NEIGHBOUR_LEVELS_MM:
            raise HTTPException(503, "The live demo has the rule comparison pre-computed for the default "
                                     "neighbour levels only. Run the project locally for others.")
        return _from_demo_cache(session, demo_store.RULES_COMPARE_KEY, DEMO_THRESHOLD_MM,
                                missing="The demo cache has no rule comparison yet; run app.demo.build")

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


def _compute_rules_compare(session: Session, neighbour_level: tuple[float, ...]) -> dict:
    from app.insights import compute  # pandas/xarray: only loaded when computing

    with _compute_errors():
        return compute.rules_compare(session, neighbour_level)


def warm_rules_compare() -> None:
    """Fill the cache once at API start-up (run in a background thread from main.py),
    so the first visitor doesn't wait for the 20-year replay. Not needed in demo mode,
    where the answer is already stored."""
    if config.DEMO_MODE:
        return
    from app.db import SessionLocal  # imported here: only needed when warming

    try:
        with SessionLocal() as session:
            get_rules_compare(neighbour_level=list(NEIGHBOUR_LEVELS_MM), session=session)
        log.info("Rule comparison cached")
    except Exception:  # e.g. no IMD files yet: the endpoint will explain when asked
        log.warning("Could not pre-compute the rule comparison", exc_info=True)
