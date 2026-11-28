"""Save readings with an "upsert": insert new rows, overwrite rows that already exist.

This is what makes fetching idempotent. readings has a unique constraint on
(source, lat, lon, date), so fetching the same day twice updates the same rows
instead of creating duplicates. Re-running a failed or repeated task is always safe.

It opens its own short database session on purpose: callers do slow network calls
first and only then write, so no transaction is left open while waiting on an API.
"""
from decimal import Decimal

from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert

from app.db import SessionLocal
from app.models import Reading

# Postgres allows at most 65,535 values per statement; 8 columns x 5,000 rows stays well under.
CHUNK_SIZE = 5000


def upsert_readings(rows: list[dict]) -> int:
    """Insert or update the given readings, then commit. Returns the number of rows written."""
    with SessionLocal() as session:
        for start in range(0, len(rows), CHUNK_SIZE):
            chunk = [_prepare(row) for row in rows[start : start + CHUNK_SIZE]]
            statement = insert(Reading).values(chunk)
            statement = statement.on_conflict_do_update(
                constraint="uq_readings_source_point_date",
                set_={
                    "pincode": statement.excluded.pincode,
                    "rain_mm": statement.excluded.rain_mm,
                    "temp_c": statement.excluded.temp_c,
                    "cloud_pct": statement.excluded.cloud_pct,
                    "fetched_at": func.now(),
                    # New values have not been validated yet.
                    "qc_status": "unchecked",
                    "qc_reason": None,
                },
            )
            session.execute(statement)
        # One commit at the end: if anything fails, nothing from this call is half-saved.
        session.commit()
    return len(rows)


def _prepare(row: dict) -> dict:
    # Match the Numeric(7, 4) columns exactly, so 17.45 from Python and 17.4500 in the
    # database are recognised as the same point by the unique constraint.
    return {**row, "lat": Decimal(f"{row['lat']:.4f}"), "lon": Decimal(f"{row['lon']:.4f}")}
