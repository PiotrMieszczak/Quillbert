import dataclasses

from sqlalchemy import delete, func, select, text, update
from sqlalchemy.orm import Session, sessionmaker

from app.adapters.persistence.sqlalchemy.tables import MapMarkerRow, MapRow
from app.domain.maps import Map, Marker, TargetType
from app.domain.shared import NotFound

ROWS = {Map: MapRow, Marker: MapMarkerRow}


def _to_row(entity: Map | Marker):
    fields = dataclasses.asdict(entity)
    if isinstance(entity, Map):
        fields["image_path"] = fields.pop("image_key")
    if isinstance(entity, Marker) and entity.target_type is not None:
        fields["target_type"] = entity.target_type.value
    return ROWS[type(entity)](**fields)


def _from_row(kind, row):
    fields = {
        f.name: getattr(row, "image_path" if f.name == "image_key" else f.name)
        for f in dataclasses.fields(kind)
    }
    if kind is Marker:
        fields["tags"] = tuple(row.tags)
        if row.target_type is not None:
            fields["target_type"] = TargetType(row.target_type)
    return kind(**fields)


class SqlMapRepo:
    """MapRepo over PostgreSQL. Every query filters on campaign_id; the foreign keys
    remove a map's markers."""

    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def next_id(self, kind: type) -> int:
        table = ROWS[kind].__tablename__
        with self._sessions() as session:
            return session.execute(
                text(f"SELECT nextval(pg_get_serial_sequence('{table}', 'id'))")
            ).scalar_one()

    def add(self, entity: Map | Marker) -> None:
        with self._sessions.begin() as session:
            session.add(_to_row(entity))

    def get(self, kind, campaign_id: str, entity_id: int):
        with self._sessions() as session:
            row = session.get(ROWS[kind], entity_id)
            if row is None or row.campaign_id != campaign_id:
                return None
            return _from_row(kind, row)

    def update(self, entity: Map | Marker) -> None:
        with self._sessions.begin() as session:
            row = session.get(ROWS[type(entity)], entity.id)
            if row is None or row.campaign_id != entity.campaign_id:
                raise NotFound("not found")
            session.merge(_to_row(entity))

    def remove(self, kind, campaign_id: str, entity_id: int):
        table = ROWS[kind]
        query = (
            delete(table)
            .where(table.id == entity_id, table.campaign_id == campaign_id)
            .returning(table)
        )
        with self._sessions.begin() as session:
            row = session.scalars(query).one_or_none()
            return None if row is None else _from_row(kind, row)

    def list_maps(self, campaign_id: str) -> list[Map]:
        # The column's "C" collation makes this match Map.sort_key.
        query = (
            select(MapRow)
            .where(MapRow.campaign_id == campaign_id)
            .order_by(func.lower(MapRow.name), MapRow.id)
        )
        with self._sessions() as session:
            return [_from_row(Map, row) for row in session.scalars(query)]

    def _of_map(self, kind, campaign_id: str, map_id: int) -> list:
        table = ROWS[kind]
        query = (
            select(table)
            .where(table.campaign_id == campaign_id, table.map_id == map_id)
            .order_by(table.id)
        )
        with self._sessions() as session:
            return [_from_row(kind, row) for row in session.scalars(query)]

    def list_markers(self, campaign_id: str, map_id: int) -> list[Marker]:
        return self._of_map(Marker, campaign_id, map_id)

    def list_tags(self, campaign_id: str) -> list[str]:
        query = (
            select(func.unnest(MapMarkerRow.tags))
            .where(MapMarkerRow.campaign_id == campaign_id)
            .distinct()
        )
        with self._sessions() as session:
            # Sorted here: the database's collation is not Python's order.
            return sorted(session.scalars(query))

    def clear_links(
        self, campaign_id: str, target_type: TargetType, target_id: int
    ) -> None:
        query = (
            update(MapMarkerRow)
            .where(
                MapMarkerRow.campaign_id == campaign_id,
                MapMarkerRow.target_type == target_type.value,
                MapMarkerRow.target_id == target_id,
            )
            .values(target_type=None, target_id=None)
        )
        with self._sessions.begin() as session:
            session.execute(query)
