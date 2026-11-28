"""The places we fetch weather for: the India grid, and the PIN codes our policies use."""
import csv
import logging
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Policy

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Point:
    lat: float
    lon: float
    pincode: str | None = None  # None for India-grid points


def india_grid() -> list[Point]:
    """1,252 points, 0.5 degrees apart, over Indian land (built by scripts/build_india_grid.py)."""
    with open(DATA_DIR / "india_grid_0p5.csv", encoding="utf-8") as f:
        return [Point(float(r["lat"]), float(r["lon"])) for r in csv.DictReader(f)]


def pincode_coords() -> dict[str, Point]:
    """PIN code -> its point (built by scripts/build_pincodes.py)."""
    with open(DATA_DIR / "hyderabad_pincodes.csv", encoding="utf-8") as f:
        return {r["pincode"]: Point(float(r["lat"]), float(r["lon"]), r["pincode"]) for r in csv.DictReader(f)}


def pincode_areas() -> dict[str, str]:
    """PIN code -> its area name (e.g. "500081" -> "Madhapur"), for showing on the map."""
    with open(DATA_DIR / "hyderabad_pincodes.csv", encoding="utf-8") as f:
        return {r["pincode"]: r["area"] for r in csv.DictReader(f)}


def policy_pincode_points(session: Session) -> list[Point]:
    """One point per distinct PIN code that appears in the policies table."""
    coords = pincode_coords()
    pins = session.scalars(select(Policy.pincode).distinct().order_by(Policy.pincode)).all()
    unknown = [p for p in pins if p not in coords]
    if unknown:
        # No coordinates = no reading. The payout step will send these policies to review.
        log.warning("No coordinates for PIN code(s) %s; add them to hyderabad_pincodes.csv", unknown)
    return [coords[p] for p in pins if p in coords]
