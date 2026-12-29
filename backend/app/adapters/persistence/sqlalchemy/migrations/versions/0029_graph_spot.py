"""Where the GM put each record on the mind map (#304, ADR-0050)

Revision ID: 0029
Revises: 0028
Create Date: 2026-12-29

The record is polymorphic, as on `relationship`, so it carries no foreign key; deleting
the record removes its spot in the application.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0029"
down_revision: str | None = "0028"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "graph_spot",
        sa.Column("campaign_id", sa.Text(), nullable=False),
        sa.Column("record_type", sa.Text(), nullable=False),
        sa.Column("record_id", sa.Integer(), nullable=False),
        sa.Column("x", sa.Float(), nullable=False),
        sa.Column("y", sa.Float(), nullable=False),
        sa.CheckConstraint(
            "record_type IN ('character', 'faction', 'quest', 'region')",
            name=op.f("ck_graph_spot_record_type"),
        ),
        sa.ForeignKeyConstraint(
            ["campaign_id"],
            ["campaign.id"],
            name=op.f("fk_graph_spot_campaign_id_campaign"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "campaign_id", "record_type", "record_id", name=op.f("pk_graph_spot")
        ),
    )
    # Closed to the Supabase Data API, like every public table (0008).
    op.execute("ALTER TABLE graph_spot ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("graph_spot")
