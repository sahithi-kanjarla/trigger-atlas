"""Add data-quality columns to readings, and an index on readings.date.

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-27

qc_status: 'unchecked' (just fetched), 'ok' (passed validation) or 'flagged'.
qc_reason: why a reading was flagged, e.g. 'missing rain'. NULL when not flagged.
The payout step (later phase) will pay only on 'ok' readings and send the rest to review.
The date index makes "all readings for day X" fast, which every pipeline step asks.
"""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "readings",
        sa.Column("qc_status", sa.String(10), server_default="unchecked", nullable=False),
    )
    op.add_column("readings", sa.Column("qc_reason", sa.String(200), nullable=True))
    op.create_index("ix_readings_date", "readings", ["date"])


def downgrade() -> None:
    op.drop_index("ix_readings_date", table_name="readings")
    op.drop_column("readings", "qc_reason")
    op.drop_column("readings", "qc_status")
