import pytest
from fastapi.testclient import TestClient

# The app, gm and rival fixtures are the character suite's.
from tests.entrypoints.test_characters_http import app, gm, rival  # noqa: F401


@pytest.fixture
def campaign(gm: TestClient) -> str:  # noqa: F811
    response = gm.post(
        "/api/v1/campaigns", json={"name": "Ashfall", "systemId": "dnd-2024"}
    )
    return f"/api/v1/campaigns/{response.json()['id']}"


@pytest.fixture
def url(campaign: str) -> str:
    return f"{campaign}/adventures"


def _create(client: TestClient, url: str, **body) -> dict:
    body = {"title": "The Salt-Wake Bargain"} | body
    response = client.post(url, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def _source(app, client: TestClient, campaign: str) -> str | None:  # noqa: F811
    documents = client.get(f"{campaign}/documents").json()
    if not documents:
        return None
    (document,) = documents
    upload = app.state.create_adventure._source._upload
    stored = upload._repo._documents[document["id"]]
    return upload._files.read(stored.storage_key).decode()


def test_an_adventure_needs_only_a_title(gm: TestClient, url: str) -> None:  # noqa: F811
    created = _create(gm, url, title="  The Salt-Wake Bargain ", premise=" ")
    assert created == {
        "id": created["id"],
        "title": "The Salt-Wake Bargain",
        "status": "draft",
        "premise": None,
        "background": None,
        "timeline": None,
        "endings": [],
        "levelRange": None,
        "regionId": None,
        "notes": None,
        "hooks": [],
        "scenes": [],
        "characters": [],
        "factions": [],
        "sourceDocumentId": None,
    }
    assert gm.get(url).json() == [created]


def test_bad_input_is_refused(gm: TestClient, url: str) -> None:  # noqa: F811
    assert gm.post(url, json={"title": " "}).status_code == 400
    for bad in (
        {"status": "done"},
        {"levelRange": "x" * 41},
        {"scenes": [{"title": "x"}] * 61},
        {"hooks": [{"text": "x", "kind": "heist"}]},
    ):
        assert gm.post(url, json={"title": "x"} | bad).status_code == 422, bad
    for bad in (
        {"scenes": [{"title": " "}]},
        {"hooks": [{"text": " "}]},
        {"regionId": 9999},
        {"scenes": [{"title": "x", "regionId": 9999}]},
        {"characters": [{"id": 9999}]},
        {"factions": [{"id": 9999}]},
    ):
        assert gm.post(url, json={"title": "x"} | bad).status_code == 400, bad
    assert gm.get(url).json() == []


def test_a_patch_replaces_a_list_whole_and_keeps_the_ids(
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    made = _create(
        gm,
        url,
        premise="Dry harbour.",
        scenes=[{"title": "The quay"}, {"title": "The wreck"}],
    )
    one = f"{url}/{made['id']}"
    quay, wreck = made["scenes"]
    changed = gm.patch(
        one, json={"scenes": [wreck, {"title": "Ambush"}, quay], "premise": None}
    )
    assert changed.status_code == 200, changed.text
    after = changed.json()
    assert [s["title"] for s in after["scenes"]] == ["The wreck", "Ambush", "The quay"]
    assert (after["scenes"][0], after["scenes"][2]) == (wreck, quay)
    assert (after["title"], after["premise"]) == (made["title"], None)
    assert gm.get(url).json() == [after]
    for body in ({"title": None}, {"status": None}, {"scenes": None}):
        assert gm.patch(one, json=body).status_code == 400


def test_a_scene_of_another_adventure_is_copied_never_taken(
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    theirs = _create(gm, url, scenes=[{"title": "The quay"}])
    mine = _create(gm, url, title="Mine")
    changed = gm.patch(f"{url}/{mine['id']}", json={"scenes": theirs["scenes"]}).json()
    assert changed["scenes"][0]["id"] != theirs["scenes"][0]["id"]
    assert gm.get(url).json()[1] == theirs


def test_another_gm_gets_404(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    url: str,
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    assert rival.get(url).status_code == 404
    assert rival.post(url, json={"title": "Mine"}).status_code == 404
    assert rival.patch(one, json={"title": "Mine"}).status_code == 404
    assert rival.delete(one).status_code == 404
    assert len(gm.get(url).json()) == 1


def test_an_adventure_of_another_campaign_is_404(gm: TestClient, url: str) -> None:  # noqa: F811
    mine = _create(gm, url)
    other = gm.post(
        "/api/v1/campaigns", json={"name": "Other", "systemId": "dnd-2024"}
    ).json()
    one = f"/api/v1/campaigns/{other['id']}/adventures/{mine['id']}"
    assert gm.patch(one, json={"title": "x"}).status_code == 404
    assert gm.delete(one).status_code == 404


def test_deleting_an_adventure_keeps_everything_it_named(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    npc = gm.post(f"{campaign}/characters", json={"name": "Maerwyn"}).json()
    faction = gm.post(f"{campaign}/factions", json={"name": "The guild"}).json()
    place = gm.post(f"{campaign}/regions", json={"name": "The quay"}).json()
    made = _create(
        gm,
        url,
        regionId=place["id"],
        premise="Dry.",
        scenes=[{"title": "One", "regionId": place["id"]}],
        characters=[{"id": npc["id"], "role": "the client"}],
        factions=[{"id": faction["id"]}],
    )
    quest = gm.post(
        f"{campaign}/quests", json={"title": "Dig", "adventureId": made["id"]}
    ).json()
    assert quest["adventureId"] == made["id"]
    assert (
        gm.post(
            f"{campaign}/quests", json={"title": "x", "adventureId": 99}
        ).status_code
        == 400
    )
    assert gm.delete(f"{url}/{made['id']}").status_code == 204
    assert gm.get(f"{campaign}/quests").json() == [quest | {"adventureId": None}]
    assert gm.get(f"{campaign}/characters/{npc['id']}").status_code == 200
    assert gm.get(f"{campaign}/factions").json()[0]["id"] == faction["id"]
    assert gm.get(f"{campaign}/regions").json()[0]["id"] == place["id"]
    assert gm.get(f"{campaign}/documents").json() == []


def test_a_deleted_record_leaves_the_adventure(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    npc = gm.post(f"{campaign}/characters", json={"name": "Maerwyn"}).json()
    faction = gm.post(f"{campaign}/factions", json={"name": "The guild"}).json()
    place = gm.post(f"{campaign}/regions", json={"name": "The quay"}).json()
    _create(
        gm,
        url,
        regionId=place["id"],
        scenes=[{"title": "One", "regionId": place["id"]}],
        characters=[{"id": npc["id"]}],
        factions=[{"id": faction["id"]}],
    )
    for path in (
        f"characters/{npc['id']}",
        f"factions/{faction['id']}",
        f"regions/{place['id']}",
    ):
        assert gm.delete(f"{campaign}/{path}").status_code == 204
    (left,) = gm.get(url).json()
    assert (left["characters"], left["factions"], left["regionId"]) == ([], [], None)
    assert left["scenes"][0]["regionId"] is None


def test_a_saved_adventure_is_one_planned_source_without_gm_notes(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
    app,  # noqa: F811
) -> None:
    npc = gm.post(f"{campaign}/characters", json={"name": "Maerwyn"}).json()
    place = gm.post(f"{campaign}/regions", json={"name": "The quay"}).json()
    made = _create(gm, url, notes="SECRET-1")
    # Nothing written but notes: nothing to cite.
    assert _source(app, gm, campaign) is None

    one = f"{url}/{made['id']}"
    gm.patch(
        one,
        json={
            "premise": "The harbour is running dry.",
            "background": "Maerwyn sold the tide.",
            "timeline": "On night three the harbour empties.",
            "endings": ["The charm comes home"],
            "levelRange": "4 to 6",
            "regionId": place["id"],
            "hooks": [{"text": "The guild asks", "motivation": "Duty"}],
            "scenes": [
                {
                    "title": "The wreck",
                    "purpose": "Reveal",
                    "summary": "They dig.",
                    "readAloud": "It smells of iron.",
                    "gmNotes": "SECRET-2",
                    "regionId": place["id"],
                }
            ],
            "characters": [{"id": npc["id"], "role": "the client"}],
        },
    )
    text = _source(app, gm, campaign)
    title = "The Salt-Wake Bargain (planned, not played)"
    assert text == (
        f"# {title}\n\n"
        f"Adventure {made['id']}, status: draft. The game master's plan: none of it "
        "has happened in play unless a session log says so. Levels: 4 to 6. "
        "Place: The quay.\n\n"
        f"## {title}: premise\n\nThe harbour is running dry.\n\n"
        f"## {title}: background, GM only\n\nMaerwyn sold the tide.\n\n"
        f"## {title}: hooks\n\n"
        "The guild asks (social; draws on Duty; must be found)\n\n"
        f"## {title}: scene 1, The wreck\n\n"
        "Purpose: Reveal. Place: The quay.\n\nThey dig.\n\n"
        "Read aloud: It smells of iron.\n\n"
        f"## {title}: if nobody steps in, GM only\n\n"
        "On night three the harbour empties.\n\n"
        f"## {title}: possible endings\n\nThe charm comes home\n\n"
        f"## {title}: who is involved\n\nMaerwyn (the client)\n"
    )
    assert "SECRET" not in text

    gm.patch(one, json={"status": "completed"})
    text = _source(app, gm, campaign)
    assert "planned" not in text and "The game master's plan" not in text
    assert "status: completed" in text and "SECRET" not in text

    # A change of notes alone is not in the text, so the document stays the same.
    before = gm.get(url).json()[0]["sourceDocumentId"]
    gm.patch(one, json={"notes": "SECRET-3"})
    assert gm.get(url).json()[0]["sourceDocumentId"] == before
