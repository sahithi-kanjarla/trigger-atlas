"""Neighbour mismatch: how often does a trigger fire in one IMD cell but not next door?

An IMD cell is 0.25 degrees (~25-28 km), so it is the finest "place" a payout can see.
Two cells that touch (sideways or diagonally) are "adjacent". For one pair of adjacent
cells A and B and a trigger level (e.g. 80 mm), each day falls in one of four groups:
    both fired | only A fired | only B fired | neither fired
We ignore "neither" days (nothing happened) and define

    mismatch % = (only A + only B) / (both + only A + only B) x 100

i.e. "of the days when the trigger fired in at least one of the two cells, on how many
did it fire in only one?". 0 % = neighbours always agree; 100 % = they never fire
together. This is the basis-risk worry in numbers: the cell line is invisible on the
ground, and someone just across it can get a different answer on the same day.

For an area we add up the four counts over all its pairs, then take the same ratio,
so pairs with more trigger days count for more.
Days where either cell has no data are skipped. Cells with no data at all (sea) are left out.
"""
import pandas as pd
import xarray as xr

from app.insights.imd_grid import cell_centre, cell_index


def pair_counts(a: pd.Series, b: pd.Series, threshold_mm: float) -> dict:
    """The four day-counts for one pair of cells (both / only A / only B / neither)."""
    both_known = a.notna() & b.notna()
    fired_a = (a >= threshold_mm) & both_known
    fired_b = (b >= threshold_mm) & both_known
    return {
        "both": int((fired_a & fired_b).sum()),
        "only_a": int((fired_a & ~fired_b).sum()),
        "only_b": int((~fired_a & fired_b).sum()),
    }


def mismatch_pct(both: int, only_a: int, only_b: int) -> float | None:
    """None if the trigger never fired in either cell (nothing to compare)."""
    fired_days = both + only_a + only_b
    return None if fired_days == 0 else round(100 * (only_a + only_b) / fired_days, 1)


def area_mismatch(box: xr.DataArray, home_cells: list[tuple[float, float]], threshold_mm: float) -> dict:
    """Compare each home cell with each of its adjacent cells inside `box`.

    home_cells: cell centres (lat, lon) we care about, e.g. the cells our policies sit in.
    Each pair is counted once, even if both of its cells are home cells.
    """
    seen, pairs = set(), []
    totals = {"both": 0, "only_a": 0, "only_b": 0}
    box_lats, box_lons = set(box.lat.values.tolist()), set(box.lon.values.tolist())

    for home in home_cells:
        hi, hj = cell_index(*home)
        a = box.sel(lat=home[0], lon=home[1]).to_series()
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                n_lat, n_lon = cell_centre(hi + di, hj + dj)
                key = frozenset([home, (n_lat, n_lon)])
                if (di, dj) == (0, 0) or key in seen or n_lat not in box_lats or n_lon not in box_lons:
                    continue
                seen.add(key)
                b = box.sel(lat=n_lat, lon=n_lon).to_series()
                if b.isna().all() or a.isna().all():
                    continue  # sea / outside India
                counts = pair_counts(a, b, threshold_mm)
                for k in totals:
                    totals[k] += counts[k]
                pairs.append({
                    "cell": {"lat": home[0], "lon": home[1]},
                    "neighbour": {"lat": n_lat, "lon": n_lon},
                    "both_fired_days": counts["both"],
                    "only_cell_days": counts["only_a"],
                    "only_neighbour_days": counts["only_b"],
                    "mismatch_pct": mismatch_pct(**counts),
                })

    return {
        "threshold_mm": threshold_mm,
        "pairs_compared": len(pairs),
        "both_fired_days": totals["both"],
        "only_one_fired_days": totals["only_a"] + totals["only_b"],
        "mismatch_pct": mismatch_pct(**totals),
        "pairs": pairs,
    }
