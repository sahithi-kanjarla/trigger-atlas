"""Recompute the Hyderabad insights and save them for the hosted demo.

Usage (Airflow runs exactly this, as the last step of the daily DAG):
    python -m app.pipeline.refresh_insights

What it computes, with the same functions the API uses (app/insights/compute.py):
- the rule comparison (flat / tiered / neighbour / local rules, 20 years),
- the neighbour mismatch over the policy area,
- the 20-year backtest of every PIN code that has a policy.
They change when policies are added, or when stored readings change (a re-fetched or
re-validated day, new ERA5 history). The results go into the demo_cache table, so
the next copy of the database to the hosted demo carries fresh numbers
(docs/DEPLOY.md, step 4). The local API computes these live and doesn't need them.

Needs the IMD yearly files (IMDLIB_CACHE). Safe to re-run: every key is overwritten.
"""
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.demo import store
from app.insights import compute
from app.insights.constants import BASE_LEVEL_MM, NEIGHBOUR_LEVELS_MM
from app.models import Policy
from app.pipeline.locations import pincode_coords

log = logging.getLogger(__name__)


def refresh(session: Session) -> int:
    """Recompute and store the insights. Returns how many answers were saved."""
    pins = sorted(set(session.scalars(select(Policy.pincode))) & pincode_coords().keys())
    items = {
        store.RULES_COMPARE_KEY: compute.rules_compare(session, NEIGHBOUR_LEVELS_MM),
        store.AREA_MISMATCH_KEY: compute.area_mismatch_for_policies(session, BASE_LEVEL_MM),
    }
    for pin in pins:
        items[store.pin_backtest_key(pin)] = compute.pin_backtest(session, pin, BASE_LEVEL_MM)
    store.put(session, items)
    log.info("Saved rule comparison, area mismatch and %d PIN backtests", len(pins))
    return len(items)


def main() -> None:
    with SessionLocal() as session:
        refresh(session)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    main()
