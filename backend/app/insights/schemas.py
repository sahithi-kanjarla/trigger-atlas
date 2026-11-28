"""Response shapes of the insights endpoints (shown at http://localhost:8000/docs)."""
from datetime import date

from pydantic import BaseModel


class Location(BaseModel):
    lat: float
    lon: float
    pincode: str | None
    cell_lat: float  # centre of the IMD cell the point falls in
    cell_lon: float
    data_from: str  # "postgres" (validated PIN readings), "imd_files" or "demo_cache" (hosted demo)


class TierResult(BaseModel):
    min_rain_mm: float
    payout_inr: float
    years_paid: int  # years with at least one day at or above min_rain_mm
    days_reached: int


class ThresholdResult(BaseModel):
    min_rain_mm: float
    years_paid: int
    days_reached: int


class WettestDay(BaseModel):
    date: date
    rain_mm: float


class YearResult(BaseModel):
    year: int
    max_rain_mm: float | None
    payout_inr: float


class BacktestOut(BaseModel):
    location: Location
    first_year: int
    last_year: int
    years: int
    missing_days: int
    tiers: list[TierResult]
    threshold: ThresholdResult | None = None
    years_with_any_payout: int
    fair_premium_inr: float  # average payout per year under the tiered product
    wettest_day: WettestDay | None
    per_year: list[YearResult]


class Cell(BaseModel):
    lat: float
    lon: float


class PairResult(BaseModel):
    cell: Cell
    neighbour: Cell
    both_fired_days: int
    only_cell_days: int
    only_neighbour_days: int
    mismatch_pct: float | None


class MismatchOut(BaseModel):
    area: str
    first_year: int
    last_year: int
    home_cells: list[Cell]
    pincodes_per_cell: dict[str, list[str]] | None = None  # "lat,lon" -> PINs in that cell
    threshold_mm: float
    pairs_compared: int
    both_fired_days: int
    only_one_fired_days: int
    mismatch_pct: float | None
    pairs: list[PairResult]


class RuleRow(BaseModel):
    rule: str
    description: str
    neighbour_level_mm: float | None  # N, only for the tiered_neighbour_at_N rules
    payout_days: int
    missed_days: int
    extra_days: int
    missed_inr: float
    extra_inr: float
    total_inr: float
    cost_per_year_per_1000_policies_inr: int


class Era5Comparison(BaseModel):
    pin_days_compared: int
    first_date: date
    last_date: date
    heavy_mm: float
    imd_heavy_pin_days: int
    era5_also_heavy: int
    era5_heavy_pin_days: int
    imd_also_heavy: int
    median_imd_mm_on_imd_heavy_days: float | None
    median_era5_mm_on_imd_heavy_days: float | None
    daily_correlation: float


class RulesCompareOut(BaseModel):
    policies: int
    first_year: int
    last_year: int
    years: int
    how_missed_is_defined: str
    yardstick_payout_days: int
    local_thresholds_mm: dict[str, float]
    rules: list[RuleRow]
    era5_comparison: Era5Comparison | None  # None = no ERA5 history in the database
