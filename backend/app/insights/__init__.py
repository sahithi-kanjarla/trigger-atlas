"""Insights: 20-year backtests, neighbour mismatch and trigger-rule comparison.

Everything here only READS data (Postgres readings and the IMD files imdlib cached)
and computes statistics with pandas. Nothing here writes to the database.
pandas and xarray load only when something is really computed (compute.py); the
endpoints in api.py never load them in demo mode, so the hosted API stays small.
"""
