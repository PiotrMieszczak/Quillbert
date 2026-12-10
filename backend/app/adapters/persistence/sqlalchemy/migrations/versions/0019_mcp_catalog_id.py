"""MCP connection: its catalog entry (#195) and the GM's description (#196)

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-10

No foreign key: the catalog is a constant in the code (ADR-0031 decision 2).
The description is what the router reads about the source (ADR-0035).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("mcp_server", sa.Column("catalog_id", sa.Text(), nullable=True))
    op.add_column("mcp_server", sa.Column("description", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("mcp_server", "description")
    op.drop_column("mcp_server", "catalog_id")
