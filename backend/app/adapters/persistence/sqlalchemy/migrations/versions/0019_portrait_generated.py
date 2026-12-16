"""Portrait generated flag on character

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-16

True when the portrait is an image-model draft the GM accepted (ADR-0036), so the
app can mark it as AI-generated. Every existing portrait was uploaded: false.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "character",
        sa.Column(
            "portrait_generated",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )


def downgrade() -> None:
    op.drop_column("character", "portrait_generated")
