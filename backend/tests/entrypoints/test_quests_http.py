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
    return f"{campaign}/quests"


def _create(client: TestClient, url: str, **body) -> dict:
    response = client.post(url, json={"title": "The Ledger of Ash"} | body)
    assert response.status_code == 201, response.text
    return response.json()


def test_a_quest_needs_only_a_title(gm: TestClient, url: str) -> None:  # noqa: F811
    created = _create(gm, url, title="  The Ledger of Ash ", summary=" ")
    assert created == {
        "id": created["id"],
        "parentQuestId": None,
        "title": "The Ledger of Ash",
        "status": "available",
        "summary": None,
        "description": None,
        "reward": None,
        "notes": None,
        "stepsDone": 0,
        "stepsTotal": 0,
        "giverCharacterId": None,
        "regionId": None,
        "adventureId": None,
    }
    assert gm.get(f"{url}/{created['id']}").json() == created


def test_bad_input_is_refused(gm: TestClient, url: str) -> None:  # noqa: F811
    assert gm.post(url, json={"title": "  "}).status_code == 400
    assert gm.post(url, json={"title": "x", "status": "done"}).status_code == 422
    assert gm.post(url, json={"title": "x", "stepsTotal": 100}).status_code == 422
    assert (
        gm.post(url, json={"title": "x", "stepsDone": 3, "stepsTotal": 2}).status_code
        == 400
    )
    assert gm.get(url).json() == []


def test_the_list_filters_by_status_tab(gm: TestClient, url: str) -> None:  # noqa: F811
    open_ = _create(gm, url, title="Open", status="inprogress")
    _create(gm, url, title="Later")
    assert [q["title"] for q in gm.get(url).json()] == ["Open", "Later"]
    assert gm.get(f"{url}?status=inprogress").json() == [open_]


def test_progress_status_and_reactivate_are_patches(
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    one = f"{url}/{_create(gm, url, stepsTotal=3, status='inprogress')['id']}"
    stepped = gm.patch(one, json={"stepsDone": 1})
    assert stepped.status_code == 200, stepped.text
    assert stepped.json()["stepsDone"] == 1
    assert gm.patch(one, json={"stepsDone": 4}).status_code == 400
    assert gm.patch(one, json={"status": "failed"}).json()["status"] == "failed"
    assert gm.patch(one, json={"status": "inprogress"}).json()["status"] == "inprogress"
    for body in ({"title": None}, {"status": None}, {"stepsTotal": None}):
        assert gm.patch(one, json=body).status_code == 400
    assert gm.patch(one, json={"stepsTotal": 0}).status_code == 400


def test_subquests_cannot_loop_and_move_up_on_delete(
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    top = _create(gm, url, title="Top")
    mid = _create(gm, url, title="Middle", parentQuestId=top["id"])
    leaf = _create(gm, url, title="Leaf", parentQuestId=mid["id"])
    top_url = f"{url}/{top['id']}"
    assert gm.patch(top_url, json={"parentQuestId": leaf["id"]}).status_code == 400
    assert gm.patch(top_url, json={"parentQuestId": top["id"]}).status_code == 400
    assert gm.post(url, json={"title": "x", "parentQuestId": 9999}).status_code == 400
    assert gm.delete(f"{url}/{mid['id']}").status_code == 204
    assert gm.get(f"{url}/{leaf['id']}").json()["parentQuestId"] == top["id"]


def test_a_giver_must_be_in_the_campaign_and_leaves_on_delete(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    cael = gm.post(f"{campaign}/characters", json={"name": "Brother Cael"}).json()
    quest = _create(gm, url, giverCharacterId=cael["id"])
    assert quest["giverCharacterId"] == cael["id"]
    assert (
        gm.post(url, json={"title": "x", "giverCharacterId": 9999}).status_code == 400
    )
    assert gm.delete(f"{campaign}/characters/{cael['id']}").status_code == 204
    assert gm.get(f"{url}/{quest['id']}").json()["giverCharacterId"] is None


def test_another_gm_gets_404(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    url: str,
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    assert rival.get(url).status_code == 404
    assert rival.get(one).status_code == 404
    assert rival.patch(one, json={"title": "Mine"}).status_code == 404
    assert rival.delete(one).status_code == 404
    assert gm.get(one).status_code == 200
