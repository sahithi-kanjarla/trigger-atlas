"""Build app/data/india_grid_0p5.csv: the 0.5-degree points over India we fetch every day.

One-time data-prep tool. Usage:
    python scripts/build_india_grid.py 2025

IMD's 0.25-degree rainfall grid only has values over Indian land (sea and other
countries are "missing"). So "which points are in India?" = "which cells have data?".
We take every second IMD cell in each direction (0.25 -> 0.5 degrees) and keep the
cells that had a value on at least one day of the given year.
"""
import csv
import sys
from pathlib import Path

import imdlib
import numpy as np

OUTPUT = Path(__file__).resolve().parent.parent / "app" / "data" / "india_grid_0p5.csv"


def main(year: int) -> None:
    rain = imdlib.load("rain", year, source="archive", progress=False).get_xarray()["rain"]
    # IMD cells start at 6.5N / 66.5E, so every second cell sits exactly on a 0.5 multiple.
    coarse = rain.isel(lat=slice(None, None, 2), lon=slice(None, None, 2))
    has_data = np.isfinite(coarse.values).any(axis=0)  # shape (lat, lon)

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    count = 0
    with open(OUTPUT, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["lat", "lon"])
        for i, lat in enumerate(coarse.lat.values):
            for j, lon in enumerate(coarse.lon.values):
                if has_data[i, j]:
                    writer.writerow([f"{lat:.2f}", f"{lon:.2f}"])
                    count += 1
    print(f"Wrote {count} points to {OUTPUT}")


if __name__ == "__main__":
    main(int(sys.argv[1]))
