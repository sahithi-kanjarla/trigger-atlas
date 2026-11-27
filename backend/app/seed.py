"""Insert 2 sample products and 15 sample Hyderabad policies.

Run with: python -m app.seed
Safe to run repeatedly: if any product already exists, it does nothing.

All names are fictional. PIN codes are real Hyderabad PIN codes (area names in the
comments are approximate). The 80 / 120 / 150 mm thresholds come from the project brief.
For reference, IMD's own daily categories are: heavy 64.5-115.5 mm,
very heavy 115.6-204.4 mm, extremely heavy >= 204.5 mm.
Premiums are placeholders for now; the Insights phase will check them against
20 years of real payouts.
"""
from datetime import date
from decimal import Decimal

from sqlalchemy import func, select

from app.db import SessionLocal
from app.models import Policy, Product

FLAT_TIERS = [
    {"min_rain_mm": 80, "payout_inr": 300},
]

TIERED_TIERS = [
    {"min_rain_mm": 80, "payout_inr": 300},
    {"min_rain_mm": 120, "payout_inr": 600},
    {"min_rain_mm": 150, "payout_inr": 1000},
]

# One-year cover from the start of the 2026 south-west monsoon.
YEAR_START, YEAR_END = date(2026, 6, 1), date(2027, 5, 31)
# Monsoon-only cover, already expired by today. Useful later to check
# that the engine ignores inactive policies.
MONSOON_START, MONSOON_END = date(2026, 6, 1), date(2026, 9, 30)

# (holder_name, role, pincode, product, start, end, premium_inr)
SAMPLE_POLICIES = [
    ("Ravi Kumar",        "delivery rider",       "500081", "tiered", YEAR_START, YEAR_END, 699),  # Madhapur
    ("Lakshmi Devi",      "street vendor",        "500002", "tiered", YEAR_START, YEAR_END, 699),  # Charminar
    ("Mohammed Irfan",    "auto driver",          "500036", "tiered", YEAR_START, YEAR_END, 699),  # Malakpet
    ("Sravani Reddy",     "delivery rider",       "500032", "tiered", YEAR_START, YEAR_END, 699),  # Gachibowli
    ("Venkatesh Goud",    "construction worker",  "500049", "tiered", YEAR_START, YEAR_END, 699),  # Miyapur
    ("Ayesha Begum",      "home tutor",           "500008", "tiered", YEAR_START, YEAR_END, 699),  # Tolichowki
    ("Srinivas Rao",      "auto driver",          "500072", "tiered", YEAR_START, YEAR_END, 699),  # Kukatpally
    ("Kavitha Naidu",     "street vendor",        "500060", "tiered", YEAR_START, YEAR_END, 699),  # Dilsukhnagar
    ("Arjun Varma",       "delivery rider",       "500038", "tiered", YEAR_START, YEAR_END, 699),  # Ameerpet
    ("Pooja Sharma",      "cab driver",           "500033", "tiered", MONSOON_START, MONSOON_END, 499),  # Jubilee Hills
    ("Ramesh Yadav",      "construction worker",  "500003", "flat",   YEAR_START, YEAR_END, 449),  # Secunderabad
    ("Fatima Khan",       "street vendor",        "500001", "flat",   YEAR_START, YEAR_END, 449),  # Abids
    ("Naveen Chary",      "delivery rider",       "500016", "flat",   YEAR_START, YEAR_END, 449),  # Begumpet
    ("Swathi Patel",      "domestic worker",      "500027", "flat",   MONSOON_START, MONSOON_END, 299),  # Kachiguda
    ("Prakash Mudiraj",   "auto driver",          "500004", "flat",   MONSOON_START, MONSOON_END, 299),  # Khairatabad
]


def seed() -> None:
    with SessionLocal() as session:
        product_count = session.scalar(select(func.count()).select_from(Product))
        if product_count > 0:
            print("Seed data already present, skipping.")
            return

        products = {
            "flat": Product(name="Heavy Rain Cover - Flat", peril="excess_rainfall", tiers=FLAT_TIERS),
            "tiered": Product(name="Heavy Rain Cover - Tiered", peril="excess_rainfall", tiers=TIERED_TIERS),
        }
        session.add_all(products.values())
        session.flush()  # sends the INSERTs so the products get their ids, but doesn't commit yet

        for name, role, pincode, product_key, start, end, premium in SAMPLE_POLICIES:
            session.add(
                Policy(
                    holder_name=name,
                    role=role,
                    pincode=pincode,
                    product_id=products[product_key].id,
                    start_date=start,
                    end_date=end,
                    premium=Decimal(premium),
                )
            )

        # One commit for everything: either all 17 rows are saved, or none are.
        session.commit()
        print(f"Seeded {len(products)} products and {len(SAMPLE_POLICIES)} policies.")


if __name__ == "__main__":
    seed()
