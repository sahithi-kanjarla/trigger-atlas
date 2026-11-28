"""API endpoints for the insurance engine: policies, payouts, review queue, replay.

Each endpoint receives a database session through Depends(get_session), so tests can
swap in a test database without changing this code.
"""
from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import DEMO_MODE
from app.db import get_session
from app.insights import imd_grid
from app.models import Payout, Policy, Product, ReviewItem
from app.payout_rules import NO_PAYOUT, PAY, REVIEW
from app.pipeline.evaluate_policies import OFFICIAL_SOURCE, evaluate
from app.pipeline.locations import pincode_areas, pincode_coords
from app.schemas import (
    PayoutOut,
    PincodeOut,
    PolicyCreate,
    PolicyOut,
    ProductOut,
    ReplayOut,
    ReplayRow,
    ReplaySummary,
    ReviewItemOut,
)

router = APIRouter()


@router.get("/products", response_model=list[ProductOut])
def list_products(session: Session = Depends(get_session)):
    return session.scalars(select(Product).order_by(Product.id)).all()


@router.get("/pincodes", response_model=list[PincodeOut])
def list_pincodes():
    """The Hyderabad PIN codes policies can use, each with the IMD cell its rain comes
    from. Several PINs share one cell, so they always get the same rain number."""
    areas = pincode_areas()
    rows = []
    for pin, point in sorted(pincode_coords().items()):
        cell_lat, cell_lon = imd_grid.cell_centre(*imd_grid.cell_index(point.lat, point.lon))
        rows.append(PincodeOut(pincode=pin, area=areas[pin], lat=point.lat, lon=point.lon,
                               cell_lat=cell_lat, cell_lon=cell_lon, cell_size_deg=imd_grid.STEP))
    return rows


@router.post("/policies", response_model=PolicyOut, status_code=201)
def create_policy(body: PolicyCreate, session: Session = Depends(get_session)):
    """Create a policy. The PIN code must be one we fetch weather for, otherwise
    the policy could never be evaluated and would sit in review forever."""
    if DEMO_MODE:
        # The hosted demo is public: don't let strangers write to its database.
        raise HTTPException(403, "The live demo is read-only. Run the project locally to add policies.")
    if session.get(Product, body.product_id) is None:
        raise HTTPException(422, f"No product with id {body.product_id}")
    known_pins = pincode_coords()
    if body.pincode not in known_pins:
        raise HTTPException(
            422, f"No weather point for PIN {body.pincode}. Supported: {', '.join(sorted(known_pins))}"
        )
    policy = Policy(**body.model_dump())
    session.add(policy)
    session.commit()
    session.refresh(policy)  # load the id the database assigned
    return policy


@router.get("/policies", response_model=list[PolicyOut])
def list_policies(
    active_on: date | None = Query(None, description="Only policies in force on this date"),
    session: Session = Depends(get_session),
):
    query = select(Policy).order_by(Policy.id)
    if active_on:
        query = query.where(Policy.start_date <= active_on, Policy.end_date >= active_on)
    return session.scalars(query).all()


@router.get("/payouts", response_model=list[PayoutOut])
def list_payouts(
    day: date | None = Query(None, alias="date", description="IMD rain day; leave empty for all"),
    session: Session = Depends(get_session),
):
    query = (
        select(Payout, Policy.holder_name, Policy.pincode)
        .join(Policy, Payout.policy_id == Policy.id)
        .order_by(Payout.date.desc(), Payout.policy_id)
    )
    if day:
        query = query.where(Payout.date == day)
    return [
        PayoutOut(
            id=p.id, policy_id=p.policy_id, holder_name=name, pincode=pin,
            date=p.date, rain_mm=p.rain_mm, amount=p.amount, created_at=p.created_at,
        )
        for p, name, pin in session.execute(query).all()
    ]


@router.get("/review-queue", response_model=list[ReviewItemOut])
def list_review_queue(
    day: date | None = Query(None, alias="date", description="IMD rain day; leave empty for all"),
    session: Session = Depends(get_session),
):
    query = (
        select(ReviewItem, Policy.holder_name, Policy.pincode)
        .join(Policy, ReviewItem.policy_id == Policy.id)
        .order_by(ReviewItem.date.desc(), ReviewItem.policy_id)
    )
    if day:
        query = query.where(ReviewItem.date == day)
    return [
        ReviewItemOut(
            id=r.id, policy_id=r.policy_id, holder_name=name, pincode=pin,
            date=r.date, reason=r.reason, created_at=r.created_at,
        )
        for r, name, pin in session.execute(query).all()
    ]


@router.get("/replay", response_model=ReplayOut)
def replay(
    day: date = Query(..., alias="date", description="Any past IMD rain day, e.g. 2020-10-14"),
    session: Session = Depends(get_session),
):
    """Dry run: which policies WOULD have paid on this day. Writes nothing.

    Every policy is checked, even ones not in force on that date ("what if today's
    policies had existed then?"); active_on_date says which were really in force.
    """
    if day > date.today():
        raise HTTPException(422, "Replay needs a past date")

    # evaluate() only reads. We also never commit this session, as a second safety net.
    results = evaluate(session, day, only_active=False)
    rows = [
        ReplayRow(
            policy_id=r.policy.id, holder_name=r.policy.holder_name, pincode=r.policy.pincode,
            active_on_date=r.active, outcome=r.decision.outcome, rain_mm=r.decision.rain_mm,
            amount=r.decision.amount, reason=r.decision.reason,
        )
        for r in results
    ]
    paying = [row for row in rows if row.outcome == PAY]
    previous_day = day - timedelta(days=1)
    return ReplayOut(
        date=day,
        source=OFFICIAL_SOURCE,
        rain_window=f"IMD day {day}: rain from 08:30 IST on {previous_day} to 08:30 IST on {day}",
        dry_run=True,
        summary=ReplaySummary(
            policies=len(rows),
            would_pay=len(paying),
            total_amount=sum((row.amount for row in paying), Decimal(0)),
            no_payout=sum(1 for row in rows if row.outcome == NO_PAYOUT),
            needs_review=sum(1 for row in rows if row.outcome == REVIEW),
        ),
        results=rows,
    )
