"""Backfill year splitting and PIN-coordinate cleaning."""
from datetime import date

from app.pipeline.backfill import year_ranges
from build_pincodes import clean_points  # from scripts/ (see pytest.ini)


def test_year_ranges_cover_full_years_and_a_partial_last_year():
    ranges = year_ranges(2024, date(2026, 11, 25))
    assert ranges == [
        (date(2024, 1, 1), date(2024, 12, 31)),
        (date(2025, 1, 1), date(2025, 12, 31)),
        (date(2026, 1, 1), date(2026, 11, 25)),
    ]


def test_clean_points_drops_bad_coordinates():
    offices = [
        {"pincode": "500081", "lat": "17.4474", "lon": "78.3962"},  # good
        {"pincode": "500081", "lat": "NA", "lon": "NA"},            # missing
        {"pincode": "500032", "lat": "17.7192", "lon": "78.5857"},  # outside Hyderabad
        {"pincode": "500060", "lat": "17.4739", "lon": "78.5119"},  # same pair under 2 PINs
        {"pincode": "500049", "lat": "17.4739", "lon": "78.5119"},
        {"pincode": "500060", "lat": "17.3678", "lon": "78.5293"},  # good
    ]
    points = clean_points(offices)
    assert points["500081"] == [(17.4474, 78.3962)]
    assert "500032" not in points
    assert points["500060"] == [(17.3678, 78.5293)]
    assert points["500049"] == []
