"""Parsing Open-Meteo responses and the call-counting rule (no network needed)."""
from datetime import date

import pytest

from app.pipeline.locations import Point
from app.pipeline.open_meteo import call_weight, parse_response


def _location(rain, temp, cloud):
    return {
        "daily": {
            "time": ["2020-10-13"],
            "precipitation_sum": [rain],
            "temperature_2m_mean": [temp],
            "cloud_cover_mean": [cloud],
        }
    }


def test_multi_location_response_matches_points_in_order():
    points = [Point(17.4474, 78.3962, "500081"), Point(17.3699, 78.4685, "500002")]
    data = [_location(84.5, 22.7, 100), _location(120.0, 22.1, 100)]

    rows = parse_response(data, points, "era5")

    assert [(r["pincode"], r["rain_mm"]) for r in rows] == [("500081", 84.5), ("500002", 120.0)]
    assert rows[0]["date"] == date(2020, 10, 13)
    assert rows[0]["source"] == "era5"


def test_single_location_response_is_a_plain_object():
    rows = parse_response(_location(1.0, 25.0, 50), [Point(17.0, 78.0)], "open_meteo")
    assert len(rows) == 1 and rows[0]["pincode"] is None


def test_missing_value_stays_none():
    rows = parse_response(_location(None, 25.0, 50), [Point(17.0, 78.0)], "open_meteo")
    assert rows[0]["rain_mm"] is None


def test_wrong_number_of_locations_is_an_error():
    with pytest.raises(ValueError):
        parse_response([_location(1, 1, 1)], [Point(1, 1), Point(2, 2)], "open_meteo")


def test_call_weight_follows_open_meteo_rule():
    assert call_weight(100, 1) == 100            # 100 locations, 1 day each
    assert call_weight(1, 14) == 1               # up to 2 weeks = 1 call
    assert call_weight(1, 28) == 2               # 4 weeks = 2 calls
    assert call_weight(1, 365) == pytest.approx(26.07, abs=0.01)  # one year
