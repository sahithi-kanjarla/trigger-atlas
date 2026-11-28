"""Read and write the demo_cache table (one JSON answer per key).

Used as a FALLBACK: an endpoint first tries the real computation; only if the IMD
files are missing (FileNotFoundError, or no file for that day) does it look here.
So on your PC nothing changes, and on the hosted demo the same endpoints still answer.
"""
from datetime import date

import numpy as np
from fastapi.encoders import jsonable_encoder
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import DemoCache

# Days the demo always keeps a full rain map for (plus the 30 days before each,
# so the 30-day chart works too). IMD day labels: "14 Oct 2020" is the night of
# the 13 Oct 2020 Hyderabad flood (rain from 08:30 IST on the 13th to 08:30 on the 14th).
KEY_DAYS = (date(2020, 10, 14), date(2022, 10, 9), date(2024, 9, 1))
CHART_DAYS = 30


def backtest_key(i: int, j: int) -> str:
    return f"backtest:{i}:{j}"


def mismatch_key(i: int, j: int) -> str:
    return f"mismatch:{i}:{j}"


def rain_day_key(day: date) -> str:
    return f"rain_day:{day.isoformat()}"


AREA_MISMATCH_KEY = "mismatch:area"
RULES_COMPARE_KEY = "rules_compare"
STATUS_KEY = "status"  # written by refresh.py after each daily run


def get(session: Session, key: str):
    """The stored payload, or None."""
    return session.scalar(select(DemoCache.payload).where(DemoCache.key == key))


def put(session: Session, items: dict) -> None:
    """Insert or replace {key: payload} in one statement (upsert), then commit.
    jsonable_encoder turns dates and Decimals into JSON-friendly values."""
    if not items:
        return
    rows = [{"key": k, "payload": jsonable_encoder(v)} for k, v in items.items()]
    for start in range(0, len(rows), 500):
        statement = insert(DemoCache).values(rows[start:start + 500])
        session.execute(statement.on_conflict_do_update(
            index_elements=["key"],
            set_={"payload": statement.excluded.payload, "built_at": statement.excluded.built_at},
        ))
    session.commit()


def rain_day(session: Session, day: date) -> np.ndarray | None:
    """One day's full IMD rain grid (NaN = no data), or None if the demo doesn't keep it."""
    values = get(session, rain_day_key(day))
    return None if values is None else np.array(values, dtype=np.float64)  # None -> NaN


def grid_to_json(rain: np.ndarray) -> list[list[float | None]]:
    """NaN isn't valid JSON, so no-data cells become null. One decimal is plenty for mm."""
    return [[None if np.isnan(v) else round(float(v), 1) for v in row] for row in rain]


def kept_rain_days(today: date) -> set[date]:
    """The days the demo keeps a rain map for: each key day and the 30 days up to it,
    plus the 30 days up to `today`."""
    days = set()
    for end in (*KEY_DAYS, today):
        days.update(date.fromordinal(end.toordinal() - n) for n in range(CHART_DAYS))
    return days


def prune_rain_days(session: Session, today: date) -> int:
    """Delete rain maps that are no longer needed, so the free database stays small."""
    keep = {rain_day_key(d) for d in kept_rain_days(today)}
    result = session.execute(
        delete(DemoCache).where(DemoCache.key.like("rain_day:%"), DemoCache.key.not_in(keep))
    )
    session.commit()
    return result.rowcount
