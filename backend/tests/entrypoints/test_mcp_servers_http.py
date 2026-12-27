"""#159: a GM's MCP connections. One test or more per acceptance criterion."""

import logging
from datetime import UTC, datetime
from pathlib import Path

import pytest
from app.adapters.clock.frozen import FrozenClock
from app.adapters.files import LocalDiskFileStore
from app.adapters.persistence.memory.campaigns import InMemoryCampaignRepo
from app.adapters.persistence.memory.characters import InMemoryCharacterRepo
from app.adapters.persistence.memory.connections import InMemoryConnectionRepo
from app.adapters.persistence.memory.conversations import InMemoryConversationRepo
from app.adapters.persistence.memory.documents import InMemoryDocumentRepo
from app.adapters.secrets import FernetBox
from app.composition import build_app, build_use_cases
from app.ports.mcp import AddressRefused, McpError, McpTool
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from tests.entrypoints.test_characters_http import TwoUsers

NOW = datetime(2026, 11, 29, 12, 0, tzinfo=UTC)
URL = "/api/v1/mcp-servers"
TOKEN = "s3cr3t-bearer-value"


class FakeMcp:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str | None]] = []
        self.error: Exception | None = None

    def list_tools(self, url: str, token: str | None) -> list[McpTool]:
        self.calls.append((url, token))
        if self.error:
            raise self.error
        return [McpTool("search_rules", "Search rules.", True, "query")]

    def call_tool(self, *_args, **_kwargs) -> list[str]:
        raise AssertionError("#159 never calls a tool")


@pytest.fixture
def repo() -> InMemoryConnectionRepo:
    return InMemoryConnectionRepo()


@pytest.fixture
def box() -> FernetBox:
    return FernetBox(Fernet.generate_key().decode())


@pytest.fixture
def mcp() -> FakeMcp:
    return FakeMcp()


@pytest.fixture
def app(tmp_path: Path, repo, box, mcp):
    use_cases = build_use_cases(
        repo=InMemoryConversationRepo(),
        documents=InMemoryDocumentRepo(),
        campaigns=InMemoryCampaignRepo(),
        characters=InMemoryCharacterRepo(),
        files=LocalDiskFileStore(tmp_path / "files"),
        verifier=TwoUsers(),
        clock=FrozenClock(NOW),
        connections=repo,
        mcp=mcp,
        secrets=box,
    )
    return build_app(use_cases)


@pytest.fixture
def gm(app) -> TestClient:
    return TestClient(app, headers={"Authorization": "Bearer gm-token"})


@pytest.fixture
def rival(app) -> TestClient:
    return TestClient(app, headers={"Authorization": "Bearer rival-token"})


def _campaign(client: TestClient) -> str:
    response = client.post(
        "/api/v1/campaigns", json={"name": "Ashfall", "systemId": "dnd-2024"}
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def _add(client: TestClient, **body) -> dict:
    response = client.post(
        URL,
        json={"name": "Open5e", "url": "https://api.open5e.com/mcp", "consent": True}
        | body,
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_the_owner_can_add_test_list_change_and_remove(
    gm: TestClient, mcp: FakeMcp
) -> None:
    created = _add(gm, name="  Open5e  rules ")
    assert created == {
        "id": created["id"],
        "name": "Open5e rules",
        "url": "https://api.open5e.com/mcp",
        "hasToken": False,
        "tools": [],
        "campaignIds": [],
        "consentedAt": "2026-11-29T12:00:00Z",
        "catalogId": None,
        "description": None,
    }
    one = f"{URL}/{created['id']}"

    tested = gm.post(f"{one}/test")
    assert tested.status_code == 200, tested.text
    assert tested.json() == [
        {
            "name": "search_rules",
            "description": "Search rules.",
            "readOnly": True,
            "queryArg": "query",
        }
    ]
    assert mcp.calls == [("https://api.open5e.com/mcp", None)]

    patched = gm.patch(one, json={"tools": ["search_rules", " search_rules "]})
    assert patched.status_code == 200, patched.text
    assert patched.json()["tools"] == ["search_rules"]
    assert gm.get(URL).json() == [patched.json()]

    for body in ({"name": None}, {"url": None}, {"tools": None}, {"name": " "}):
        assert gm.patch(one, json=body).status_code == 400

    assert gm.delete(one).status_code == 204
    assert gm.get(URL).json() == []
    assert gm.delete(one).status_code == 404


def test_another_gm_gets_404_and_sees_nothing(
    gm: TestClient, rival: TestClient, mcp: FakeMcp
) -> None:
    one = f"{URL}/{_add(gm)['id']}"
    mine, theirs = _campaign(gm), _campaign(rival)

    assert rival.get(URL).json() == []
    assert rival.patch(one, json={"name": "Mine now"}).status_code == 404
    assert rival.post(f"{one}/test").status_code == 404
    assert rival.put(f"{one}/campaigns/{theirs}").status_code == 404
    assert rival.delete(f"{one}/campaigns/{mine}").status_code == 404
    assert rival.delete(one).status_code == 404
    # The owner cannot switch it on for someone else's campaign either.
    assert gm.put(f"{one}/campaigns/{theirs}").status_code == 404

    assert mcp.calls == []
    assert gm.get(URL).json()[0]["name"] == "Open5e"


def test_the_token_is_sealed_never_returned_and_never_logged(
    gm: TestClient,
    repo: InMemoryConnectionRepo,
    box: FernetBox,
    mcp: FakeMcp,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.DEBUG)
    created = gm.post(
        URL,
        json={
            "name": "Notes",
            "url": "https://notes.example/mcp",
            "token": TOKEN,
            "consent": True,
        },
    )
    one = f"{URL}/{created.json()['id']}"
    responses = [
        created,
        gm.get(URL),
        gm.post(f"{one}/test"),
        gm.patch(one, json={"name": "Notes 2"}),
    ]

    assert created.json()["hasToken"] is True
    sealed = repo.get("gm", created.json()["id"]).sealed_token
    assert sealed != TOKEN and TOKEN not in sealed
    assert box.open(sealed) == TOKEN
    assert mcp.calls == [("https://notes.example/mcp", TOKEN)]
    for response in responses:
        assert response.status_code < 300, response.text
        assert TOKEN not in response.text and sealed not in response.text
    assert TOKEN not in caplog.text and sealed not in caplog.text

    removed = gm.patch(one, json={"token": None})
    assert removed.json()["hasToken"] is False
    assert repo.get("gm", created.json()["id"]).sealed_token is None


def test_a_new_url_drops_the_saved_token_unless_one_comes_with_it(
    gm: TestClient,
) -> None:
    one = f"{URL}/{_add(gm, token=TOKEN)['id']}"
    moved = gm.patch(one, json={"url": "https://other.example/mcp"})
    assert moved.json()["hasToken"] is False
    moved = gm.patch(one, json={"url": "https://third.example/mcp", "token": TOKEN})
    assert moved.json()["hasToken"] is True
    assert gm.patch(one, json={"name": "Renamed"}).json()["hasToken"] is True


@pytest.mark.parametrize("consent", [None, False])
def test_a_connection_is_saved_only_with_consent(
    gm: TestClient, consent: bool | None
) -> None:
    body = {"name": "Open5e", "url": "https://api.open5e.com/mcp"}
    if consent is not None:
        body["consent"] = consent
    response = gm.post(URL, json=body)
    assert response.status_code == 400
    assert "consent" in response.json()["detail"]
    assert gm.get(URL).json() == []
    assert _add(gm)["consentedAt"] == "2026-11-29T12:00:00Z"


@pytest.mark.parametrize(
    "url",
    ["http://api.open5e.com/mcp", "https://u:p@api.open5e.com/mcp", "https://", "x"],
)
def test_only_a_plain_https_url_is_saved(gm: TestClient, url: str) -> None:
    response = gm.post(URL, json={"name": "x", "url": url, "consent": True})
    assert response.status_code == 400
    assert gm.get(URL).json() == []


def test_there_is_no_cap_on_connections(gm: TestClient) -> None:
    # ADR-0035 decision 1: the fourth, tenth and fiftieth all save.
    for n in range(50):
        _add(gm, name=f"Source {n}")
    assert len(gm.get(URL).json()) == 50


def test_the_gms_description_is_saved_cleaned_and_bounded(gm: TestClient) -> None:
    created = gm.post(
        URL,
        json={
            "name": "Vault",
            "url": "https://vault.example/mcp",
            "consent": True,
            "description": "  Session notes   and NPCs ",
        },
    ).json()
    assert created["description"] == "Session notes and NPCs"
    one = f"{URL}/{created['id']}"
    assert gm.patch(one, json={"description": "x" * 201}).status_code == 422
    assert gm.patch(one, json={"description": None}).json()["description"] is None


def test_a_connection_is_off_for_every_campaign_until_switched_on(
    gm: TestClient,
) -> None:
    ashfall, other = _campaign(gm), _campaign(gm)
    created = _add(gm)
    one = f"{URL}/{created['id']}"
    assert created["campaignIds"] == []

    for _ in range(2):
        assert gm.put(f"{one}/campaigns/{ashfall}").status_code == 204
    assert gm.get(URL).json()[0]["campaignIds"] == [ashfall]

    assert gm.put(f"{one}/campaigns/{other}").status_code == 204
    assert gm.delete(f"{one}/campaigns/{ashfall}").status_code == 204
    assert gm.get(URL).json()[0]["campaignIds"] == [other]


def test_test_connection_is_rate_limited(gm: TestClient, mcp: FakeMcp) -> None:
    one = f"{URL}/{_add(gm)['id']}"
    for _ in range(5):
        assert gm.post(f"{one}/test").status_code == 200
    limited = gm.post(f"{one}/test")
    assert limited.status_code == 429
    assert limited.headers["retry-after"] == "60"
    assert len(mcp.calls) == 5


@pytest.mark.parametrize(
    "reason", ["host is not a public address", "host does not resolve"]
)
def test_every_refused_address_gets_one_generic_error(
    gm: TestClient, mcp: FakeMcp, reason: str
) -> None:
    one = f"{URL}/{_add(gm)['id']}"
    mcp.error = AddressRefused(reason)
    response = gm.post(f"{one}/test")
    assert response.status_code == 422
    assert response.json() == {"detail": "this address cannot be used"}


def test_an_unreachable_server_is_a_bad_gateway(gm: TestClient, mcp: FakeMcp) -> None:
    one = f"{URL}/{_add(gm)['id']}"
    mcp.error = McpError("the server was not reached (ConnectError)")
    response = gm.post(f"{one}/test")
    assert response.status_code == 502
    assert response.json() == {"detail": "the server was not reached (ConnectError)"}


def test_the_catalog_lists_vetted_apps_in_our_words(gm: TestClient) -> None:
    """#195: a card shows the catalog's description, never a server's tool text."""
    response = gm.get("/api/v1/mcp-catalog")
    assert response.status_code == 200
    entries = {entry["id"]: entry for entry in response.json()}
    assert list(entries) == ["notion", "miro", "obsidian", "custom"]
    assert entries["notion"]["connect"] == "signin"
    assert entries["notion"]["url"] == "https://mcp.notion.com/mcp"
    assert entries["obsidian"]["allowedTools"] == [
        "obsidian_search_notes",
        "obsidian_get_note",
        "obsidian_list_notes",
        "obsidian_list_tags",
    ]
    assert entries["custom"]["allowedTools"] is None
    assert all(entry["description"] for entry in entries.values())
    assert TestClient(gm.app).get("/api/v1/mcp-catalog").status_code == 401


def test_a_catalog_connection_ticks_only_its_allowlisted_tools(gm: TestClient) -> None:
    created = _add(
        gm,
        name="Vault",
        url="https://notes.example.com/mcp",
        catalogId="obsidian",
    )
    assert created["catalogId"] == "obsidian"
    one = f"{URL}/{created['id']}"
    ok = gm.patch(one, json={"tools": ["obsidian_search_notes", "obsidian_get_note"]})
    assert ok.status_code == 200, ok.text
    refused = gm.patch(one, json={"tools": ["obsidian_write_note"]})
    assert refused.status_code == 422
    assert "obsidian_write_note" in refused.json()["detail"]
    assert gm.get(URL).json()[0]["tools"] == [
        "obsidian_search_notes",
        "obsidian_get_note",
    ]


def test_sign_in_and_unknown_entries_cannot_be_added_by_address(
    gm: TestClient,
) -> None:
    for entry in ("notion", "srd", "nope"):  # srd was dropped (#269)
        response = gm.post(
            URL,
            json={
                "name": "X",
                "url": "https://x.example.com/mcp",
                "consent": True,
                "catalogId": entry,
            },
        )
        assert response.status_code == 400, entry
