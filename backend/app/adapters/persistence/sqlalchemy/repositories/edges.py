from collections.abc import Mapping

from sqlalchemy import and_, delete, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.adapters.persistence.sqlalchemy import mappers
from app.adapters.persistence.sqlalchemy.tables import GraphSpotRow, RelationshipRow
from app.domain.relationships import Edge, End, EndType, Spot
from app.domain.shared import Conflict, NotFound


class SqlEdgeRepo:
    """EdgeRepo over PostgreSQL. Every query filters on campaign_id."""

    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def next_edge_id(self) -> int:
        with self._sessions() as session:
            return session.execute(
                text("SELECT nextval(pg_get_serial_sequence('relationship', 'id'))")
            ).scalar_one()

    def add(self, edge: Edge) -> None:
        try:
            with self._sessions.begin() as session:
                session.add(mappers.edge_to_row(edge))
        except IntegrityError as error:
            # The constraint decides, so two requests at once cannot both win.
            if "uq_relationship" not in str(error.orig):
                raise
            raise Conflict("these two are already connected") from error

    def get(self, campaign_id: str, edge_id: int) -> Edge | None:
        with self._sessions() as session:
            row = session.get(RelationshipRow, edge_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            return mappers.edge_from_row(row)

    def update(self, edge: Edge) -> None:
        with self._sessions.begin() as session:
            row = session.get(RelationshipRow, edge.id)
            if row is None or row.campaign_id != edge.campaign_id:
                raise NotFound("connection not found")
            session.merge(mappers.edge_to_row(edge))

    def remove(self, campaign_id: str, edge_id: int) -> Edge | None:
        with self._sessions.begin() as session:
            row = session.get(RelationshipRow, edge_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            removed = mappers.edge_from_row(row)
            session.delete(row)
            return removed

    def remove_end(self, campaign_id: str, end: End) -> None:
        row = RelationshipRow
        with self._sessions.begin() as session:
            session.execute(
                delete(row).where(
                    row.campaign_id == campaign_id,
                    or_(
                        and_(
                            row.source_type == end.type.value, row.source_id == end.id
                        ),
                        and_(
                            row.target_type == end.type.value, row.target_id == end.id
                        ),
                    ),
                )
            )
            spot = GraphSpotRow
            session.execute(
                delete(spot).where(
                    spot.campaign_id == campaign_id,
                    spot.record_type == end.type.value,
                    spot.record_id == end.id,
                )
            )

    def list(self, campaign_id: str) -> list[Edge]:
        query = select(RelationshipRow).where(
            RelationshipRow.campaign_id == campaign_id
        )
        with self._sessions() as session:
            rows = session.scalars(query.order_by(RelationshipRow.id))
            return [mappers.edge_from_row(row) for row in rows]

    def spots(self, campaign_id: str) -> dict[End, Spot]:
        query = select(GraphSpotRow).where(GraphSpotRow.campaign_id == campaign_id)
        with self._sessions() as session:
            return {
                End(EndType(row.record_type), row.record_id): Spot(row.x, row.y)
                for row in session.scalars(query)
            }

    def arrange(self, campaign_id: str, spots: Mapping[End, Spot]) -> None:
        if not spots:
            return
        rows = [
            {
                "campaign_id": campaign_id,
                "record_type": end.type.value,
                "record_id": end.id,
                "x": spot.x,
                "y": spot.y,
            }
            # One order for every writer, so two tabs saving at once cannot deadlock.
            for end, spot in sorted(spots.items(), key=lambda item: item[0])
        ]
        new = insert(GraphSpotRow).values(rows)
        with self._sessions.begin() as session:
            session.execute(
                new.on_conflict_do_update(
                    index_elements=["campaign_id", "record_type", "record_id"],
                    set_={"x": new.excluded.x, "y": new.excluded.y},
                )
            )
