import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from app.adapters.persistence.memory.adventures import InMemoryAdventureRepo
from app.adapters.persistence.memory.campaigns import InMemoryCampaignRepo
from app.adapters.persistence.memory.characters import InMemoryCharacterRepo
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
from app.adapters.persistence.sqlalchemy.engine import create_session_factory
from app.adapters.persistence.sqlalchemy.repositories import (
    SqlAdventureRepo,
    SqlCampaignRepo,
    SqlCharacterRepo,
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
from app.adapters.persistence.sqlalchemy.tables import CampaignRow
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
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

BACKEND = Path(__file__).resolve().parents[2]
CAMPAIGNS = {"ashfall", "other"}


def _alembic(url: str) -> Config:
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option(
        "script_location", str(BACKEND / config.get_main_option("script_location"))
    )
    config.set_main_option("sqlalchemy.url", url)
    return config


@pytest.fixture(scope="session")
def database_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL")
    if url:
        return url
    if os.environ.get("CI"):
        pytest.fail(
            "TEST_DATABASE_URL must be set in CI; Postgres tests may not skip there."
        )
    pytest.skip("TEST_DATABASE_URL is not set; skipping Postgres tests.")


@pytest.fixture(scope="session")
def migrated(database_url: str) -> str:
    """Upgrade, downgrade, upgrade: every migration must run both ways."""
    config = _alembic(database_url)
    command.upgrade(config, "head")
    command.downgrade(config, "base")
    command.upgrade(config, "head")
    return database_url


@pytest.fixture
def alembic_config(migrated: str) -> Config:
    return _alembic(migrated)


@pytest.fixture
def sessions(migrated: str) -> Iterator[sessionmaker[Session]]:
    factory = create_session_factory(migrated)
    with factory.begin() as session:
        session.execute(
            text(
                "TRUNCATE citation, chunk, document, message, conversation, character, "
                "relationship, graph_spot, encounter, quest, adventure, region, "
                "session, faction, map_marker, map, "
                "campaign_mcp_server, mcp_server, campaign, "
                "sheet_template, profile "
                "RESTART IDENTITY CASCADE"
            )
        )
        # system rows are reference data from migration 0002 and are not truncated.
        session.add_all(
            CampaignRow(id=cid, name=cid.title(), system_id="dnd-2024", tint="#000000")
            for cid in sorted(CAMPAIGNS)
        )
    yield factory
    factory.kw["bind"].dispose()


@pytest.fixture(params=["memory", "postgres"])
def conversation_repo(request: pytest.FixtureRequest) -> ConversationRepo:
    if request.param == "memory":
        return InMemoryConversationRepo(campaigns=CAMPAIGNS)
    return SqlConversationRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def document_repo(request: pytest.FixtureRequest) -> DocumentRepo:
    if request.param == "memory":
        return InMemoryDocumentRepo(campaigns=CAMPAIGNS)
    return SqlDocumentRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def campaign_repo(request: pytest.FixtureRequest) -> CampaignRepo:
    if request.param == "memory":
        return InMemoryCampaignRepo()
    sessions = request.getfixturevalue("sessions")
    with sessions.begin() as session:
        session.execute(text("TRUNCATE campaign CASCADE"))
    return SqlCampaignRepo(sessions)


@pytest.fixture(params=["memory", "postgres"])
def character_repo(request: pytest.FixtureRequest) -> CharacterRepo:
    if request.param == "memory":
        return InMemoryCharacterRepo()
    return SqlCharacterRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def sheet_repo(request: pytest.FixtureRequest) -> SheetRepo:
    if request.param == "memory":
        return InMemorySheetRepo()
    return SqlSheetRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def quest_repo(request: pytest.FixtureRequest) -> QuestRepo:
    if request.param == "memory":
        return InMemoryQuestRepo()
    return SqlQuestRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def adventure_repo(request: pytest.FixtureRequest) -> AdventureRepo:
    if request.param == "memory":
        return InMemoryAdventureRepo()
    return SqlAdventureRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def region_repo(request: pytest.FixtureRequest) -> RegionRepo:
    if request.param == "memory":
        return InMemoryRegionRepo()
    return SqlRegionRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def session_repo(request: pytest.FixtureRequest) -> SessionRepo:
    if request.param == "memory":
        return InMemorySessionRepo()
    return SqlSessionRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def faction_repo(request: pytest.FixtureRequest) -> FactionRepo:
    if request.param == "memory":
        return InMemoryFactionRepo()
    return SqlFactionRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def connection_repo(request: pytest.FixtureRequest) -> ConnectionRepo:
    if request.param == "memory":
        return InMemoryConnectionRepo()
    return SqlConnectionRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def map_repo(request: pytest.FixtureRequest) -> MapRepo:
    if request.param == "memory":
        return InMemoryMapRepo()
    return SqlMapRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def profile_repo(request: pytest.FixtureRequest) -> ProfileRepo:
    if request.param == "memory":
        return InMemoryProfileRepo()
    return SqlProfileRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def encounter_repo(request: pytest.FixtureRequest) -> EncounterRepo:
    if request.param == "memory":
        return InMemoryEncounterRepo()
    return SqlEncounterRepo(request.getfixturevalue("sessions"))


@pytest.fixture(params=["memory", "postgres"])
def edge_repo(request: pytest.FixtureRequest) -> EdgeRepo:
    if request.param == "memory":
        return InMemoryEdgeRepo()
    return SqlEdgeRepo(request.getfixturevalue("sessions"))
