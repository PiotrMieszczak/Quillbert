"""Citations to sources outside the index keep a snapshot (ADR-0031, #160)

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-04

A passage from a GM's MCP connection has no chunk: chunk_id is null, and the
source's name, its label and the passage (quote) are stored on the citation.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column("citation", "chunk_id", nullable=True)
    op.add_column("citation", sa.Column("filename", sa.Text(), nullable=True))
    op.add_column("citation", sa.Column("attribution", sa.Text(), nullable=True))


def downgrade() -> None:
    op.execute("DELETE FROM citation WHERE chunk_id IS NULL")
    op.drop_column("citation", "attribution")
    op.drop_column("citation", "filename")
    op.alter_column("citation", "chunk_id", nullable=False)
