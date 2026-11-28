"""Settings shared by the insights maths (rules.py) and the endpoints (api.py).
Plain values only, so importing them never loads pandas."""

BASE_LEVEL_MM = 80.0  # the yardstick level, and the first tier of the flat/tiered rules
RETURN_PERIOD_YEARS = 5
# Levels N for the tiered_neighbour_at_N rule. 115.6 mm is where IMD's "very heavy rain" starts.
NEIGHBOUR_LEVELS_MM = (90.0, 100.0, 110.0, 115.6, 130.0, 150.0)
