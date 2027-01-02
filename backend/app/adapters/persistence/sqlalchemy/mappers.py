"""Row <-> entity translation. The domain never sees a row."""

import dataclasses

from app.adapters.persistence.sqlalchemy.tables import (
    AdventureCharacterRow,
    AdventureFactionRow,
    AdventureRow,
    CampaignRow,
    CharacterRow,
    CitationRow,
    ConversationRow,
    DocumentRow,
    EncounterRow,
    FactionRow,
    HookRow,
    McpServerRow,
    MessageRow,
    QuestRow,
    RegionRow,
    RelationshipRow,
    SceneRow,
    SessionRow,
)
from app.domain.adventures import (
    Adventure,
    AdventureStatus,
    Hook,
    HookKind,
    Involved,
    Scene,
)
from app.domain.assistant import Citation, Conversation, Message, Mode, Role, Trace
from app.domain.campaigns import Campaign, System
from app.domain.cast import Character, Faction, PlayerProfile, Relationship
from app.domain.combat import Encounter, Posture
from app.domain.connections import Connection
from app.domain.documents import Document, DocumentKind, DocumentSource, DocumentStatus
from app.domain.quests import Quest, QuestStatus
from app.domain.regions import Region, RegionKind
from app.domain.relationships import Edge, End, EndType
from app.domain.sessions import GameSession


def message_to_row(message: Message) -> MessageRow:
    trace = message.trace
    return MessageRow(
        id=message.id,
        conversation_id=message.conversation_id,
        role=message.role.value,
        content=message.content,
        mode=message.mode.value,
        tool_label=message.tool_label,
        created_at=message.created_at,
        prompt_id=trace and trace.prompt_id,
        prompt_version=trace and trace.prompt_version,
        model=trace and trace.model,
        ttft_ms=trace and trace.ttft_ms,
        duration_ms=trace and trace.duration_ms,
        prompt_tokens=trace and trace.prompt_tokens,
        completion_tokens=trace and trace.completion_tokens,
        cost_usd=trace and trace.cost_usd,
        finish_reason=trace and trace.finish_reason,
        citations=[_citation_to_row(c) for c in message.citations],
    )


def _citation_to_row(citation: Citation) -> CitationRow:
    if citation.chunk_id is not None:
        return CitationRow(chunk_id=citation.chunk_id, label=citation.label)
    return CitationRow(
        label=citation.label,
        quote=citation.quote,
        filename=citation.filename,
        attribution=citation.attribution,
    )


def message_from_row(
    row: MessageRow, citations: dict[int, Citation] | None = None
) -> Message:
    """`citations` maps a citation row id to its resolved passage; see the repo."""
    trace = None
    if row.prompt_id is not None and row.prompt_version is not None:
        trace = Trace(
            prompt_id=row.prompt_id,
            prompt_version=row.prompt_version,
            model=row.model,
            ttft_ms=row.ttft_ms,
            duration_ms=row.duration_ms,
            prompt_tokens=row.prompt_tokens,
            completion_tokens=row.completion_tokens,
            cost_usd=row.cost_usd,
            finish_reason=row.finish_reason,
        )
    return Message(
        id=row.id,
        conversation_id=row.conversation_id,
        role=Role(row.role),
        content=row.content,
        created_at=row.created_at,
        mode=Mode(row.mode),
        tool_label=row.tool_label,
        citations=tuple((citations or {})[c.id] for c in row.citations),
        trace=trace,
    )


def conversation_to_row(conversation: Conversation) -> ConversationRow:
    return ConversationRow(
        id=conversation.id,
        campaign_id=conversation.campaign_id,
        mode=conversation.mode.value,
        started_at=conversation.started_at,
        character_id=conversation.character_id,
        messages=[message_to_row(message) for message in conversation.messages],
    )


def conversation_from_row(
    row: ConversationRow, citations: dict[int, Citation] | None = None
) -> Conversation:
    return Conversation(
        id=row.id,
        campaign_id=row.campaign_id,
        mode=Mode(row.mode),
        started_at=row.started_at,
        messages=[message_from_row(m, citations) for m in row.messages],
        character_id=row.character_id,
    )


def document_to_row(document: Document) -> DocumentRow:
    return DocumentRow(
        id=document.id,
        campaign_id=document.campaign_id,
        filename=document.filename,
        kind=document.kind.value,
        page_count=document.page_count,
        meta=document.meta,
        status=document.status.value,
        progress=document.progress,
        error=document.error,
        storage_key=document.storage_key,
        source=document.source.value,
        source_ref=document.source_ref,
        title=document.title,
        sha256=document.sha256,
        uploaded_at=document.uploaded_at,
        owner_id=document.owner_id,
        systems=list(document.systems),
    )


def document_from_row(row: DocumentRow) -> Document:
    return Document(
        id=row.id,
        campaign_id=row.campaign_id,
        filename=row.filename,
        kind=DocumentKind(row.kind),
        page_count=row.page_count,
        meta=row.meta,
        status=DocumentStatus(row.status),
        progress=row.progress,
        error=row.error,
        storage_key=row.storage_key,
        source=DocumentSource(row.source),
        source_ref=row.source_ref,
        title=row.title,
        sha256=row.sha256,
        uploaded_at=row.uploaded_at,
        owner_id=row.owner_id,
        systems=tuple(row.systems),
    )


def campaign_to_row(campaign: Campaign) -> CampaignRow:
    return CampaignRow(
        id=campaign.id,
        owner_id=campaign.owner_id,
        name=campaign.name,
        system_id=campaign.system.id,
        tint=campaign.tint,
        image_path=campaign.image_key,
        last_played_at=campaign.last_played_at,
        created_at=campaign.created_at,
    )


def campaign_from_row(row: CampaignRow) -> Campaign:
    if row.owner_id is None:
        raise ValueError(f"campaign {row.id} has no owner")  # queries filter these out
    return Campaign(
        id=row.id,
        owner_id=row.owner_id,
        name=row.name,
        system=System(row.system.id, row.system.name),
        tint=row.tint,
        created_at=row.created_at,
        image_key=row.image_path,
        last_played_at=row.last_played_at,
    )


def character_to_row(character: Character) -> CharacterRow:
    profile = character.player_profile
    return CharacterRow(
        id=character.id,
        campaign_id=character.campaign_id,
        name=character.name,
        is_player=character.is_player,
        relationship=character.relationship.value,
        role=character.role,
        level=character.level,
        location=character.location,
        disposition=character.disposition,
        species=character.species,
        appearance=character.appearance,
        voice=character.voice,
        last_seen=character.last_seen,
        stats=character.stats,
        tags=list(character.tags),
        quote=character.quote,
        notes=character.notes,
        bio=character.bio,
        portrait_path=character.portrait_key,
        portrait_generated=character.portrait_generated,
        player_profile=None if profile is None else dataclasses.asdict(profile),
    )


def character_from_row(row: CharacterRow) -> Character:
    profile = row.player_profile
    return Character(
        id=row.id,
        campaign_id=row.campaign_id,
        name=row.name,
        is_player=row.is_player,
        relationship=Relationship(row.relationship),
        role=row.role,
        level=row.level,
        location=row.location,
        disposition=row.disposition,
        species=row.species,
        appearance=row.appearance,
        voice=row.voice,
        last_seen=row.last_seen,
        stats=row.stats,
        tags=tuple(row.tags),
        quote=row.quote,
        notes=row.notes,
        bio=row.bio,
        portrait_key=row.portrait_path,
        portrait_generated=row.portrait_generated,
        player_profile=None if profile is None else PlayerProfile(**profile),
    )


def faction_to_row(faction: Faction) -> FactionRow:
    fields = dataclasses.asdict(faction)
    return FactionRow(**fields | {"relationship": faction.relationship.value})


def faction_from_row(row: FactionRow) -> Faction:
    return Faction(
        id=row.id,
        campaign_id=row.campaign_id,
        name=row.name,
        relationship=Relationship(row.relationship),
        type=row.type,
        influence=row.influence,
        reach=row.reach,
        motto=row.motto,
        goal=row.goal,
        notes=row.notes,
    )


def quest_to_row(quest: Quest) -> QuestRow:
    fields = dataclasses.asdict(quest)
    return QuestRow(**fields | {"status": quest.status.value})


def quest_from_row(row: QuestRow) -> Quest:
    return Quest(
        id=row.id,
        campaign_id=row.campaign_id,
        title=row.title,
        status=QuestStatus(row.status),
        parent_quest_id=row.parent_quest_id,
        summary=row.summary,
        description=row.description,
        reward=row.reward,
        notes=row.notes,
        steps_done=row.steps_done,
        steps_total=row.steps_total,
        giver_character_id=row.giver_character_id,
        region_id=row.region_id,
        adventure_id=row.adventure_id,
    )


def adventure_to_row(adventure: Adventure) -> AdventureRow:
    """The row with its lists, in order. An item with no id yet has none here either,
    so the database gives it one."""
    a = adventure
    fields = {f.name: getattr(a, f.name) for f in dataclasses.fields(Adventure)}
    return AdventureRow(
        **fields
        | {
            "status": a.status.value,
            "endings": list(a.endings),
            "hooks": [
                HookRow(
                    **dataclasses.asdict(h)
                    | {"id": h.id or None, "kind": h.kind.value, "ordinal": n}
                )
                for n, h in enumerate(a.hooks)
            ],
            "scenes": [
                SceneRow(**dataclasses.asdict(s) | {"id": s.id or None, "ordinal": n})
                for n, s in enumerate(a.scenes)
            ],
            "characters": [
                AdventureCharacterRow(
                    adventure_id=a.id, character_id=c.id, role=c.role, ordinal=n
                )
                for n, c in enumerate(a.characters)
            ],
            "factions": [
                AdventureFactionRow(
                    adventure_id=a.id, faction_id=f.id, role=f.role, ordinal=n
                )
                for n, f in enumerate(a.factions)
            ],
        }
    )


def adventure_from_row(row: AdventureRow) -> Adventure:
    def read(kind, item):
        return {f.name: getattr(item, f.name) for f in dataclasses.fields(kind)}

    return Adventure(
        **read(Adventure, row)
        | {
            "status": AdventureStatus(row.status),
            "endings": tuple(row.endings),
            "hooks": tuple(
                Hook(**read(Hook, h) | {"kind": HookKind(h.kind)}) for h in row.hooks
            ),
            "scenes": tuple(Scene(**read(Scene, s)) for s in row.scenes),
            "characters": tuple(
                Involved(c.character_id, c.role) for c in row.characters
            ),
            "factions": tuple(Involved(f.faction_id, f.role) for f in row.factions),
        }
    )


def session_to_row(session: GameSession) -> SessionRow:
    return SessionRow(**dataclasses.asdict(session) | {"tags": list(session.tags)})


def session_from_row(row: SessionRow) -> GameSession:
    fields = {f.name: getattr(row, f.name) for f in dataclasses.fields(GameSession)}
    return GameSession(**fields | {"tags": tuple(row.tags)})


def region_to_row(region: Region) -> RegionRow:
    fields = dataclasses.asdict(region)
    return RegionRow(**fields | {"kind": region.kind.value, "tags": list(region.tags)})


def region_from_row(row: RegionRow) -> Region:
    return Region(
        id=row.id,
        campaign_id=row.campaign_id,
        name=row.name,
        kind=RegionKind(row.kind),
        parent_region_id=row.parent_region_id,
        is_notable=row.is_notable,
        summary=row.summary,
        description=row.description,
        read_aloud=row.read_aloud,
        notes=row.notes,
        tags=tuple(row.tags),
    )


def edge_to_row(edge: Edge) -> RelationshipRow:
    return RelationshipRow(
        id=edge.id,
        campaign_id=edge.campaign_id,
        source_type=edge.source.type.value,
        source_id=edge.source.id,
        target_type=edge.target.type.value,
        target_id=edge.target.id,
        kind=edge.kind.value,
        label=edge.label,
    )


def edge_from_row(row: RelationshipRow) -> Edge:
    return Edge(
        id=row.id,
        campaign_id=row.campaign_id,
        source=End(EndType(row.source_type), row.source_id),
        target=End(EndType(row.target_type), row.target_id),
        kind=Relationship(row.kind),
        label=row.label,
    )


def connection_to_row(connection: Connection) -> McpServerRow:
    fields = dataclasses.asdict(connection)
    del fields["campaign_ids"]  # a separate table
    return McpServerRow(**fields)


def connection_from_row(row: McpServerRow, campaign_ids: list[str]) -> Connection:
    return Connection(
        id=row.id,
        owner_id=row.owner_id,
        name=row.name,
        url=row.url,
        consented_at=row.consented_at,
        sealed_token=row.sealed_token,
        tools=list(row.tools),
        campaign_ids=campaign_ids,
        catalog_id=row.catalog_id,
        description=row.description,
    )


def encounter_to_row(encounter: Encounter) -> EncounterRow:
    return EncounterRow(
        id=encounter.id,
        campaign_id=encounter.campaign_id,
        name=encounter.name,
        posture=encounter.posture.value,
        base_seed=encounter.base_seed,
        engine_version=encounter.engine_version,
        combatants=encounter.combatants,
    )


def encounter_from_row(row: EncounterRow) -> Encounter:
    return Encounter(
        id=row.id,
        campaign_id=row.campaign_id,
        name=row.name,
        posture=Posture(row.posture),
        base_seed=row.base_seed,
        engine_version=row.engine_version,
        combatants=list(row.combatants or []),
    )
