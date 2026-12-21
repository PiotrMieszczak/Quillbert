"""Regions: the campaign's places, nested at any scale (#250)

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-21

One table at every scale (DEC-006). A place points at the place it sits in; the repo
moves a deleted region's places up to its parent, and the FK's SET NULL is a safety
net. `is_notable` surfaces a place on its ancestors' pages. A quest may be set in a
region; deleting the region leaves the quest set nowhere. `image_path` is deferred.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0024"
down_revision: str | None = "0023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "region",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("campaign_id", sa.Text(), nullable=False),
        sa.Column("parent_region_id", sa.Integer(), nullable=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("is_notable", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("read_aloud", sa.Text(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "tags", postgresql.ARRAY(sa.Text()), server_default="{}", nullable=False
        ),
        sa.CheckConstraint(
            "kind IN ('realm', 'settlement', 'district', 'site', 'building', "
            "'wilderness')",
            name=op.f("ck_region_kind"),
        ),
        sa.ForeignKeyConstraint(
            ["campaign_id"],
            ["campaign.id"],
            name=op.f("fk_region_campaign_id_campaign"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["parent_region_id"],
            ["region.id"],
            name=op.f("fk_region_parent_region_id_region"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_region")),
    )
    op.create_index(op.f("ix_region_campaign_id"), "region", ["campaign_id"])
    op.create_index(op.f("ix_region_parent_region_id"), "region", ["parent_region_id"])
    # Closed to the Supabase Data API, like every public table (0008).
    op.execute("ALTER TABLE region ENABLE ROW LEVEL SECURITY")

    op.add_column("quest", sa.Column("region_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        op.f("fk_quest_region_id_region"),
        "quest",
        "region",
        ["region_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_quest_region_id"), "quest", ["region_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_quest_region_id"), table_name="quest")
    op.drop_constraint(op.f("fk_quest_region_id_region"), "quest", type_="foreignkey")
    op.drop_column("quest", "region_id")
    op.drop_table("region")
