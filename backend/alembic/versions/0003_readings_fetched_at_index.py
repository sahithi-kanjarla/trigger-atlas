"""Add an index on readings.fetched_at.

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-28

GET /rules/compare caches its answer and asks "when was the newest reading stored?"
(max(fetched_at)) to know if the cache is still fresh. Without an index Postgres reads
every row to answer; with it, it jumps straight to the last entry.
"""
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_readings_fetched_at", "readings", ["fetched_at"])


def downgrade() -> None:
    op.drop_index("ix_readings_fetched_at", table_name="readings")
