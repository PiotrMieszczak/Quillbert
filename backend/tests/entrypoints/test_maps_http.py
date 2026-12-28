import pytest
from fastapi.testclient import TestClient

# The app, gm and rival fixtures are the character suite's.
from tests.entrypoints.test_characters_http import app, gm, rival  # noqa: F401

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
JPEG = b"\xff\xd8\xff" + b"\x00" * 32


@pytest.fixture
def campaign(gm: TestClient) -> str:  # noqa: F811
    response = gm.post(
        "/api/v1/campaigns", json={"name": "Ashfall", "systemId": "dnd-2024"}
    )
    return f"/api/v1/campaigns/{response.json()['id']}"


@pytest.fixture
def url(gm: TestClient, campaign: str) -> str:  # noqa: F811
    """One map's URL."""
    created = gm.post(f"{campaign}/maps", json={"name": " The  Vale "})
    assert created.status_code == 201, created.text
    assert created.json() == {
        "id": created.json()["id"],
        "name": "The Vale",
        "imageUrl": None,
    }
    return f"{campaign}/maps/{created.json()['id']}"


def _marker(client: TestClient, url: str, **body) -> dict:
    response = client.post(
        f"{url}/markers", json={"x": 0.25, "y": 0.5, "title": "Salt Gate"} | body
    )
    assert response.status_code == 201, response.text
    return response.json()


def _documents(client: TestClient, campaign: str) -> list[dict]:
    return client.get(f"{campaign}/documents").json()


def test_maps_are_listed_renamed_and_deleted(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    assert gm.post(f"{campaign}/maps", json={"name": " "}).status_code == 400
    assert gm.patch(url, json={"name": "Old Vale"}).json()["name"] == "Old Vale"
    assert [m["name"] for m in gm.get(f"{campaign}/maps").json()] == ["Old Vale"]
    assert gm.delete(url).status_code == 204
    assert gm.get(url).status_code == 404
    assert gm.get(f"{campaign}/maps").json() == []


def test_another_gm_sees_nothing(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    url: str,
) -> None:
    marker = _marker(gm, url)
    gm.post(f"{url}/image", files={"file": ("m.png", PNG)})
    for path in ("", "/image", "/markers"):
        assert rival.get(url + path).status_code == 404
    assert rival.patch(url, json={"name": "Mine"}).status_code == 404
    assert rival.delete(url).status_code == 404
    assert rival.post(f"{url}/markers", json=marker).status_code == 404
    one = f"{url}/markers/{marker['id']}"
    assert rival.patch(one, json={"title": "Mine"}).status_code == 404
    assert rival.delete(one).status_code == 404
    assert gm.get(f"{url}/markers").json() == [marker]


def test_the_image_is_checked_served_and_replaced(
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    assert gm.get(f"{url}/image").status_code == 404
    svg = gm.post(f"{url}/image", files={"file": ("m.svg", b"<svg></svg>")})
    assert svg.status_code == 415
    first = gm.post(f"{url}/image", files={"file": ("m.png", PNG)}).json()["imageUrl"]
    served = gm.get(first)
    assert served.content == PNG
    assert served.headers["content-type"] == "image/png"
    assert served.headers["x-content-type-options"] == "nosniff"

    marker = _marker(gm, url)
    second = gm.post(f"{url}/image", files={"file": ("m.jpg", JPEG)}).json()
    assert second["imageUrl"] != first
    assert gm.get(second["imageUrl"]).content == JPEG
    # Replacing the image keeps the markers where they were.
    assert gm.get(f"{url}/markers").json() == [marker]


def test_an_oversized_image_is_refused(
    gm: TestClient,  # noqa: F811
    url: str,
    app,  # noqa: F811
) -> None:
    app.state.atlas._max_image_bytes = 16
    assert gm.post(f"{url}/image", files={"file": ("m.png", PNG)}).status_code == 413
    assert gm.get(url).json()["imageUrl"] is None


def test_a_marker_needs_a_position_inside_the_image_and_a_title(
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    created = _marker(gm, url, title="  Salt  Gate ", description=" ")
    assert created == {
        "id": created["id"],
        "x": 0.25,
        "y": 0.5,
        "title": "Salt Gate",
        "description": None,
        "notes": None,
        "icon": None,
        "color": None,
        "tags": [],
        "targetType": None,
        "targetId": None,
    }
    bad = (
        {"x": 1.01},
        {"y": -0.1},
        {"title": " "},
        {"color": "red"},
        {"targetType": "character"},
        {"targetType": "character", "targetId": 999},
        {"tags": ["x" * 41]},
    )
    for body in bad:
        response = gm.post(
            f"{url}/markers", json={"x": 0.1, "y": 0.1, "title": "t"} | body
        )
        assert response.status_code == 400, body
    assert gm.get(f"{url}/markers").json() == [created]


def test_patch_moves_and_edits_only_what_is_sent(
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    marker = _marker(gm, url, description="East gate", notes="Trapped")
    one = f"{url}/markers/{marker['id']}"
    moved = gm.patch(one, json={"x": 0.9, "notes": None})
    assert moved.status_code == 200, moved.text
    assert moved.json() == marker | {"x": 0.9, "notes": None}
    for body in ({"title": None}, {"x": None}, {"y": 2}):
        assert gm.patch(one, json=body).status_code == 400
    assert gm.get(f"{url}/markers").json() == [moved.json()]
    assert gm.delete(one).status_code == 204
    assert gm.patch(one, json={"x": 0.1}).status_code == 404


def test_tags_are_cleaned_and_listed_for_the_whole_campaign(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    marker = _marker(gm, url, tags=[" town ", "port", "town", ""])
    assert marker["tags"] == ["town", "port"]
    city = gm.post(f"{campaign}/maps", json={"name": "City"}).json()["id"]
    _marker(gm, f"{campaign}/maps/{city}", tags=["inn", "town"])
    assert gm.get(f"{campaign}/maps/tags").json() == ["inn", "port", "town"]
    one = f"{url}/markers/{marker['id']}"
    assert gm.patch(one, json={"tags": ["ruin"]}).json()["tags"] == ["ruin"]
    assert gm.patch(one, json={"tags": None}).status_code == 400
    assert gm.get(f"{campaign}/maps/tags").json() == ["inn", "ruin", "town"]


def test_deleting_a_linked_record_clears_the_link_and_keeps_the_pin(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    character = gm.post(f"{campaign}/characters", json={"name": "Vex"}).json()["id"]
    faction = gm.post(f"{campaign}/factions", json={"name": "Court"}).json()["id"]
    city = gm.post(f"{campaign}/maps", json={"name": "City"}).json()["id"]
    region = gm.post(f"{campaign}/regions", json={"name": "Salt Gate"}).json()["id"]
    targets = {
        "character": (character, f"{campaign}/characters/{character}"),
        "faction": (faction, f"{campaign}/factions/{faction}"),
        "map": (city, f"{campaign}/maps/{city}"),
        "region": (region, f"{campaign}/regions/{region}"),
    }
    for kind, (target_id, target_url) in targets.items():
        marker = _marker(gm, url, title=kind, targetType=kind, targetId=target_id)
        assert (marker["targetType"], marker["targetId"]) == (kind, target_id)
        assert gm.delete(target_url).status_code == 204
        after = gm.get(f"{url}/markers").json()
        assert [m for m in after if m["id"] == marker["id"]] == [
            marker | {"targetType": None, "targetId": None}
        ]


def test_a_marker_links_only_to_a_region_of_its_campaign(
    gm: TestClient,  # noqa: F811
    app,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    other = gm.post("/api/v1/campaigns", json={"name": "B", "systemId": "dnd-2024"})
    theirs = gm.post(
        f"/api/v1/campaigns/{other.json()['id']}/regions", json={"name": "Far Reach"}
    ).json()["id"]
    body = {"x": 0, "y": 0, "title": "P", "targetType": "region", "targetId": theirs}
    refused = gm.post(f"{url}/markers", json=body)
    assert refused.status_code == 400

    region = gm.post(
        f"{campaign}/regions",
        json={"name": "Undercity", "summary": "Drowned halls", "notes": "A trap"},
    ).json()["id"]
    linked = _marker(
        gm, url, description="The gate", targetType="region", targetId=region
    )
    # The marker keeps its own text, and the region's never enters the map's source.
    assert linked["description"] == "The gate"
    text = _source(app, campaign, "map-the-vale.md")
    assert "The gate" in text
    assert "Undercity" not in text and "Drowned" not in text


def _source(app, campaign: str, name: str) -> str:  # noqa: F811
    """The text of the campaign document called `name`."""
    campaign_id = campaign.rsplit("/", 1)[1]
    documents = app.state.atlas._source._upload._repo
    (document,) = [d for d in documents._documents.values() if d.filename == name]
    assert document.campaign_id == campaign_id
    return app.state.atlas._files.read(document.storage_key).decode()


def test_marker_text_becomes_one_campaign_document_without_notes(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
    app,  # noqa: F811
) -> None:
    assert _documents(gm, campaign) == []
    first = _marker(
        gm,
        url,
        description="The east gate.",
        notes="SECRET trap",
        tags=["gate", "city"],
    )
    _marker(gm, url, title="Old Mill")
    names = [d["filename"] for d in _documents(gm, campaign)]
    assert names == ["map-the-vale.md"]
    text = _source(app, campaign, "map-the-vale.md")
    map_id = url.rsplit("/", 1)[1]
    assert text == (
        f"# The Vale\n\nCampaign atlas map {map_id}.\n\n"
        "## Salt Gate\n\nTags: gate, city\n\nThe east gate.\n\n"
        "## Old Mill\n"
    )
    assert "SECRET" not in text

    # Notes and position are not in the text, so the document is left alone.
    before = _documents(gm, campaign)
    gm.patch(f"{url}/markers/{first['id']}", json={"notes": "moved", "x": 0.9})
    assert _documents(gm, campaign) == before

    # An edit replaces the document; the old one is gone.
    gm.patch(f"{url}/markers/{first['id']}", json={"description": "Barred."})
    after = _documents(gm, campaign)
    assert len(after) == 1 and after[0]["id"] != before[0]["id"]
    assert "Barred." in _source(app, campaign, "map-the-vale.md")

    gm.patch(url, json={"name": "Old Vale"})
    assert [d["filename"] for d in _documents(gm, campaign)] == ["map-old-vale.md"]

    assert gm.delete(url).status_code == 204
    assert _documents(gm, campaign) == []


def test_two_maps_with_the_same_text_keep_their_own_documents(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    twin = gm.post(f"{campaign}/maps", json={"name": "The Vale"}).json()
    twin_url = f"{campaign}/maps/{twin['id']}"
    _marker(gm, url, description="The east gate.")
    _marker(gm, twin_url, description="The east gate.")
    assert len(_documents(gm, campaign)) == 2

    # Deleting one map leaves the other's source in the library.
    assert gm.delete(url).status_code == 204
    (left,) = _documents(gm, campaign)
    assert left["filename"] == "map-the-vale.md"


def test_a_rebuild_keeps_the_replies_that_cited_the_old_text(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
    app,  # noqa: F811
) -> None:
    from datetime import UTC, datetime

    from app.domain.assistant import (
        SUPERSEDED,
        Citation,
        Conversation,
        Message,
        Mode,
        Role,
    )

    marker = _marker(gm, url, description="The east gate.")
    (document,) = _documents(gm, campaign)
    conversations = app.state.atlas._source._conversations
    conversation = Conversation(
        conversations.next_conversation_id(),
        campaign.rsplit("/", 1)[1],
        Mode.RESEARCH,
        datetime.now(UTC),
    )
    conversations.save(conversation)
    chunk_id = document["id"] * 100_000
    cited = Citation("S1", chunk_id, document["id"], "map-the-vale.md", None, None)
    conversations.add_message(
        Message(
            conversations.next_message_id(),
            conversation.id,
            Role.ASSISTANT,
            "It faces east [S1].",
            datetime.now(UTC),
            Mode.RESEARCH,
            citations=(cited,),
        )
    )

    gm.patch(f"{url}/markers/{marker['id']}", json={"description": "Barred."})
    (kept,) = conversations.get(conversation.id).messages[0].citations
    assert (kept.chunk_id, kept.document_id) == (None, None)
    assert (kept.filename, kept.attribution) == ("map-the-vale.md", SUPERSEDED)


def test_the_last_marker_gone_removes_the_document(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    marker = _marker(gm, url)
    assert len(_documents(gm, campaign)) == 1
    gm.delete(f"{url}/markers/{marker['id']}")
    assert _documents(gm, campaign) == []


def test_a_failing_rebuild_does_not_fail_the_save(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
    app,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def boom(**_kwargs):
        raise RuntimeError("store is down")

    monkeypatch.setattr(app.state.atlas._source._upload, "execute", boom)
    marker = _marker(gm, url, description="The east gate.")
    assert gm.get(f"{url}/markers").json() == [marker]
    assert _documents(gm, campaign) == []
