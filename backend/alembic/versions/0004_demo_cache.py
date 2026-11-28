"""Add the demo_cache table.

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-28

The hosted demo cannot keep the ~500 MB of IMD files, so answers that need them
(20-year backtests, neighbour mismatch, the rule comparison, old rain maps) are
computed once on a PC that has the files and stored here as JSON.
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "demo_cache",
        sa.Column("key", sa.String(100), primary_key=True),
        sa.Column("payload", JSONB, nullable=False),
        sa.Column("built_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("demo_cache")
