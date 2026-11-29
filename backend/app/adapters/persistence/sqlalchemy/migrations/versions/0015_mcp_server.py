"""MCP connections: a GM's read-only knowledge sources (ADR-0031, #159)

Revision ID: 0015
Revises: 0014
Create Date: 2026-11-29

mcp_server is owned by a GM, not a campaign. campaign_mcp_server holds the
per-campaign switch: a row is on, no row is off. The token is stored sealed.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "mcp_server",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("owner_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("sealed_token", sa.Text(), nullable=True),
        sa.Column(
            "tools", postgresql.ARRAY(sa.Text()), server_default="{}", nullable=False
        ),
        sa.Column("consented_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_mcp_server")),
    )
    op.create_index(
        op.f("ix_mcp_server_owner_id"), "mcp_server", ["owner_id"], unique=False
    )
    op.create_table(
        "campaign_mcp_server",
        sa.Column("mcp_server_id", sa.Integer(), nullable=False),
        sa.Column("campaign_id", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(
            ["mcp_server_id"],
            ["mcp_server.id"],
            name=op.f("fk_campaign_mcp_server_mcp_server_id_mcp_server"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["campaign_id"],
            ["campaign.id"],
            name=op.f("fk_campaign_mcp_server_campaign_id_campaign"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "mcp_server_id", "campaign_id", name=op.f("pk_campaign_mcp_server")
        ),
    )
    op.create_index(
        op.f("ix_campaign_mcp_server_campaign_id"),
        "campaign_mcp_server",
        ["campaign_id"],
        unique=False,
    )
    # Closed to the Supabase Data API, like every public table (0008).
    op.execute("ALTER TABLE mcp_server ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE campaign_mcp_server ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("campaign_mcp_server")
    op.drop_table("mcp_server")
