"""Finish reason on message: why the provider stopped

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-15

"length" means the token ceiling cut the reply, which the panel says (#220). Null on
user messages and on replies written before this column.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("message", sa.Column("finish_reason", sa.Text()))


def downgrade() -> None:
    op.drop_column("message", "finish_reason")
