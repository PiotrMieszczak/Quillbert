import base64
from pathlib import Path

import pytest
from app.adapters.files import LocalDiskFileStore
from app.adapters.llm.fake_images import FakeImages
from app.adapters.persistence.memory.campaigns import InMemoryCampaignRepo
from app.adapters.persistence.memory.characters import InMemoryCharacterRepo
from app.adapters.persistence.memory.conversations import InMemoryConversationRepo
from app.adapters.persistence.memory.documents import InMemoryDocumentRepo
from app.composition import build_app, build_use_cases
from app.ports.auth import Identity, InvalidToken
from fastapi.testclient import TestClient

TOKENS = {"gm-token": "gm", "rival-token": "rival"}


class TwoUsers:
    def verify(self, token: str) -> Identity:
        if token not in TOKENS:
            raise InvalidToken("nope")
        return Identity(user_id=TOKENS[token], email=None)


@pytest.fixture
def app(tmp_path: Path):
    use_cases = build_use_cases(
        repo=InMemoryConversationRepo(),
        documents=InMemoryDocumentRepo(),
        campaigns=InMemoryCampaignRepo(),
        characters=InMemoryCharacterRepo(),
        files=LocalDiskFileStore(tmp_path / "files"),
        verifier=TwoUsers(),
        images=FakeImages(),
    )
    return build_app(use_cases)


@pytest.fixture
def gm(app) -> TestClient:
    return TestClient(app, headers={"Authorization": "Bearer gm-token"})


@pytest.fixture
def rival(app) -> TestClient:
    return TestClient(app, headers={"Authorization": "Bearer rival-token"})


@pytest.fixture
def url(gm: TestClient) -> str:
    response = gm.post(
        "/api/v1/campaigns", json={"name": "Ashfall", "systemId": "dnd-2024"}
    )
    assert response.status_code == 201, response.text
    return f"/api/v1/campaigns/{response.json()['id']}/characters"


def _create(client: TestClient, url: str, **body) -> dict:
    response = client.post(url, json={"name": "Mother Ansel"} | body)
    assert response.status_code == 201, response.text
    return response.json()


def test_create_returns_the_detail_with_text_cleaned(gm: TestClient, url: str) -> None:
    created = _create(
        gm,
        url,
        name="  Brother   Cael ",
        isPlayer=True,
        relationship="ally",
        role=" Human Cleric ",
        level=5,
        stats={"abilities": {"STR": 14}},
        tags=["Healer", " Healer ", "Faith"],
        notes="",
        bio=" Raised in the temple. ",
        playerProfile={"playerName": "Jordan Kim", "class": "Cleric (Light)"},
    )

    assert created == {
        "id": created["id"],
        "name": "Brother Cael",
        "isPlayer": True,
        "relationship": "ally",
        "role": "Human Cleric",
        "level": 5,
        "location": None,
        "tags": ["Healer", "Faith"],
        "portraitUrl": None,
        "portraitGenerated": False,
        "playerProfile": {
            "playerName": "Jordan Kim",
            "class": "Cleric (Light)",
            "race": None,
            "background": None,
            "xp": None,
            "pronouns": None,
            "bonds": None,
        },
        "disposition": None,
        "species": None,
        "appearance": None,
        "voice": None,
        "lastSeen": None,
        "stats": {"abilities": {"STR": 14}},
        "quote": None,
        "notes": None,
        "bio": "Raised in the temple.",
    }


def test_an_npc_defaults_to_neutral_and_has_no_profile(
    gm: TestClient, url: str
) -> None:
    npc = _create(gm, url)

    assert npc["isPlayer"] is False
    assert npc["relationship"] == "neutral"
    assert npc["playerProfile"] is None


def test_a_player_always_gets_a_profile(gm: TestClient, url: str) -> None:
    assert _create(gm, url, isPlayer=True)["playerProfile"]["playerName"] is None


@pytest.mark.parametrize(
    "body",
    [
        {"name": "   "},
        {"name": "x" * 121},
        {"level": -1},
        {"tags": ["x" * 41]},
        {"tags": [f"t{i}" for i in range(21)]},
        {"stats": {"blob": "x" * 20_001}},
        {"playerProfile": {"playerName": "Jordan"}},
    ],
)
def test_invalid_character_is_400(gm: TestClient, url: str, body: dict) -> None:
    response = gm.post(url, json={"name": "Ansel"} | body)

    assert response.status_code == 400, response.text
    assert gm.get(url).json()["items"] == []


@pytest.mark.parametrize(
    "payload",
    [
        {"role": "Cleric"},
        {"name": "Ansel", "relationship": "frenemy"},
        {"name": "Ansel", "role": "x" * 121},
    ],
)
def test_malformed_body_is_422(gm: TestClient, url: str, payload: dict) -> None:
    assert gm.post(url, json=payload).status_code == 422


def test_list_is_slim_and_sorted_by_name(gm: TestClient, url: str) -> None:
    _create(gm, url, name="zed", notes="secret", stats={"STR": 7})
    _create(gm, url, name="Ansel")
    _create(gm, url, name="borin")

    page = gm.get(url).json()

    assert [c["name"] for c in page["items"]] == ["Ansel", "borin", "zed"]
    assert page["nextCursor"] is None
    assert not {"notes", "stats", "quote"} & page["items"][2].keys()


def test_list_filters(gm: TestClient, url: str) -> None:
    _create(gm, url, name="Cael", isPlayer=True, relationship="ally")
    _create(gm, url, name="Ansel", relationship="ally")
    _create(gm, url, name="Vex", relationship="enemy")

    def names(**params) -> list[str]:
        return [c["name"] for c in gm.get(url, params=params).json()["items"]]

    assert names(isPlayer="true") == ["Cael"]
    assert names(isPlayer="false") == ["Ansel", "Vex"]
    assert names(isPlayer="false", relationship="ally") == ["Ansel"]
    assert names(q="  AN ") == ["Ansel"]
    assert gm.get(url, params={"relationship": "frenemy"}).status_code == 422


def test_cursor_pages_through_everyone_once(gm: TestClient, url: str) -> None:
    # "bo" ends page one and "Bo" starts page two: only the id tells them apart.
    for name in ["Cy", "bo", "Al", "Bo", "dee"]:
        _create(gm, url, name=name)

    seen: list[str] = []
    cursor = None
    while True:
        params = {"limit": 2} | ({"cursor": cursor} if cursor else {})
        page = gm.get(url, params=params).json()
        seen += [c["name"] for c in page["items"]]
        cursor = page["nextCursor"]
        if cursor is None:
            break

    assert seen == ["Al", "bo", "Bo", "Cy", "dee"]


@pytest.mark.parametrize("cursor", ["not-base64!", "WzFd", "eyJhIjoxfQ=="])
def test_a_bad_cursor_is_400(gm: TestClient, url: str, cursor: str) -> None:
    assert gm.get(url, params={"cursor": cursor}).status_code == 400


@pytest.mark.parametrize("limit", [0, 201])
def test_limit_is_bounded(gm: TestClient, url: str, limit: int) -> None:
    assert gm.get(url, params={"limit": limit}).status_code == 422


def test_another_gms_campaign_reads_as_missing(
    gm: TestClient, rival: TestClient, url: str
) -> None:
    _create(gm, url)

    assert rival.get(url).status_code == 404
    assert rival.post(url, json={"name": "Spy"}).status_code == 404
    assert [c["name"] for c in gm.get(url).json()["items"]] == ["Mother Ansel"]


def test_characters_stay_in_their_campaign(gm: TestClient, url: str) -> None:
    _create(gm, url)
    other = gm.post(
        "/api/v1/campaigns", json={"name": "Drinax", "systemId": "traveller-2e"}
    )
    other_url = f"/api/v1/campaigns/{other.json()['id']}/characters"

    assert gm.get(other_url).json()["items"] == []


# --- one character: get, update, delete (#140, #141) ----------------------------


def test_get_returns_what_create_returned(gm: TestClient, url: str) -> None:
    created = _create(gm, url, notes="Secretly the Pale Court", stats={"STR": 7})

    response = gm.get(f"{url}/{created['id']}")

    assert response.status_code == 200
    assert response.json() == created


def test_delete_removes_it(gm: TestClient, url: str) -> None:
    created = _create(gm, url)
    one = f"{url}/{created['id']}"

    assert gm.delete(one).status_code == 204
    assert gm.get(one).status_code == 404
    assert gm.get(url).json()["items"] == []
    assert gm.delete(one).status_code == 404


def test_an_id_from_another_campaign_is_404(gm: TestClient, url: str) -> None:
    created = _create(gm, url)
    other = gm.post(
        "/api/v1/campaigns", json={"name": "Drinax", "systemId": "dnd-2024"}
    )
    wrong = f"/api/v1/campaigns/{other.json()['id']}/characters/{created['id']}"

    assert gm.get(wrong).status_code == 404
    assert gm.patch(wrong, json={"role": "Spy"}).status_code == 404
    assert gm.delete(wrong).status_code == 404
    assert gm.get(f"{url}/{created['id']}").json() == created


def test_another_gm_cannot_reach_one_character(
    gm: TestClient, rival: TestClient, url: str
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"

    assert rival.get(one).status_code == 404
    assert rival.patch(one, json={"name": "Spy"}).status_code == 404
    assert rival.delete(one).status_code == 404
    assert gm.get(one).status_code == 200


def test_a_non_numeric_id_is_422(gm: TestClient, url: str) -> None:
    assert gm.get(f"{url}/ansel").status_code == 422


def test_patch_changes_only_what_was_sent(gm: TestClient, url: str) -> None:
    created = _create(gm, url, role="Priestess", location="Temple", tags=["Faith"])

    response = gm.patch(f"{url}/{created['id']}", json={"location": " Market Row "})

    assert response.status_code == 200, response.text
    assert response.json() == created | {"location": "Market Row"}
    assert gm.get(f"{url}/{created['id']}").json() == response.json()


def test_patch_null_clears_a_field(gm: TestClient, url: str) -> None:
    created = _create(gm, url, role="Priestess", level=3)

    updated = gm.patch(f"{url}/{created['id']}", json={"role": None, "level": None})

    assert updated.json()["role"] is None
    assert updated.json()["level"] is None


@pytest.mark.parametrize("field", ["name", "isPlayer", "relationship", "stats", "tags"])
def test_patch_cannot_clear_a_required_field(
    gm: TestClient, url: str, field: str
) -> None:
    created = _create(gm, url)

    response = gm.patch(f"{url}/{created['id']}", json={field: None})

    assert response.status_code == 400, response.text
    assert gm.get(f"{url}/{created['id']}").json() == created


@pytest.mark.parametrize(
    "body",
    [
        {"name": "  "},
        {"level": 100},
        {"tags": ["x" * 41]},
        {"stats": {"blob": "x" * 20_001}},
        {"playerProfile": {"playerName": "Jordan"}},
    ],
)
def test_patch_validates_like_create(gm: TestClient, url: str, body: dict) -> None:
    created = _create(gm, url)

    assert gm.patch(f"{url}/{created['id']}", json=body).status_code == 400
    assert gm.get(f"{url}/{created['id']}").json() == created


def test_promoting_and_demoting_a_player(gm: TestClient, url: str) -> None:
    one = f"{url}/{_create(gm, url)['id']}"

    promoted = gm.patch(one, json={"isPlayer": True, "playerProfile": {"xp": "300"}})
    assert promoted.json()["playerProfile"]["xp"] == "300"

    demoted = gm.patch(one, json={"isPlayer": False})
    assert demoted.status_code == 200, demoted.text
    assert demoted.json()["playerProfile"] is None


PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def _files(tmp_path: Path) -> list[Path]:
    return [p for p in (tmp_path / "files").rglob("*") if p.is_file()]


def test_a_portrait_is_stored_served_and_replaced(
    gm: TestClient, url: str, tmp_path: Path
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    assert gm.get(one).json()["portraitUrl"] is None
    assert gm.get(f"{one}/portrait").status_code == 404

    first = gm.post(f"{one}/portrait", files={"file": ("a.png", PNG, "image/png")})
    assert first.status_code == 200, first.text
    portrait_url = first.json()["portraitUrl"]
    assert portrait_url.startswith(f"{one}/portrait?v=")
    served = gm.get(portrait_url)
    assert served.content == PNG
    assert served.headers["content-type"] == "image/png"
    assert served.headers["x-content-type-options"] == "nosniff"
    # The card row carries it too, and an edit of other fields keeps it.
    assert gm.get(url).json()["items"][0]["portraitUrl"] == portrait_url
    assert gm.patch(one, json={"role": "Abbess"}).json()["portraitUrl"] == portrait_url

    second = gm.post(
        f"{one}/portrait", files={"file": ("b.png", PNG + b"2", "image/png")}
    )
    assert second.json()["portraitUrl"] != portrait_url
    assert len(_files(tmp_path)) == 1


def test_a_portrait_that_is_not_an_image_is_415(gm: TestClient, url: str) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    refused = gm.post(
        f"{one}/portrait", files={"file": ("a.png", b"%PDF-1.7", "image/png")}
    )
    assert refused.status_code == 415
    assert "portrait" in refused.json()["detail"]
    assert gm.get(one).json()["portraitUrl"] is None


def test_deleting_a_character_deletes_its_portrait_file(
    gm: TestClient, url: str, tmp_path: Path
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    gm.post(f"{one}/portrait", files={"file": ("a.png", PNG, "image/png")})
    assert len(_files(tmp_path)) == 1
    assert gm.delete(one).status_code == 204
    assert _files(tmp_path) == []


def test_another_gm_cannot_set_or_see_a_portrait(
    gm: TestClient, rival: TestClient, url: str, tmp_path: Path
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    gm.post(f"{one}/portrait", files={"file": ("a.png", PNG, "image/png")})
    files = {"file": ("b.png", PNG + b"2", "image/png")}
    assert rival.post(f"{one}/portrait", files=files).status_code == 404
    assert rival.get(f"{one}/portrait").status_code == 404
    assert gm.post(f"{url}/999/portrait", files=files).status_code == 404
    assert len(_files(tmp_path)) == 1


def test_a_portrait_prompt_is_written_from_the_look_without_notes(
    gm: TestClient, url: str
) -> None:
    one = _create(
        gm,
        url,
        role="Abbess",
        location="Saltmarsh",
        bio="Keeps the lamp.",
        notes="Secretly a lich.",
    )
    prompt = gm.get(f"{url}/{one['id']}/portrait/prompt")
    assert prompt.status_code == 200, prompt.text
    body = prompt.json()
    # The fake model echoes what it was given: the saved fields, never the notes.
    assert body["description"].startswith("Look of Name: Mother Ansel")
    assert "lich" not in body["description"]
    assert body["style"] == "painterly"
    assert body["styles"] == ["painterly", "ink", "watercolour"]


def test_a_generated_portrait_is_a_draft_until_uploaded_as_generated(
    gm: TestClient, url: str, tmp_path: Path
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    draft = gm.post(
        f"{one}/portrait/generate",
        json={"description": "An old abbess", "style": "ink"},
    )
    assert draft.status_code == 200, draft.text
    body = draft.json()
    assert body["image"].startswith("data:image/png;base64,")
    assert body["mediaType"] == "image/png"
    # A draft changes nothing and stores nothing.
    assert gm.get(one).json()["portraitUrl"] is None
    assert _files(tmp_path) == []

    data = base64.b64decode(body["image"].split(",", 1)[1])
    kept = gm.post(
        f"{one}/portrait",
        files={"file": ("portrait.png", data, "image/png")},
        data={"generated": "true"},
    )
    assert kept.status_code == 200, kept.text
    assert kept.json()["portraitGenerated"] is True
    assert gm.get(kept.json()["portraitUrl"]).content == data

    # An uploaded replacement is not marked.
    plain = gm.post(f"{one}/portrait", files={"file": ("a.png", PNG, "image/png")})
    assert plain.json()["portraitGenerated"] is False


def test_a_refused_description_is_422_and_stores_nothing(
    gm: TestClient, url: str
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    refused = gm.post(
        f"{one}/portrait/generate",
        json={"description": "REFUSE this", "style": "painterly"},
    )
    assert refused.status_code == 422
    assert "Try different wording" in refused.json()["detail"]
    assert gm.get(one).json()["portraitUrl"] is None


@pytest.mark.parametrize(
    "body",
    [
        {"description": "   ", "style": "painterly"},
        {"description": "x" * 1001, "style": "painterly"},
        {"description": "An abbess", "style": "oil"},
    ],
)
def test_a_bad_generate_request_is_400(gm: TestClient, url: str, body: dict) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    assert gm.post(f"{one}/portrait/generate", json=body).status_code == 400


def test_another_gm_cannot_generate_for_a_character(
    gm: TestClient, rival: TestClient, url: str
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    body = {"description": "An abbess", "style": "painterly"}
    assert rival.post(f"{one}/portrait/generate", json=body).status_code == 404
    assert rival.get(f"{one}/portrait/prompt").status_code == 404


def test_species_and_appearance_are_kept_and_cleared(gm: TestClient, url: str) -> None:
    created = _create(
        gm, url, species=" Aslan ", appearance="Tall, golden mane, scarred muzzle."
    )
    assert (created["species"], created["appearance"]) == (
        "Aslan",
        "Tall, golden mane, scarred muzzle.",
    )

    response = gm.patch(f"{url}/{created['id']}", json={"appearance": None})
    assert response.status_code == 200
    assert response.json()["appearance"] is None
    assert response.json()["species"] == "Aslan"


def test_voice_is_kept_and_cleared(gm: TestClient, url: str) -> None:
    created = _create(gm, url, voice=" Quiet, slow sentences. ")
    assert created["voice"] == "Quiet, slow sentences."

    response = gm.patch(f"{url}/{created['id']}", json={"voice": None})
    assert response.status_code == 200
    assert response.json()["voice"] is None
    assert gm.post(url, json={"name": "Long", "voice": "x" * 601}).status_code == 422
