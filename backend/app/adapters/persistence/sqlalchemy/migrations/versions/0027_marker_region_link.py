"""A map marker may link to a region (#182, ADR-0032 POS-002)

Revision ID: 0027
Revises: 0025
Create Date: 2026-12-27

0026 is the sessions migration (#276), still in review: whichever of the two merges
second points its down_revision at the other.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0027"
down_revision: str | None = "0025"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NAME = op.f("ck_map_marker_target_type")


def upgrade() -> None:
    op.drop_constraint(NAME, "map_marker", type_="check")
    op.create_check_constraint(
        NAME, "map_marker", "target_type IN ('character', 'faction', 'map', 'region')"
    )


def downgrade() -> None:
    # The old constraint has no room for a region link; the pins stay.
    op.execute(
        "UPDATE map_marker SET target_type = NULL, target_id = NULL"
        " WHERE target_type = 'region'"
    )
    op.drop_constraint(NAME, "map_marker", type_="check")
    op.create_check_constraint(
        NAME, "map_marker", "target_type IN ('character', 'faction', 'map')"
    )
