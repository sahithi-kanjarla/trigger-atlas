"""Fetch one day of weather for the India grid and the policy PIN codes, and store it.

Usage (Airflow runs exactly this):
    python -m app.pipeline.fetch_weather --date 2026-11-26 --source imd
    python -m app.pipeline.fetch_weather --date 2026-11-26 --source open_meteo

A non-zero exit code (any uncaught error) tells Airflow the task failed, so it retries.
"""
import argparse
import logging
from datetime import date

from app.db import SessionLocal
from app.pipeline import imd, open_meteo
from app.pipeline.locations import india_grid, policy_pincode_points
from app.pipeline.store import upsert_readings

# 1,267 points x 1 day is ~1,270 calls; at 400/minute that takes about 3 minutes and
# leaves headroom under the free 600/minute limit.
DAILY_CALLS_PER_MINUTE = 400

log = logging.getLogger(__name__)


def fetch_day(day: date, source: str) -> int:
    # Short session just to read the PIN codes; closed before the slow downloads start.
    with SessionLocal() as session:
        points = india_grid() + policy_pincode_points(session)
    log.info("Fetching %s for %s at %d points", source, day, len(points))

    if source == "imd":
        # Raises DataNotAvailableError if IMD hasn't published this day yet.
        # The task fails and Airflow retries later, by which time IMD usually has it.
        rain = imd.load_rain(day, day, realtime=True)
        rows = imd.values_at(rain, points)
    else:
        rows = open_meteo.fetch_daily(
            points, day, day, archive=False, calls_per_minute=DAILY_CALLS_PER_MINUTE
        )

    written = upsert_readings(rows)
    log.info("Stored %d %s readings for %s", written, source, day)
    return written


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", required=True, type=date.fromisoformat, help="YYYY-MM-DD")
    parser.add_argument("--source", required=True, choices=["imd", "open_meteo"])
    args = parser.parse_args()
    fetch_day(args.date, args.source)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    main()
