"""IMD vs ERA5 on heavy-rain days, at our PIN codes. A comparison only: IMD pays.

The two sources label days differently (see pipeline/imd.py):
- IMD day D   = rain from 08:30 IST on D-1 to 08:30 IST on D
- ERA5 day D  = rain from midnight to midnight IST on D
So IMD's day D overlaps mostly (15.5 of 24 hours) with ERA5's day D-1. We compare
IMD day D with ERA5 day D-1. That is still not the same 24 hours, so expect some
disagreement from timing alone, on top of real differences (rain gauges vs a
weather model that smooths rain over ~30 km and usually under-predicts the extremes).

A "heavy day" is a PIN-day with >= 80 mm (our first trigger tier) in that source.
If there is no ERA5 history in the database, compare() returns None and callers skip it.
"""
from datetime import timedelta

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Reading

HEAVY_MM = 80.0


def _rain(session: Session, source: str, start=None, end=None) -> pd.DataFrame:
    query = select(Reading.pincode, Reading.date, Reading.rain_mm).where(
        Reading.source == source, Reading.pincode.is_not(None), Reading.qc_status == "ok",
    )
    if start is not None:
        query = query.where(Reading.date.between(start, end))
    rows = session.execute(query).all()
    frame = pd.DataFrame(rows, columns=["pincode", "date", "rain_mm"])
    frame["date"] = pd.to_datetime(frame["date"])
    return frame


def compare(session: Session) -> dict | None:
    era5 = _rain(session, "era5")
    if era5.empty:
        return None
    # Shift ERA5 forward one day so its row lines up with the IMD day it mostly overlaps.
    era5["date"] = era5["date"] + timedelta(days=1)
    # Only the IMD days ERA5 covers (a few years), not all 20 years.
    imd = _rain(session, "imd", era5["date"].min().date(), era5["date"].max().date())
    both = imd.merge(era5, on=["pincode", "date"], suffixes=("_imd", "_era5")).dropna()
    if both.empty:
        return None

    imd_heavy = both[both["rain_mm_imd"] >= HEAVY_MM]
    era5_heavy = both[both["rain_mm_era5"] >= HEAVY_MM]
    return {
        "pin_days_compared": len(both),
        "first_date": both["date"].min().date(),
        "last_date": both["date"].max().date(),
        "heavy_mm": HEAVY_MM,
        "imd_heavy_pin_days": len(imd_heavy),
        "era5_also_heavy": int((imd_heavy["rain_mm_era5"] >= HEAVY_MM).sum()),
        "era5_heavy_pin_days": len(era5_heavy),
        "imd_also_heavy": int((era5_heavy["rain_mm_imd"] >= HEAVY_MM).sum()),
        # On IMD's heavy days, what did ERA5 say? Median, so one odd day can't dominate.
        "median_imd_mm_on_imd_heavy_days": _median(imd_heavy["rain_mm_imd"]),
        "median_era5_mm_on_imd_heavy_days": _median(imd_heavy["rain_mm_era5"]),
        "daily_correlation": round(float(both["rain_mm_imd"].corr(both["rain_mm_era5"])), 2),
    }


def _median(values: pd.Series) -> float | None:
    return None if values.empty else round(float(values.median()), 1)
