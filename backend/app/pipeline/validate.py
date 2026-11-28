"""Check one day's readings and mark each one 'ok' or 'flagged' (with a reason).

Usage (Airflow runs exactly this):
    python -m app.pipeline.validate --date 2026-11-26

Flagging is not failing: a flagged reading is normal (a sensor gap happens). The
payout step will skip flagged readings and put those policies in the review queue,
so we never pay on missing or impossible data. Validate fails (non-zero exit) only if
a source has NO readings at all for the day, which means the fetch did not really work.
"""
import argparse
import logging
import math
from datetime import date

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import Reading
from app.pipeline.locations import policy_pincode_points

# Limits for a DAILY value at one place. Generous on purpose: we want to catch broken
# data, not real extremes. India's wettest recorded day (Cherrapunji, 1995) was ~1,563 mm
# at a single rain gauge; a 25 km grid-cell average above 1,000 mm is not believable.
RAIN_MAX_MM = 1000.0
# Daily MEAN temperature: Ladakh winters go well below -20 C; India's hottest maximum
# recorded is 51 C (Phalodi, 2016), and a daily mean is lower than the maximum.
TEMP_MIN_C, TEMP_MAX_C = -50.0, 55.0
# Sources that should also have temperature and cloud cover (IMD rows only have rain).
FULL_WEATHER_SOURCES = {"open_meteo", "era5"}
# Sources the daily pipeline fetches. Validate fails if one of them has nothing.
DAILY_SOURCES = ["imd", "open_meteo"]

log = logging.getLogger(__name__)


def check_reading(source: str, rain_mm: float | None, temp_c: float | None, cloud_pct: float | None) -> str | None:
    """Return None if the reading looks fine, else a short reason. Pure function."""
    problems = []
    if _missing(rain_mm):
        problems.append("missing rain")
    elif rain_mm < 0:
        problems.append(f"negative rain ({rain_mm} mm)")
    elif rain_mm > RAIN_MAX_MM:
        problems.append(f"rain {rain_mm:.0f} mm above {RAIN_MAX_MM:.0f} mm/day limit")

    if source in FULL_WEATHER_SOURCES:
        if _missing(temp_c):
            problems.append("missing temperature")
        elif not TEMP_MIN_C <= temp_c <= TEMP_MAX_C:
            problems.append(f"temperature {temp_c} C out of range")
        if _missing(cloud_pct):
            problems.append("missing cloud cover")
        elif not 0 <= cloud_pct <= 100:
            problems.append(f"cloud cover {cloud_pct}% out of range")

    return "; ".join(problems) or None


def _missing(value: float | None) -> bool:
    return value is None or math.isnan(value)


def mark_readings(session: Session, readings: list[Reading]) -> dict[str, int]:
    """Apply check_reading to each reading and save 'ok'/'flagged'. Returns the counts."""
    updates, counts = [], {"ok": 0, "flagged": 0}
    for r in readings:
        reason = check_reading(r.source, r.rain_mm, r.temp_c, r.cloud_pct)
        status = "flagged" if reason else "ok"
        counts[status] += 1
        updates.append({"id": r.id, "qc_status": status, "qc_reason": reason})
        if reason and r.pincode:
            log.warning("PIN %s (%s) on %s: %s", r.pincode, r.source, r.date, reason)

    # Bulk UPDATE by primary key: one round trip instead of one per row.
    if updates:
        session.execute(update(Reading), updates)
    session.commit()
    return counts


def validate_range(start: date, end: date) -> dict[str, int]:
    """Mark every reading between start and end (used after the backfill).
    Unlike validate_day, it doesn't require each daily source: history has no
    'open_meteo' rows, only 'imd' and 'era5'."""
    with SessionLocal() as session:
        readings = session.scalars(select(Reading).where(Reading.date.between(start, end))).all()
        counts = mark_readings(session, readings)
    log.info("Validated %s to %s: %d ok, %d flagged", start, end, counts["ok"], counts["flagged"])
    return counts


def validate_day(day: date) -> dict[str, int]:
    with SessionLocal() as session:
        readings = session.scalars(select(Reading).where(Reading.date == day)).all()
        counts = mark_readings(session, readings)

        # Coverage: every policy PIN should have a row from every daily source.
        sources_present = {r.source for r in readings}
        expected_pins = {p.pincode for p in policy_pincode_points(session)}
        for source in DAILY_SOURCES:
            have = {r.pincode for r in readings if r.source == source and r.pincode}
            if expected_pins - have:
                log.warning("%s has no reading for PIN(s) %s", source, sorted(expected_pins - have))

    log.info("Validated %s: %d ok, %d flagged", day, counts["ok"], counts["flagged"])
    missing_sources = [s for s in DAILY_SOURCES if s not in sources_present]
    if missing_sources:
        raise SystemExit(f"No readings at all from {missing_sources} for {day}")
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", required=True, type=date.fromisoformat, help="YYYY-MM-DD")
    validate_day(parser.parse_args().date)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    main()
