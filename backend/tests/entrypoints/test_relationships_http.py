import pytest
from fastapi.testclient import TestClient

# The app, gm and rival fixtures are the character suite's.
from tests.entrypoints.test_characters_http import app, gm, rival  # noqa: F401

PATHS = {
    "character": "characters",
    "faction": "factions",
    "quest": "quests",
    "region": "regions",
}


def _campaign(client: TestClient, name: str = "Ashfall") -> str:
    made = client.post("/api/v1/campaigns", json={"name": name, "systemId": "dnd-2024"})
    return f"/api/v1/campaigns/{made.json()['id']}"


@pytest.fixture
def campaign(gm: TestClient) -> str:  # noqa: F811
    return _campaign(gm)


def _end(client: TestClient, campaign: str, kind: str, name: str = "Vespera") -> dict:
    body = {"title": name} if kind == "quest" else {"name": name}
    if kind == "character":
        body["isPlayer"] = False
    made = client.post(f"{campaign}/{PATHS[kind]}", json=body)
    assert made.status_code == 201, made.text
    return {"type": kind, "id": made.json()["id"]}


def _connect(client: TestClient, campaign: str, source: dict, target: dict, **body):
    return client.post(
        f"{campaign}/relationships", json={"source": source, "target": target} | body
    )


def test_any_two_kinds_of_record_can_be_connected(
    gm: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    ends = [_end(gm, campaign, kind) for kind in PATHS]
    ends += [_end(gm, campaign, kind, "Malrec") for kind in PATHS]
    pairs = [(a, b) for i, a in enumerate(ends) for b in ends[i + 1 :]]
    for a, b in pairs:
        # Sent the other way round: the answer is in the one stored order.
        made = _connect(gm, campaign, b, a, kind="enemy", label="  rivals ")
        assert made.status_code == 201, made.text
        body = made.json()
        assert body == {
            "id": body["id"],
            "source": min(a, b, key=lambda e: (e["type"], e["id"])),
            "target": max(a, b, key=lambda e: (e["type"], e["id"])),
            "kind": "enemy",
            "label": "rivals",
        }
    assert len(gm.get(f"{campaign}/relationships").json()) == len(pairs) == 28


def test_a_repeat_or_a_self_connection_is_refused(
    gm: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    a, b = _end(gm, campaign, "character"), _end(gm, campaign, "faction")
    assert _connect(gm, campaign, a, b).status_code == 201
    assert _connect(gm, campaign, a, b, kind="ally").status_code == 409
    assert _connect(gm, campaign, b, a).status_code == 409
    assert _connect(gm, campaign, a, a).status_code == 400
    assert _connect(gm, campaign, a, {"type": "map", "id": 1}).status_code == 422
    assert _connect(gm, campaign, a, b, kind="rival").status_code == 422
    assert _connect(gm, campaign, a, b, label="x" * 121).status_code == 422
    assert len(gm.get(f"{campaign}/relationships").json()) == 1


@pytest.mark.parametrize("kind", PATHS)
def test_an_end_from_elsewhere_is_refused_and_nothing_is_written(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    campaign: str,
    kind: str,
) -> None:
    mine = _end(gm, campaign, "character")
    second, theirs = _campaign(gm, "Second"), _campaign(rival, "Theirs")
    for client, where in ((gm, second), (rival, theirs)):
        foreign = _end(client, where, kind)
        for source, target in ((mine, foreign), (foreign, mine)):
            assert _connect(gm, campaign, source, target).status_code == 400
    assert _connect(gm, campaign, mine, {"type": kind, "id": 9999}).status_code == 400
    for client, where in ((gm, campaign), (gm, second), (rival, theirs)):
        assert client.get(f"{where}/relationships").json() == []


def test_kind_and_label_are_patches_and_the_ends_stay(
    gm: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    a, b = _end(gm, campaign, "character"), _end(gm, campaign, "region")
    made = _connect(gm, campaign, a, b, label="born there").json()
    assert made["kind"] == "neutral"
    one = f"{campaign}/relationships/{made['id']}"
    assert gm.patch(one, json={"kind": "family"}).json() == made | {"kind": "family"}
    assert gm.patch(one, json={"label": None}).json()["label"] is None
    assert gm.patch(one, json={"kind": None}).status_code == 400
    assert gm.patch(one, json={"source": b, "target": a}).json()["source"] == a
    assert gm.delete(one).status_code == 204
    assert gm.delete(one).status_code == 404
    assert gm.patch(one, json={"kind": "ally"}).status_code == 404


@pytest.mark.parametrize("kind", PATHS)
def test_deleting_a_record_removes_its_connections(
    gm: TestClient,  # noqa: F811
    campaign: str,
    kind: str,
) -> None:
    gone = _end(gm, campaign, kind)
    a, b = _end(gm, campaign, "character", "A"), _end(gm, campaign, "quest", "B")
    _connect(gm, campaign, gone, a)
    _connect(gm, campaign, b, gone)
    kept = _connect(gm, campaign, a, b).json()
    assert gm.delete(f"{campaign}/{PATHS[kind]}/{gone['id']}").status_code == 204
    assert gm.get(f"{campaign}/relationships").json() == [kept]


def test_another_gm_gets_404(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    a, b = _end(gm, campaign, "character"), _end(gm, campaign, "quest")
    made = _connect(gm, campaign, a, b).json()
    one = f"{campaign}/relationships/{made['id']}"
    assert rival.get(f"{campaign}/relationships").status_code == 404
    assert _connect(rival, campaign, a, b).status_code == 404
    assert rival.patch(one, json={"kind": "ally"}).status_code == 404
    assert rival.delete(one).status_code == 404
    assert gm.get(f"{campaign}/relationships").json() == [made]
