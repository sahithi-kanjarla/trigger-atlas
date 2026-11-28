"""The validate rules: which readings are trusted, which go to review."""
import math

from app.pipeline.validate import check_reading


def test_normal_readings_pass():
    assert check_reading("imd", 85.2, None, None) is None
    assert check_reading("open_meteo", 0.0, 24.5, 40) is None


def test_missing_rain_is_flagged():
    assert check_reading("imd", None, None, None) == "missing rain"
    # NaN must count as missing too: NaN > 80 is False, so it would silently "not pay".
    assert check_reading("imd", math.nan, None, None) == "missing rain"


def test_impossible_rain_is_flagged():
    assert "negative rain" in check_reading("imd", -1.0, None, None)
    assert "above 1000" in check_reading("imd", 1200.0, None, None)


def test_extreme_but_possible_rain_passes():
    # 13 Oct 2020 Hyderabad floods: some gauges saw ~300 mm. Big, but real.
    assert check_reading("imd", 300.0, None, None) is None


def test_imd_rows_do_not_need_temperature_or_cloud():
    assert check_reading("imd", 10.0, None, None) is None


def test_open_meteo_rows_need_all_three_values():
    reason = check_reading("open_meteo", 10.0, None, None)
    assert "missing temperature" in reason
    assert "missing cloud cover" in reason


def test_out_of_range_temperature_and_cloud_are_flagged():
    assert "temperature" in check_reading("era5", 5.0, 70.0, 50)
    assert "cloud cover" in check_reading("era5", 5.0, 25.0, 140)
