from sqlalchemy import delete, select, text, update
from sqlalchemy.orm import Session, sessionmaker

from app.adapters.persistence.sqlalchemy import mappers
from app.adapters.persistence.sqlalchemy.tables import RegionRow
from app.domain.regions import Region
from app.domain.shared import NotFound


class SqlRegionRepo:
    """RegionRepo over PostgreSQL. Every query filters on campaign_id."""

    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def next_region_id(self) -> int:
        with self._sessions() as session:
            return session.execute(
                text("SELECT nextval(pg_get_serial_sequence('region', 'id'))")
            ).scalar_one()

    def add(self, region: Region) -> None:
        with self._sessions.begin() as session:
            session.add(mappers.region_to_row(region))

    def get(self, campaign_id: str, region_id: int) -> Region | None:
        with self._sessions() as session:
            row = session.get(RegionRow, region_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            return mappers.region_from_row(row)

    def update(self, region: Region) -> None:
        with self._sessions.begin() as session:
            row = session.get(RegionRow, region.id)
            if row is None or row.campaign_id != region.campaign_id:
                raise NotFound("region not found")
            session.merge(mappers.region_to_row(region))

    def remove(self, campaign_id: str, region_id: int) -> Region | None:
        with self._sessions.begin() as session:
            row = session.get(RegionRow, region_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            removed = mappers.region_from_row(row)
            # Its places move up to the removed region's parent, in this transaction.
            session.execute(
                update(RegionRow)
                .where(
                    RegionRow.campaign_id == campaign_id,
                    RegionRow.parent_region_id == region_id,
                )
                .values(parent_region_id=removed.parent_region_id)
            )
            session.execute(delete(RegionRow).where(RegionRow.id == region_id))
            return removed

    def list(self, campaign_id: str) -> list[Region]:
        query = select(RegionRow).where(RegionRow.campaign_id == campaign_id)
        with self._sessions() as session:
            rows = session.scalars(query.order_by(RegionRow.id))
            return [mappers.region_from_row(row) for row in rows]
