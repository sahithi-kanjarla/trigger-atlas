"""Tests for the map endpoints: GET /grid, GET /weather, GET /places.

They use the test database plus a FAKE IMD cache in a temp folder: one realtime day
file written in the real format (129 x 135 little-endian float32, -999 = no data).
"""
from datetime import date

import numpy as np
import pytest
import requests

from app.insights.imd_grid import NLAT, NLON, NO_DATA, cell_index
from app.maps import places, sources
from app.models import Reading

FILE_DAY = date(2026, 7, 10)  # only in the fake files
DB_DAY = date(2026, 7, 11)    # only in Postgres
HYD = (17.5, 78.5)            # an IMD cell centre and a 0.5 degree grid point


@pytest.fixture
def fake_cache(tmp_path, monkeypatch):
    folder = tmp_path / "realtime" / "rain"
    folder.mkdir(parents=True)
    grid = np.full((NLAT, NLON), NO_DATA, dtype="<f4")
    grid[cell_index(*HYD)] = 95.0
    grid.tofile(folder / f"{FILE_DAY}.grd")
    monkeypatch.setenv("IMDLIB_CACHE", str(tmp_path))
    sources._file_day.cache_clear()  # forget files read by other tests
    yield
    sources._file_day.cache_clear()


def grid_reading(day, rain=None, source="imd", qc_status="ok", **values):
    return Reading(source=source, lat=HYD[0], lon=HYD[1], pincode=None, date=day,
                   rain_mm=rain, qc_status=qc_status, **values)


def value_at(body, lat, lon):
    i = round((lat - body["lat0"]) / body["step"])
    j = round((lon - body["lon0"]) / body["step"])
    return body["values"][i][j]


def test_grid_reads_old_rain_days_from_the_imd_files(client, fake_cache):
    body = client.get(f"/grid?layer=rain&date={FILE_DAY}").json()
    assert (body["data_from"], body["step"]) == ("imd_files", 0.25)
    assert value_at(body, *HYD) == 95.0
    assert value_at(body, 10.0, 70.0) is None  # -999 (sea) becomes null
    assert body["max"] == 95.0


def test_grid_prefers_postgres_and_skips_flagged_readings(client, session, fake_cache):
    flagged = grid_reading(DB_DAY, 999.0, qc_status="flagged")
    flagged.lat = 18.0  # a different grid point
    session.add_all([grid_reading(DB_DAY, 42.0), flagged])
    session.commit()
    body = client.get(f"/grid?layer=rain&date={DB_DAY}").json()
    assert (body["data_from"], body["step"]) == ("postgres", 0.5)
    assert value_at(body, *HYD) == 42.0
    assert value_at(body, 18.0, 78.5) is None  # flagged readings never reach the map
    assert body["max"] == 42.0


def test_grid_without_date_shows_the_newest_day(client, session, fake_cache):
    session.add(grid_reading(DB_DAY, 1.0))
    session.commit()
    assert client.get("/grid?layer=rain").json()["date"] == str(DB_DAY)


def test_temperature_has_no_file_fallback(client, fake_cache):
    response = client.get(f"/grid?layer=temp&date={FILE_DAY}")
    assert response.status_code == 404
    assert "only stored for days the daily pipeline fetched" in response.json()["detail"]


def test_weather_mixes_sources_like_the_map_and_flags_the_trigger(client, session, fake_cache):
    session.add_all([grid_reading(DB_DAY, 30.0),
                     grid_reading(DB_DAY, source="open_meteo", temp_c=27.5, cloud_pct=80.0)])
    session.commit()
    body = client.get(f"/weather?lat={HYD[0]}&lon={HYD[1]}&date={DB_DAY}&days=3").json()
    assert [(d["rain_mm"], d["data_from"]) for d in body["rain"]] == [
        (None, None), (95.0, "imd_files"), (30.0, "postgres")]
    assert body["selected"]["temp_c"] == 27.5
    assert body["selected"]["trigger_fired"] is False

    body = client.get(f"/weather?lat={HYD[0]}&lon={HYD[1]}&date={FILE_DAY}&days=1").json()
    assert body["selected"]["trigger_fired"] is True  # 95 mm >= 80 mm


def test_weather_rejects_points_outside_india(client):
    assert client.get("/weather?lat=51.5&lon=0.1").status_code == 422


def test_places_returns_503_when_geocoding_is_down(client, monkeypatch):
    def broken(*args, **kwargs):
        raise requests.ConnectionError("offline")

    monkeypatch.setattr(places.requests, "get", broken)
    places.search.cache_clear()
    assert client.get("/places?q=nowhere-town").status_code == 503
