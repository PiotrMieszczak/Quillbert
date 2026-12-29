"""The mind map's data (#304, ADR-0050)."""

import pytest
from fastapi.testclient import TestClient

# The app, gm and rival fixtures are the character suite's.
from tests.entrypoints.test_characters_http import app, gm, rival  # noqa: F401
from tests.entrypoints.test_relationships_http import _campaign, _connect

SECRET = "She is the traitor"


@pytest.fixture
def campaign(gm: TestClient) -> str:  # noqa: F811
    return _campaign(gm)


def _post(client: TestClient, url: str, **body) -> int:
    made = client.post(url, json=body)
    assert made.status_code == 201, made.text
    return made.json()["id"]


@pytest.fixture
def ids(gm: TestClient, campaign: str) -> dict[str, int]:  # noqa: F811
    town = _post(gm, f"{campaign}/regions", name="Town", kind="settlement")
    crypt = _post(gm, f"{campaign}/regions", name="Crypt", parentRegionId=town)
    npc = _post(
        gm,
        f"{campaign}/characters",
        name="Vespera",
        isPlayer=False,
        role="Fence",
        relationship="enemy",
        notes=SECRET,
    )
    faction = _post(gm, f"{campaign}/factions", name="The Court", notes=SECRET)
    quest = _post(
        gm,
        f"{campaign}/quests",
        title="The Black Casket",
        giverCharacterId=npc,
        regionId=crypt,
        notes=SECRET,
    )
    sub = _post(gm, f"{campaign}/quests", title="Proof", parentQuestId=quest)
    return {
        "town": town,
        "crypt": crypt,
        "npc": npc,
        "faction": faction,
        "quest": quest,
        "sub": sub,
    }


def test_the_graph_holds_every_record_and_only_stored_links(
    gm: TestClient,  # noqa: F811
    campaign: str,
    ids: dict[str, int],
) -> None:
    npc = {"type": "character", "id": ids["npc"]}
    made = _connect(gm, campaign, npc, {"type": "faction", "id": ids["faction"]})
    answer = gm.get(f"{campaign}/graph")
    assert SECRET not in answer.text
    graph = answer.json()
    assert graph["nodes"][0] == npc | {
        "name": "Vespera",
        "isPlayer": False,
        "role": "Fence",
        "relationship": "enemy",
        "status": None,
        "regionKind": None,
        "x": None,
        "y": None,
    }
    assert [n["name"] for n in graph["nodes"][1:]] == [
        "The Court",
        "The Black Casket",
        "Proof",
        "Town",
        "Crypt",
    ]
    assert graph["edges"] == [made.json()]
    links = {
        (k["source"]["type"], k["source"]["id"], k["kind"], k["target"]["id"])
        for k in graph["links"]
    }
    assert links == {
        ("quest", ids["quest"], "giver", ids["npc"]),
        ("quest", ids["quest"], "place", ids["crypt"]),
        ("quest", ids["sub"], "subquest", ids["quest"]),
        ("region", ids["crypt"], "inside", ids["town"]),
    }


def test_a_moved_record_stays_where_it_was_put(
    gm: TestClient,  # noqa: F811
    campaign: str,
    ids: dict[str, int],
) -> None:
    spot = {"type": "quest", "id": ids["quest"], "x": 12.5, "y": -300}
    gone = {"type": "quest", "id": 9999, "x": 0, "y": 0}
    put = gm.put(f"{campaign}/graph/spots", json={"spots": [spot, gone]})
    assert put.status_code == 204
    placed = [n for n in gm.get(f"{campaign}/graph").json()["nodes"] if n["x"]]
    assert [(n["name"], n["x"], n["y"]) for n in placed] == [
        ("The Black Casket", 12.5, -300)
    ]
    for wrong in ({"x": 1e9}, {"type": "map"}, {"id": 0}):
        refused = gm.put(f"{campaign}/graph/spots", json={"spots": [spot | wrong]})
        assert refused.status_code == 422


def test_another_gm_gets_404(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    campaign: str,
    ids: dict[str, int],
) -> None:
    spots = {"spots": [{"type": "quest", "id": ids["quest"], "x": 1, "y": 1}]}
    assert rival.get(f"{campaign}/graph").status_code == 404
    assert rival.put(f"{campaign}/graph/spots", json=spots).status_code == 404
    # Nor can their own campaign's map hold this one's record.
    theirs = _campaign(rival, "Theirs")
    assert rival.put(f"{theirs}/graph/spots", json=spots).status_code == 204
    assert rival.get(f"{theirs}/graph").json()["nodes"] == []
