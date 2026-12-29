"""Connections between two records of a campaign (#151, ADR-0047)

Revision ID: 0028
Revises: 0027
Create Date: 2026-12-29

The ends are polymorphic, as on `map_marker`, so they carry no foreign key; deleting a
record removes its connections in the application. The ends are stored in one fixed
order, which is what makes the unique constraint cover an undirected pair (DEC-003).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0028"
down_revision: str | None = "0027"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ENDS = "('character', 'faction', 'quest', 'region')"


def upgrade() -> None:
    op.create_table(
        "relationship",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("campaign_id", sa.Text(), nullable=False),
        sa.Column("source_type", sa.Text(), nullable=False),
        sa.Column("source_id", sa.Integer(), nullable=False),
        sa.Column("target_type", sa.Text(), nullable=False),
        sa.Column("target_id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("label", sa.Text(), nullable=True),
        sa.CheckConstraint(
            f"source_type IN {ENDS} AND target_type IN {ENDS}",
            name=op.f("ck_relationship_end_types"),
        ),
        sa.CheckConstraint(
            "(source_type, source_id) < (target_type, target_id)",
            name=op.f("ck_relationship_end_order"),
        ),
        sa.CheckConstraint(
            "kind IN ('ally', 'enemy', 'family', 'professional', 'neutral')",
            name=op.f("ck_relationship_kind"),
        ),
        sa.ForeignKeyConstraint(
            ["campaign_id"],
            ["campaign.id"],
            name=op.f("fk_relationship_campaign_id_campaign"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_relationship")),
        # Leads with campaign_id, so it also serves the list by campaign.
        sa.UniqueConstraint(
            "campaign_id",
            "source_type",
            "source_id",
            "target_type",
            "target_id",
            name="uq_relationship_pair",
        ),
    )
    # Closed to the Supabase Data API, like every public table (0008).
    op.execute("ALTER TABLE relationship ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("relationship")
