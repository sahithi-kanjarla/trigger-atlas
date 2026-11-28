"""Tests for demo mode: the hosted demo has NO IMD files, so the endpoints that need them
must answer from the demo_cache table instead, and the public API must be read-only.

Every test here points IMDLIB_CACHE at an EMPTY folder, exactly like the hosted server.
"""
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from app import api as policy_api
from app.config import normalise_db_url
from app.demo import store
from app.demo.refresh import KEEP_GRID_DAYS, refresh
from app.insights import api as insights_api
from app.insights.imd_grid import NLAT, NLON, cell_index
from app.insights.rules import PolicyRain, compare_rules
from app.maps import sources
from app.models import DemoCache, Reading

HYD = (17.5, 78.5)  # an IMD cell centre
KEY_DAY = store.KEY_DAYS[0]


@pytest.fixture
def no_imd_files(tmp_path, monkeypatch):
    monkeypatch.setenv("IMDLIB_CACHE", str(tmp_path))
    sources._file_day.cache_clear()
    insights_api._compare_cache.clear()
    yield
    sources._file_day.cache_clear()
    insights_api._compare_cache.clear()


def save_rain_day(session, day, value_at_hyd):
    rain = np.full((NLAT, NLON), np.nan)
    rain[cell_index(*HYD)] = value_at_hyd
    store.put(session, {store.rain_day_key(day): store.grid_to_json(rain)})


def test_hosted_database_urls_get_the_psycopg_driver():
    neon = "postgresql://u:pw@ep-x.neon.tech/db?sslmode=require"
    assert normalise_db_url(neon) == "postgresql+psycopg://u:pw@ep-x.neon.tech/db?sslmode=require"
    assert normalise_db_url("postgres://u:pw@h/db") == "postgresql+psycopg://u:pw@h/db"
    assert normalise_db_url("postgresql+psycopg://u@h/db") == "postgresql+psycopg://u@h/db"


def test_grid_and_chart_fall_back_to_the_demo_cache(client, session, no_imd_files):
    save_rain_day(session, KEY_DAY, 190.0)
    save_rain_day(session, KEY_DAY - timedelta(days=1), 12.0)

    body = client.get(f"/grid?layer=rain&date={KEY_DAY}").json()
    assert (body["data_from"], body["step"], body["max"]) == ("demo_cache", 0.25, 190.0)

    body = client.get(f"/weather?lat={HYD[0]}&lon={HYD[1]}&date={KEY_DAY}&days=3").json()
    assert [(d["rain_mm"], d["data_from"]) for d in body["rain"]] == [
        (None, None), (12.0, "demo_cache"), (190.0, "demo_cache")]
    assert body["selected"]["trigger_fired"] is True


def test_grid_in_demo_mode_says_which_days_exist(client, no_imd_files, monkeypatch):
    monkeypatch.setattr("app.maps.api.DEMO_MODE", True)
    response = client.get("/grid?layer=rain&date=2015-07-01")
    assert response.status_code == 404
    assert "live demo keeps rain maps for 14 Oct 2020" in response.json()["detail"]


def test_backtest_and_mismatch_come_from_the_demo_cache(client, session, no_imd_files):
    i, j = cell_index(*HYD)
    backtest = {"first_year": 2006, "last_year": 2025, "years": 20, "missing_days": 0, "tiers": [], "threshold": None,
                "years_with_any_payout": 7, "fair_premium_inr": 120.0, "wettest_day": None, "per_year": []}
    mismatch = {"threshold_mm": 80.0, "pairs_compared": 8, "both_fired_days": 3, "only_one_fired_days": 9,
                "mismatch_pct": 75.0, "pairs": [], "area": "", "first_year": 2006, "last_year": 2025,
                "home_cells": [{"lat": HYD[0], "lon": HYD[1]}], "pincodes_per_cell": None}
    store.put(session, {store.backtest_key(i, j): backtest, store.mismatch_key(i, j): mismatch})

    body = client.get(f"/backtest?lat={HYD[0]}&lon={HYD[1]}").json()
    assert body["years_with_any_payout"] == 7
    assert body["location"]["data_from"] == "demo_cache"

    body = client.get(f"/mismatch?lat={HYD[0]}&lon={HYD[1]}").json()
    assert body["mismatch_pct"] == 75.0
    assert body["area"] == f"around ({HYD[0]}, {HYD[1]})"  # filled in per request


def test_demo_cache_misses_are_explained(client, no_imd_files):
    sea = client.get("/backtest?lat=10&lon=70")  # nothing stored: sea cell
    assert sea.status_code == 422 and "sea" in sea.json()["detail"]
    other_level = client.get(f"/backtest?lat={HYD[0]}&lon={HYD[1]}&threshold=100")
    assert other_level.status_code == 503 and "80 mm trigger only" in other_level.json()["detail"]


def test_rules_compare_comes_from_the_demo_cache(client, session, make_policy, no_imd_files):
    make_policy()
    days = pd.date_range("2010-01-01", periods=3, freq="D")
    rain = pd.Series([85.0, 0.0, 0.0], index=days)
    payload = {**compare_rules([PolicyRain(1, "500081", own=rain, wettest_nearby=rain, home=rain)]),
               "how_missed_is_defined": "test", "era5_comparison": None}
    store.put(session, {store.RULES_COMPARE_KEY: payload})

    body = client.get("/rules/compare").json()
    assert body["policies"] == 1 and body["rules"][0]["payout_days"] == 1
    # Other neighbour levels were never pre-computed.
    assert client.get("/rules/compare?neighbour_level=95").status_code == 503


def test_demo_api_is_read_only(client, monkeypatch):
    monkeypatch.setattr(policy_api, "DEMO_MODE", True)
    response = client.post("/policies", json={
        "holder_name": "Ravi Kumar", "role": "delivery rider", "pincode": "500081", "product_id": 1,
        "start_date": "2026-06-01", "end_date": "2027-05-31", "premium": "699"})
    assert response.status_code == 403


def test_refresh_saves_status_and_prunes_only_old_map_data(session, add_reading):
    day = date(2026, 11, 27)
    old = day - timedelta(days=KEEP_GRID_DAYS + 1)
    session.add_all([
        Reading(source="imd", lat=17.5, lon=78.5, pincode=None, date=old, rain_mm=1.0),  # old map point
        Reading(source="imd", lat=17.5, lon=78.5, pincode=None, date=day, rain_mm=2.0),  # recent map point
    ])
    session.commit()
    add_reading("500081", 5.0, day=old)  # PIN readings are history: never deleted
    store.put(session, {store.rain_day_key(day - timedelta(days=200)): [[1.0]],  # out of every window
                        store.rain_day_key(KEY_DAY): [[1.0]],                    # key day: kept
                        store.rain_day_key(day - timedelta(days=3)): [[1.0]]})   # recent: kept

    status = refresh(session, day)

    assert status["newest_rain_day"] == day
    assert sorted((r.date, r.pincode) for r in session.query(Reading)) == [(old, "500081"), (day, None)]
    kept = {k for (k,) in session.query(DemoCache.key)}
    assert kept == {store.STATUS_KEY, store.rain_day_key(KEY_DAY), store.rain_day_key(day - timedelta(days=3))}
