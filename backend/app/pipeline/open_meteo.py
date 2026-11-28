"""Daily rain, temperature and cloud cover from Open-Meteo (free, no API key).

Two APIs, stored as two different sources because the data behind them differs:
- "open_meteo": the forecast API. Has yesterday's values (weather-model analysis).
- "era5":       the archive API (ERA5 reanalysis). Goes back to 1940, but lags ~5 days.

Free-tier limits (open-meteo.com/en/pricing): 600 calls/minute, 5,000/hour, 10,000/day.
One request for one location and up to 2 weeks counts as 1 call; longer ranges count
proportionally (20 years at one location is about 520 calls). So we:
  - put up to 100 locations in one request,
  - after each request, pause long enough to stay under a calls-per-minute budget,
  - retry with growing waits on network errors, 429 (too many requests) and 5xx.
"""
import logging
import time
from datetime import date

import requests

from app.pipeline.locations import Point

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
DAILY_VARS = ["precipitation_sum", "temperature_2m_mean", "cloud_cover_mean"]
BATCH_SIZE = 100
RETRY_WAITS = [10, 60, 180]  # seconds to wait before retry 1, 2 and 3
# 429 = too many requests; 5xx = their server had a problem. Both are usually temporary.
RETRYABLE_STATUS = {429, 500, 502, 503, 504}
TIMEOUT = 60  # seconds

log = logging.getLogger(__name__)


def call_weight(n_locations: int, n_days: int) -> float:
    """How many 'API calls' Open-Meteo counts for one request (its fractional rule)."""
    return n_locations * max(1.0, n_days / 14) * max(1.0, len(DAILY_VARS) / 10)


def fetch_daily(
    points: list[Point], start: date, end: date, archive: bool, calls_per_minute: float
) -> list[dict]:
    """Return one reading dict per point per day, ready for store.upsert_readings()."""
    url, source = (ARCHIVE_URL, "era5") if archive else (FORECAST_URL, "open_meteo")
    n_days = (end - start).days + 1
    rows: list[dict] = []
    batches = [points[i : i + BATCH_SIZE] for i in range(0, len(points), BATCH_SIZE)]
    for number, batch in enumerate(batches, start=1):
        params = {
            # Open-Meteo takes comma-separated lists: the n-th lat goes with the n-th lon.
            "latitude": ",".join(f"{p.lat:.4f}" for p in batch),
            "longitude": ",".join(f"{p.lon:.4f}" for p in batch),
            "daily": ",".join(DAILY_VARS),
            "start_date": start.isoformat(),
            "end_date": end.isoformat(),
            # Use India's calendar day (midnight to midnight IST), not UTC.
            "timezone": "Asia/Kolkata",
        }
        rows.extend(parse_response(_get_with_retries(url, params), batch, source))
        log.info("%s: batch %d/%d done (%d points)", source, number, len(batches), len(batch))
        # Pause after EVERY request, sized to what it cost, so back-to-back calls
        # (even from separate fetch_daily calls in the backfill) stay under the budget.
        time.sleep(call_weight(len(batch), n_days) / calls_per_minute * 60)
    return rows


def parse_response(data: dict | list, batch: list[Point], source: str) -> list[dict]:
    """Turn Open-Meteo's JSON into reading dicts. Pure function, so it's easy to test."""
    # One location -> a single object; several -> a list, in the same order we asked.
    locations = data if isinstance(data, list) else [data]
    if len(locations) != len(batch):
        raise ValueError(f"Asked for {len(batch)} locations, got {len(locations)}")

    rows = []
    for point, loc in zip(batch, locations):
        daily = loc["daily"]
        for i, day in enumerate(daily["time"]):
            rows.append(
                {
                    "source": source,
                    # Store the point we ASKED for (Open-Meteo snaps to its own grid
                    # internally), so the same point always maps to the same row.
                    "lat": point.lat,
                    "lon": point.lon,
                    "pincode": point.pincode,
                    "date": date.fromisoformat(day),
                    "rain_mm": daily["precipitation_sum"][i],  # None if the API has no value
                    "temp_c": daily["temperature_2m_mean"][i],
                    "cloud_pct": daily["cloud_cover_mean"][i],
                }
            )
    return rows


def _get_with_retries(url: str, params: dict) -> dict | list:
    # The final None means "no more retries left".
    for wait in [*RETRY_WAITS, None]:
        try:
            response = requests.get(url, params=params, timeout=TIMEOUT)
        except (requests.ConnectionError, requests.Timeout) as error:
            problem = str(error)
        else:
            if response.status_code not in RETRYABLE_STATUS:
                # Success, or a 4xx like 400 (OUR request is wrong: retrying won't help).
                response.raise_for_status()
                return response.json()
            problem = f"HTTP {response.status_code}: {response.text[:200]}"

        if wait is None:
            raise RuntimeError(f"Open-Meteo request failed after retries: {problem}")
        log.warning("Open-Meteo request failed (%s); retrying in %d s", problem, wait)
        time.sleep(wait)
