"""One-time backfill: ~20 years of daily weather for every policy PIN code.

Usage (inside the backend container):
    python -m app.pipeline.backfill                    # both sources, 2006 to now
    python -m app.pipeline.backfill --sources imd      # only IMD rain
    python -m app.pipeline.backfill --years 5          # a shorter test run

It works one year at a time and skips any year that is already complete in the
database, so it is safe to stop (Ctrl+C) and run again: it carries on where it stopped.

How long it takes:
- IMD: one ~25 MB file per past year, plus one small file per day of this year.
  The IMD server is slow (10-110 s per request), so expect roughly an hour.
- ERA5 (Open-Meteo archive): 20 years x 15 PINs counts as ~7,800 "API calls" under the
  free limit of 5,000/hour and 10,000/day. We go at ~3,000/hour, so ~2.5-3 hours. If you
  run it on the same day as heavy other use and hit the daily limit, it stops with an
  error; run it again the next day and it resumes.
"""
import argparse
import logging
from datetime import date, timedelta

import imdlib
from sqlalchemy import func, select

from app.db import SessionLocal
from app.models import Reading
from app.pipeline import imd, open_meteo
from app.pipeline.locations import Point, policy_pincode_points
from app.pipeline.store import upsert_readings
from app.pipeline.validate import validate_range

# IMD real-time data appears about 1 day late; ERA5 about 5 days late.
# Newer days are filled by the daily DAG instead.
IMD_LAG_DAYS = 2
ERA5_LAG_DAYS = 6
# 50/minute = 3,000/hour: well under the 5,000/hour limit, leaves room for the daily DAG.
BACKFILL_CALLS_PER_MINUTE = 50

log = logging.getLogger(__name__)


def year_ranges(first_year: int, last_day: date) -> list[tuple[date, date]]:
    """[(1 Jan, 31 Dec), ...] from first_year up to last_day (the last range may be partial)."""
    return [
        (date(year, 1, 1), min(date(year, 12, 31), last_day))
        for year in range(first_year, last_day.year + 1)
    ]


def is_complete(source: str, pins: list[str], start: date, end: date) -> bool:
    """True if every PIN already has a reading from this source on every day in the range."""
    with SessionLocal() as session:
        have = session.scalar(
            select(func.count()).select_from(Reading).where(
                Reading.source == source,
                Reading.pincode.in_(pins),
                Reading.date.between(start, end),
            )
        )
    return have >= ((end - start).days + 1) * len(pins)


def backfill_imd(points: list[Point], first_year: int) -> None:
    pins = [p.pincode for p in points]
    for start, end in year_ranges(first_year, date.today() - timedelta(days=IMD_LAG_DAYS)):
        if is_complete(imd.SOURCE, pins, start, end):
            log.info("imd %d: already complete, skipping", start.year)
            continue
        # Past years: use the quality-checked yearly file. This year: daily real-time files.
        use_realtime = start.year == date.today().year
        try:
            rain = imd.load_rain(start, end, realtime=use_realtime)
        except imdlib.DataNotAvailableError:
            if use_realtime:
                raise
            # Early in a year, last year's final file may not be published yet.
            log.info("imd %d: yearly file not published yet, using real-time files", start.year)
            rain = imd.load_rain(start, end, realtime=True)
        written = upsert_readings(imd.values_at(rain, points))
        log.info("imd %d: stored %d readings", start.year, written)


def backfill_era5(points: list[Point], first_year: int) -> None:
    for point in points:
        for start, end in year_ranges(first_year, date.today() - timedelta(days=ERA5_LAG_DAYS)):
            if is_complete("era5", [point.pincode], start, end):
                continue
            rows = open_meteo.fetch_daily(
                [point], start, end, archive=True, calls_per_minute=BACKFILL_CALLS_PER_MINUTE
            )
            upsert_readings(rows)
        log.info("era5: PIN %s complete", point.pincode)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--years", type=int, default=20, help="how many years back (default 20)")
    parser.add_argument("--sources", default="imd,era5", help="comma-separated: imd,era5")
    args = parser.parse_args()

    first_year = date.today().year - args.years
    sources = args.sources.split(",")
    with SessionLocal() as session:
        points = policy_pincode_points(session)
    log.info("Backfilling %s from %d for %d PIN codes", sources, first_year, len(points))
    if "imd" in sources:
        backfill_imd(points, first_year)
    if "era5" in sources:
        backfill_era5(points, first_year)
    # Upserts reset rows to 'unchecked'; mark them ok/flagged so later steps can use them.
    validate_range(date(first_year, 1, 1), date.today())
    log.info("Backfill finished")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    main()
