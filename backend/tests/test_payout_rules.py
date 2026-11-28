"""The pure payout rules: tiers, exact thresholds, and when we refuse to pay."""
from datetime import date
from decimal import Decimal

import pytest

from app.models import Policy, Reading
from app.payout_rules import NO_PAYOUT, PAY, REVIEW, decide, is_active, payout_amount
from conftest import TIERS


def ok_reading(rain_mm):
    # An unsaved Reading object is enough here: decide() only looks at its fields.
    return Reading(source="imd", rain_mm=rain_mm, qc_status="ok")


def test_below_lowest_threshold_pays_nothing():
    decision = decide(TIERS, ok_reading(79.9))
    assert decision.outcome == NO_PAYOUT
    assert decision.amount == 0


def test_dry_day_pays_nothing():
    assert decide(TIERS, ok_reading(0.0)).outcome == NO_PAYOUT


@pytest.mark.parametrize(
    "rain_mm, expected",
    [
        (95.0, 300),   # between 80 and 120 -> first tier
        (135.0, 600),  # between 120 and 150 -> second tier
        (190.0, 1000), # above 150 -> top tier
        (400.0, 1000), # far above the top tier -> still the top tier, no more
    ],
)
def test_each_tier_pays_its_amount(rain_mm, expected):
    decision = decide(TIERS, ok_reading(rain_mm))
    assert decision.outcome == PAY
    assert decision.amount == Decimal(expected)
    assert decision.rain_mm == rain_mm


@pytest.mark.parametrize("rain_mm, expected", [(80.0, 300), (120.0, 600), (150.0, 1000)])
def test_exactly_at_a_threshold_reaches_that_tier(rain_mm, expected):
    assert payout_amount(TIERS, rain_mm) == Decimal(expected)


def test_just_below_a_threshold_stays_in_the_lower_tier():
    assert payout_amount(TIERS, 119.99) == Decimal(300)
    assert payout_amount(TIERS, 149.99) == Decimal(600)


def test_tier_order_in_the_product_does_not_matter():
    shuffled = [TIERS[2], TIERS[0], TIERS[1]]
    assert payout_amount(shuffled, 130.0) == Decimal(600)


def test_missing_reading_goes_to_review():
    decision = decide(TIERS, None)
    assert decision.outcome == REVIEW
    assert decision.amount == 0
    assert "no IMD reading" in decision.reason


def test_ok_reading_without_a_value_still_goes_to_review():
    # Defence in depth: validate should have flagged it, but we check again.
    assert decide(TIERS, ok_reading(None)).outcome == REVIEW


def test_flagged_reading_goes_to_review_even_if_rain_is_high():
    reading = Reading(source="imd", rain_mm=1200.0, qc_status="flagged", qc_reason="rain 1200 mm above 1000 mm/day limit")
    decision = decide(TIERS, reading)
    assert decision.outcome == REVIEW
    assert decision.amount == 0
    assert "flagged" in decision.reason and "1200 mm" in decision.reason


def test_unvalidated_reading_goes_to_review():
    reading = Reading(source="imd", rain_mm=95.0, qc_status="unchecked")
    assert decide(TIERS, reading).outcome == REVIEW


def test_policy_is_active_on_its_first_and_last_day_only():
    policy = Policy(start_date=date(2026, 6, 1), end_date=date(2026, 9, 30))
    assert is_active(policy, date(2026, 6, 1))
    assert is_active(policy, date(2026, 9, 30))
    assert not is_active(policy, date(2026, 5, 31))
    assert not is_active(policy, date(2026, 10, 1))
