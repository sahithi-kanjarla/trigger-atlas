"""Database connection setup, shared by the API, the seed script and (later) Airflow."""
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import DATABASE_URL

# The engine owns a pool of connections to Postgres.
# pool_pre_ping: test a connection before using it, so a Postgres restart doesn't cause errors.
# connect_timeout: give up after 5 s instead of hanging if the database is down.
engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    connect_args={"connect_timeout": 5},
)

# A Session is one unit of work: query, add objects, then commit or roll back.
SessionLocal = sessionmaker(bind=engine)


def get_session():
    """FastAPI dependency: one session per request, always closed afterwards.
    Tests replace it with a session on the test database (see tests/conftest.py)."""
    with SessionLocal() as session:
        yield session


class Base(DeclarativeBase):
    """Parent class for all table models in models.py."""
