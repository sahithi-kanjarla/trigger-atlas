"""Build app/data/hyderabad_pincodes.csv (PIN code -> lat/lon) from India Post's directory.

One-time data-prep tool, not part of the daily pipeline. Usage:
    python scripts/build_pincodes.py path/to/pincode.csv

Input: the "All India Pincode Directory" published on data.gov.in (one row per post office,
with Latitude/Longitude). data.gov.in's API needs a key, so we use a public mirror of the
same file: https://raw.githubusercontent.com/dropdevrahul/pincodes-india/main/pincode.csv

The raw coordinates are messy, so for each PIN we:
  1. drop "NA" / non-numeric coordinates,
  2. drop points outside Hyderabad (many sit ~35 km north-east of the real office),
  3. drop a coordinate pair that appears under two different PINs (a copy-paste placeholder),
  4. take the median of what is left (the median ignores a single remaining outlier).
If nothing is left, we use a manual coordinate from OpenStreetMap and label it as such.
"""
import csv
import statistics
import sys
from pathlib import Path

# The seeded PIN codes and an area name for display.
AREAS = {
    "500001": "Abids", "500002": "Charminar", "500003": "Secunderabad", "500004": "Khairatabad",
    "500008": "Tolichowki", "500016": "Begumpet", "500027": "Kachiguda", "500032": "Gachibowli",
    "500033": "Jubilee Hills", "500036": "Malakpet", "500038": "Ameerpet", "500049": "Miyapur",
    "500060": "Dilsukhnagar", "500072": "Kukatpally", "500081": "Madhapur",
}

# Rough box around Greater Hyderabad. Anything outside is a data error for these PINs.
LAT_MIN, LAT_MAX = 17.25, 17.60
LON_MIN, LON_MAX = 78.25, 78.65

# Used only when every post-office coordinate for a PIN failed the checks above.
# Source: OpenStreetMap Nominatim locality search (queried 27 Nov 2026).
MANUAL = {
    "500003": (17.4337, 78.5007),  # "Secunderabad, Hyderabad, Telangana, 500003"
    "500032": (17.4436, 78.3520),  # "Gachibowli, Ward 105"
    "500049": (17.4982, 78.3568),  # "Miyapur, Ward 108"
}

OUTPUT = Path(__file__).resolve().parent.parent / "app" / "data" / "hyderabad_pincodes.csv"


def parse_coord(text: str) -> float | None:
    try:
        return float(text)
    except ValueError:
        return None  # "NA" and other junk


def inside_hyderabad(lat: float, lon: float) -> bool:
    return LAT_MIN <= lat <= LAT_MAX and LON_MIN <= lon <= LON_MAX


def clean_points(offices: list[dict]) -> dict[str, list[tuple[float, float]]]:
    """offices: rows with keys pincode, lat, lon (strings). Returns usable points per PIN."""
    points: dict[str, list[tuple[float, float]]] = {}
    for row in offices:
        lat, lon = parse_coord(row["lat"]), parse_coord(row["lon"])
        if lat is None or lon is None or not inside_hyderabad(lat, lon):
            continue
        points.setdefault(row["pincode"], []).append((lat, lon))

    # Which PINs use each exact coordinate pair? Shared by 2+ PINs = placeholder, drop it.
    pins_using: dict[tuple[float, float], set[str]] = {}
    for pin, pts in points.items():
        for pt in pts:
            pins_using.setdefault(pt, set()).add(pin)
    return {pin: [pt for pt in pts if len(pins_using[pt]) == 1] for pin, pts in points.items()}


def main(raw_csv: str) -> None:
    offices = []
    with open(raw_csv, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            # Read every Hyderabad-area PIN (500xxx), not only ours, so the duplicate check
            # can see placeholders shared with PINs we don't use.
            if row["Pincode"].startswith("500"):
                offices.append({"pincode": row["Pincode"], "lat": row["Latitude"], "lon": row["Longitude"]})
    points = clean_points(offices)

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUTPUT, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["pincode", "area", "lat", "lon", "coord_source"])
        for pin, area in sorted(AREAS.items()):
            pts = points.get(pin, [])
            if pts:
                lat = statistics.median(p[0] for p in pts)
                lon = statistics.median(p[1] for p in pts)
                source = f"data.gov.in median of {len(pts)} post office(s)"
            else:
                lat, lon = MANUAL[pin]
                source = "manual: OpenStreetMap locality centre"
            writer.writerow([pin, area, f"{lat:.4f}", f"{lon:.4f}", source])
            print(f"{pin} {area:<14} {lat:.4f} {lon:.4f}  ({source})")
    print(f"Wrote {OUTPUT}")


if __name__ == "__main__":
    main(sys.argv[1])
