"""Daily tidy-up of the hosted demo database. The GitHub Actions workflow runs it last.

Usage:
    python -m app.demo.refresh --date 2026-11-27

What it does (fast, no big files needed):
1. Saves a small "status" entry (newest rain day, payouts recorded that day, when it ran),
   so the site can say how fresh the demo is.
2. Deletes rain maps in demo_cache that are no longer needed (older than 30 days and
   not a key day). Newer days come straight from the readings the pipeline stores.
3. Deletes India-map readings (not PIN-code readings) older than KEEP_GRID_DAYS. They
   are only used to draw old maps, and ~2,500 rows a day would slowly fill the free
   database. PIN-code readings, payouts and the review queue are never deleted.

The 20-year statistics (backtests, mismatch, rule comparison) use complete years
2006-2025, so they don't change day to day; rebuild them with app.demo.build once a
year, when IMD publishes the next year's file.
"""
import argparse
import logging
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.demo import store
from app.models import Payout, Reading

KEEP_GRID_DAYS = 90

log = logging.getLogger(__name__)


def refresh(session: Session, day: date) -> dict:
    status = {
        "refreshed_at": datetime.now(timezone.utc),
        "pipeline_day": day,
        "newest_rain_day": session.scalar(select(func.max(Reading.date)).where(Reading.source == "imd")),
        "payouts_on_pipeline_day": session.scalar(select(func.count()).select_from(Payout).where(Payout.date == day)),
    }
    store.put(session, {store.STATUS_KEY: status})

    pruned_maps = store.prune_rain_days(session, day)
    old_grid = session.execute(
        delete(Reading).where(Reading.pincode.is_(None), Reading.date < day - timedelta(days=KEEP_GRID_DAYS))
    ).rowcount
    session.commit()
    log.info("Status saved; removed %d old rain maps and %d old India-map readings", pruned_maps, old_grid)
    return status


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", required=True, type=date.fromisoformat, help="YYYY-MM-DD (the pipeline day)")
    with SessionLocal() as session:
        refresh(session, parser.parse_args().date)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    main()
