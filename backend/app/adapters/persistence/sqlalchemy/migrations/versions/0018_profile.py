"""GM profile: display name, table name, avatar, style guide (#190, #192)

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-10

No email column: Supabase Auth owns the address and the token carries it, so a copy
here could only go stale.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "profile",
        sa.Column("user_id", sa.Text(), nullable=False),
        sa.Column("display_name", sa.Text(), nullable=False),
        sa.Column("table_name", sa.Text(), nullable=True),
        sa.Column("avatar_key", sa.Text(), nullable=True),
        sa.Column("style_guide", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_profile")),
    )
    # Closed to the Supabase Data API, like every public table (0008).
    op.execute("ALTER TABLE profile ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("profile")
