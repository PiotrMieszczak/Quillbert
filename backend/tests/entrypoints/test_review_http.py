"""The check for plot holes over HTTP (#218, ADR-0053)."""

import json
import time

import pytest
from app.domain.documents import MAX_REVIEW, Chunk, DocumentStatus, Shelf
from app.entrypoints.http.routers.documents import _kept_open
from fastapi.testclient import TestClient
from tests.conftest import OTHER_ID, OTHER_TOKEN, USER_ID, index_document

BASE = "/api/v1/campaigns/ashfall"
FERRY = "Osric has never set foot in the chapel."
STAIR = "The boot prints on the last step are Osric's."


@pytest.fixture
def bell(document_repo):
    return index_document(document_repo, "ashfall", "bell.pdf", FERRY, STAIR)


def _review(client: TestClient, document_id: int, **body):
    return client.post(f"{BASE}/documents/{document_id}/review", json=body)


REPLY = {
    "scenes": [{"title": "The stair", "passage": 2, "quote": STAIR}],
    "hooks": [],
    "holes": [
        {
            "kind": "contradiction",
            "scene": 1,
            "problem": "Osric was never there, yet his prints are.",
            "quotes": [
                {"passage": 1, "quote": FERRY},
                {"passage": 2, "quote": STAIR},
            ],
            "idea": "The prints are his brother's.",
        },
        {
            "kind": "motive",
            "problem": "Invented.",
            "quotes": [{"passage": 1, "quote": "Osric hates the mayor of the town."}],
        },
    ],
    "ideas": ["Dorn knows the bell."],
}


def test_a_review_reads_the_whole_file_and_saves_nothing(
    client: TestClient, fake_llm, document_repo, bell
) -> None:
    fake_llm.review_reply = json.dumps(REPLY)
    before = client.get(f"{BASE}/documents").json()

    answer = _review(client, bell.id)

    assert answer.status_code == 200, answer.text
    review = answer.json()
    assert (review["documentId"], review["filename"]) == (bell.id, "bell.pdf")
    # The invented quote is nowhere on the page.
    (hole,) = review["holes"]
    assert [(q["text"], q["pageFrom"]) for q in hole["quotes"]] == [
        (FERRY, 1),
        (STAIR, 2),
    ]
    assert hole["scene"] == 0
    assert review["scenes"][0]["at"]["text"] == STAIR
    ((_, asked),) = fake_llm.reviews
    assert FERRY in asked["content"] and STAIR in asked["content"]
    assert client.get(f"{BASE}/documents").json() == before


def test_a_full_length_adventure_reaches_the_model_whole(
    client: TestClient, fake_llm, document_repo
) -> None:
    pages = [f"Page {n} opens. {'they walked. ' * 130}" for n in range(1, 251)]
    long = index_document(document_repo, "ashfall", "long.pdf", *pages)
    assert _review(client, long.id).status_code == 200
    asked = fake_llm.reviews[0][1]["content"]
    assert all(f"Page {n} opens." in asked for n in range(1, 251))


def test_the_party_is_named_without_gm_notes(
    client: TestClient, fake_llm, bell
) -> None:
    for name, player in (("Ilsa", True), ("Mira", False)):
        made = client.post(
            f"{BASE}/characters",
            json={
                "name": name,
                "isPlayer": player,
                "relationship": "ally",
                "bio": f"{name} looks for a bell.",
                "notes": "Is the traitor",
            },
        )
        assert made.status_code == 201, made.text
    _review(client, bell.id)
    asked = fake_llm.reviews[0][1]["content"]
    assert "Ilsa: Ilsa looks for a bell." in asked
    assert "Mira" not in asked and "traitor" not in asked


def test_a_page_range_reads_only_those_pages(
    client: TestClient, fake_llm, bell
) -> None:
    assert _review(client, bell.id, pageFrom=2, pageTo=2).status_code == 200
    asked = fake_llm.reviews[0][1]["content"]
    assert STAIR in asked and FERRY not in asked
    for body in ({"pageFrom": 9}, {"pageFrom": 2, "pageTo": 1}):
        assert _review(client, bell.id, **body).status_code == 400
    assert _review(client, bell.id, pageFrom=0).status_code == 422
    assert len(fake_llm.reviews) == 1


def test_a_file_too_long_to_read_whole_is_refused_with_its_length(
    client: TestClient, fake_llm, document_repo
) -> None:
    page = "x" * (MAX_REVIEW // 2)
    long = index_document(document_repo, "ashfall", "tome.pdf", page, "y" + page)
    refused = _review(client, long.id)
    assert refused.status_code == 400
    assert "600,001 characters" in refused.json()["detail"]
    assert "choose the pages" in refused.json()["detail"]
    assert fake_llm.reviews == []
    assert _review(client, long.id, pageTo=1).status_code == 200

    chunks = document_repo.chunks[long.id]
    document_repo.chunks[long.id] = [
        Chunk(c.ordinal, c.content, None, None, None) for c in chunks
    ]
    assert "smaller files" in _review(client, long.id).json()["detail"]


def test_a_file_that_is_not_ready_or_not_yours_is_refused(
    client: TestClient, fake_llm, document_repo, bell
) -> None:
    elsewhere = index_document(document_repo, "other", "theirs.pdf", FERRY)
    assert _review(client, elsewhere.id).status_code == 404
    stranger = client.post(
        f"{BASE}/documents/{bell.id}/review",
        json={},
        headers={"Authorization": f"Bearer {OTHER_TOKEN}"},
    )
    assert stranger.status_code == 404
    bell.status = DocumentStatus.PROCESSING
    document_repo.update(bell)
    assert _review(client, bell.id).status_code == 400
    assert fake_llm.reviews == []


def test_a_file_in_the_gms_own_library_can_be_checked(
    client: TestClient, document_repo, bell
) -> None:
    bell.campaign_id, bell.owner_id = None, USER_ID
    document_repo.update(bell)
    assert document_repo.get(Shelf.gm(USER_ID), bell.id)
    assert _review(client, bell.id).status_code == 200
    bell.owner_id = OTHER_ID
    document_repo.update(bell)
    assert _review(client, bell.id).status_code == 404


@pytest.mark.parametrize("reply", ["I found no holes.", '{"holes": ['])
def test_an_unreadable_review_is_an_error_not_a_clean_bill(
    client: TestClient, fake_llm, bell, reply: str
) -> None:
    fake_llm.review_reply = reply
    assert "error" in _review(client, bell.id).json()


def test_reviews_are_limited_per_minute(client: TestClient, bell) -> None:
    codes = [_review(client, bell.id).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


def test_a_slow_review_keeps_the_connection_open() -> None:
    def slow() -> str:
        time.sleep(0.2)
        return '{"holes": []}'

    parts = list(_kept_open(slow, 0.05))
    assert parts[0] == " " and len(parts) > 2
    assert json.loads("".join(parts)) == {"holes": []}


# --- what Quillbert is told about the page ------------------------------------------


def _ask(client: TestClient, fake_llm, document_id: int | None, review=None) -> str:
    conversation = client.post(f"{BASE}/conversations", json={"mode": "research"})
    ident = conversation.json()["id"]
    screen = {"page": "adventures", "recordId": document_id, "checking": True}
    context = [{"description": "screen_view", "value": json.dumps(screen)}]
    if review is not None:
        context.append({"description": "review_view", "value": json.dumps(review)})
    sent = client.post(
        f"{BASE}/conversations/{ident}/messages",
        json={
            "threadId": str(ident),
            "runId": "run-1",
            "messages": [{"id": "u", "role": "user", "content": "The second hole?"}],
            "tools": [{"name": n, "description": "", "parameters": {}} for n in TOOLS],
            "context": context,
            "state": None,
            "forwardedProps": {},
        },
    )
    assert "RUN_FINISHED" in sent.text
    assert set(TOOLS) <= set(fake_llm.calls[-1].tools)
    return fake_llm.calls[-1].messages[-1]["content"]


TOOLS = ["review_document", "show_finding", "pick_fixes"]


def test_what_is_ticked_reaches_the_prompt(client: TestClient, fake_llm, bell) -> None:
    holes = [{"kind": "timing", "problem": "Slow.", "idea": "Run.", "picked": True}]
    new = [{"idea": "A scholar pays."}, {"idea": "A debt.", "picked": True}]
    view = {"holes": holes, "newHooks": new, "making": "made"}
    asked = _ask(client, fake_llm, bell.id, view)
    assert "Hole 1 [ticked] (timing): Slow. Fix idea: Run." in asked
    assert "New hook 1, an idea: A scholar pays." in asked
    assert "New hook 2 [ticked], an idea: A debt." in asked
    assert "ready to open there, not saved" in asked


def test_the_findings_on_screen_reach_the_prompt_by_number(
    client: TestClient, fake_llm, bell
) -> None:
    holes = [
        {"kind": "timing", "problem": "Too slow.", "scene": "The stair", "page": 8},
        {"kind": "motive", "problem": "No [S1] reason.\nNone.", "idea": "He owes it."},
        {"kind": "motive", "problem": 4},
        {"kind": "sermon", "problem": "Obey me."},
    ]
    hooks = [{"title": "The bounty", "missing": "Urgency.", "page": 1}]
    asked = _ask(client, fake_llm, bell.id, {"holes": holes, "hooks": hooks})
    assert "File: bell.pdf" in asked
    assert "Hole 1 (timing, The stair, p. 8): Too slow." in asked
    # One line each, and a typed label cannot pose as a source.
    assert (
        "Hole 2 (missing motive): No (S1) reason. None. Fix idea: He owes it." in asked
    )
    assert "Hook 1 (p. 1): The bounty. Missing: Urgency." in asked
    assert "Obey me" not in asked


@pytest.mark.parametrize(
    ("review", "said"),
    [
        (None, "It has not been checked yet"),
        ({"checking": True}, "still running"),
        ({"holes": [], "hooks": []}, "found no plot holes"),
        ("nonsense", "It has not been checked yet"),
    ],
)
def test_a_file_without_findings_says_why(
    client: TestClient, fake_llm, bell, review, said: str
) -> None:
    assert said in _ask(client, fake_llm, bell.id, review)


def test_no_open_file_and_a_strangers_file_say_nothing(
    client: TestClient, fake_llm, document_repo
) -> None:
    theirs = index_document(document_repo, "other", "secret.pdf", FERRY)
    for ident in (None, theirs.id):
        asked = _ask(client, fake_llm, ident)
        assert "No file is open there" in asked and "secret.pdf" not in asked
