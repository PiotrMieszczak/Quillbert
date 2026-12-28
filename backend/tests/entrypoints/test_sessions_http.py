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
    return f"{campaign}/sessions"


def _create(client: TestClient, url: str, **body) -> dict:
    response = client.post(
        url, json={"title": "The Vaults Below", "playedOn": "2026-07-05"} | body
    )
    assert response.status_code == 201, response.text
    return response.json()


def _documents(client: TestClient, campaign: str) -> list[dict]:
    return client.get(f"{campaign}/documents").json()


def _text(app, document_id: int) -> str:  # noqa: F811
    upload = app.state.create_session._source._upload
    document = upload._repo._documents[document_id]
    return upload._files.read(document.storage_key).decode()


def test_a_session_needs_a_title_and_a_date(
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    created = _create(gm, url, title="  The Vaults Below ", summary=" ")
    assert created == {
        "id": created["id"],
        "title": "The Vaults Below",
        "playedOn": "2026-07-05",
        "duration": None,
        "tags": [],
        "summary": None,
        "log": None,
    }
    assert gm.get(url).json() == [created]
    for bad in ({"title": "x"}, {"playedOn": "2026-07-05"}):
        assert gm.post(url, json=bad).status_code == 422
    bad = {"title": " ", "playedOn": "2026-07-05"}
    assert gm.post(url, json=bad).status_code == 400
    long = {"title": "x", "playedOn": "2026-07-05", "duration": "h" * 41}
    assert gm.post(url, json=long).status_code == 400


def test_sessions_list_newest_first_and_fields_are_patches(
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    july = _create(gm, url)
    june = _create(gm, url, title="Smoke", playedOn="2026-06-28", tags=["Social"])
    assert [s["id"] for s in gm.get(url).json()] == [july["id"], june["id"]]

    one = f"{url}/{june['id']}"
    changed = gm.patch(one, json={"playedOn": "2026-07-12", "log": "Fire."})
    assert changed.status_code == 200, changed.text
    assert changed.json() == june | {"playedOn": "2026-07-12", "log": "Fire."}
    assert [s["id"] for s in gm.get(url).json()] == [june["id"], july["id"]]
    for body in ({"title": None}, {"playedOn": None}, {"tags": None}):
        assert gm.patch(one, json=body).status_code == 400


def test_another_gm_gets_404(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    url: str,
) -> None:
    one = f"{url}/{_create(gm, url)['id']}"
    assert rival.get(url).status_code == 404
    body = {"title": "Mine", "playedOn": "2026-07-05"}
    assert rival.post(url, json=body).status_code == 404
    assert rival.patch(one, json={"title": "Mine"}).status_code == 404
    assert rival.delete(one).status_code == 404
    assert len(gm.get(url).json()) == 1


def test_a_session_of_another_campaign_is_404(gm: TestClient, url: str) -> None:  # noqa: F811
    mine = _create(gm, url)
    other = gm.post(
        "/api/v1/campaigns", json={"name": "Other", "systemId": "dnd-2024"}
    ).json()
    one = f"/api/v1/campaigns/{other['id']}/sessions/{mine['id']}"
    assert gm.patch(one, json={"title": "x"}).status_code == 404
    assert gm.delete(one).status_code == 404


def test_the_campaign_counts_its_sessions_and_sorts_by_the_last(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    newer = gm.post(
        "/api/v1/campaigns", json={"name": "Newer", "systemId": "dnd-2024"}
    ).json()
    listed = gm.get("/api/v1/campaigns").json()
    assert [c["id"] for c in listed][0] == newer["id"]

    _create(gm, url, playedOn="2026-06-28")
    last = _create(gm, url)
    one = gm.get(campaign).json()
    assert (one["sessionCount"], one["lastPlayedAt"]) == (2, "2026-07-05")
    assert gm.get("/api/v1/campaigns").json()[0] == one

    gm.delete(f"{url}/{last['id']}")
    one = gm.get(campaign).json()
    assert (one["sessionCount"], one["lastPlayedAt"]) == (1, "2026-06-28")


def test_a_saved_log_becomes_one_campaign_document(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
    app,  # noqa: F811
) -> None:
    session = _create(gm, url, tags=["Combat"])
    # Nothing written yet: nothing to cite.
    assert _documents(gm, campaign) == []

    one = f"{url}/{session['id']}"
    gm.patch(one, json={"log": "Three wights in the ossuary."})
    (document,) = _documents(gm, campaign)
    assert document["filename"] == "session-2026-07-05-the-vaults-below.md"
    assert _text(app, document["id"]) == (
        f"# The Vaults Below\n\nSession {session['id']}, played on 2026-07-05.\n\n"
        "Tags: Combat\n\n## The Vaults Below: log\n\nThree wights in the ossuary.\n"
    )

    # The length is not in the text, so the document is left alone.
    gm.patch(one, json={"duration": "3h"})
    assert _documents(gm, campaign) == [document]

    gm.patch(one, json={"summary": "The party won."})
    (rebuilt,) = _documents(gm, campaign)
    assert rebuilt["id"] != document["id"]
    assert "## The Vaults Below: summary\n\nThe party won." in _text(app, rebuilt["id"])

    assert gm.delete(one).status_code == 204
    assert _documents(gm, campaign) == []


def test_two_sessions_with_the_same_text_keep_their_own_documents(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    first = _create(gm, url, log="Same.")
    _create(gm, url, log="Same.")
    assert len(_documents(gm, campaign)) == 2
    gm.delete(f"{url}/{first['id']}")
    assert len(_documents(gm, campaign)) == 1


def test_an_edit_keeps_the_replies_that_cited_the_old_log(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
    app,  # noqa: F811
) -> None:
    session = _create(gm, url, log="Ilsa fell.")
    (document,) = _documents(gm, campaign)
    conversations = app.state.create_session._source._conversations
    now = datetime.now(UTC)
    conversation = Conversation(
        conversations.next_conversation_id(),
        campaign.rsplit("/", 1)[1],
        Mode.RESEARCH,
        now,
    )
    conversations.save(conversation)
    name = document["filename"]
    cited = Citation("S1", document["id"] * 100_000, document["id"], name, None, None)
    conversations.add_message(
        Message(
            conversations.next_message_id(),
            conversation.id,
            Role.ASSISTANT,
            "Ilsa fell [S1].",
            now,
            Mode.RESEARCH,
            citations=(cited,),
        )
    )
    gm.patch(f"{url}/{session['id']}", json={"log": "Ilsa fell, then stood."})
    (kept,) = conversations.get(conversation.id).messages[0].citations
    assert (kept.document_id, kept.attribution) == (None, SUPERSEDED)


def test_a_failing_rebuild_does_not_fail_the_save(
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
    app,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def boom(**_kwargs):
        raise RuntimeError("store is down")

    monkeypatch.setattr(app.state.create_session._source._upload, "execute", boom)
    session = _create(gm, url, log="Kept.")
    assert gm.get(url).json() == [session]
    assert _documents(gm, campaign) == []


def _model(app):  # noqa: F811
    return app.state.draft_session_summary._llm


def test_a_summary_reads_the_whole_log_and_saves_nothing(
    app,  # noqa: F811
    gm: TestClient,  # noqa: F811
    campaign: str,
    url: str,
) -> None:
    # Far past what a chat turn's top passages hold (AC-012).
    log = "\n\n".join(f"Night {n}: {'they walked. ' * 20}" for n in range(1, 201))
    session = _create(gm, url, log=log)
    _create(gm, url, title="Another night", log="Not this one.")
    documents = _documents(gm, campaign)
    _model(app).summary = "They walked for long. [L1][L200]\n\nIdea: Let it rain."

    draft = gm.post(f"{url}/{session['id']}/summary-draft")

    assert draft.status_code == 200, draft.text
    first, idea = draft.json()["parts"]
    assert first["text"] == "They walked for long."
    assert [source["number"] for source in first["sources"]] == [1, 200]
    assert first["sources"][1]["text"].startswith("Night 200:")
    assert idea == {"text": "Let it rain.", "sources": []}
    ((_, asked),) = _model(app).summaries
    assert all(f"Night {n}:" in asked["content"] for n in range(1, 201))
    assert "Not this one." not in asked["content"]
    # Nothing is stored or indexed until the GM saves (BND-007, BND-008, AC-017).
    assert session in gm.get(url).json()
    assert _documents(gm, campaign) == documents


def test_a_log_too_long_or_missing_is_refused_before_the_model(
    app,  # noqa: F811
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    long = _create(gm, url, log="x" * 60_001)
    refused = gm.post(f"{url}/{long['id']}/summary-draft")
    assert refused.status_code == 400
    assert "60,001 characters" in refused.json()["detail"]
    empty = _create(gm, url, summary="By hand.")
    assert gm.post(f"{url}/{empty['id']}/summary-draft").status_code == 400
    assert _model(app).summaries == []


def test_a_summary_that_cites_nothing_is_a_failure(
    app,  # noqa: F811
    gm: TestClient,  # noqa: F811
    url: str,
) -> None:
    session = _create(gm, url, log="Three wights.")
    _model(app).summary = "A dragon came. [L7]"
    failed = gm.post(f"{url}/{session['id']}/summary-draft")
    assert failed.status_code == 502
    assert "dragon" not in failed.text


def test_summaries_are_the_gms_own_and_limited(
    app,  # noqa: F811
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    url: str,
) -> None:
    one = f"{url}/{_create(gm, url, log='Three wights.')['id']}/summary-draft"
    assert rival.post(one).status_code == 404
    assert gm.post(f"{url}/999/summary-draft").status_code == 404
    codes = [gm.post(one).status_code for _ in range(6)]
    assert codes == [200] * 5 + [429]
    assert len(_model(app).summaries) == 5
