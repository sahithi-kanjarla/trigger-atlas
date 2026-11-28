"""Shrink the Survey of India country outline so the browser can load it quickly.

Source: DataMeet's india-soi.geojson (dissolved from the official Survey of India state
maps; licence CC-BY-SA 2.5 / ODbL), about 12 MB:
    https://raw.githubusercontent.com/datameet/maps/master/Country/india-soi.geojson

Usage (run once; the output is committed):
    python scripts/build_india_outline.py india-soi.geojson ../frontend/public/india-soi.geojson

Three steps, all plain Python (no GIS library needed):
1. Douglas-Peucker: drop points that are within TOLERANCE degrees of the straight line
   between their neighbours (0.005 degrees is about 500 m, invisible at country zoom).
2. Drop tiny islets below MIN_AREA square degrees (keeps Andaman, Nicobar, Lakshadweep).
3. Round coordinates to 4 decimals (about 10 m).
"""
import json
import sys

TOLERANCE = 0.005
MIN_AREA = 0.0005


def simplify(points: list[list[float]], tol: float) -> list[list[float]]:
    """Douglas-Peucker with an explicit stack (recursion would overflow on long coasts)."""
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        (x1, y1), (x2, y2) = points[start], points[end]
        dx, dy = x2 - x1, y2 - y1
        length = (dx * dx + dy * dy) ** 0.5
        far_index, far_dist = None, tol
        for k in range(start + 1, end):
            px, py = points[k]
            if length == 0:
                # A closed ring starts and ends on the same point: use plain distance.
                dist = ((px - x1) ** 2 + (py - y1) ** 2) ** 0.5
            else:
                # Distance from point k to the line through start and end.
                dist = abs(dy * (px - x1) - dx * (py - y1)) / length
            if dist > far_dist:
                far_index, far_dist = k, dist
        if far_index is not None:
            keep[far_index] = True
            stack += [(start, far_index), (far_index, end)]
    return [p for p, k in zip(points, keep) if k]


def area(ring: list[list[float]]) -> float:
    """Shoelace formula, in square degrees."""
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(ring, ring[1:]))) / 2


def main(src: str, dst: str) -> None:
    with open(src, encoding="utf-8") as f:
        feature = json.load(f)["features"][0]
    polygons = []
    for polygon in feature["geometry"]["coordinates"]:
        if area(polygon[0]) < MIN_AREA:
            continue
        rings = [[[round(x, 4), round(y, 4)] for x, y in simplify(ring, TOLERANCE)] for ring in polygon]
        rings = [r for r in rings if len(r) >= 4]  # a closed ring needs at least 4 points
        if rings:
            polygons.append(rings)
    out = {
        "type": "FeatureCollection",
        "features": [{
            "type": "Feature",
            "properties": {"source": "Survey of India, via DataMeet (CC-BY-SA 2.5 / ODbL)"},
            "geometry": {"type": "MultiPolygon", "coordinates": polygons},
        }],
    }
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"{len(polygons)} polygons, {sum(len(r) for p in polygons for r in p)} points -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
