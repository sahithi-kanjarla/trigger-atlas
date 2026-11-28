"""Check every active policy against one day's IMD rain, and record the results.

Usage (Airflow runs exactly this, after validate):
    python -m app.pipeline.evaluate_policies --date 2026-11-26

Day D means IMD's day D: rain from 08:30 IST on D-1 to 08:30 IST on D (see imd.py).

Two functions, on purpose:
- evaluate(): READS ONLY. Decides pay / no payout / review for each policy.
  The /replay API calls this, which is why replay can never write anything.
- record_day(): calls evaluate(), then WRITES payouts and review items.
  The daily DAG uses this. Same decisions, so replay and the real run always agree.

Never paying twice:
The payouts table is unique on (policy_id, date). We insert with
"ON CONFLICT DO NOTHING", so a second run for the same day cannot add a second row,
even if two runs overlap. We also never CHANGE a recorded payout: if a re-run
disagrees with it (say IMD revised its number), that goes to the review queue for a
human instead. Re-running a day on the same data leaves every table exactly as it was.
"""
import argparse
import logging
from dataclasses import dataclass
from datetime import date

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import Payout, Policy, Product, Reading, ReviewItem
from app.payout_rules import NO_PAYOUT, PAY, REVIEW, Decision, decide, is_active

# IMD is the official payout source. Open-Meteo / ERA5 are only for comparison.
OFFICIAL_SOURCE = "imd"
# review_queue.reason is VARCHAR(200).
MAX_REASON_LENGTH = 200

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class PolicyResult:
    policy: Policy
    active: bool  # was the policy in force on this day?
    decision: Decision


def evaluate(session: Session, day: date, only_active: bool = True) -> list[PolicyResult]:
    """Decide the outcome for each policy on `day`. Only SELECTs; never writes.

    only_active=False is for replay: "what if today's policies had existed then?"
    """
    query = (
        select(Policy, Product.tiers)
        .join(Product, Policy.product_id == Product.id)
        .order_by(Policy.id)
    )
    if only_active:
        query = query.where(Policy.start_date <= day, Policy.end_date >= day)
    policies = session.execute(query).all()

    # One query for all of the day's IMD readings at PIN codes, then look up by PIN.
    readings = session.scalars(
        select(Reading).where(
            Reading.source == OFFICIAL_SOURCE,
            Reading.date == day,
            Reading.pincode.is_not(None),
        )
    ).all()
    reading_by_pin = {r.pincode: r for r in readings}

    return [
        PolicyResult(policy, is_active(policy, day), decide(tiers, reading_by_pin.get(policy.pincode)))
        for policy, tiers in policies
    ]


def record_day(session: Session, day: date) -> dict[str, int]:
    """Evaluate active policies for `day` and save the results. The caller commits,
    so the whole day is saved together or not at all."""
    results = evaluate(session, day, only_active=True)
    recorded = {p.policy_id: p for p in session.scalars(select(Payout).where(Payout.date == day))}
    counts = {"paid": 0, "already_paid": 0, "no_payout": 0, "review": 0}

    for result in results:
        policy_id, decision = result.policy.id, result.decision
        existing = recorded.get(policy_id)

        if existing is not None:
            # Paid on an earlier run. Never pay again, and never edit the record.
            if decision.outcome == PAY and decision.amount == existing.amount:
                counts["already_paid"] += 1
                _clear_review(session, policy_id, day)
            else:
                counts["review"] += 1
                _queue_review(
                    session, policy_id, day,
                    f"Rs {existing.amount} already recorded, but a re-check now says: {_describe(decision)}",
                )
        elif decision.outcome == PAY:
            counts["paid"] += 1
            session.execute(
                insert(Payout)
                .values(policy_id=policy_id, date=day, rain_mm=decision.rain_mm, amount=decision.amount)
                .on_conflict_do_nothing(constraint="uq_payouts_policy_date")
            )
            _clear_review(session, policy_id, day)
        elif decision.outcome == REVIEW:
            counts["review"] += 1
            _queue_review(session, policy_id, day, decision.reason)
        else:  # NO_PAYOUT
            counts["no_payout"] += 1
            # e.g. the day was in review because IMD was late, and the data has now arrived.
            _clear_review(session, policy_id, day)

    return counts


def _queue_review(session: Session, policy_id: int, day: date, reason: str) -> None:
    """Add (or update the reason of) the review item for this policy-day."""
    statement = insert(ReviewItem).values(policy_id=policy_id, date=day, reason=reason[:MAX_REASON_LENGTH])
    statement = statement.on_conflict_do_update(
        constraint="uq_review_policy_date",
        set_={"reason": statement.excluded.reason},
    )
    session.execute(statement)


def _clear_review(session: Session, policy_id: int, day: date) -> None:
    """The case is decided now, so it no longer needs a human."""
    session.execute(delete(ReviewItem).where(ReviewItem.policy_id == policy_id, ReviewItem.date == day))


def _describe(decision: Decision) -> str:
    if decision.outcome == PAY:
        return f"Rs {decision.amount}"
    if decision.outcome == NO_PAYOUT:
        return f"no payout ({decision.rain_mm} mm)"
    return decision.reason


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", required=True, type=date.fromisoformat, help="YYYY-MM-DD")
    day = parser.parse_args().date
    with SessionLocal() as session:
        counts = record_day(session, day)
        session.commit()
    log.info(
        "Evaluated %s: %d new payouts, %d already paid, %d no payout, %d sent to review",
        day, counts["paid"], counts["already_paid"], counts["no_payout"], counts["review"],
    )


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    main()
