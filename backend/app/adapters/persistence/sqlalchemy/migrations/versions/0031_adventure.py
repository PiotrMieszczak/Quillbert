"""Written adventures, their hooks, scenes and cast (#219, ADR-0054)

Revision ID: 0031
Revises: 0030
Create Date: 2026-12-29

An adventure is saved whole, so its hooks, scenes and cast go with it. A deleted
region, character or faction leaves the adventure standing without it. A quest may
belong to one adventure and outlives it.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0031"
down_revision: str | None = "0030"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _fk(table: str, column: str, target: str, ondelete: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column],
        [f"{target}.id"],
        name=op.f(f"fk_{table}_{column}_{target}"),
        ondelete=ondelete,
    )


def upgrade() -> None:
    op.create_table(
        "adventure",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("campaign_id", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("premise", sa.Text(), nullable=True),
        sa.Column("background", sa.Text(), nullable=True),
        sa.Column("timeline", sa.Text(), nullable=True),
        sa.Column("endings", sa.ARRAY(sa.Text()), server_default="{}", nullable=False),
        sa.Column("level_range", sa.Text(), nullable=True),
        sa.Column("region_id", sa.Integer(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("source_document_id", sa.Integer(), nullable=True),
        sa.CheckConstraint(
            "status IN ('draft', 'ready', 'running', 'completed', 'abandoned')",
            name=op.f("ck_adventure_status"),
        ),
        _fk("adventure", "campaign_id", "campaign", "CASCADE"),
        _fk("adventure", "region_id", "region", "SET NULL"),
        _fk("adventure", "source_document_id", "document", "SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_adventure")),
    )
    op.create_index(op.f("ix_adventure_campaign_id"), "adventure", ["campaign_id"])
    op.create_index(op.f("ix_adventure_region_id"), "adventure", ["region_id"])

    op.create_table(
        "hook",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("adventure_id", sa.Integer(), nullable=False),
        sa.Column("ordinal", sa.Integer(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("motivation", sa.Text(), nullable=True),
        sa.Column("is_proactive", sa.Boolean(), nullable=False),
        sa.CheckConstraint(
            "kind IN ('combat', 'exploration', 'investigation', 'social')",
            name=op.f("ck_hook_kind"),
        ),
        _fk("hook", "adventure_id", "adventure", "CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_hook")),
    )
    op.create_index(op.f("ix_hook_adventure_id"), "hook", ["adventure_id"])

    op.create_table(
        "scene",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("adventure_id", sa.Integer(), nullable=False),
        sa.Column("ordinal", sa.Integer(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("purpose", sa.Text(), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("read_aloud", sa.Text(), nullable=True),
        sa.Column("gm_notes", sa.Text(), nullable=True),
        sa.Column("region_id", sa.Integer(), nullable=True),
        sa.Column("is_optional", sa.Boolean(), nullable=False),
        _fk("scene", "adventure_id", "adventure", "CASCADE"),
        _fk("scene", "region_id", "region", "SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_scene")),
    )
    op.create_index(op.f("ix_scene_adventure_id"), "scene", ["adventure_id"])
    op.create_index(op.f("ix_scene_region_id"), "scene", ["region_id"])

    for table, target in (
        ("adventure_character", "character"),
        ("adventure_faction", "faction"),
    ):
        column = f"{target}_id"
        op.create_table(
            table,
            sa.Column("adventure_id", sa.Integer(), nullable=False),
            sa.Column(column, sa.Integer(), nullable=False),
            sa.Column("ordinal", sa.Integer(), nullable=False),
            sa.Column("role", sa.Text(), nullable=True),
            _fk(table, "adventure_id", "adventure", "CASCADE"),
            _fk(table, column, target, "CASCADE"),
            sa.PrimaryKeyConstraint("adventure_id", column, name=op.f(f"pk_{table}")),
        )
        op.create_index(op.f(f"ix_{table}_{column}"), table, [column])

    op.add_column("quest", sa.Column("adventure_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        op.f("fk_quest_adventure_id_adventure"),
        "quest",
        "adventure",
        ["adventure_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_quest_adventure_id"), "quest", ["adventure_id"])

    # Closed to the Supabase Data API, like every public table (0008).
    for table in (
        "adventure",
        "hook",
        "scene",
        "adventure_character",
        "adventure_faction",
    ):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index(op.f("ix_quest_adventure_id"), table_name="quest")
    op.drop_constraint(
        op.f("fk_quest_adventure_id_adventure"), "quest", type_="foreignkey"
    )
    op.drop_column("quest", "adventure_id")
    for table in ("adventure_faction", "adventure_character", "scene", "hook"):
        op.drop_table(table)
    op.drop_table("adventure")
