"""An NPC's voice, and talks held in character (#229, ADR-0051)

Revision ID: 0030
Revises: 0028
Create Date: 2026-12-29

`character.voice` is how the NPC speaks and moves, optional text. A conversation gets
an optional `character_id`: set, it is an in-character talk with that NPC, and it
goes when the NPC does. Existing conversations stay Quillbert's own (null).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0030"
down_revision: str | None = "0028"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("character", sa.Column("voice", sa.Text(), nullable=True))
    op.add_column(
        "conversation", sa.Column("character_id", sa.Integer(), nullable=True)
    )
    op.create_foreign_key(
        op.f("fk_conversation_character_id_character"),
        "conversation",
        "character",
        ["character_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index(
        op.f("ix_conversation_character_id"), "conversation", ["character_id"]
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_conversation_character_id"), table_name="conversation")
    op.drop_constraint(
        op.f("fk_conversation_character_id_character"),
        "conversation",
        type_="foreignkey",
    )
    op.drop_column("conversation", "character_id")
    op.drop_column("character", "voice")
