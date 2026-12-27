"""The campaign atlas (ADR-0032 to 0034). One service rather than a class per use
case: a dozen small operations share the same lookups and the same source rebuild."""

import dataclasses
import io
import logging
from collections.abc import Callable
from typing import Any, BinaryIO, TypeVar

from app.application.documents import DeleteDocument, UploadDocument
from app.application.dto import CampaignImage
from app.domain.campaigns import SNIFF_BYTES, image_type
from app.domain.documents import Shelf
from app.domain.maps import (
    Map,
    Marker,
    TargetType,
    clean_map,
    clean_marker,
    source_filename,
    source_text,
)
from app.domain.shared import NotFound, ValidationFailed
from app.ports.files import FileStore
from app.ports.repositories import (
    CharacterRepo,
    ConversationRepo,
    FactionRepo,
    MapRepo,
    RegionRepo,
)

logger = logging.getLogger(__name__)

# Fields that always have a value: sending null for one is an error, not a clear.
MARKER_REQUIRED = {"x", "y", "title", "tags"}
MARKER_EDITABLE = MARKER_REQUIRED | {
    "description",
    "notes",
    "icon",
    "color",
    "target_type",
    "target_id",
}


T = TypeVar("T")


def _changed(
    current: T,
    changes: dict[str, Any],
    required: set[str],
    editable: set[str],
    clean: Callable[[T], T],
) -> T:
    unknown = changes.keys() - editable
    if unknown:
        raise ValidationFailed(f"cannot change {', '.join(sorted(unknown))}")
    cleared = sorted(k for k in required & changes.keys() if changes[k] is None)
    if cleared:
        raise ValidationFailed(f"{', '.join(cleared)} cannot be cleared")
    return clean(dataclasses.replace(current, **changes))  # type: ignore[type-var]


class Atlas:
    def __init__(
        self,
        repo: MapRepo,
        files: FileStore,
        characters: CharacterRepo,
        factions: FactionRepo,
        regions: RegionRepo,
        upload: UploadDocument,
        delete_document: DeleteDocument,
        conversations: ConversationRepo,
        *,
        max_image_bytes: int,
    ) -> None:
        self._repo = repo
        self._files = files
        self._characters = characters
        self._factions = factions
        self._regions = regions
        self._upload = upload
        self._delete_document = delete_document
        self._conversations = conversations
        self._max_image_bytes = max_image_bytes

    # Maps

    def create_map(self, *, campaign_id: str, name: str) -> Map:
        a_map = clean_map(Map(id=0, campaign_id=campaign_id, name=name))
        a_map.id = self._repo.next_id(Map)
        self._repo.add(a_map)
        return a_map

    def list_maps(self, *, campaign_id: str) -> list[Map]:
        return self._repo.list_maps(campaign_id)

    def get_map(self, *, campaign_id: str, map_id: int) -> Map:
        a_map = self._repo.get(Map, campaign_id, map_id)
        if a_map is None:
            raise NotFound("map not found")
        return a_map

    def rename_map(self, *, campaign_id: str, map_id: int, name: str) -> Map:
        current = self.get_map(campaign_id=campaign_id, map_id=map_id)
        a_map = clean_map(dataclasses.replace(current, name=name))
        self._repo.update(a_map)
        return self._sync(a_map)

    def delete_map(self, *, campaign_id: str, map_id: int) -> None:
        removed = self._repo.remove(Map, campaign_id, map_id)
        if removed is None:
            raise NotFound("map not found")
        self._repo.clear_links(campaign_id, TargetType.MAP, map_id)
        # The row is gone first: a failure below leaves a stray file, never a map
        # pointing at a missing one.
        if removed.image_key is not None:
            self._files.delete(removed.image_key)
        if removed.source_document_id is not None:
            self._drop_document(campaign_id, removed.source_document_id)

    def set_image(self, *, campaign_id: str, map_id: int, content: BinaryIO) -> Map:
        a_map = self.get_map(campaign_id=campaign_id, map_id=map_id)
        image_type(content.read(SNIFF_BYTES), "map image")
        content.seek(0)
        stored = self._files.put(content, max_bytes=self._max_image_bytes)
        previous = a_map.image_key
        a_map = dataclasses.replace(a_map, image_key=stored.key)
        try:
            self._repo.update(a_map)
        except Exception:
            # Deleted meanwhile, or the write failed: do not leave an orphan file.
            self._files.delete(stored.key)
            raise
        if previous is not None:
            self._files.delete(previous)
        return a_map

    def get_image(self, *, campaign_id: str, map_id: int) -> CampaignImage:
        a_map = self._repo.get(Map, campaign_id, map_id)
        if a_map is None or a_map.image_key is None:
            raise NotFound("map image not found")
        data = self._files.read(a_map.image_key)
        return CampaignImage(
            data=data, media_type=image_type(data[:SNIFF_BYTES], "map image")
        )

    # Markers

    def list_markers(self, *, campaign_id: str, map_id: int) -> list[Marker]:
        self.get_map(campaign_id=campaign_id, map_id=map_id)
        return self._repo.list_markers(campaign_id, map_id)

    def create_marker(self, *, campaign_id: str, map_id: int, **fields: Any) -> Marker:
        a_map = self.get_map(campaign_id=campaign_id, map_id=map_id)
        marker = clean_marker(
            Marker(id=0, campaign_id=campaign_id, map_id=map_id, **fields)
        )
        self._check_references(marker)
        marker.id = self._repo.next_id(Marker)
        self._repo.add(marker)
        self._sync(a_map)
        return marker

    def update_marker(
        self, *, campaign_id: str, map_id: int, marker_id: int, changes: dict[str, Any]
    ) -> Marker:
        a_map = self.get_map(campaign_id=campaign_id, map_id=map_id)
        marker = _changed(
            self._marker(campaign_id, map_id, marker_id),
            changes,
            MARKER_REQUIRED,
            MARKER_EDITABLE,
            clean_marker,
        )
        self._check_references(marker)
        self._repo.update(marker)
        self._sync(a_map)
        return marker

    def delete_marker(self, *, campaign_id: str, map_id: int, marker_id: int) -> None:
        a_map = self.get_map(campaign_id=campaign_id, map_id=map_id)
        self._marker(campaign_id, map_id, marker_id)
        self._repo.remove(Marker, campaign_id, marker_id)
        self._sync(a_map)

    def _marker(self, campaign_id: str, map_id: int, marker_id: int) -> Marker:
        marker = self._repo.get(Marker, campaign_id, marker_id)
        if marker is None or marker.map_id != map_id:
            raise NotFound("marker not found")
        return marker

    def _check_references(self, marker: Marker) -> None:
        """The link target is in this campaign."""
        campaign_id = marker.campaign_id
        if marker.target_type is None or marker.target_id is None:
            return
        target: object | None
        if marker.target_type is TargetType.CHARACTER:
            target = self._characters.get(campaign_id, marker.target_id)
        elif marker.target_type is TargetType.FACTION:
            target = self._factions.get(campaign_id, marker.target_id)
        elif marker.target_type is TargetType.REGION:
            target = self._regions.get(campaign_id, marker.target_id)
        else:
            target = self._repo.get(Map, campaign_id, marker.target_id)
        if target is None:
            raise ValidationFailed("link target not found")

    def list_tags(self, *, campaign_id: str) -> list[str]:
        """Every tag on the campaign's markers, for the editor to offer."""
        return self._repo.list_tags(campaign_id)

    # Marker text as a campaign source (ADR-0034)

    def _sync(self, a_map: Map) -> Map:
        """Rebuild the map's generated document. Never fails the caller: a failed
        rebuild leaves the source stale until the next save (ADR-0034, decision 5)."""
        try:
            markers = self._repo.list_markers(a_map.campaign_id, a_map.id)
            new_id: int | None = None
            if markers:
                # Identical text is the same document (same sha256), so a change to
                # notes or position re-embeds nothing. The text names the map's id,
                # so two maps never share one.
                result = self._upload.execute(
                    shelf=Shelf.campaign(a_map.campaign_id),
                    filename=source_filename(a_map),
                    content=io.BytesIO(source_text(a_map, markers).encode()),
                )
                new_id = result.document.id
            previous = a_map.source_document_id
            if new_id != previous:
                a_map = dataclasses.replace(a_map, source_document_id=new_id)
                self._repo.update(a_map)
                if previous is not None:
                    # A rebuild is not the GM deleting a source: replies that cited
                    # the old text keep it (ADR-0034).
                    self._conversations.keep_citations(previous)
                    self._drop_document(a_map.campaign_id, previous)
        except Exception:
            logger.exception("could not rebuild the source of map %s", a_map.id)
        return a_map

    def _drop_document(self, campaign_id: str, document_id: int) -> None:
        try:
            self._delete_document.execute(
                shelf=Shelf.campaign(campaign_id), document_id=document_id
            )
        except NotFound:
            # The GM already deleted it from the library.
            pass
