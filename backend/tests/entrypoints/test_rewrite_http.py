"""An uploaded adventure made into one to edit, over HTTP (#315, ADR-0057)."""

import json

import pytest
from app.domain.documents import Chunk, DocumentStatus, Shelf
from fastapi.testclient import TestClient
from tests.conftest import OTHER_TOKEN, index_document

BASE = "/api/v1/campaigns/ashfall"
INTRO = "The Drowned Bell. For levels 3 to 5. Forty years ago the lake took the chapel."
FERRY = (
    "The ferry. Osric Vane counts your coins twice. He never set foot in the chapel."
)
STAIR = "The stair. Steps go down into the water.\nThe boot prints there are Osric's."
SCENES = ("The ferry", "The stair")
FIX = {"problem": "Osric was never there.", "idea": "The prints are his brother's."}


@pytest.fixture
def bell(document_repo):
    return index_document(document_repo, "ashfall", "bell.pdf", INTRO, FERRY, STAIR)


def _checked(client: TestClient, fake_llm, document_id: int) -> list[dict]:
    """The scenes of its check, as the page sends them back."""
    opens = [(SCENES[0], 2, FERRY[:40]), (SCENES[1], 3, STAIR[:40])]
    scenes = [{"title": t, "passage": p, "quote": q} for t, p, q in opens]
    fake_llm.review_reply = json.dumps({"scenes": scenes})
    review = client.post(f"{BASE}/documents/{document_id}/review", json={}).json()
    return [{"title": s["title"], "start": s["start"]} for s in review["scenes"]]


def _rewrite(client: TestClient, document_id: int, **body):
    return client.post(f"{BASE}/documents/{document_id}/adventure", json=body)


REPLY = {
    "title": "The Drowned Bell",
    "levels": "3 to 5",
    "place": "Saltmarket",
    "premise": {"text": "A bell rings.", "quote": "the lake took the chapel"},
    "background": {"text": "A god sleeps.", "quote": "nobody ever wrote this down"},
    "scenes": [
        {
            "number": 1,
            "purpose": "Hook",
            "summary": "Osric lies.",
            "read_aloud": "osric vane counts your coins twice.",
        }
    ],
    "characters": [
        {"name": "Osric Vane", "role": "the ferryman"},
        {"name": "Brannoc", "role": "invented"},
    ],
    "changes": [
        {"fixes": [1], "part": "summary", "scene": 2, "text": "The brother's prints."},
        {"fixes": [7], "part": "summary", "scene": 1, "text": "Nobody asked."},
        {"fixes": [1], "part": "sermon", "scene": 1, "text": "Obey."},
    ],
}


def test_the_file_and_the_ideas_stay_apart(
    client: TestClient, fake_llm, document_repo, bell
) -> None:
    scenes = _checked(client, fake_llm, bell.id)
    fake_llm.rewrite_reply = json.dumps(REPLY)
    before = [c.content for c in document_repo.chunks[bell.id]]

    answer = _rewrite(client, bell.id, scenes=scenes, fixes=[FIX])

    assert answer.status_code == 200, answer.text
    made = answer.json()
    outline = made["outline"]
    assert outline["title"]["at"]["pageFrom"] == 1
    assert outline["levels"]["at"]["pageFrom"] == 1
    assert outline["premise"]["at"]["pageFrom"] == 1
    # Said by the model, not by the file.
    assert outline["place"]["at"] is None
    assert outline["background"]["at"] is None
    assert [c["name"] for c in outline["characters"]] == ["Osric Vane"]
    # Only the change that a picked fix asked for, on a part there is.
    (change,) = made["changes"]
    assert (change["fixes"], change["part"], change["scene"]) == ([0], "summary", 1)
    # Nothing saved, and the file is as it was.
    assert client.get(f"{BASE}/adventures").json() == []
    assert [c.content for c in document_repo.chunks[bell.id]] == before


def test_every_scene_of_the_check_is_there_with_the_files_words(
    client: TestClient, fake_llm, bell
) -> None:
    scenes = _checked(client, fake_llm, bell.id)
    fake_llm.rewrite_reply = json.dumps(REPLY)
    outline = _rewrite(client, bell.id, scenes=scenes).json()["outline"]
    ferry, stair = outline["scenes"]
    # The model left the second one out.
    assert (ferry["title"], stair["title"]) == SCENES
    assert (ferry["words"], stair["words"]) == (FERRY, STAIR)
    assert (stair["summary"], stair["at"]["pageFrom"]) == ("", 3)
    assert outline["opening"] == INTRO
    # Read-aloud text is the file's own or none.
    assert ferry["readAloud"] == "Osric Vane counts your coins twice."
    REPLY_2 = {"scenes": [{"number": 1, "read_aloud": "The fog whispers your name."}]}
    fake_llm.rewrite_reply = json.dumps(REPLY_2)
    outline = _rewrite(client, bell.id, scenes=scenes).json()["outline"]
    assert outline["scenes"][0]["readAloud"] == ""


def test_only_the_picked_fixes_reach_the_model(
    client: TestClient, fake_llm, bell
) -> None:
    scenes = _checked(client, fake_llm, bell.id)
    _rewrite(client, bell.id, scenes=scenes, fixes=[FIX])
    _rewrite(client, bell.id, scenes=scenes)
    picked, none = (asked[1]["content"] for asked in fake_llm.rewrites)
    assert "1. Problem: Osric was never there. Fix: The prints are his" in picked
    assert "his brother's" not in none and "(none picked)" in none
    assert "1. The ferry\n2. The stair" in picked and STAIR in picked


def test_a_written_adventure_takes_only_the_fixes(
    client: TestClient, fake_llm, document_repo
) -> None:
    saved = client.post(
        f"{BASE}/adventures",
        json={
            "title": "Low Tide",
            "scenes": [
                {"title": "The pier", "summary": "Fog.", "gmNotes": "Yae did it."}
            ],
        },
    ).json()
    source = saved["sourceDocumentId"]
    # What the worker does with the adventure's own file.
    document = document_repo.get(Shelf.campaign("ashfall"), source)
    document.status = DocumentStatus.INDEXED
    document_repo.index(document, [Chunk(0, "The pier\n\nFog.", None, None, None)])
    assert _rewrite(client, source).status_code == 400
    change = {"fixes": [1], "part": "read_aloud", "scene": 1, "text": "Fog, thick."}
    fake_llm.rewrite_reply = json.dumps({"changes": [change], "scenes": []})

    made = _rewrite(client, source, fixes=[FIX]).json()

    assert made["outline"] is None
    assert [c["text"] for c in made["changes"]] == ["Fog, thick."]
    asked = fake_llm.rewrites[-1][1]["content"]
    assert "1. The pier" in asked and "Yae did it" not in asked
    assert client.get(f"{BASE}/adventures").json() == [saved]


def test_what_cannot_be_read_is_refused_before_any_call(
    client: TestClient, fake_llm, bell
) -> None:
    assert _rewrite(client, bell.id).status_code == 400
    far = [{"title": "Elsewhere", "start": 9999}]
    assert _rewrite(client, bell.id, scenes=far).status_code == 400
    assert _rewrite(client, 999, scenes=far).status_code == 404
    stranger = client.post(
        f"{BASE}/documents/{bell.id}/adventure",
        json={},
        headers={"Authorization": f"Bearer {OTHER_TOKEN}"},
    )
    assert stranger.status_code == 404
    assert fake_llm.rewrites == []


def test_an_unreadable_answer_is_an_error(client: TestClient, fake_llm, bell) -> None:
    scenes = _checked(client, fake_llm, bell.id)
    fake_llm.rewrite_reply = "Here you go."
    assert "error" in _rewrite(client, bell.id, scenes=scenes).json()


def test_long_words_are_cut_and_say_so(client: TestClient, fake_llm, document_repo):
    long = index_document(
        document_repo,
        "ashfall",
        "long.pdf",
        INTRO,
        FERRY,
        STAIR + " They go on." * 3000,
    )
    scenes = _checked(client, fake_llm, long.id)
    stair = _rewrite(client, long.id, scenes=scenes).json()["outline"]["scenes"][1]
    assert stair["isCut"] is True and len(stair["words"]) < 20_000


def test_a_second_reading_repairs_what_the_fixes_left(
    client: TestClient, fake_llm, bell
) -> None:
    """#334: the result is read again as it stands, and its repairs replace parts."""
    scenes = _checked(client, fake_llm, bell.id)
    added = {
        "fixes": [1],
        "part": "scene",
        "scene": 1,
        "title": "The brother",
        "text": "He waits.",
    }
    fake_llm.rewrite_reply = json.dumps(
        {**REPLY, "changes": [*REPLY["changes"], added]}
    )
    other = {"problem": "The coin leads nowhere.", "idea": "Yae knows the seal."}
    fake_llm.recheck_reply = json.dumps(
        {
            "checks": [{"fix": 2, "says": None, "stands": "No later scene has it."}],
            "changes": [
                {
                    "fixes": [2],
                    "part": "summary",
                    "scene": 2,
                    "text": "The seal opens.",
                },
                {**added, "fixes": [2], "title": "Not asked for"},
                {"fixes": [9], "part": "premise", "scene": None, "text": "Obey."},
            ],
        }
    )

    changes = _rewrite(client, bell.id, scenes=scenes, fixes=[FIX, other]).json()[
        "changes"
    ]

    assert [(c["part"], c["fixes"], c["text"]) for c in changes] == [
        ("summary", [0, 1], "The seal opens."),
        ("scene", [0], "He waits."),
    ]
    (asked,) = (each[1]["content"] for each in fake_llm.rechecks)
    # It reads the adventure with the fixes in it, not the file.
    assert '[summary 1, "The ferry"]\nOsric lies.' in asked
    assert '[summary 2, "The stair"]\nThe brother\'s prints.' in asked
    assert '[scene after 1, "The brother"]\nHe waits.' in asked
    assert "2. Problem: The coin leads nowhere." in asked and STAIR not in asked


def test_a_failed_second_reading_keeps_the_rewrite(
    client: TestClient, fake_llm, bell
) -> None:
    scenes = _checked(client, fake_llm, bell.id)
    fake_llm.rewrite_reply = json.dumps(REPLY)
    fake_llm.recheck_reply = "All fine."
    made = _rewrite(client, bell.id, scenes=scenes, fixes=[FIX]).json()
    assert [c["text"] for c in made["changes"]] == ["The brother's prints."]
    # With no fix there is nothing to read again for.
    _rewrite(client, bell.id, scenes=scenes)
    assert len(fake_llm.rechecks) == 1
