"""The payout rules, as pure functions: no database, no network, easy to test.

Given a product's tiers and one IMD reading, decide one of three outcomes:
- "pay":       the reading is trusted and rain reached at least one tier.
- "no_payout": the reading is trusted and rain stayed below the lowest tier.
- "review":    we can't trust the data (missing, flagged, or not validated yet),
               so a human must look. We NEVER pay on untrusted data.

Thresholds are inclusive: exactly 80.0 mm reaches the 80 mm tier ("80 mm or more").
"""
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from app.models import Policy, Reading

PAY, NO_PAYOUT, REVIEW = "pay", "no_payout", "review"


@dataclass(frozen=True)
class Decision:
    outcome: str  # PAY, NO_PAYOUT or REVIEW
    amount: Decimal  # 0 unless outcome is PAY
    rain_mm: float | None
    reason: str | None = None  # why it needs review; None otherwise


def payout_amount(tiers: list[dict], rain_mm: float) -> Decimal:
    """Amount of the HIGHEST tier whose threshold rain reached, or 0 if none.

    tiers example: [{"min_rain_mm": 80, "payout_inr": 300}, {"min_rain_mm": 120, "payout_inr": 600}]
    """
    reached = [t for t in tiers if rain_mm >= t["min_rain_mm"]]
    if not reached:
        return Decimal(0)
    highest = max(reached, key=lambda t: t["min_rain_mm"])
    # Decimal(str(...)) keeps money exact (Decimal(0.1) would carry float rounding).
    return Decimal(str(highest["payout_inr"]))


def is_active(policy: Policy, day: date) -> bool:
    """A policy covers every day from start_date to end_date, both included."""
    return policy.start_date <= day <= policy.end_date


def decide(tiers: list[dict], reading: Reading | None) -> Decision:
    """Pay, no payout, or review, for one policy on one day."""
    if reading is None:
        return Decision(REVIEW, Decimal(0), None, "no IMD reading for this PIN code and day")
    if reading.qc_status == "flagged":
        return Decision(REVIEW, Decimal(0), reading.rain_mm, f"IMD reading flagged: {reading.qc_reason}")
    if reading.qc_status != "ok":
        return Decision(REVIEW, Decimal(0), reading.rain_mm, "IMD reading not validated yet")
    if reading.rain_mm is None:
        # Validate should already have flagged this; checked again because paying on
        # a missing value would be the worst possible mistake.
        return Decision(REVIEW, Decimal(0), None, "IMD reading has no rain value")

    amount = payout_amount(tiers, reading.rain_mm)
    if amount > 0:
        return Decision(PAY, amount, reading.rain_mm)
    return Decision(NO_PAYOUT, Decimal(0), reading.rain_mm)
