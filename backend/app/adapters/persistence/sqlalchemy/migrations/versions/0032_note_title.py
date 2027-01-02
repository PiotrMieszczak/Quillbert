"""A saved note's title (#350, ADR-0061)

Revision ID: 0032
Revises: 0031
Create Date: 2027-01-02

A note is a document with `source` = 'note'; the title is as the game master wrote
it, which the file name cannot hold. Null for every other document.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0032"
down_revision: str | None = "0031"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("document", sa.Column("title", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("document", "title")
