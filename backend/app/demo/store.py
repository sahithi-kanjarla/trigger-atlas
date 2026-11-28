"""Read and write the demo_cache table (one JSON answer per key).

The hosted demo has no IMD files. There, the insights endpoints answer from here
(DEMO_MODE=1), and the map uses a stored rain grid whenever a day has no IMD file.
On your PC, with the files, nothing changes. Plain Python only (no numpy), because
the hosted API imports this module.
"""
from datetime import date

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


def pin_backtest_key(pincode: str) -> str:
    return f"backtest_pin:{pincode}"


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


def rain_day(session: Session, day: date) -> list[list[float | None]] | None:
    """One day's full IMD rain grid (None = no data in that cell), or None if the demo
    doesn't keep that day."""
    return get(session, rain_day_key(day))


def rain_at(session: Session, days: list[date], i: int, j: int) -> dict[date, float | None]:
    """Rain in one cell (row i, column j) on each of `days` that the demo keeps a map for.

    One query for all days, and Postgres picks out payload[i][j] itself, so only a few
    numbers travel over the network instead of ~100 KB per day (the 30-day chart).
    """
    if not days:
        return {}
    keys = {rain_day_key(d): d for d in days}
    rows = session.execute(
        select(DemoCache.key, DemoCache.payload[i][j].as_float()).where(DemoCache.key.in_(keys))
    ).all()
    return {keys[key]: value for key, value in rows}


def grid_to_json(rain: list[list[float | None]]) -> list[list[float | None]]:
    """One decimal is plenty for mm, and keeps the stored JSON small."""
    return [[None if v is None else round(v, 1) for v in row] for row in rain]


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
