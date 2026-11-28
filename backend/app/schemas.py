"""Pydantic models: the exact shape of what the API accepts and returns.

FastAPI uses them to reject bad input with a clear 422 error before our code runs,
and to document every endpoint at http://localhost:8000/docs.
Money is Decimal, which appears in JSON as a string like "300.00" so it stays exact.
"""
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class PolicyCreate(BaseModel):
    holder_name: str = Field(min_length=1, max_length=100)
    role: str = Field(min_length=1, max_length=50, examples=["delivery rider"])
    pincode: str = Field(pattern=r"^\d{6}$", examples=["500081"])
    product_id: int
    start_date: date
    end_date: date
    premium: Decimal = Field(gt=0, max_digits=10, decimal_places=2)

    @model_validator(mode="after")
    def end_not_before_start(self):
        if self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date")
        return self


class PolicyOut(BaseModel):
    # from_attributes: build this from a SQLAlchemy object (policy.id, policy.pincode, ...).
    model_config = ConfigDict(from_attributes=True)

    id: int
    holder_name: str
    role: str
    pincode: str
    product_id: int
    start_date: date
    end_date: date
    premium: Decimal


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    peril: str
    tiers: list[dict]  # [{"min_rain_mm": 80, "payout_inr": 300}, ...]


class PincodeOut(BaseModel):
    pincode: str
    area: str
    lat: float
    lon: float
    cell_lat: float  # centre of the 0.25 degree IMD cell this PIN's rain is read from
    cell_lon: float
    cell_size_deg: float


class PayoutOut(BaseModel):
    id: int
    policy_id: int
    holder_name: str
    pincode: str
    date: date
    rain_mm: float
    amount: Decimal
    created_at: datetime


class ReviewItemOut(BaseModel):
    id: int
    policy_id: int
    holder_name: str
    pincode: str
    date: date
    reason: str
    created_at: datetime


class ReplayRow(BaseModel):
    policy_id: int
    holder_name: str
    pincode: str
    active_on_date: bool  # False = the policy didn't exist then; shown as "what if"
    outcome: str  # "pay", "no_payout" or "review"
    rain_mm: float | None
    amount: Decimal
    reason: str | None


class ReplaySummary(BaseModel):
    policies: int
    would_pay: int
    total_amount: Decimal
    no_payout: int
    needs_review: int


class ReplayOut(BaseModel):
    date: date
    source: str
    rain_window: str  # which 24 hours "this date" means for IMD
    dry_run: bool  # always True: replay never writes
    summary: ReplaySummary
    results: list[ReplayRow]
