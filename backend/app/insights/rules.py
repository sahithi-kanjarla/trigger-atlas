"""Compare four trigger rules on the Hyderabad sample policies, over 20 years of IMD rain.

The four rules (all pay at most once per policy per day):
- flat_80:          Rs 300 if the policy's own IMD cell has >= 80 mm.
- tiered:           80 / 120 / 150 mm -> Rs 300 / 600 / 1,000, on the own cell.
- tiered_neighbour: same tiers, but on the WETTEST of the own cell and its 8 adjacent
                    cells ("pay if your cell or any cell next to it crossed").
- local_1in5:       same tier shape, but each cell's first tier is its own
                    "1-in-5-year" rain level (see local_threshold), and the 120 / 150 mm
                    tiers are scaled by the same factor.
- tiered_neighbour_at_N (one row per level N): own cell triggers at 80 mm as usual,
                    but an adjacent cell only counts if it reaches the higher level N.
                    A middle way between "tiered" (never look at neighbours) and
                    "tiered_neighbour" (neighbours count from 80 mm). See neighbour_rain.

HOW "MISSED" AND "EXTRA" ARE DEFINED (we have no real loss data)
We don't know who actually suffered. So we need a yardstick for "this person really
had a heavy-rain day", and it must not simply be one of the rules being judged.
Our yardstick is the HOME-RAIN ESTIMATE: the rain at the policy's exact PIN-code
location, estimated by blending the 4 IMD cell centres around it, with closer centres
weighted more (bilinear interpolation, see home_rain). A cell's value is the rain of a
~25 km square; this estimate is a better guess for one spot inside it, especially near
a cell edge. Then, per policy and day:
    the yardstick says "should pay"  = home-rain estimate >= 80 mm
    missed payout = yardstick says pay,     the rule paid nothing
    extra payout  = yardstick says no pay,  the rule paid
Read these as DISAGREEMENT BETWEEN TWO MEASUREMENTS, not as real harm. The yardstick is
itself built from IMD cells, it smooths out very local storms, and nobody's actual
losses are in it. It also favours rules that use the 80 mm level, so the local rule is
judged on a scale it was not designed for. Treat the table as "how differently do
these rules behave", not "which rule is right".

Cost per year per 1,000 policies = total payouts / years / policies x 1,000
(every policy is treated as covering all 365 days of all 20 years).
"""
import math
from dataclasses import dataclass

import numpy as np
import pandas as pd
import xarray as xr
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.insights import imd_grid
from app.insights.backtest import daily_payouts
from app.models import Policy, Reading
from app.pipeline.locations import pincode_coords
from app.seed import FLAT_TIERS, TIERED_TIERS

BASE_LEVEL_MM = 80.0  # the yardstick level, and the first tier of the flat/tiered rules
RETURN_PERIOD_YEARS = 5
# Levels N for the tiered_neighbour_at_N rule. 115.6 mm is where IMD's "very heavy rain" starts.
NEIGHBOUR_LEVELS_MM = (90.0, 100.0, 110.0, 115.6, 130.0, 150.0)

RULES = {
    "flat_80": "Flat: Rs 300 if own cell >= 80 mm",
    "tiered": "Tiered: 80/120/150 mm -> Rs 300/600/1,000 on own cell",
    "tiered_neighbour": "Tiered + neighbour check: tiers on the wettest of own + 8 adjacent cells",
    "local_1in5": "Local: tiers rescaled so the first tier is the cell's 1-in-5-year rain level",
}


@dataclass
class PolicyRain:
    """Everything the rules need for one policy: three daily rain series, same dates."""
    policy_id: int
    pincode: str
    own: pd.Series           # the policy's own IMD cell (from Postgres)
    wettest_nearby: pd.Series  # max of own + 8 adjacent cells (from IMD files)
    home: pd.Series          # home-rain estimate at the PIN location (the yardstick)


def local_threshold(own: pd.Series, return_period: int = RETURN_PERIOD_YEARS) -> float:
    """The cell's "1-in-5-year" daily rain level.

    Take the wettest day of each year (20 numbers for 20 years). A level that is
    reached in 1 year out of 5 is reached in 20 / 5 = 4 of them, so the level is the
    4th-largest yearly maximum. The rule using it pays in ~4 of 20 years at every cell,
    whether the place is wet or dry. Note: computed from the same 20 years it is then
    tested on, which flatters it a little.
    """
    yearly_max = own.groupby(own.index.year).max().dropna()
    k = max(len(yearly_max) // return_period, 1)
    return float(yearly_max.nlargest(k).iloc[-1])


def scaled_tiers(tiers: list[dict], first_level: float) -> list[dict]:
    """Same tier shape, moved so the lowest tier starts at first_level."""
    factor = first_level / min(t["min_rain_mm"] for t in tiers)
    return [{"min_rain_mm": round(t["min_rain_mm"] * factor, 1), "payout_inr": t["payout_inr"]} for t in tiers]


def neighbour_rain(p: PolicyRain, level_mm: float) -> pd.Series:
    """The rain the tiered_neighbour_at_N rule pays on, for N = level_mm.

    Each day: the own cell's rain, OR the wettest nearby cell's rain if that reached
    N mm, whichever is bigger. So the own cell still triggers from 80 mm, but a
    neighbour only counts from N mm (and then its rain sets the tier, as in
    tiered_neighbour). wettest_nearby includes the own cell, which is harmless: if the
    own cell is the wettest, the answer is the own cell's rain either way.
    Missing own reading -> missing (never pay), as in the real engine.
    """
    counted_nearby = p.wettest_nearby.where(p.wettest_nearby >= level_mm)  # NaN below N
    # np.fmax = element-wise max that ignores NaN (Python's max() mishandles NaN).
    return np.fmax(p.own, counted_nearby).where(p.own.notna())


def rule_list(neighbour_levels: tuple[float, ...] = NEIGHBOUR_LEVELS_MM) -> list[tuple[str, str, float | None]]:
    """(rule name, description, neighbour level N or None) for every rule to compare."""
    rules = [(name, description, None) for name, description in RULES.items()]
    for level in neighbour_levels:
        rules.append((f"tiered_neighbour_at_{level:g}",
                      f"Tiered + neighbour check: own cell from 80 mm, adjacent cells only from {level:g} mm",
                      level))
    return rules


def rule_payouts(rule: str, p: PolicyRain, neighbour_level: float | None = None) -> pd.Series:
    """Daily payouts (Rs) for one policy under one rule.
    neighbour_level is N, used only by the tiered_neighbour_at_N rules."""
    if neighbour_level is not None:
        return daily_payouts(neighbour_rain(p, neighbour_level), TIERED_TIERS)
    if rule == "flat_80":
        return daily_payouts(p.own, FLAT_TIERS)
    if rule == "tiered":
        return daily_payouts(p.own, TIERED_TIERS)
    if rule == "tiered_neighbour":
        # The real engine never pays when the own reading is missing; keep that here too.
        return daily_payouts(p.wettest_nearby.where(p.own.notna()), TIERED_TIERS)
    if rule == "local_1in5":
        return daily_payouts(p.own, scaled_tiers(TIERED_TIERS, local_threshold(p.own)))
    raise ValueError(f"unknown rule {rule}")


def compare_rules(policies: list[PolicyRain],
                  neighbour_levels: tuple[float, ...] = NEIGHBOUR_LEVELS_MM) -> dict:
    """The comparison table: one row per rule (the 4 base rules, then one
    tiered_neighbour_at_N row per N in neighbour_levels). Counts are policy-days over all years."""
    n_years = policies[0].own.index.year.nunique()
    rows = []
    for rule, description, level in rule_list(neighbour_levels):
        totals = {"payout_days": 0, "missed_days": 0, "extra_days": 0,
                  "missed_inr": 0.0, "extra_inr": 0.0, "total_inr": 0.0}
        for p in policies:
            known = p.own.notna() & p.home.notna()  # days we can judge
            paid = rule_payouts(rule, p, level)[known]
            should = daily_payouts(p.home, TIERED_TIERS)[known]  # yardstick payout
            missed, extra = (should > 0) & (paid == 0), (paid > 0) & (should == 0)
            totals["payout_days"] += int((paid > 0).sum())
            totals["missed_days"] += int(missed.sum())
            totals["extra_days"] += int(extra.sum())
            totals["missed_inr"] += float(should[missed].sum())
            totals["extra_inr"] += float(paid[extra].sum())
            totals["total_inr"] += float(paid.sum())
        rows.append({
            "rule": rule,
            "description": description,
            "neighbour_level_mm": level,
            **{k: round(v, 2) if isinstance(v, float) else v for k, v in totals.items()},
            "cost_per_year_per_1000_policies_inr": round(totals["total_inr"] / n_years / len(policies) * 1000),
        })

    yardstick_days = 0
    for p in policies:
        known = p.own.notna() & p.home.notna()
        yardstick_days += int((p.home[known] >= BASE_LEVEL_MM).sum())

    return {
        "policies": len(policies),
        "first_year": int(policies[0].own.index.year.min()),
        "last_year": int(policies[0].own.index.year.max()),
        "years": int(n_years),
        "yardstick_payout_days": yardstick_days,
        "local_thresholds_mm": {p.pincode: round(local_threshold(p.own), 1) for p in policies},
        "rules": rows,
    }


# ---- Building PolicyRain from real data -------------------------------------------

def home_rain(box: xr.DataArray, lat: float, lon: float) -> pd.Series:
    """Bilinear interpolation: blend the 4 cell centres around (lat, lon).

    With fy, fx = how far (0..1) the point sits from the lower-left centre towards the
    next centre, the weights are (1-fy)(1-fx), (1-fy)fx, fy(1-fx), fy*fx: they add up
    to 1, and a centre gets more weight the closer the point is to it. If any of the 4
    is missing that day, the estimate is missing too.
    """
    y = (lat - imd_grid.LAT0) / imd_grid.STEP
    x = (lon - imd_grid.LON0) / imd_grid.STEP
    i, j = math.floor(y), math.floor(x)
    fy, fx = y - i, x - j

    def at(di: int, dj: int) -> np.ndarray:
        c_lat, c_lon = imd_grid.cell_centre(i + di, j + dj)
        return box.sel(lat=c_lat, lon=c_lon).values

    value = ((1 - fy) * (1 - fx) * at(0, 0) + (1 - fy) * fx * at(0, 1)
             + fy * (1 - fx) * at(1, 0) + fy * fx * at(1, 1))
    return pd.Series(value, index=box.time.to_index())


def wettest_nearby(box: xr.DataArray, lat: float, lon: float) -> pd.Series:
    """Max rain over the cell containing (lat, lon) and its 8 adjacent cells. NaN cells are ignored."""
    c_lat, c_lon = imd_grid.cell_centre(*imd_grid.cell_index(lat, lon))
    near = box.sel(lat=slice(c_lat - imd_grid.STEP, c_lat + imd_grid.STEP),
                   lon=slice(c_lon - imd_grid.STEP, c_lon + imd_grid.STEP))
    return near.max(dim=("lat", "lon"), skipna=True).to_series()


def policy_area_box(pincodes: list[str]) -> xr.DataArray:
    """One IMD box covering the cells of these PIN codes plus one ring of adjacent cells.
    Reading one box is much faster than one 3 x 3 box per policy."""
    coords = pincode_coords()
    cells = [imd_grid.cell_index(coords[p].lat, coords[p].lon) for p in pincodes]
    rows, cols = [c[0] for c in cells], [c[1] for c in cells]
    return imd_grid.read_box(min(rows) - 1, max(rows) + 1, min(cols) - 1, max(cols) + 1)


def own_cell_rain(session: Session, pincodes: list[str], dates: pd.DatetimeIndex) -> pd.DataFrame:
    """Validated IMD rain per PIN code from Postgres: one column per PIN, one row per date.
    Missing or flagged readings are NaN (they would go to review, never to payout)."""
    rows = session.execute(
        select(Reading.pincode, Reading.date, Reading.rain_mm).where(
            Reading.source == "imd",
            Reading.pincode.in_(pincodes),
            Reading.qc_status == "ok",
            Reading.date.between(dates[0].date(), dates[-1].date()),
        )
    ).all()
    frame = pd.DataFrame(rows, columns=["pincode", "date", "rain_mm"])
    frame["date"] = pd.to_datetime(frame["date"])
    wide = frame.pivot(index="date", columns="pincode", values="rain_mm")
    return wide.reindex(index=dates, columns=pincodes)  # missing days/PINs become NaN


def load_policy_rain(session: Session) -> list[PolicyRain]:
    """PolicyRain for every policy in the database."""
    policies = session.scalars(select(Policy).order_by(Policy.id)).all()
    if not policies:
        return []
    coords = pincode_coords()
    pins = sorted({p.pincode for p in policies if p.pincode in coords})
    box = policy_area_box(pins)
    dates = box.time.to_index()
    own = own_cell_rain(session, pins, dates)
    result = []
    for policy in policies:
        if policy.pincode not in coords:
            continue
        point = coords[policy.pincode]
        result.append(PolicyRain(
            policy_id=policy.id,
            pincode=policy.pincode,
            own=own[policy.pincode],
            wettest_nearby=wettest_nearby(box, point.lat, point.lon),
            home=home_rain(box, point.lat, point.lon),
        ))
    return result
