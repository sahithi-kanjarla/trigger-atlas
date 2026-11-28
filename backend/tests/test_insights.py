"""Tests for the insights maths (backtest, mismatch, rules, ERA5 check) and endpoints.

Most tests use small hand-made series, so the expected answer can be worked out by hand.
The file-reader and endpoint tests use a FAKE IMD cache: two yearly .grd files
(2007, and leap year 2008) written in the real format, mostly zeros, with a few
known values. Real IMD files are never needed.
"""
from datetime import timedelta
from decimal import Decimal

import numpy as np
import pandas as pd
import pytest
import xarray as xr

from app.insights import era5_compare, imd_grid
from app.insights.backtest import backtest, daily_payouts
from app.insights.mismatch import area_mismatch, mismatch_pct, pair_counts
from app.insights.rules import (
    PolicyRain,
    compare_rules,
    home_rain,
    local_threshold,
    neighbour_rain,
    rule_payouts,
    scaled_tiers,
)
from app.payout_rules import payout_amount
from conftest import DAY, TIERS

# ---- backtest --------------------------------------------------------------------


def test_daily_payouts_agrees_with_the_payout_engine():
    values = [0, 79.9, 80, 119.9, 120, 149.9, 150, 400]
    got = daily_payouts(pd.Series(values), TIERS)
    assert list(got) == [float(payout_amount(TIERS, v)) for v in values]


def test_daily_payouts_never_pays_on_missing_rain():
    assert daily_payouts(pd.Series([np.nan, 200.0]), TIERS).tolist() == [0.0, 1000.0]


def test_backtest_counts_years_and_fair_premium():
    days = pd.date_range("2010-01-01", "2012-12-31", freq="D")
    rain = pd.Series(0.0, index=days)
    rain["2010-07-01"] = 85    # 2010: one Rs 300 day
    rain["2011-07-01"] = 130   # 2011: one Rs 600 day ...
    rain["2011-08-01"] = 90    # ... and one Rs 300 day; 2012: nothing
    result = backtest(rain, TIERS, threshold_mm=100)

    assert result["years"] == 3
    assert [t["years_paid"] for t in result["tiers"]] == [2, 1, 0]
    assert [t["days_reached"] for t in result["tiers"]] == [3, 1, 0]
    assert result["years_with_any_payout"] == 2
    assert result["fair_premium_inr"] == pytest.approx((300 + 600 + 300) / 3)
    assert result["threshold"] == {"min_rain_mm": 100, "years_paid": 1, "days_reached": 1}
    assert result["wettest_day"]["rain_mm"] == 130


# ---- neighbour mismatch ------------------------------------------------------------


def test_pair_counts_and_mismatch_pct():
    a = pd.Series([90, 90, 0, 0, np.nan])
    b = pd.Series([90, 0, 90, 0, 90])  # last day skipped: a is missing
    counts = pair_counts(a, b, 80)
    assert counts == {"both": 1, "only_a": 1, "only_b": 1}
    assert mismatch_pct(**counts) == pytest.approx(66.7)


def test_mismatch_pct_is_none_when_trigger_never_fired():
    assert mismatch_pct(both=0, only_a=0, only_b=0) is None


def _box(values: np.ndarray, lat0=17.25, lon0=78.25) -> xr.DataArray:
    """A (time, lat, lon) box on real IMD cell centres."""
    n_t, n_lat, n_lon = values.shape
    return xr.DataArray(
        values.astype(float),
        coords={"time": pd.date_range("2010-01-01", periods=n_t, freq="D"),
                "lat": [lat0 + 0.25 * k for k in range(n_lat)],
                "lon": [lon0 + 0.25 * k for k in range(n_lon)]},
        dims=("time", "lat", "lon"),
    )


def test_area_mismatch_counts_each_pair_once_and_skips_sea_cells():
    values = np.zeros((4, 3, 3))
    values[0, 1, 1] = 100        # day 0: only the centre cell fires
    values[:, :, 0] = np.nan     # west column is sea
    box = _box(values)
    centre, east = (17.5, 78.5), (17.5, 78.75)
    result = area_mismatch(box, [centre, east], 80)

    # Centre: 8 neighbours minus 3 sea = 5 pairs. East (edge of box): 5 neighbours in
    # the box, minus the centre pair already counted = 4. Total 9.
    assert result["pairs_compared"] == 9
    # Day 0 differs from each of the centre's 5 neighbours; east's other pairs never fire.
    assert result["only_one_fired_days"] == 5
    assert result["both_fired_days"] == 0
    assert result["mismatch_pct"] == 100.0


# ---- rules -------------------------------------------------------------------------


def test_local_threshold_is_the_4th_largest_of_20_yearly_maxima():
    days = pd.date_range("2006-01-01", "2025-12-31", freq="D")
    rain = pd.Series(0.0, index=days)
    for k, year in enumerate(range(2006, 2026), start=1):
        rain[f"{year}-08-01"] = float(k)  # yearly maxima 1, 2, ..., 20
    assert local_threshold(rain) == 17.0  # reached in 17, 18, 19, 20 = 4 of 20 years


def test_scaled_tiers_keep_the_shape():
    assert scaled_tiers(TIERS, 100) == [
        {"min_rain_mm": 100.0, "payout_inr": 300},
        {"min_rain_mm": 150.0, "payout_inr": 600},
        {"min_rain_mm": 187.5, "payout_inr": 1000},
    ]


def test_home_rain_is_bilinear_interpolation():
    values = np.zeros((1, 2, 2))
    values[0] = [[10, 20], [30, 40]]  # rows = lat 17.25, 17.5; cols = lon 78.25, 78.5
    box = _box(values)
    assert home_rain(box, 17.25, 78.25).iloc[0] == pytest.approx(10)       # on a centre
    assert home_rain(box, 17.375, 78.375).iloc[0] == pytest.approx(25)     # middle: mean of 4
    assert home_rain(box, 17.25, 78.3125).iloc[0] == pytest.approx(12.5)   # 1/4 of the way east


def test_compare_rules_missed_and_extra():
    days = pd.date_range("2010-01-01", periods=4, freq="D")

    def s(*v):
        return pd.Series(v, index=days, dtype=float)

    # day 1: all agree (pay) | day 2: own cell says pay, home estimate doesn't -> extra
    # day 3: home estimate says pay, own cell doesn't -> missed
    # day 4: only a neighbour cell is wet -> only the neighbour rule pays (extra)
    policy = PolicyRain(1, "500081", own=s(85, 85, 70, 50), wettest_nearby=s(85, 85, 70, 100),
                        home=s(85, 70, 85, 50))
    result = compare_rules([policy])
    rows = {r["rule"]: r for r in result["rules"]}

    assert result["yardstick_payout_days"] == 2
    assert (rows["flat_80"]["missed_days"], rows["flat_80"]["extra_days"]) == (1, 1)
    assert (rows["tiered_neighbour"]["missed_days"], rows["tiered_neighbour"]["extra_days"]) == (1, 2)
    # Tiered pays Rs 300 on days 1-2, over 1 year and 1 policy -> Rs 600,000 per 1,000 policies.
    assert rows["tiered"]["cost_per_year_per_1000_policies_inr"] == 600_000
    assert rows["tiered"]["missed_inr"] == 300  # the yardstick would have paid Rs 300 on day 3
    # One year of data -> the "1-in-5" level is that year's maximum (85 mm): pays days 1-2.
    assert rows["local_1in5"]["payout_days"] == 2


def test_neighbour_only_counts_from_level_n():
    days = pd.date_range("2010-01-01", periods=5, freq="D")

    def s(*v):
        return pd.Series(v, index=days, dtype=float)

    # day 1: own 85, neighbour 95  -> own triggers (Rs 300); neighbour below N=100 ignored
    # day 2: own 50, neighbour 95  -> nothing: neighbour below N
    # day 3: own 50, neighbour 125 -> neighbour counts and sets the tier (Rs 600)
    # day 4: own 130 (wettest)     -> own cell's tier (Rs 600)
    # day 5: own missing           -> never pay, even with a wet neighbour
    policy = PolicyRain(1, "500081", own=s(85, 50, 50, 130, np.nan),
                        wettest_nearby=s(95, 95, 125, 130, 200), home=s(0, 0, 0, 0, 0))
    assert neighbour_rain(policy, 100).tolist()[:4] == [85, 50, 125, 130]
    assert rule_payouts("tiered_neighbour_at_100", policy, 100).tolist() == [300, 0, 600, 600, 0]
    # The two ends: N = 80 is the plain neighbour rule, a huge N is plain "tiered".
    assert rule_payouts("x", policy, 80).equals(rule_payouts("tiered_neighbour", policy))
    assert rule_payouts("x", policy, 10_000).equals(rule_payouts("tiered", policy))


def test_compare_rules_adds_one_row_per_neighbour_level():
    days = pd.date_range("2010-01-01", periods=2, freq="D")
    policy = PolicyRain(1, "500081", own=pd.Series([50.0, 50.0], index=days),
                        wettest_nearby=pd.Series([105.0, 95.0], index=days),
                        home=pd.Series([50.0, 50.0], index=days))
    rows = {r["rule"]: r for r in compare_rules([policy], neighbour_levels=(90, 100, 115.6))["rules"]}
    assert rows["tiered_neighbour_at_115.6"]["neighbour_level_mm"] == 115.6
    assert [rows[f"tiered_neighbour_at_{n}"]["extra_days"] for n in ("90", "100", "115.6")] == [2, 1, 0]
    assert rows["tiered"]["neighbour_level_mm"] is None


# ---- ERA5 comparison (database) ----------------------------------------------------


def test_era5_compare_is_skipped_without_era5_data(session, add_reading):
    add_reading("500081", 100.0)
    assert era5_compare.compare(session) is None


def test_era5_compare_lines_up_imd_day_with_previous_era5_day(session, add_reading):
    add_reading("500081", 100.0)                                         # IMD day D
    add_reading("500081", 90.0, source="era5", day=DAY - timedelta(days=1))  # ERA5 day D-1
    add_reading("500081", 5.0, source="era5", day=DAY)                   # ERA5 day D: not compared
    result = era5_compare.compare(session)
    assert result["pin_days_compared"] == 1
    assert (result["imd_heavy_pin_days"], result["era5_also_heavy"]) == (1, 1)


# ---- IMD file reader and endpoints (fake IMD cache) --------------------------------

HYD_I, HYD_J = imd_grid.cell_index(17.5, 78.5)
SEA_I, SEA_J = imd_grid.cell_index(15.0, 70.0)  # Arabian Sea


@pytest.fixture(scope="session")
def fake_cache_dir(tmp_path_factory):
    root = tmp_path_factory.mktemp("imd-cache")
    folder = root / "archive" / "rain"
    folder.mkdir(parents=True)
    for year, days in ((2007, 365), (2008, 366)):
        # mode "w+" creates a zero-filled file of the right size (25 MB, mostly empty on disk).
        grid = np.memmap(folder / f"{year}.grd", dtype="<f4", mode="w+",
                         shape=(days, imd_grid.NLAT, imd_grid.NLON))
        grid[:, SEA_I, SEA_J] = imd_grid.NO_DATA
        grid.flush()
    grid = np.memmap(folder / "2008.grd", dtype="<f4", mode="r+", shape=(366, imd_grid.NLAT, imd_grid.NLON))
    grid[200, HYD_I, HYD_J] = 130.0      # 2008-07-19: Rs 600 day in the Hyderabad cell
    grid[201, HYD_I, HYD_J] = 5000.0     # implausible -> must be ignored
    grid[200, HYD_I, HYD_J + 1] = 10.0   # the cell to the east stays dry that day
    grid.flush()
    return root


@pytest.fixture
def fake_cache(fake_cache_dir, monkeypatch):
    monkeypatch.setenv("IMDLIB_CACHE", str(fake_cache_dir))
    monkeypatch.setattr(imd_grid, "FIRST_YEAR", 2007)
    monkeypatch.setattr(imd_grid, "LAST_YEAR", 2008)
    imd_grid._read_box_cached.cache_clear()
    yield
    imd_grid._read_box_cached.cache_clear()


def test_read_box_reads_real_format_and_drops_bad_values(fake_cache):
    box = imd_grid.box_around(17.5, 78.5, radius=1)
    assert box.shape == (365 + 366, 3, 3)  # 2008 is a leap year
    cell = imd_grid.cell_series(box, 17.5, 78.5)
    assert cell["2008-07-19"] == 130.0
    assert np.isnan(cell["2008-07-20"])  # 5000 mm is above the plausibility limit
    assert imd_grid.cell_series(box, 17.5, 78.75)["2008-07-19"] == 10.0


def test_backtest_endpoint_for_any_lat_lon(fake_cache, client):
    response = client.get("/backtest", params={"lat": 17.52, "lon": 78.49, "threshold": 100})
    assert response.status_code == 200
    body = response.json()
    assert body["location"]["data_from"] == "imd_files"
    assert (body["location"]["cell_lat"], body["location"]["cell_lon"]) == (17.5, 78.5)
    assert (body["first_year"], body["years"]) == (2007, 2)
    assert [t["years_paid"] for t in body["tiers"]] == [1, 1, 0]
    assert body["fair_premium_inr"] == 300.0  # Rs 600 over 2 years
    assert body["threshold"]["years_paid"] == 1


def test_backtest_endpoint_rejects_sea_and_outside_india(fake_cache, client):
    assert client.get("/backtest", params={"lat": 15.0, "lon": 70.0}).status_code == 422
    assert client.get("/backtest", params={"lat": 51.5, "lon": -0.1}).status_code == 422
    assert client.get("/backtest").status_code == 422  # no location at all


def test_mismatch_endpoint_for_a_point(fake_cache, client):
    body = client.get("/mismatch", params={"lat": 17.5, "lon": 78.5, "threshold": 80}).json()
    assert body["pairs_compared"] == 8
    assert (body["only_one_fired_days"], body["both_fired_days"]) == (8, 0)
    assert body["mismatch_pct"] == 100.0


def test_rules_compare_endpoint_uses_policies_and_readings(fake_cache, client, make_policy, add_reading):
    make_policy(pincode="500081")
    # 500081's own-cell readings (Postgres) for two days; other days count as unjudged.
    add_reading("500081", 0.0, day=pd.Timestamp("2008-07-18").date())
    add_reading("500081", 95.0, day=pd.Timestamp("2008-07-19").date())
    response = client.get("/rules/compare", params={"neighbour_level": [100, 115.6]})
    assert response.status_code == 200
    body = response.json()
    assert body["policies"] == 1
    assert [r["rule"] for r in body["rules"]] == [
        "flat_80", "tiered", "tiered_neighbour", "local_1in5",
        "tiered_neighbour_at_100", "tiered_neighbour_at_115.6",
    ]
    assert "no real loss data" in body["how_missed_is_defined"]
    assert body["era5_comparison"] is None
    tiered = next(r for r in body["rules"] if r["rule"] == "tiered")
    assert tiered["payout_days"] == 1
    assert Decimal(str(tiered["total_inr"])) == Decimal("300")


def test_rules_compare_is_cached_until_policies_change(fake_cache, client, make_policy, add_reading, monkeypatch):
    from app.insights import api as insights_api

    make_policy(pincode="500081")
    add_reading("500081", 95.0, day=pd.Timestamp("2008-07-19").date())
    calls = []
    real = insights_api._compute_rules_compare
    monkeypatch.setattr(insights_api, "_compute_rules_compare", lambda *a: calls.append(1) or real(*a))

    first = client.get("/rules/compare").json()
    assert client.get("/rules/compare").json() == first
    assert len(calls) == 1  # second request answered from memory

    make_policy(pincode="500038", holder_name="Arjun")  # same cell as 500081
    add_reading("500038", 95.0, day=pd.Timestamp("2008-07-19").date())
    assert client.get("/rules/compare").json()["policies"] == 2
    assert len(calls) == 2  # a new policy means a fresh calculation
