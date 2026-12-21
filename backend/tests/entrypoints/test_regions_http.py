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
    return f"{campaign}/regions"


def _create(client: TestClient, url: str, **body) -> dict:
    response = client.post(url, json={"name": "Ashfall Vale"} | body)
    assert response.status_code == 201, response.text
    return response.json()


def test_a_region_needs_only_a_name(gm: TestClient, url: str) -> None:  # noqa: F811
    created = _create(gm, url, name="  Ashfall Vale ", summary=" ")
    assert created == {
        "id": created["id"],
        "parentRegionId": None,
        "name": "Ashfall Vale",
        "kind": "site",
        "isNotable": False,
        "summary": None,
        "description": None,
        "readAloud": None,
        "notes": None,
        "tags": [],
    }
    assert gm.get(f"{url}/{created['id']}").json() == created
    assert gm.get(url).json() == [created]


def test_bad_input_is_refused(gm: TestClient, url: str) -> None:  # noqa: F811
    assert gm.post(url, json={"name": "  "}).status_code == 400
    assert gm.post(url, json={"name": "x", "kind": "planet"}).status_code == 422
    assert gm.post(url, json={"name": "x", "parentRegionId": 9999}).status_code == 400
    assert gm.get(url).json() == []


def test_fields_are_patches(gm: TestClient, url: str) -> None:  # noqa: F811
    one = f"{url}/{_create(gm, url)['id']}"
    changed = gm.patch(
        one, json={"isNotable": True, "readAloud": "Ash falls.", "tags": ["vale"]}
    )
    assert changed.status_code == 200, changed.text
    body = changed.json()
    assert (body["isNotable"], body["readAloud"], body["tags"]) == (
        True,
        "Ash falls.",
        ["vale"],
    )
    for body in ({"name": None}, {"kind": None}, {"isNotable": None}):
        assert gm.patch(one, json=body).status_code == 400


def test_places_cannot_loop_and_move_up_on_delete(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    top = _create(gm, url, name="Top", kind="realm")
    mid = _create(gm, url, name="Middle", parentRegionId=top["id"])
    leaf = _create(gm, url, name="Leaf", parentRegionId=mid["id"])
    top_url = f"{url}/{top['id']}"
    assert gm.patch(top_url, json={"parentRegionId": leaf["id"]}).status_code == 400
    assert gm.patch(top_url, json={"parentRegionId": top["id"]}).status_code == 400
    quest = gm.post(
        f"{campaign}/quests", json={"title": "Find it", "regionId": mid["id"]}
    ).json()
    assert quest["regionId"] == mid["id"]
    assert gm.delete(f"{url}/{mid['id']}").status_code == 204
    assert gm.get(f"{url}/{leaf['id']}").json()["parentRegionId"] == top["id"]
    assert gm.get(f"{campaign}/quests/{quest['id']}").json()["regionId"] is None
    bad = gm.post(f"{campaign}/quests", json={"title": "x", "regionId": 9999})
    assert bad.status_code == 400


def test_another_gm_gets_404(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    url: str,
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    assert rival.get(url).status_code == 404
    assert rival.get(one).status_code == 404
    assert rival.patch(one, json={"name": "Mine"}).status_code == 404
    assert rival.delete(one).status_code == 404
    assert gm.get(one).status_code == 200
