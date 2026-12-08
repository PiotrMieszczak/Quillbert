"""Campaign atlas: maps and markers (#177, #178, #179)

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-07

A marker's x and y are fractions of the image (ADR-0032). target_type/target_id has no
foreign key: it points at one of several tables.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _campaign(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["campaign_id"],
        ["campaign.id"],
        name=op.f(f"fk_{table}_campaign_id_campaign"),
        ondelete="CASCADE",
    )


def _map(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["map_id"], ["map.id"], name=op.f(f"fk_{table}_map_id_map"), ondelete="CASCADE"
    )


def upgrade() -> None:
    op.create_table(
        "map",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("campaign_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(collation="C"), nullable=False),
        sa.Column("image_path", sa.Text(), nullable=True),
        sa.Column("source_document_id", sa.Integer(), nullable=True),
        _campaign("map"),
        sa.ForeignKeyConstraint(
            ["source_document_id"],
            ["document.id"],
            name=op.f("fk_map_source_document_id_document"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_map")),
    )
    op.create_index(op.f("ix_map_campaign_id"), "map", ["campaign_id"])

    op.create_table(
        "map_marker",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("campaign_id", sa.Text(), nullable=False),
        sa.Column("map_id", sa.Integer(), nullable=False),
        sa.Column("x", sa.Float(), nullable=False),
        sa.Column("y", sa.Float(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("icon", sa.Text(), nullable=True),
        sa.Column("color", sa.Text(), nullable=True),
        sa.Column(
            "tags", postgresql.ARRAY(sa.Text()), server_default="{}", nullable=False
        ),
        sa.Column("target_type", sa.Text(), nullable=True),
        sa.Column("target_id", sa.Integer(), nullable=True),
        sa.CheckConstraint(
            "x BETWEEN 0 AND 1 AND y BETWEEN 0 AND 1",
            name=op.f("ck_map_marker_position"),
        ),
        sa.CheckConstraint(
            "target_type IN ('character', 'faction', 'map')",
            name=op.f("ck_map_marker_target_type"),
        ),
        _campaign("map_marker"),
        _map("map_marker"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_map_marker")),
    )
    op.create_index(op.f("ix_map_marker_campaign_id"), "map_marker", ["campaign_id"])
    op.create_index(op.f("ix_map_marker_map_id"), "map_marker", ["map_id"])

    # Closed to the Supabase Data API, like every public table (0008).
    for table in ("map", "map_marker"):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("map_marker")
    op.drop_table("map")
