"""Quests: the campaign's quest log (#249)

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-21

Only the title is required. A subquest points at its parent; the repo moves
subquests up before deleting a parent, and the FK's SET NULL is a safety net. A
deleted character leaves its quests without a giver. The tile's colour and glyph are
drawn by the client from status and title, so neither is stored (DEC-017).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0023"
down_revision: str | None = "0022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "quest",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("campaign_id", sa.Text(), nullable=False),
        sa.Column("parent_quest_id", sa.Integer(), nullable=True),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("reward", sa.Text(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("steps_done", sa.Integer(), nullable=False),
        sa.Column("steps_total", sa.Integer(), nullable=False),
        sa.Column("giver_character_id", sa.Integer(), nullable=True),
        sa.CheckConstraint(
            "status IN ('available', 'inprogress', 'completed', 'failed', 'inactive')",
            name=op.f("ck_quest_status"),
        ),
        sa.CheckConstraint(
            "steps_total BETWEEN 0 AND 99 AND steps_done BETWEEN 0 AND steps_total",
            name=op.f("ck_quest_steps"),
        ),
        sa.ForeignKeyConstraint(
            ["campaign_id"],
            ["campaign.id"],
            name=op.f("fk_quest_campaign_id_campaign"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["parent_quest_id"],
            ["quest.id"],
            name=op.f("fk_quest_parent_quest_id_quest"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["giver_character_id"],
            ["character.id"],
            name=op.f("fk_quest_giver_character_id_character"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_quest")),
    )
    op.create_index(op.f("ix_quest_campaign_id"), "quest", ["campaign_id"])
    op.create_index(op.f("ix_quest_parent_quest_id"), "quest", ["parent_quest_id"])
    op.create_index(
        op.f("ix_quest_giver_character_id"), "quest", ["giver_character_id"]
    )
    # Closed to the Supabase Data API, like every public table (0008).
    op.execute("ALTER TABLE quest ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("quest")
