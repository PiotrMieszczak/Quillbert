"""#190: the GM's profile and avatar. One test or more per acceptance criterion."""

import io
from pathlib import Path

import pytest
from app.adapters.files import LocalDiskFileStore
from app.adapters.persistence.memory.campaigns import InMemoryCampaignRepo
from app.adapters.persistence.memory.conversations import InMemoryConversationRepo
from app.adapters.persistence.memory.documents import InMemoryDocumentRepo
from app.composition import build_app, build_use_cases
from app.ports.auth import Identity, InvalidToken
from fastapi.testclient import TestClient
from PIL import Image

URL = "/api/v1/settings"
USERS = {
    "gm-token": Identity(user_id="gm", email="mira.vell@example.com"),
    "rival-token": Identity(user_id="rival", email="rival@example.com"),
}


class Users:
    def verify(self, token: str) -> Identity:
        if token not in USERS:
            raise InvalidToken("nope")
        return USERS[token]


@pytest.fixture
def app(tmp_path: Path):
    use_cases = build_use_cases(
        repo=InMemoryConversationRepo(),
        documents=InMemoryDocumentRepo(),
        campaigns=InMemoryCampaignRepo(),
        files=LocalDiskFileStore(tmp_path / "files"),
        verifier=Users(),
    )
    return build_app(use_cases)


@pytest.fixture
def gm(app) -> TestClient:
    return TestClient(app, headers={"Authorization": "Bearer gm-token"})


@pytest.fixture
def rival(app) -> TestClient:
    return TestClient(app, headers={"Authorization": "Bearer rival-token"})


def _image(fmt: str = "JPEG", size: tuple[int, int] = (640, 480), **save) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, (200, 120, 40)).save(out, format=fmt, **save)
    return out.getvalue()


def _upload(client: TestClient, data: bytes, name: str = "me.jpg"):
    return client.post(f"{URL}/avatar", files={"file": (name, data, "image/jpeg")})


def test_a_new_gm_gets_a_name_from_their_email(gm: TestClient) -> None:
    response = gm.get(URL)
    assert response.status_code == 200
    assert response.json() == {
        "displayName": "mira.vell",
        "tableName": None,
        "styleGuide": None,
        "email": "mira.vell@example.com",
        "avatarUrl": None,
    }


def test_patch_changes_only_the_fields_given(gm: TestClient) -> None:
    body = gm.patch(
        URL, json={"displayName": "  Mira  ", "tableName": "Ashfall"}
    ).json()
    assert (body["displayName"], body["tableName"]) == ("Mira", "Ashfall")
    body = gm.patch(URL, json={"tableName": ""}).json()
    assert (body["displayName"], body["tableName"]) == ("Mira", None)
    assert gm.get(URL).json()["displayName"] == "Mira"


def test_patch_refuses_bad_names_and_unknown_fields(gm: TestClient) -> None:
    assert gm.patch(URL, json={"displayName": "   "}).status_code == 400
    assert gm.patch(URL, json={"displayName": "x" * 61}).status_code == 400
    assert gm.patch(URL, json={"email": "x@example.com"}).status_code == 422


def test_the_stored_avatar_is_a_256_webp_without_exif(gm: TestClient) -> None:
    exif = Image.Exif()
    exif[0x010F] = "SecretCam"  # Make
    response = _upload(gm, _image(exif=exif.tobytes()))
    assert response.status_code == 200
    url = response.json()["avatarUrl"]
    assert url.startswith(f"{URL}/avatar?v=")

    served = gm.get(url)
    assert served.headers["content-type"] == "image/webp"
    image = Image.open(io.BytesIO(served.content))
    assert (image.format, image.size) == ("WEBP", (256, 256))
    assert not image.getexif()
    assert b"SecretCam" not in served.content


def test_a_new_avatar_gets_a_new_url_and_remove_clears_it(gm: TestClient) -> None:
    first = _upload(gm, _image()).json()["avatarUrl"]
    second = _upload(gm, _image("PNG", (300, 300)), "me.png").json()["avatarUrl"]
    assert first != second
    assert gm.delete(f"{URL}/avatar").json()["avatarUrl"] is None
    assert gm.get(f"{URL}/avatar").status_code == 404


def test_an_avatar_over_2_mb_is_refused_with_why(gm: TestClient) -> None:
    response = _upload(gm, b"\xff\xd8\xff" + b"\0" * (2 * 1024 * 1024))
    assert response.status_code == 413
    assert "2 MB" in response.json()["detail"]


def test_a_file_that_is_not_an_image_is_refused_whatever_its_name(
    gm: TestClient,
) -> None:
    response = _upload(gm, b"%PDF-1.7 not an image", "me.jpg")
    assert response.status_code == 415
    assert "PNG, JPEG or WebP" in response.json()["detail"]
    # Right magic bytes, broken body: still not an image.
    response = _upload(gm, b"\x89PNG\r\n\x1a\n" + b"junk" * 10, "me.png")
    assert response.status_code == 415


def test_one_gm_never_sees_or_changes_anothers_profile(
    gm: TestClient, rival: TestClient
) -> None:
    gm.patch(URL, json={"displayName": "Mira", "tableName": "Ashfall"})
    _upload(gm, _image())

    assert rival.get(URL).json()["displayName"] == "rival"
    assert rival.get(f"{URL}/avatar").status_code == 404
    rival.patch(URL, json={"displayName": "Taken"})
    rival.delete(f"{URL}/avatar")

    mine = gm.get(URL).json()
    assert (mine["displayName"], mine["tableName"]) == ("Mira", "Ashfall")
    assert gm.get(mine["avatarUrl"]).status_code == 200


def test_settings_need_a_signed_in_user(app) -> None:
    assert TestClient(app).get(URL).status_code == 401


def test_the_style_guide_is_saved_and_a_longer_one_is_refused(gm: TestClient) -> None:
    body = gm.patch(URL, json={"styleGuide": "  Short, grim sentences.\n"}).json()
    assert body["styleGuide"] == "Short, grim sentences."
    assert gm.patch(URL, json={"styleGuide": "x" * 4_000}).status_code == 200
    assert gm.patch(URL, json={"styleGuide": "x" * 4_001}).status_code == 422
    assert gm.patch(URL, json={"styleGuide": ""}).json()["styleGuide"] is None
