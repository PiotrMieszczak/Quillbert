"""The only module that names both sides of a port."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from fastapi import FastAPI

from app.adapters.auth.deny_all import DenyAllVerifier
from app.adapters.auth.supabase_jwt import SupabaseJwtVerifier
from app.adapters.clock.system import SystemClock
from app.adapters.extraction import FileExtractor, TesseractOcr
from app.adapters.files import LocalDiskFileStore
from app.adapters.images import PillowAvatarEncoder
from app.adapters.llm.fake import FakeLLM
from app.adapters.llm.fake_embedder import FakeEmbedder
from app.adapters.llm.fake_images import FakeImages
from app.adapters.llm.openrouter import OpenRouterChat
from app.adapters.llm.openrouter_embedder import OpenRouterEmbedder
from app.adapters.llm.openrouter_images import OpenRouterImages
from app.adapters.mcp import HttpMcpClient
from app.adapters.persistence.memory.adventures import InMemoryAdventureRepo
from app.adapters.persistence.memory.campaigns import InMemoryCampaignRepo
from app.adapters.persistence.memory.characters import InMemoryCharacterRepo
from app.adapters.persistence.memory.chunk_search import InMemoryChunkSearch
from app.adapters.persistence.memory.connections import InMemoryConnectionRepo
from app.adapters.persistence.memory.conversations import InMemoryConversationRepo
from app.adapters.persistence.memory.documents import InMemoryDocumentRepo
from app.adapters.persistence.memory.edges import InMemoryEdgeRepo
from app.adapters.persistence.memory.encounters import InMemoryEncounterRepo
from app.adapters.persistence.memory.factions import InMemoryFactionRepo
from app.adapters.persistence.memory.maps import InMemoryMapRepo
from app.adapters.persistence.memory.profiles import InMemoryProfileRepo
from app.adapters.persistence.memory.quests import InMemoryQuestRepo
from app.adapters.persistence.memory.regions import InMemoryRegionRepo
from app.adapters.persistence.memory.sessions import InMemorySessionRepo
from app.adapters.persistence.memory.sheets import InMemorySheetRepo
from app.adapters.persistence.sqlalchemy.embedding_space import check_embedding_space
from app.adapters.persistence.sqlalchemy.engine import create_session_factory
from app.adapters.persistence.sqlalchemy.repositories import (
    SqlAdventureRepo,
    SqlCampaignRepo,
    SqlCharacterRepo,
    SqlChunkSearch,
    SqlConnectionRepo,
    SqlConversationRepo,
    SqlDocumentRepo,
    SqlEdgeRepo,
    SqlEncounterRepo,
    SqlFactionRepo,
    SqlMapRepo,
    SqlProfileRepo,
    SqlQuestRepo,
    SqlRegionRepo,
    SqlSessionRepo,
    SqlSheetRepo,
)
from app.adapters.secrets import FernetBox
from app.application.adventures import (
    CreateAdventure,
    DeleteAdventure,
    ListAdventures,
    RewriteAdventure,
    UpdateAdventure,
)
from app.application.assistant import (
    ListConversations,
    ListMessages,
    RunAssistantTurn,
    StartConversation,
)
from app.application.assistant.external import ExternalSources
from app.application.assistant.screen import ScreenReader
from app.application.assistant.talk import RunTalkTurn
from app.application.campaigns import (
    CreateCampaign,
    GetCampaign,
    GetCampaignImage,
    ListCampaigns,
    ListSystems,
    SetCampaignImage,
)
from app.application.cast import (
    CreateCharacter,
    CreateFaction,
    DeleteCharacter,
    DeleteFaction,
    GeneratePortrait,
    GetCharacter,
    GetCharacterPortrait,
    GetFaction,
    ImageBudget,
    ListCharacters,
    ListFactions,
    SetCharacterPortrait,
    SuggestPortraitPrompt,
    UpdateCharacter,
    UpdateFaction,
)
from app.application.connections import (
    AddConnection,
    DeleteConnection,
    ListConnections,
    RateLimit,
    SwitchConnection,
    TestConnection,
    UpdateConnection,
)
from app.application.crucible import (
    CreateEncounter,
    DeleteEncounter,
    ForecastDraft,
    ForecastEncounter,
    GetEncounter,
    ListEncounters,
    ReplayDraftFight,
    ReplayEncounterFight,
    UpdateEncounter,
)
from app.application.documents import (
    DeleteDocument,
    EditNote,
    GeneratedSource,
    GetDocument,
    GetNote,
    IngestDocument,
    ListDocuments,
    ReviewDocument,
    SaveNote,
    UploadDocument,
)
from app.application.maps import Atlas
from app.application.profiles import (
    GetAvatar,
    GetProfile,
    RemoveAvatar,
    SetAvatar,
    UpdateProfile,
)
from app.application.quests import (
    CreateQuest,
    DeleteQuest,
    GetQuest,
    ListQuests,
    UpdateQuest,
)
from app.application.regions import (
    CreateRegion,
    DeleteRegion,
    GetRegion,
    ListRegions,
    UpdateRegion,
)
from app.application.relationships import (
    ArrangeGraph,
    ConnectionLines,
    CreateRelationship,
    DeleteRelationship,
    GetGraph,
    ListRelationships,
    UpdateRelationship,
)
from app.application.sessions import (
    CreateSession,
    DeleteSession,
    DraftSessionSummary,
    ListSessions,
    UpdateSession,
)
from app.application.sheets import GetSheet, SaveSheet
from app.config import Settings
from app.entrypoints.http.app import create_http_app
from app.entrypoints.worker import IngestionWorker
from app.ports.auth import TokenVerifier
from app.ports.clock import Clock
from app.ports.embeddings import Embedder
from app.ports.extraction import TextExtractor
from app.ports.files import FileStore
from app.ports.images import ImageGenerator
from app.ports.llm import LLMProvider
from app.ports.mcp import McpClient
from app.ports.repositories import (
    AdventureRepo,
    CampaignRepo,
    CharacterRepo,
    ConnectionRepo,
    ConversationRepo,
    DocumentRepo,
    EdgeRepo,
    EncounterRepo,
    FactionRepo,
    MapRepo,
    ProfileRepo,
    QuestRepo,
    RegionRepo,
    SessionRepo,
    SheetRepo,
)
from app.ports.search import ChunkSearch
from app.ports.secrets import SecretBox

logger = logging.getLogger(__name__)

# Banners and portraits are shown at card size; nothing needs more than this.
MAX_IMAGE_BYTES = 10 * 1024 * 1024
# A map is zoomed into, so it gets more room than a card image (ADR-0033).
MAX_MAP_IMAGE_BYTES = 25 * 1024 * 1024

# "Test connection" makes the server dial a GM-chosen host: a few tries a minute.
CONNECTION_TESTS_PER_MINUTE = 5
# A summary sends a whole log to the model (ADR-0042): enough to redraft a few times.
SUMMARIES_PER_MINUTE = 6
# A review sends a whole adventure (ADR-0053), and so does a rewrite (ADR-0057).
REVIEWS_PER_MINUTE = 3


@dataclass(frozen=True)
class UseCases:
    list_systems: ListSystems
    list_campaigns: ListCampaigns
    create_campaign: CreateCampaign
    get_campaign: GetCampaign
    set_campaign_image: SetCampaignImage
    get_campaign_image: GetCampaignImage
    create_character: CreateCharacter
    list_characters: ListCharacters
    get_character: GetCharacter
    update_character: UpdateCharacter
    delete_character: DeleteCharacter
    set_character_portrait: SetCharacterPortrait
    get_character_portrait: GetCharacterPortrait
    suggest_portrait_prompt: SuggestPortraitPrompt
    generate_portrait: GeneratePortrait
    create_faction: CreateFaction
    list_factions: ListFactions
    get_faction: GetFaction
    update_faction: UpdateFaction
    delete_faction: DeleteFaction
    create_encounter: CreateEncounter
    list_encounters: ListEncounters
    get_encounter: GetEncounter
    update_encounter: UpdateEncounter
    delete_encounter: DeleteEncounter
    forecast_encounter: ForecastEncounter
    replay_encounter: ReplayEncounterFight
    forecast_draft: ForecastDraft
    replay_draft: ReplayDraftFight
    create_quest: CreateQuest
    list_quests: ListQuests
    get_quest: GetQuest
    update_quest: UpdateQuest
    delete_quest: DeleteQuest
    create_adventure: CreateAdventure
    list_adventures: ListAdventures
    update_adventure: UpdateAdventure
    delete_adventure: DeleteAdventure
    create_region: CreateRegion
    list_regions: ListRegions
    get_region: GetRegion
    update_region: UpdateRegion
    delete_region: DeleteRegion
    create_relationship: CreateRelationship
    list_relationships: ListRelationships
    update_relationship: UpdateRelationship
    delete_relationship: DeleteRelationship
    get_graph: GetGraph
    arrange_graph: ArrangeGraph
    create_session: CreateSession
    list_sessions: ListSessions
    update_session: UpdateSession
    delete_session: DeleteSession
    draft_session_summary: DraftSessionSummary
    summary_limit: RateLimit
    review_document: ReviewDocument
    rewrite_adventure: RewriteAdventure
    review_limit: RateLimit
    atlas: Atlas
    get_sheet: GetSheet
    save_sheet: SaveSheet
    add_connection: AddConnection
    list_connections: ListConnections
    update_connection: UpdateConnection
    delete_connection: DeleteConnection
    test_connection: TestConnection
    switch_connection: SwitchConnection
    get_profile: GetProfile
    update_profile: UpdateProfile
    set_avatar: SetAvatar
    remove_avatar: RemoveAvatar
    get_avatar: GetAvatar
    start_conversation: StartConversation
    run_turn: RunAssistantTurn
    list_conversations: ListConversations
    list_messages: ListMessages
    upload_document: UploadDocument
    list_documents: ListDocuments
    get_document: GetDocument
    delete_document: DeleteDocument
    get_note: GetNote
    save_note: SaveNote
    edit_note: EditNote
    # None when nothing could embed real vectors: uploads then stay queued (#64).
    worker: IngestionWorker | None
    chunk_search: ChunkSearch
    token_verifier: TokenVerifier


# A sqlalchemy sessionmaker; typed Any so sqlalchemy is imported only by its adapter.
def _sessions(settings: Settings) -> Any | None:
    if settings.database_url is None:
        logger.warning(
            "DATABASE_URL is not set; campaigns, conversations and documents are kept "
            "in memory."
        )
        return None
    return create_session_factory(settings.database_url)


def _token_verifier(settings: Settings) -> TokenVerifier:
    if not settings.supabase_url:
        logger.error("SUPABASE_URL is not set; authenticated routes will return 401.")
        return DenyAllVerifier()
    return SupabaseJwtVerifier(settings.supabase_url)


def _embedder(settings: Settings, *, persistent: bool) -> Embedder | None:
    if settings.open_router_api_key:
        return OpenRouterEmbedder(
            api_key=settings.open_router_api_key,
            model=settings.embedding_model,
            provider=settings.embedding_provider,
        )
    if persistent:
        # Fake vectors in a real store would be unsearchable noise that no re-embed
        # could find; better that uploads wait until the key is back.
        logger.error(
            "OPEN_ROUTER_API_KEY is not set; ingestion is off and uploads stay queued."
        )
        return None
    logger.warning("OPEN_ROUTER_API_KEY is not set; embeddings are fake (in memory).")
    # Labelled "fake", never as the real model.
    return FakeEmbedder()


def _llm(settings: Settings) -> LLMProvider:
    if settings.open_router_api_key:
        return OpenRouterChat(
            api_key=settings.open_router_api_key,
            model=settings.chat_model,
            provider=settings.chat_provider,
            max_tokens=settings.chat_max_tokens,
            reasoning_effort=settings.chat_reasoning_effort or None,
            temperature=settings.chat_temperature,
            review_max_tokens=settings.review_max_tokens,
            review_effort=settings.review_reasoning_effort or None,
        )
    logger.warning("OPEN_ROUTER_API_KEY is not set; the assistant is a fake model.")
    return FakeLLM()


def _images(settings: Settings) -> ImageGenerator:
    if settings.open_router_api_key:
        return OpenRouterImages(
            api_key=settings.open_router_api_key,
            model=settings.image_model,
            provider=settings.image_provider,
        )
    logger.warning("OPEN_ROUTER_API_KEY is not set; portraits are a fake image.")
    return FakeImages()


def _secret_box(settings: Settings) -> SecretBox | None:
    if not settings.connection_token_key:
        logger.warning(
            "CONNECTION_TOKEN_KEY is not set; MCP connections are saved without tokens."
        )
        return None
    return FernetBox(settings.connection_token_key)


def _extractor(settings: Settings) -> TextExtractor:
    if not TesseractOcr.available():
        logger.warning(
            "tesseract is not installed; scanned PDFs will wait in awaiting_ocr."
        )
        return FileExtractor(ocr=None)
    return FileExtractor(ocr=TesseractOcr(settings.ocr_languages))


def build_use_cases(
    *,
    repo: ConversationRepo | None = None,
    llm: LLMProvider | None = None,
    clock: Clock | None = None,
    verifier: TokenVerifier | None = None,
    documents: DocumentRepo | None = None,
    files: FileStore | None = None,
    embedder: Embedder | None = None,
    extractor: TextExtractor | None = None,
    campaigns: CampaignRepo | None = None,
    characters: CharacterRepo | None = None,
    sheets: SheetRepo | None = None,
    factions: FactionRepo | None = None,
    quests: QuestRepo | None = None,
    adventures: AdventureRepo | None = None,
    encounters: EncounterRepo | None = None,
    regions: RegionRepo | None = None,
    edges: EdgeRepo | None = None,
    game_sessions: SessionRepo | None = None,
    connections: ConnectionRepo | None = None,
    mcp: McpClient | None = None,
    secrets: SecretBox | None = None,
    maps: MapRepo | None = None,
    profiles: ProfileRepo | None = None,
    images: ImageGenerator | None = None,
) -> UseCases:
    settings = Settings()
    # One engine and pool shared by every SQL repository.
    sessions = None if repo and documents and campaigns else _sessions(settings)
    campaign_repo: CampaignRepo = campaigns or (
        InMemoryCampaignRepo() if sessions is None else SqlCampaignRepo(sessions)
    )
    document_repo: DocumentRepo = documents or (
        InMemoryDocumentRepo() if sessions is None else SqlDocumentRepo(sessions)
    )
    conversations: ConversationRepo = repo or (
        InMemoryConversationRepo(
            documents=document_repo
            if isinstance(document_repo, InMemoryDocumentRepo)
            else None
        )
        if sessions is None
        else SqlConversationRepo(sessions)
    )
    character_repo: CharacterRepo = characters or (
        InMemoryCharacterRepo() if sessions is None else SqlCharacterRepo(sessions)
    )
    faction_repo: FactionRepo = factions or (
        InMemoryFactionRepo() if sessions is None else SqlFactionRepo(sessions)
    )
    adventure_repo: AdventureRepo = adventures or (
        InMemoryAdventureRepo() if sessions is None else SqlAdventureRepo(sessions)
    )
    quest_repo: QuestRepo = quests or (
        InMemoryQuestRepo() if sessions is None else SqlQuestRepo(sessions)
    )
    encounter_repo: EncounterRepo = encounters or (
        InMemoryEncounterRepo() if sessions is None else SqlEncounterRepo(sessions)
    )
    region_repo: RegionRepo = regions or (
        InMemoryRegionRepo() if sessions is None else SqlRegionRepo(sessions)
    )
    edge_repo: EdgeRepo = edges or (
        InMemoryEdgeRepo() if sessions is None else SqlEdgeRepo(sessions)
    )
    session_repo: SessionRepo = game_sessions or (
        InMemorySessionRepo() if sessions is None else SqlSessionRepo(sessions)
    )
    graph = GetGraph(edge_repo, character_repo, faction_repo, quest_repo, region_repo)
    connection_lines = ConnectionLines(
        edge_repo, character_repo, faction_repo, quest_repo, region_repo
    )
    map_repo: MapRepo = maps or (
        InMemoryMapRepo() if sessions is None else SqlMapRepo(sessions)
    )
    sheet_repo: SheetRepo = sheets or (
        InMemorySheetRepo() if sessions is None else SqlSheetRepo(sessions)
    )
    connection_repo: ConnectionRepo = connections or (
        InMemoryConnectionRepo() if sessions is None else SqlConnectionRepo(sessions)
    )
    profile_repo: ProfileRepo = profiles or (
        InMemoryProfileRepo() if sessions is None else SqlProfileRepo(sessions)
    )
    box = secrets or _secret_box(settings)
    mcp_client = mcp or HttpMcpClient()
    store: FileStore = files or LocalDiskFileStore(Path(settings.file_store_path))
    provider = llm or _llm(settings)
    embed = embedder or _embedder(settings, persistent=sessions is not None)
    if sessions is not None and embed is not None:
        check_embedding_space(sessions, embed.model, embed.dimensions)
    search: ChunkSearch = (
        SqlChunkSearch(sessions, settings.retrieval_floor)
        if sessions is not None
        else InMemoryChunkSearch(document_repo)
    )
    time = clock or SystemClock()
    upload_document = UploadDocument(
        store,
        document_repo,
        time,
        max_bytes=settings.max_upload_mb * 1024 * 1024,
    )
    delete_document = DeleteDocument(store, document_repo)
    get_note = GetNote(store, document_repo)
    source = GeneratedSource(upload_document, delete_document, conversations)
    adventure_parts = (
        adventure_repo,
        character_repo,
        faction_repo,
        region_repo,
        source,
    )
    review = ReviewDocument(document_repo, character_repo, provider)
    return UseCases(
        list_systems=ListSystems(campaign_repo),
        list_campaigns=ListCampaigns(campaign_repo, session_repo),
        create_campaign=CreateCampaign(campaign_repo, time),
        get_campaign=GetCampaign(campaign_repo, session_repo),
        set_campaign_image=SetCampaignImage(
            store, campaign_repo, session_repo, max_bytes=MAX_IMAGE_BYTES
        ),
        get_campaign_image=GetCampaignImage(store, campaign_repo),
        create_character=CreateCharacter(character_repo, sheet_repo),
        list_characters=ListCharacters(character_repo),
        get_character=GetCharacter(character_repo),
        update_character=UpdateCharacter(character_repo, sheet_repo),
        delete_character=DeleteCharacter(
            character_repo, store, map_repo, quest_repo, edge_repo, adventure_repo
        ),
        set_character_portrait=SetCharacterPortrait(
            store, character_repo, max_bytes=MAX_IMAGE_BYTES
        ),
        get_character_portrait=GetCharacterPortrait(store, character_repo),
        suggest_portrait_prompt=SuggestPortraitPrompt(
            character_repo, provider, search, embed
        ),
        generate_portrait=GeneratePortrait(
            images or _images(settings),
            character_repo,
            ImageBudget(
                time,
                per_user=settings.image_daily_per_user,
                daily_usd=settings.image_daily_usd,
            ),
        ),
        create_faction=CreateFaction(faction_repo),
        list_factions=ListFactions(faction_repo),
        get_faction=GetFaction(faction_repo),
        update_faction=UpdateFaction(faction_repo),
        delete_faction=DeleteFaction(faction_repo, map_repo, edge_repo, adventure_repo),
        create_encounter=CreateEncounter(encounter_repo),
        list_encounters=ListEncounters(encounter_repo),
        get_encounter=GetEncounter(encounter_repo),
        update_encounter=UpdateEncounter(encounter_repo),
        delete_encounter=DeleteEncounter(encounter_repo),
        forecast_encounter=ForecastEncounter(encounter_repo),
        replay_encounter=ReplayEncounterFight(encounter_repo),
        forecast_draft=ForecastDraft(),
        replay_draft=ReplayDraftFight(),
        create_quest=CreateQuest(
            quest_repo, character_repo, region_repo, adventure_repo
        ),
        list_quests=ListQuests(quest_repo),
        get_quest=GetQuest(quest_repo),
        update_quest=UpdateQuest(
            quest_repo, character_repo, region_repo, adventure_repo
        ),
        delete_quest=DeleteQuest(quest_repo, edge_repo),
        create_adventure=CreateAdventure(*adventure_parts),
        list_adventures=ListAdventures(adventure_repo),
        update_adventure=UpdateAdventure(*adventure_parts),
        delete_adventure=DeleteAdventure(adventure_repo, quest_repo, source),
        create_region=CreateRegion(region_repo),
        list_regions=ListRegions(region_repo),
        get_region=GetRegion(region_repo),
        update_region=UpdateRegion(region_repo),
        delete_region=DeleteRegion(
            region_repo, quest_repo, map_repo, edge_repo, adventure_repo
        ),
        create_relationship=CreateRelationship(
            edge_repo, character_repo, faction_repo, quest_repo, region_repo
        ),
        list_relationships=ListRelationships(edge_repo),
        update_relationship=UpdateRelationship(edge_repo),
        delete_relationship=DeleteRelationship(edge_repo),
        get_graph=graph,
        arrange_graph=ArrangeGraph(edge_repo, graph),
        create_session=CreateSession(session_repo, source),
        list_sessions=ListSessions(session_repo),
        update_session=UpdateSession(session_repo, source),
        delete_session=DeleteSession(session_repo, source),
        draft_session_summary=DraftSessionSummary(session_repo, provider),
        summary_limit=RateLimit(time, limit=SUMMARIES_PER_MINUTE, window_s=60),
        review_document=review,
        rewrite_adventure=RewriteAdventure(review, adventure_repo, provider),
        review_limit=RateLimit(time, limit=REVIEWS_PER_MINUTE, window_s=60),
        atlas=Atlas(
            map_repo,
            store,
            character_repo,
            faction_repo,
            region_repo,
            source,
            max_image_bytes=MAX_MAP_IMAGE_BYTES,
        ),
        get_sheet=GetSheet(sheet_repo),
        save_sheet=SaveSheet(sheet_repo, time),
        add_connection=AddConnection(connection_repo, box, time),
        list_connections=ListConnections(connection_repo),
        update_connection=UpdateConnection(connection_repo, box),
        delete_connection=DeleteConnection(connection_repo),
        test_connection=TestConnection(
            connection_repo,
            box,
            mcp_client,
            RateLimit(time, limit=CONNECTION_TESTS_PER_MINUTE, window_s=60),
        ),
        switch_connection=SwitchConnection(connection_repo, campaign_repo),
        get_profile=GetProfile(profile_repo),
        update_profile=UpdateProfile(profile_repo),
        set_avatar=SetAvatar(store, profile_repo, PillowAvatarEncoder()),
        remove_avatar=RemoveAvatar(store, profile_repo),
        get_avatar=GetAvatar(store, profile_repo),
        start_conversation=StartConversation(conversations, time, character_repo),
        list_conversations=ListConversations(conversations),
        run_turn=RunAssistantTurn(
            conversations,
            provider,
            time,
            search,
            embed,
            top_k=settings.retrieval_top_k,
            history_messages=settings.history_messages,
            external=ExternalSources(connection_repo, box, mcp_client, provider),
            profiles=profile_repo,
            sheets=sheet_repo,
            characters=character_repo,
            quests=quest_repo,
            regions=region_repo,
            maps=map_repo,
            sessions=session_repo,
            factions=faction_repo,
            connections=connection_lines,
            adventures=adventure_repo,
            talk=RunTalkTurn(
                conversations,
                provider,
                time,
                search,
                embed,
                character_repo,
                connections=connection_lines,
            ),
            reader=ScreenReader(
                character_repo,
                faction_repo,
                quest_repo,
                region_repo,
                map_repo,
                session_repo,
                document_repo,
                connection_lines,
                graph,
                adventure_repo,
                get_note,
            ),
            documents=document_repo,
        ),
        list_messages=ListMessages(conversations, provider),
        upload_document=upload_document,
        list_documents=ListDocuments(document_repo),
        get_document=GetDocument(document_repo),
        delete_document=delete_document,
        get_note=get_note,
        save_note=SaveNote(upload_document, get_note),
        edit_note=EditNote(
            upload_document, delete_document, get_note, conversations, document_repo
        ),
        worker=None
        if embed is None
        else IngestionWorker(
            IngestDocument(
                store, document_repo, extractor or _extractor(settings), embed
            ),
            document_repo,
        ),
        chunk_search=search,
        token_verifier=verifier or _token_verifier(settings),
    )


def build_app(use_cases: UseCases | None = None) -> FastAPI:
    """The served app. The ingestion worker runs only on this path, the one uvicorn
    takes (no use cases passed in) — never in tests that hand in their own."""
    settings = Settings()
    # Run without a database, the app ships the saved sheets (local checks only).
    cases = use_cases or build_use_cases(
        sheets=None if settings.database_url else InMemorySheetRepo.with_saved_sheets()
    )
    worker = cases.worker if use_cases is None and settings.ingestion_worker else None

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if worker is not None:
            worker.start()
        yield
        if worker is not None:
            worker.stop()

    app = create_http_app(api_docs=settings.enable_api_docs, lifespan=lifespan)
    app.state.list_systems = cases.list_systems
    app.state.list_campaigns = cases.list_campaigns
    app.state.create_campaign = cases.create_campaign
    app.state.get_campaign = cases.get_campaign
    app.state.set_campaign_image = cases.set_campaign_image
    app.state.get_campaign_image = cases.get_campaign_image
    app.state.create_character = cases.create_character
    app.state.list_characters = cases.list_characters
    app.state.get_character = cases.get_character
    app.state.update_character = cases.update_character
    app.state.delete_character = cases.delete_character
    app.state.set_character_portrait = cases.set_character_portrait
    app.state.get_character_portrait = cases.get_character_portrait
    app.state.suggest_portrait_prompt = cases.suggest_portrait_prompt
    app.state.generate_portrait = cases.generate_portrait
    app.state.create_faction = cases.create_faction
    app.state.list_factions = cases.list_factions
    app.state.get_faction = cases.get_faction
    app.state.update_faction = cases.update_faction
    app.state.delete_faction = cases.delete_faction
    app.state.create_encounter = cases.create_encounter
    app.state.list_encounters = cases.list_encounters
    app.state.get_encounter = cases.get_encounter
    app.state.update_encounter = cases.update_encounter
    app.state.delete_encounter = cases.delete_encounter
    app.state.forecast_encounter = cases.forecast_encounter
    app.state.replay_encounter = cases.replay_encounter
    app.state.forecast_draft = cases.forecast_draft
    app.state.replay_draft = cases.replay_draft
    app.state.create_quest = cases.create_quest
    app.state.list_quests = cases.list_quests
    app.state.get_quest = cases.get_quest
    app.state.update_quest = cases.update_quest
    app.state.delete_quest = cases.delete_quest
    app.state.create_adventure = cases.create_adventure
    app.state.list_adventures = cases.list_adventures
    app.state.update_adventure = cases.update_adventure
    app.state.delete_adventure = cases.delete_adventure
    app.state.create_region = cases.create_region
    app.state.list_regions = cases.list_regions
    app.state.get_region = cases.get_region
    app.state.update_region = cases.update_region
    app.state.delete_region = cases.delete_region
    app.state.create_relationship = cases.create_relationship
    app.state.list_relationships = cases.list_relationships
    app.state.update_relationship = cases.update_relationship
    app.state.delete_relationship = cases.delete_relationship
    app.state.get_graph = cases.get_graph
    app.state.arrange_graph = cases.arrange_graph
    app.state.create_session = cases.create_session
    app.state.list_sessions = cases.list_sessions
    app.state.update_session = cases.update_session
    app.state.delete_session = cases.delete_session
    app.state.draft_session_summary = cases.draft_session_summary
    app.state.summary_limit = cases.summary_limit
    app.state.review_document = cases.review_document
    app.state.rewrite_adventure = cases.rewrite_adventure
    app.state.review_limit = cases.review_limit
    app.state.get_profile = cases.get_profile
    app.state.update_profile = cases.update_profile
    app.state.set_avatar = cases.set_avatar
    app.state.remove_avatar = cases.remove_avatar
    app.state.get_avatar = cases.get_avatar
    app.state.atlas = cases.atlas
    app.state.get_sheet = cases.get_sheet
    app.state.save_sheet = cases.save_sheet
    app.state.add_connection = cases.add_connection
    app.state.list_connections = cases.list_connections
    app.state.update_connection = cases.update_connection
    app.state.delete_connection = cases.delete_connection
    app.state.test_connection = cases.test_connection
    app.state.switch_connection = cases.switch_connection
    app.state.start_conversation = cases.start_conversation
    app.state.run_turn = cases.run_turn
    app.state.list_conversations = cases.list_conversations
    app.state.list_messages = cases.list_messages
    app.state.upload_document = cases.upload_document
    app.state.list_documents = cases.list_documents
    app.state.get_document = cases.get_document
    app.state.delete_document = cases.delete_document
    app.state.get_note = cases.get_note
    app.state.save_note = cases.save_note
    app.state.edit_note = cases.edit_note
    app.state.token_verifier = cases.token_verifier
    return app
