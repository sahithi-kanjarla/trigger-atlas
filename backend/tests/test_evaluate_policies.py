"""The engine against a real (test) database: recording, review queue, idempotency, replay."""
from datetime import date
from decimal import Decimal

from sqlalchemy import func, select, text

from app.models import Payout, ReviewItem
from app.pipeline.evaluate_policies import evaluate, record_day
from conftest import DAY


def run_day(session, day=DAY):
    """What the DAG task does: evaluate, record, commit."""
    counts = record_day(session, day)
    session.commit()
    return counts


def payouts(session):
    return session.scalars(select(Payout).order_by(Payout.policy_id)).all()


def reviews(session):
    return session.scalars(select(ReviewItem).order_by(ReviewItem.policy_id)).all()


def snapshot(session):
    """Every column of every payout and review row, to compare two states exactly."""
    return (
        session.execute(text("SELECT * FROM payouts ORDER BY id")).all(),
        session.execute(text("SELECT * FROM review_queue ORDER BY id")).all(),
    )


def test_tiered_payout_is_recorded(session, make_policy, add_reading):
    policy = make_policy()
    add_reading("500081", 135.0)

    counts = run_day(session)

    [payout] = payouts(session)
    assert (payout.policy_id, payout.date, payout.rain_mm, payout.amount) == (policy.id, DAY, 135.0, Decimal("600.00"))
    assert counts["paid"] == 1
    assert reviews(session) == []


def test_below_threshold_records_nothing(session, make_policy, add_reading):
    make_policy()
    add_reading("500081", 42.0)
    counts = run_day(session)
    assert payouts(session) == [] and reviews(session) == []
    assert counts["no_payout"] == 1


def test_missing_reading_goes_to_review_not_payout(session, make_policy, add_reading):
    policy = make_policy(pincode="500081")
    add_reading("500032", 200.0)  # rain at a DIFFERENT PIN must not count for Ravi

    run_day(session)

    assert payouts(session) == []
    [item] = reviews(session)
    assert item.policy_id == policy.id and item.date == DAY
    assert "no IMD reading" in item.reason


def test_flagged_reading_goes_to_review_not_payout(session, make_policy, add_reading):
    make_policy()
    add_reading("500081", 1200.0, qc_status="flagged", qc_reason="rain 1200 mm above 1000 mm/day limit")

    run_day(session)

    assert payouts(session) == []
    [item] = reviews(session)
    assert "flagged" in item.reason


def test_only_imd_readings_can_pay(session, make_policy, add_reading):
    make_policy()
    add_reading("500081", 150.0, source="open_meteo")  # a comparison source, not official
    run_day(session)
    assert payouts(session) == []
    assert len(reviews(session)) == 1


def test_inactive_policies_are_ignored(session, make_policy, add_reading):
    make_policy(start=date(2026, 6, 1), end=date(2026, 9, 30), holder_name="Expired")   # ended before DAY
    make_policy(start=date(2026, 11, 1), end=date(2027, 5, 31), holder_name="Not yet")  # starts after DAY
    add_reading("500081", 200.0)

    counts = run_day(session)

    assert payouts(session) == [] and reviews(session) == []
    assert sum(counts.values()) == 0


def test_rerunning_the_same_day_changes_nothing(session, make_policy, add_reading):
    make_policy(pincode="500081", holder_name="Pays")
    make_policy(pincode="500032", holder_name="Review")  # no reading -> review
    make_policy(pincode="500002", holder_name="Dry")
    add_reading("500081", 160.0)
    add_reading("500002", 3.0)

    first = run_day(session)
    before = snapshot(session)
    second = run_day(session)
    third = run_day(session)

    # Same rows, same ids, same created_at: nothing was inserted, updated or deleted.
    assert snapshot(session) == before
    assert len(before[0]) == 1 and len(before[1]) == 1
    assert first["paid"] == 1
    assert second["paid"] == third["paid"] == 0
    assert second["already_paid"] == 1


def test_late_data_clears_the_review_item_and_pays(session, make_policy, add_reading):
    make_policy()
    run_day(session)  # IMD not in yet -> review
    assert len(reviews(session)) == 1

    add_reading("500081", 95.0)
    run_day(session)  # re-run after the data arrived

    assert reviews(session) == []
    assert payouts(session)[0].amount == Decimal("300.00")


def test_revised_data_never_changes_a_recorded_payout(session, make_policy, add_reading):
    make_policy()
    reading = add_reading("500081", 95.0)
    run_day(session)

    reading.rain_mm = 130.0  # IMD revises its provisional number
    session.commit()
    run_day(session)

    [payout] = payouts(session)
    assert payout.amount == Decimal("300.00")  # unchanged, and still only one row
    [item] = reviews(session)
    assert "already recorded" in item.reason and "600" in item.reason


def test_replay_writes_nothing(session, make_policy, add_reading):
    make_policy(pincode="500081")                                                   # would pay
    make_policy(pincode="500032")                                                   # no data -> review
    make_policy(pincode="500002", start=date(2026, 11, 1), holder_name="Not yet")  # inactive on DAY
    add_reading("500081", 190.0)
    add_reading("500002", 130.0)

    results = evaluate(session, DAY, only_active=False)
    session.commit()  # even if something committed, there must be nothing to save

    assert session.scalar(select(func.count()).select_from(Payout)) == 0
    assert session.scalar(select(func.count()).select_from(ReviewItem)) == 0
    # Replay still shows every policy, including the one that wasn't in force.
    assert [(r.decision.outcome, r.active) for r in results] == [
        ("pay", True), ("review", True), ("pay", False)
    ]
