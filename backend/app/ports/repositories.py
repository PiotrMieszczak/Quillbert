from collections.abc import Mapping, Sequence
from datetime import date, datetime
from typing import Protocol, TypeVar

from app.domain.adventures import Adventure
from app.domain.assistant import Conversation, Message
from app.domain.campaigns import Campaign, System
from app.domain.cast import Character, Faction, Relationship
from app.domain.combat import Encounter
from app.domain.connections import Connection
from app.domain.documents import Chunk, Document, Shelf
from app.domain.maps import Map, Marker, TargetType
from app.domain.profiles import Profile
from app.domain.quests import Quest, QuestStatus
from app.domain.regions import Region
from app.domain.relationships import Edge, End, Spot
from app.domain.sessions import GameSession
from app.domain.sheets import Sheet


class ConversationRepo(Protocol):
    def next_conversation_id(self) -> int: ...

    def next_message_id(self) -> int: ...

    def save(self, conversation: Conversation) -> None: ...

    def get(self, conversation_id: int) -> Conversation | None: ...

    def add_message(self, message: Message) -> None:
        """Store the message with its citations and trace, in one transaction."""
        ...

    def list_for_campaign(
        self, campaign_id: str, character_id: int | None = None
    ) -> list[Conversation]:
        """Newest first: Quillbert's own conversations, or with `character_id` the
        talks with that character (ADR-0051)."""
        ...

    def keep_citations(self, document_id: int) -> None:
        """Turn every citation of the document's chunks into a snapshot (its passage
        and filename, no chunk), so the citations outlive the document. For a
        document replaced by a rebuild (ADR-0034), not one the GM deletes."""
        ...


class DocumentRepo(Protocol):
    """Every read takes a shelf: a document shows only on its own shelf (ADR-0027)."""

    def next_document_id(self) -> int: ...

    def add(self, document: Document) -> None:
        """Raises NotFound when its campaign does not exist."""
        ...

    def get(self, shelf: Shelf, document_id: int) -> Document | None: ...

    def list_shelf(self, shelf: Shelf) -> list[Document]:
        """Oldest first."""
        ...

    def find_by_sha256(self, shelf: Shelf, sha256: str) -> Document | None: ...

    def remove(self, shelf: Shelf, document_id: int) -> Document | None:
        """Delete and return the document, or None when that shelf has no such id."""
        ...

    def claim_queued(self) -> Document | None:
        """Mark the oldest queued document `processing` and return it, or None when
        nothing waits. Two workers never claim the same document."""
        ...

    def requeue_processing(self) -> int:
        """Return every `processing` document to `queued`; how many there were.

        For worker start-up: a document left `processing` was interrupted.
        """
        ...

    def update(self, document: Document) -> None:
        """Persist status, progress, page_count, meta and error."""
        ...

    def read_chunks(self, shelf: Shelf, document_id: int) -> list[Chunk]:
        """The document's indexed text in reading order, without embeddings; none when
        that shelf has no such id or nothing is indexed yet."""
        ...

    def index(self, document: Document, chunks: Sequence[Chunk]) -> None:
        """Replace the document's chunks and save the document, in one transaction.

        Every chunk carries its embedding and the model that made it. Keyword vectors
        use the document's language.
        """
        ...


class CampaignRepo(Protocol):
    """Every campaign read takes the owner id (DEC-005, BND-003): another user's
    campaign is indistinguishable from a missing one."""

    def systems(self) -> list[System]:
        """Every system a campaign may be played in, by name."""
        ...

    def add(self, campaign: Campaign) -> None: ...

    def get(self, owner_id: str, campaign_id: str) -> Campaign | None: ...

    def list_for_owner(self, owner_id: str) -> list[Campaign]:
        """Most recently played first, then newest."""
        ...

    def set_image(
        self, owner_id: str, campaign_id: str, image_key: str | None
    ) -> str | None:
        """Replace the banner key and return the previous one. Raises NotFound."""
        ...


class FactionRepo(Protocol):
    """Every read takes the campaign id, as CharacterRepo does (DEC-005)."""

    def next_faction_id(self) -> int: ...

    def add(self, faction: Faction) -> None: ...

    def get(self, campaign_id: str, faction_id: int) -> Faction | None: ...

    def update(self, faction: Faction) -> None:
        """Persist every field. Raises NotFound when its campaign has no such id."""
        ...

    def remove(self, campaign_id: str, faction_id: int) -> Faction | None:
        """Delete and return the faction, or None when the campaign has none such."""
        ...

    def list(self, campaign_id: str) -> list[Faction]:
        """The campaign's factions ordered by `Faction.sort_key`."""
        ...


class QuestRepo(Protocol):
    """Every read takes the campaign id, as CharacterRepo does (DEC-005)."""

    def next_quest_id(self) -> int: ...

    def add(self, quest: Quest) -> None: ...

    def get(self, campaign_id: str, quest_id: int) -> Quest | None: ...

    def update(self, quest: Quest) -> None:
        """Persist every field. Raises NotFound when its campaign has no such id."""
        ...

    def remove(self, campaign_id: str, quest_id: int) -> Quest | None:
        """Delete and return the quest, or None when the campaign has none such. Its
        subquests move up to its own parent in the same transaction (DEC-017)."""
        ...

    def list(self, campaign_id: str, status: QuestStatus | None = None) -> list[Quest]:
        """The campaign's quests, optionally one status, in creation order (id)."""
        ...

    def clear_giver(self, campaign_id: str, character_id: int) -> None:
        """Unset the giver on every quest a deleted character gave."""
        ...

    def clear_region(self, campaign_id: str, region_id: int) -> None:
        """Unset the region on every quest set in a deleted region."""
        ...

    def clear_adventure(self, campaign_id: str, adventure_id: int) -> None:
        """Take every quest out of a deleted adventure."""
        ...


class AdventureRepo(Protocol):
    """Adventures, each saved whole with its hooks and scenes (ADR-0054). Every read
    takes the campaign id, as CharacterRepo does (DEC-005)."""

    def next_adventure_id(self) -> int: ...

    def add(self, adventure: Adventure) -> Adventure:
        """Store it and return it with an id on every hook and scene."""
        ...

    def get(self, campaign_id: str, adventure_id: int) -> Adventure | None: ...

    def update(self, adventure: Adventure) -> Adventure:
        """Persist every field, replace the hooks and scenes with those given, and
        return it with an id on each. One with an id must already be this adventure's.
        Raises NotFound when its campaign has no such adventure."""
        ...

    def link_source(
        self, campaign_id: str, adventure_id: int, document_id: int | None
    ) -> None:
        """Set the adventure's generated document and nothing else."""
        ...

    def remove(self, campaign_id: str, adventure_id: int) -> Adventure | None:
        """Delete and return it with its hooks and scenes, or None when the campaign
        has none such."""
        ...

    def list(self, campaign_id: str) -> list[Adventure]:
        """The campaign's adventures, the newest first (id)."""
        ...

    def remove_end(self, campaign_id: str, end: End) -> None:
        """Take a record that is being deleted out of every adventure: a character or
        faction leaves the cast, a region leaves the adventure and its scenes."""
        ...


class RegionRepo(Protocol):
    """Every read takes the campaign id, as CharacterRepo does (DEC-005)."""

    def next_region_id(self) -> int: ...

    def add(self, region: Region) -> None: ...

    def get(self, campaign_id: str, region_id: int) -> Region | None: ...

    def update(self, region: Region) -> None:
        """Persist every field. Raises NotFound when its campaign has no such id."""
        ...

    def remove(self, campaign_id: str, region_id: int) -> Region | None:
        """Delete and return the region, or None when the campaign has none such. Its
        places move up to its own parent in the same transaction (DEC-006)."""
        ...

    def list(self, campaign_id: str) -> list[Region]:
        """The campaign's regions in creation order (id)."""
        ...


class EdgeRepo(Protocol):
    """Connections between two records (ADR-0048). Every read takes the campaign id, as
    CharacterRepo does (DEC-005)."""

    def next_edge_id(self) -> int: ...

    def add(self, edge: Edge) -> None:
        """Raises Conflict when the pair is already connected."""
        ...

    def get(self, campaign_id: str, edge_id: int) -> Edge | None: ...

    def update(self, edge: Edge) -> None:
        """Persist every field. Raises NotFound when its campaign has no such id."""
        ...

    def remove(self, campaign_id: str, edge_id: int) -> Edge | None:
        """Delete and return the edge, or None when the campaign has none such."""
        ...

    def remove_end(self, campaign_id: str, end: End) -> None:
        """Delete every edge of a record that is itself being deleted, and its spot."""
        ...

    def list(self, campaign_id: str) -> list[Edge]:
        """The campaign's edges in creation order (id)."""
        ...

    def spots(self, campaign_id: str) -> dict[End, Spot]:
        """Where the GM put records on the mind map (ADR-0050)."""
        ...

    def arrange(self, campaign_id: str, spots: Mapping[End, Spot]) -> None:
        """Set these spots and leave the others."""
        ...


class SessionRepo(Protocol):
    """Every read takes the campaign id, as CharacterRepo does (DEC-005)."""

    def next_session_id(self) -> int: ...

    def add(self, session: GameSession) -> None: ...

    def get(self, campaign_id: str, session_id: int) -> GameSession | None: ...

    def update(self, session: GameSession) -> None:
        """Persist every field. Raises NotFound when its campaign has no such id."""
        ...

    def remove(self, campaign_id: str, session_id: int) -> GameSession | None:
        """Delete and return the session, or None when the campaign has none such."""
        ...

    def list(self, campaign_id: str) -> list[GameSession]:
        """The campaign's sessions, most recently played first."""
        ...

    def headings(self, campaign_id: str, limit: int) -> Sequence[tuple[int, date, str]]:
        """The newest sessions' ids, dates and titles, in `list` order, without
        reading their logs."""
        ...

    def played(self, campaign_ids: Sequence[str]) -> dict[str, tuple[int, date]]:
        """How many sessions each campaign has and when the last was played; a
        campaign with none is left out. The caller has checked ownership."""
        ...


class ConnectionRepo(Protocol):
    """Every read takes the owner id: another GM's connection reads as missing
    (ADR-0031 NEG-003). Callers check campaign ownership before a switch."""

    def next_connection_id(self) -> int: ...

    def add(self, connection: Connection) -> None: ...

    def get(self, owner_id: str, connection_id: int) -> Connection | None: ...

    def list(self, owner_id: str) -> list[Connection]:
        """Oldest first."""
        ...

    def update(self, connection: Connection) -> None:
        """Persist name, url, sealed token and tools; not the switches. Raises
        NotFound when the owner has no such id."""
        ...

    def remove(self, owner_id: str, connection_id: int) -> Connection | None:
        """Delete it and its switches, or None when the owner has none such."""
        ...

    def switch(
        self, owner_id: str, connection_id: int, campaign_id: str, *, on: bool
    ) -> None:
        """Turn it on or off for a campaign; idempotent. Raises NotFound when the
        owner has no such connection."""
        ...


class SheetRepo(Protocol):
    """One character sheet per system (ADR-0030)."""

    def get(self, system_id: str) -> Sheet | None: ...

    def save(
        self, system_id: str, sheet: Sheet, *, saved_by: str, saved_at: datetime
    ) -> None:
        """Insert or replace the system's sheet. Raises NotFound for an unknown
        system."""
        ...


class CharacterRepo(Protocol):
    """Every read takes the campaign id. Routes under a campaign have already checked
    that the caller owns it (DEC-005), so a wrong campaign reads as missing."""

    def next_character_id(self) -> int: ...

    def add(self, character: Character) -> None: ...

    def get(self, campaign_id: str, character_id: int) -> Character | None: ...

    def update(self, character: Character) -> None:
        """Persist every field. Raises NotFound when its campaign has no such id."""
        ...

    def remove(self, campaign_id: str, character_id: int) -> Character | None:
        """Delete and return the character, or None when the campaign has none such."""
        ...

    def page(
        self,
        campaign_id: str,
        *,
        is_player: bool | None,
        relationship: Relationship | None,
        name_contains: str | None,
        after: tuple[str, int] | None,
        limit: int,
    ) -> list[Character]:
        """At most `limit` characters ordered by `Character.sort_key`, starting after
        the key `after`. `name_contains` matches case-insensitively."""
        ...


MapEntity = TypeVar("MapEntity", Map, Marker)


class MapRepo(Protocol):
    """Maps and their markers (ADR-0032). `kind` is the entity class. Every
    read takes the campaign id (DEC-005)."""

    def next_id(self, kind: type) -> int: ...

    def add(self, entity: Map | Marker) -> None: ...

    def get(
        self, kind: type[MapEntity], campaign_id: str, entity_id: int
    ) -> MapEntity | None: ...

    def update(self, entity: Map | Marker) -> None:
        """Persist every field. Raises NotFound when its campaign has no such id."""
        ...

    def remove(
        self, kind: type[MapEntity], campaign_id: str, entity_id: int
    ) -> MapEntity | None:
        """Delete and return it, or None. Removing a map removes its markers."""
        ...

    def list_maps(self, campaign_id: str) -> list[Map]:
        """Ordered by `Map.sort_key`."""
        ...

    def list_markers(self, campaign_id: str, map_id: int | None = None) -> list[Marker]:
        """One map's markers, or the whole campaign's. Ordered by id."""
        ...

    def list_tags(self, campaign_id: str) -> list[str]:
        """The distinct tags on the campaign's markers, sorted."""
        ...

    def clear_links(
        self, campaign_id: str, target_type: TargetType, target_id: int
    ) -> None:
        """Unlink every marker pointing at a record that is being deleted."""
        ...


class ProfileRepo(Protocol):
    """One profile per user id. Every call names the user: there is no listing."""

    def get(self, user_id: str) -> Profile | None: ...

    def save(self, profile: Profile) -> None:
        """Insert or replace the profile for `profile.user_id`."""
        ...


class EncounterRepo(Protocol):
    """Crucible's saved encounters (ADR-0038). Every read takes the campaign id."""

    def next_encounter_id(self) -> int: ...

    def add(self, encounter: Encounter) -> None: ...

    def get(self, campaign_id: str, encounter_id: int) -> Encounter | None: ...

    def update(self, encounter: Encounter) -> None:
        """Persist every field. Raises NotFound when its campaign has no such id."""
        ...

    def remove(self, campaign_id: str, encounter_id: int) -> bool: ...

    def list(self, campaign_id: str) -> list[Encounter]:
        """The campaign's encounters, newest change first."""
        ...
