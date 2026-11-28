"""Shared test setup. pytest loads this file automatically.

Database tests use a SEPARATE database, trigger_atlas_test, on the same Postgres
server, so they can never touch your real policies or payouts. It is created and
migrated (alembic upgrade head) once per test run, and every test starts from
empty tables.
"""
import os
import subprocess
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker

from app.config import DATABASE_URL
from app.db import get_session
from app.main import app
from app.models import Policy, Product, Reading
from app.pipeline.locations import pincode_coords

TEST_DB_NAME = "trigger_atlas_test"
BACKEND_DIR = Path(__file__).resolve().parent.parent

TIERS = [
    {"min_rain_mm": 80, "payout_inr": 300},
    {"min_rain_mm": 120, "payout_inr": 600},
    {"min_rain_mm": 150, "payout_inr": 1000},
]
# The day most tests evaluate, and a cover period that includes it.
DAY = date(2026, 10, 14)
COVER_START, COVER_END = date(2026, 6, 1), date(2027, 5, 31)


@pytest.fixture(scope="session")
def test_engine():
    main_url = make_url(DATABASE_URL)
    test_url = main_url.set(database=TEST_DB_NAME)

    # CREATE DATABASE can't run inside a transaction, hence AUTOCOMMIT.
    admin = create_engine(main_url, isolation_level="AUTOCOMMIT", connect_args={"connect_timeout": 5})
    try:
        with admin.connect() as conn:
            exists = conn.scalar(text("SELECT 1 FROM pg_database WHERE datname = :name"), {"name": TEST_DB_NAME})
            if not exists:
                conn.execute(text(f'CREATE DATABASE "{TEST_DB_NAME}"'))
    except OperationalError:
        pytest.skip("Postgres is not reachable; start it with: docker compose up -d postgres")
    finally:
        admin.dispose()

    # Build the schema with our real migrations, so tests also prove the migrations work.
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_DIR,
        env={**os.environ, "DATABASE_URL": test_url.render_as_string(hide_password=False)},
        check=True,
    )
    engine = create_engine(test_url)
    yield engine
    engine.dispose()


@pytest.fixture
def session(test_engine):
    """A session on the test database, with every table emptied first."""
    with test_engine.begin() as conn:
        conn.execute(text("TRUNCATE readings, payouts, review_queue, policies, products, demo_cache RESTART IDENTITY CASCADE"))
    with sessionmaker(bind=test_engine)() as s:
        yield s


@pytest.fixture
def make_policy(session):
    """make_policy(pincode=..., start=..., end=...) -> a saved Policy on the tiered product."""
    product = Product(name="Test Tiered", peril="excess_rainfall", tiers=TIERS)
    session.add(product)
    session.flush()

    def _make(pincode="500081", start=COVER_START, end=COVER_END, holder_name="Ravi Kumar"):
        policy = Policy(
            holder_name=holder_name, role="delivery rider", pincode=pincode, product_id=product.id,
            start_date=start, end_date=end, premium=Decimal("699"),
        )
        session.add(policy)
        session.commit()
        return policy

    return _make


@pytest.fixture
def add_reading(session):
    """add_reading("500081", 95.0) -> saves an IMD reading for that PIN on DAY."""

    def _add(pincode, rain_mm, qc_status="ok", qc_reason=None, day=DAY, source="imd"):
        point = pincode_coords()[pincode]
        reading = Reading(
            source=source, lat=point.lat, lon=point.lon, pincode=pincode, date=day,
            rain_mm=rain_mm, qc_status=qc_status, qc_reason=qc_reason,
        )
        session.add(reading)
        session.commit()
        return reading

    return _add


@pytest.fixture
def client(session):
    """An API client whose endpoints use the test database session."""
    app.dependency_overrides[get_session] = lambda: session
    yield TestClient(app)
    app.dependency_overrides.clear()
