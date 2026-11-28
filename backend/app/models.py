"""Database tables as Python classes (SQLAlchemy ORM).

Type choices:
- Money uses Numeric (exact decimals). Float can't store values like 0.1 exactly.
- lat/lon use Numeric(7, 4) so the same point always compares equal. That matters
  for the unique constraint on readings; floats can differ in the last digit.
- Weather values use Float: they are measurements, and tiny rounding doesn't matter.
"""
from datetime import date as date_type
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Reading(Base):
    """One day of weather at one point, from one source (e.g. 'imd' or 'open_meteo')."""

    __tablename__ = "readings"
    # Re-fetching the same source/place/day must update the row, not add a duplicate.
    __table_args__ = (UniqueConstraint("source", "lat", "lon", "date", name="uq_readings_source_point_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    source: Mapped[str] = mapped_column(String(20))
    lat: Mapped[Decimal] = mapped_column(Numeric(7, 4))
    lon: Mapped[Decimal] = mapped_column(Numeric(7, 4))
    pincode: Mapped[str | None] = mapped_column(String(6), index=True)
    date: Mapped[date_type] = mapped_column(Date, index=True)
    # Nullable: a source may be missing a value. Missing data goes to review, never to payout.
    rain_mm: Mapped[float | None] = mapped_column(Float)
    temp_c: Mapped[float | None] = mapped_column(Float)
    cloud_pct: Mapped[float | None] = mapped_column(Float)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Set by the validate step: 'unchecked' -> 'ok' or 'flagged' (with a reason).
    qc_status: Mapped[str] = mapped_column(String(10), server_default="unchecked")
    qc_reason: Mapped[str | None] = mapped_column(String(200))


class Product(Base):
    """An insurance product: which peril it covers and its payout tiers."""

    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    peril: Mapped[str] = mapped_column(String(50))
    # Example: [{"min_rain_mm": 80, "payout_inr": 300}, {"min_rain_mm": 120, "payout_inr": 600}]
    tiers: Mapped[list] = mapped_column(JSONB)


class Policy(Base):
    """One person's cover: who, where (PIN code), which product, and for which dates."""

    __tablename__ = "policies"
    __table_args__ = (CheckConstraint("end_date >= start_date", name="ck_policies_dates"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    holder_name: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(50))
    pincode: Mapped[str] = mapped_column(String(6), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    start_date: Mapped[date_type] = mapped_column(Date)
    end_date: Mapped[date_type] = mapped_column(Date)
    premium: Mapped[Decimal] = mapped_column(Numeric(10, 2))


class Payout(Base):
    """A recorded payout. No real money moves; this is only the record."""

    __tablename__ = "payouts"
    # The idempotency guarantee: at most ONE payout per policy per day, enforced by the database.
    __table_args__ = (UniqueConstraint("policy_id", "date", name="uq_payouts_policy_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    policy_id: Mapped[int] = mapped_column(ForeignKey("policies.id"))
    date: Mapped[date_type] = mapped_column(Date)
    rain_mm: Mapped[float] = mapped_column(Float)
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReviewItem(Base):
    """A policy-day that couldn't be decided automatically (missing or implausible data)."""

    __tablename__ = "review_queue"
    # Same idea as payouts: re-running the pipeline must not queue the same case twice.
    __table_args__ = (UniqueConstraint("policy_id", "date", name="uq_review_policy_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    policy_id: Mapped[int] = mapped_column(ForeignKey("policies.id"))
    date: Mapped[date_type] = mapped_column(Date)
    reason: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DemoCache(Base):
    """Pre-computed API answers for the hosted demo, which has no IMD files (see app/demo/).

    key says what the answer is, e.g. "rules_compare", "backtest:43:47" (IMD cell row 43,
    column 47) or "rain_day:2020-10-14" (one day's full IMD grid). payload is the JSON.
    """

    __tablename__ = "demo_cache"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    payload: Mapped[dict | list] = mapped_column(JSONB)
    built_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
