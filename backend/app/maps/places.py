"""City search for the map, using Open-Meteo's free geocoding API (no key).

The browser calls OUR /places endpoint, never Open-Meteo directly (project rule), and
answers are cached in memory, so typing "Hyd", "Hyde", ... again costs no extra calls.
Free-tier limits are the same as the weather API (600 calls/minute); a search box
typed by one person at a time is far below that.
"""
from functools import lru_cache

import requests

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
TIMEOUT = 10  # seconds


@lru_cache(maxsize=512)
def search(query: str) -> tuple[dict, ...]:
    """Places in India matching `query`, biggest first. A tuple, so the cache can't be
    modified by a caller. Raises requests.RequestException if Open-Meteo is unreachable."""
    response = requests.get(
        GEOCODING_URL,
        params={"name": query, "count": 10, "language": "en", "countryCode": "IN", "format": "json"},
        timeout=TIMEOUT,
    )
    response.raise_for_status()
    results = response.json().get("results", [])
    results.sort(key=lambda r: r.get("population") or 0, reverse=True)
    return tuple(
        {
            "name": r["name"],
            "state": r.get("admin1"),
            "district": r.get("admin2"),
            "lat": r["latitude"],
            "lon": r["longitude"],
        }
        for r in results
    )
