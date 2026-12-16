"""Species and appearance on character

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-16

`species` and `appearance` (a physical description only) on every character, so a
portrait draws what the character looks like rather than their story (#234).
Both are optional text; existing rows get null.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0022"
down_revision: str | None = "0021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("character", sa.Column("species", sa.Text(), nullable=True))
    op.add_column("character", sa.Column("appearance", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("character", "appearance")
    op.drop_column("character", "species")
