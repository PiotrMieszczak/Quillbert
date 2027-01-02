"""Saved notes over HTTP (ADR-0061): a note is a document the GM writes and edits."""

from datetime import UTC, datetime

import pytest
from app.domain.assistant import (
    SUPERSEDED,
    Citation,
    Conversation,
    Message,
    Mode,
    Role,
)
from app.domain.documents import clean_note, note_file, note_filename, note_text
from app.domain.shared import NotFound
from fastapi.testclient import TestClient

# The app, gm and rival fixtures are the character suite's.
from tests.entrypoints.test_characters_http import app, gm, rival  # noqa: F401

BELL = {"title": "The abbey bell", "text": "It is cracked.\n\nIt rings at low tide."}


@pytest.fixture
def campaign(gm: TestClient) -> str:  # noqa: F811
    response = gm.post(
        "/api/v1/campaigns", json={"name": "Ashfall", "systemId": "dnd-2024"}
    )
    return f"/api/v1/campaigns/{response.json()['id']}"


def _save(client: TestClient, campaign: str, **body) -> dict:
    response = client.post(f"{campaign}/notes", json=BELL | body)
    assert response.status_code == 202, response.text
    return response.json()


def _documents(client: TestClient, campaign: str) -> list[tuple]:
    listed = client.get(f"{campaign}/documents").json()
    return [(d["id"], d["title"], d["filename"]) for d in listed]


def test_the_file_of_a_note_reads_back_as_its_text() -> None:
    title, text = clean_note("  Żółw \n i dzwon: kto/co? ", "\n# A\r\n\r\nB \n")
    assert (title, text) == ("Żółw i dzwon: kto/co?", "# A\n\nB")
    assert note_file(title, text).decode() == "# Żółw i dzwon: kto/co?\n\n# A\n\nB\n"
    assert note_text(note_file(title, text)) == text
    assert note_filename(title) == "note-żółw-i-dzwon-kto-co.md"
    assert note_filename("???") == "note-untitled.md"


def test_a_note_is_saved_listed_by_title_and_read_back(
    gm: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    note = _save(gm, campaign)

    assert (note["title"], note["text"]) == (BELL["title"], BELL["text"])
    assert (note["status"], note["filename"]) == ("queued", "note-the-abbey-bell.md")
    assert datetime.fromisoformat(note["savedAt"])
    assert gm.get(f"{campaign}/notes/{note['id']}").json() == note
    assert _documents(gm, campaign) == [(note["id"], BELL["title"], note["filename"])]
    again = gm.post(f"{campaign}/notes", json=BELL)
    assert (again.status_code, again.json()["id"]) == (200, note["id"])


@pytest.mark.parametrize(
    "bad", [{"title": " "}, {"text": "\n"}, {"title": "b" * 121}, {"text": "b" * 20001}]
)
def test_a_note_needs_a_title_and_a_text(
    gm: TestClient,  # noqa: F811
    campaign: str,
    bad: dict,
) -> None:
    note = _save(gm, campaign)
    assert gm.post(f"{campaign}/notes", json=BELL | bad).status_code == 400
    one = f"{campaign}/notes/{note['id']}"
    assert gm.put(one, json=BELL | bad).status_code == 400
    assert gm.get(one).json() == note


def test_an_edit_replaces_the_note(gm: TestClient, campaign: str) -> None:  # noqa: F811
    old = _save(gm, campaign)
    response = gm.put(
        f"{campaign}/notes/{old['id']}", json={"title": "The bell", "text": "Whole."}
    )

    assert response.status_code == 200, response.text
    new = response.json()
    assert (new["title"], new["text"], new["status"]) == (
        "The bell",
        "Whole.",
        "queued",
    )
    assert _documents(gm, campaign) == [(new["id"], "The bell", "note-the-bell.md")]
    assert gm.get(f"{campaign}/notes/{old['id']}").status_code == 404
    # Saving it as it stands indexes nothing again.
    same = gm.put(f"{campaign}/notes/{new['id']}", json=response.json())
    assert same.json() == new


def test_a_reply_keeps_what_it_cited(
    app,  # noqa: F811
    gm: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    note = _save(gm, campaign)
    conversations = app.state.edit_note._conversations
    now = datetime.now(UTC)
    conversation = Conversation(
        conversations.next_conversation_id(),
        campaign.rsplit("/", 1)[1],
        Mode.RESEARCH,
        now,
    )
    conversations.save(conversation)
    name = note["filename"]
    cited = Citation("S1", note["id"] * 100_000, note["id"], name, None, None)
    conversations.add_message(
        Message(
            conversations.next_message_id(),
            conversation.id,
            Role.ASSISTANT,
            "It is cracked [S1].",
            now,
            Mode.RESEARCH,
            citations=(cited,),
        )
    )
    gm.put(f"{campaign}/notes/{note['id']}", json=BELL | {"text": "It is whole."})
    (kept,) = conversations.get(conversation.id).messages[0].citations
    assert (kept.document_id, kept.filename) == (None, name)
    assert kept.attribution == SUPERSEDED


def test_the_old_note_stays_when_the_new_one_cannot_be_kept(
    app,  # noqa: F811
    gm: TestClient,  # noqa: F811
    campaign: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    note = _save(gm, campaign)
    other = _save(gm, campaign, title="Another", text="Something else.")
    before = _documents(gm, campaign)
    one = f"{campaign}/notes/{note['id']}"

    # The very text of another note, or of an uploaded file.
    taken = gm.put(one, json={"title": "Another", "text": "Something else."})
    assert (taken.status_code, "“Another”" in taken.json()["detail"]) == (409, True)

    edit = app.state.edit_note
    with monkeypatch.context() as broken:

        def full(*_args, **_kwargs):
            raise NotFound("the storage is gone")

        broken.setattr(edit._upload._files, "put", full)
        assert gm.put(one, json=BELL | {"text": "New."}).status_code == 404
    with monkeypatch.context() as broken:
        broken.setattr(edit._conversations, "keep_citations", full)
        assert gm.put(one, json=BELL | {"text": "New."}).status_code == 404

    with monkeypatch.context() as broken:

        def down(*_args, **_kwargs):
            raise OSError("the database is away")

        broken.setattr(edit._conversations, "keep_citations", down)
        with pytest.raises(OSError, match="away"):
            gm.put(one, json=BELL | {"text": "New."})

    assert _documents(gm, campaign) == before
    assert gm.get(one).json() == note
    assert other["id"] != note["id"]


def test_the_new_note_stays_when_only_the_old_file_cannot_be_removed(
    app,  # noqa: F811
    gm: TestClient,  # noqa: F811
    campaign: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    note = _save(gm, campaign)

    def stuck(*_args, **_kwargs):
        raise OSError("the file would not go")

    monkeypatch.setattr(app.state.edit_note._delete_document._files, "delete", stuck)
    edited = gm.put(f"{campaign}/notes/{note['id']}", json=BELL | {"text": "New."})

    assert (edited.status_code, edited.json()["text"]) == (200, "New.")
    assert [row[0] for row in _documents(gm, campaign)] == [edited.json()["id"]]


def test_an_upload_is_not_a_note(gm: TestClient, campaign: str) -> None:  # noqa: F811
    data = b"# The abbey bell\n\nIt is cracked.\n"
    files = {"file": ("bell.md", data, "text/markdown")}
    upload = gm.post(f"{campaign}/documents", files=files).json()
    one = f"{campaign}/notes/{upload['id']}"

    assert upload["title"] is None
    assert gm.get(one).status_code == 404
    assert gm.put(one, json=BELL).status_code == 404
    same = gm.post(f"{campaign}/notes", json=BELL | {"text": "It is cracked."})
    assert (same.status_code, "bell.md" in same.json()["detail"]) == (409, True)


def test_another_gm_cannot_read_or_change_a_note(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    note = _save(gm, campaign)
    one = f"{campaign}/notes/{note['id']}"
    assert rival.get(one).status_code == 404
    assert rival.put(one, json=BELL | {"text": "Mine."}).status_code == 404
    assert rival.post(f"{campaign}/notes", json=BELL).status_code == 404
    # Nor by its id through a campaign of their own.
    body = {"name": "Theirs", "systemId": "dnd-2024"}
    theirs = rival.post("/api/v1/campaigns", json=body).json()["id"]
    stolen = f"/api/v1/campaigns/{theirs}/notes/{note['id']}"
    assert rival.get(stolen).status_code == 404
    assert rival.put(stolen, json=BELL).status_code == 404
    assert gm.get(one).json() == note
