"""Backtest: if this policy had existed for the last 20 years, what would it have paid?

The maths, in plain words:
1. For every day, the payout is the amount of the highest tier the day's rain reached
   (the same rule as payout_rules.payout_amount; at most one payout per day).
   A day with missing rain pays nothing (the real engine sends it to review).
2. "Years paid" for a tier = in how many of the 20 years at least ONE day reached that
   tier's rain level. Example: 7 of 20 years means "about 1 year in 3".
3. Rough fair premium = total payouts over 20 years / 20 = the average payout per year.
   An insurer charging exactly this would break even on average, before costs,
   profit and the risk of a worse future. Real premiums are higher.

Money here is float rupees: these are statistics, not recorded payouts.
"""
import pandas as pd


def daily_payouts(rain: pd.Series, tiers: list[dict]) -> pd.Series:
    """Payout (Rs) for each day of `rain` under `tiers`.

    Tiers are applied from lowest to highest, so a higher tier overwrites a lower one:
    150 mm reaches 80, 120 and 150, and ends up with the 150 mm amount.
    NaN >= 80 is False in pandas, so missing days stay at 0.
    """
    amount = pd.Series(0.0, index=rain.index)
    for tier in sorted(tiers, key=lambda t: t["min_rain_mm"]):
        amount[rain >= tier["min_rain_mm"]] = float(tier["payout_inr"])
    return amount


def backtest(rain: pd.Series, tiers: list[dict], threshold_mm: float | None = None) -> dict:
    """Summary of 20 years of daily rain (a Series indexed by date) under `tiers`.

    threshold_mm (optional): also count years and days with rain >= this level,
    for "how often would an X mm trigger have paid?".
    """
    years = rain.index.year
    n_years = years.nunique()
    yearly_max = rain.groupby(years).max()  # wettest day of each year
    payouts = daily_payouts(rain, tiers)
    yearly_payout = payouts.groupby(years).sum()

    def reached(level: float) -> tuple[int, int]:
        # (years with at least one day >= level, total days >= level)
        return int((yearly_max >= level).sum()), int((rain >= level).sum())

    tier_rows = []
    for tier in sorted(tiers, key=lambda t: t["min_rain_mm"]):
        years_paid, days = reached(tier["min_rain_mm"])
        tier_rows.append({
            "min_rain_mm": tier["min_rain_mm"],
            "payout_inr": tier["payout_inr"],
            "years_paid": years_paid,
            "days_reached": days,  # days at or above this level (includes higher tiers)
        })

    wettest = rain.idxmax() if rain.notna().any() else None
    result = {
        "first_year": int(years.min()),
        "last_year": int(years.max()),
        "years": int(n_years),
        "missing_days": int(rain.isna().sum()),
        "tiers": tier_rows,
        "years_with_any_payout": int((yearly_payout > 0).sum()),
        "fair_premium_inr": round(float(payouts.sum()) / n_years, 2),
        "wettest_day": None if wettest is None else {
            "date": wettest.date(), "rain_mm": round(float(rain[wettest]), 1),
        },
        "per_year": [
            {"year": int(y), "max_rain_mm": None if pd.isna(m) else round(float(m), 1),
             "payout_inr": float(yearly_payout[y])}
            for y, m in yearly_max.items()
        ],
    }
    if threshold_mm is not None:
        years_paid, days = reached(threshold_mm)
        result["threshold"] = {"min_rain_mm": threshold_mm, "years_paid": years_paid, "days_reached": days}
    return result
