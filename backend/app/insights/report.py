"""Print the Hyderabad insights as plain-text tables.

Usage (inside the backend container):
    python -m app.insights.report

Same numbers as GET /backtest, /mismatch and /rules/compare, without starting the API.
"""
import pandas as pd
from sqlalchemy import select

from app.db import SessionLocal
from app.insights import era5_compare, imd_grid
from app.insights.backtest import backtest
from app.insights.mismatch import area_mismatch
from app.insights.rules import compare_rules, load_policy_rain, policy_area_box
from app.models import Policy
from app.pipeline.locations import pincode_coords
from app.seed import TIERED_TIERS


def main() -> None:
    with SessionLocal() as session:
        policies = load_policy_rain(session)
        era5 = era5_compare.compare(session)
        pins = sorted(set(session.scalars(select(Policy.pincode))) & pincode_coords().keys())
    rules = compare_rules(policies)

    print(f"\n=== Rule comparison: {rules['policies']} Hyderabad policies, "
          f"{rules['first_year']}-{rules['last_year']} ({rules['years']} years) ===")
    print(f"Yardstick (home-rain estimate >= 80 mm): {rules['yardstick_payout_days']} policy-days")
    table = pd.DataFrame(rules["rules"]).set_index("rule")[
        ["neighbour_level_mm", "payout_days", "missed_days", "extra_days", "cost_per_year_per_1000_policies_inr"]
    ].rename(columns={"neighbour_level_mm": "neighbour N (mm)",
                      "cost_per_year_per_1000_policies_inr": "cost/yr per 1,000 (Rs)"})
    table["neighbour N (mm)"] = table["neighbour N (mm)"].map(lambda n: "-" if pd.isna(n) else f"{n:g}")
    print(table.to_string())

    print("\n=== Backtest per PIN (tiered product, own IMD cell) ===")
    rows = []
    for p in policies:
        b = backtest(p.own, TIERED_TIERS)
        rows.append({
            "pincode": p.pincode,
            **{f"years >= {t['min_rain_mm']} mm": t["years_paid"] for t in b["tiers"]},
            "fair premium (Rs/yr)": b["fair_premium_inr"],
            "1-in-5 level (mm)": rules["local_thresholds_mm"][p.pincode],
        })
    print(pd.DataFrame(rows).set_index("pincode").to_string())

    box = policy_area_box(pins)
    coords = pincode_coords()
    cells = sorted({imd_grid.cell_centre(*imd_grid.cell_index(coords[p].lat, coords[p].lon)) for p in pins})
    print(f"\n=== Neighbour mismatch, Hyderabad area: {len(pins)} PINs in {len(cells)} IMD cells ===")
    for threshold in (64.5, 80, 120):
        m = area_mismatch(box, cells, threshold)
        print(f">= {threshold:>5} mm: fired in only one of two adjacent cells on {m['mismatch_pct']}% "
              f"of trigger days ({m['only_one_fired_days']} vs {m['both_fired_days']} both, "
              f"{m['pairs_compared']} pairs)")

    print("\n=== IMD vs ERA5 on heavy days (>= 80 mm) at our PINs ===")
    if era5 is None:
        print("No ERA5 history in the database: skipped.")
    else:
        print(f"{era5['pin_days_compared']} PIN-days, {era5['first_date']} to {era5['last_date']}")
        print(f"IMD heavy PIN-days: {era5['imd_heavy_pin_days']}, ERA5 also heavy on {era5['era5_also_heavy']}")
        print(f"ERA5 heavy PIN-days: {era5['era5_heavy_pin_days']}, IMD also heavy on {era5['imd_also_heavy']}")
        print(f"On IMD heavy days, median rain: IMD {era5['median_imd_mm_on_imd_heavy_days']} mm, "
              f"ERA5 {era5['median_era5_mm_on_imd_heavy_days']} mm; daily correlation {era5['daily_correlation']}")


if __name__ == "__main__":
    main()
