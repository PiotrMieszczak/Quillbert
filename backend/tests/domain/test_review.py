"""Reading the model's review (#218, ADR-0053): only what the file says word for word
stays."""

import json

import pytest
from app.domain.documents import (
    Block,
    Chunk,
    Page,
    Passage,
    chunk_pages,
    in_pages,
    passages,
    read_review,
)

READ = [
    Passage(
        1,
        "Scene 1: The ferry\n\nOsric counts your coins twice. He has never set foot in"
        " the chapel.",
        3,
        3,
        "The ferry",
    ),
    Passage(
        2,
        "Scene 2: The stair\n\nThe boot prints are Osric’s – he comes down\nevery week"
        " to feed it.",
        8,
        9,
        "The stair",
    ),
]


def _review(**parts: object):
    return read_review(json.dumps(parts), READ)


def _hole(kind: str = "motive", *quotes: tuple[int, str], **more: object) -> dict:
    listed = [{"passage": p, "quote": q} for p, q in quotes]
    return {"kind": kind, "problem": "It breaks.", "quotes": listed} | more


FERRY = (1, "He has never set foot in the chapel.")
STAIR = (2, "he comes down every week to feed it")


def test_a_quote_is_given_back_as_the_file_spells_it() -> None:
    # A straight apostrophe, a hyphen, one line and other capitals still match.
    quote = "the boot prints are osric's - he comes down every week"
    ((found,),) = [h.quotes for h in _review(holes=[_hole("motive", (2, quote))]).holes]
    assert found.text == "The boot prints are Osric’s – he comes down\nevery week"
    assert found.passage == 2


def test_a_finding_without_a_quote_from_the_file_is_dropped() -> None:
    hook = {"title": "The bounty", "kind": "social", "draw": "A guild pays."}
    review = _review(
        scenes=[{"title": "Invented", "passage": 1, "quote": "The king is dead here."}],
        hooks=[hook | {"passage": 1, "quote": "The guild pays two hundred silver."}],
        holes=[
            _hole("motive", (1, "Osric sold the bell to a stranger.")),
            _hole("motive", (1, "twice")),  # too short to prove anything
            _hole("motive"),
            _hole("gossip", FERRY),
        ],
        endings=[{"title": "All drown", "passage": 2, "quote": "Everybody drowns."}],
    )
    assert (review.scenes, review.hooks, review.holes, review.endings) == (
        (),
        (),
        (),
        (),
    )


def test_a_contradiction_needs_two_different_quotes() -> None:
    review = _review(
        holes=[
            _hole("contradiction", FERRY),
            _hole("contradiction", FERRY, FERRY),
            _hole("contradiction", FERRY, STAIR),
        ]
    )
    (hole,) = review.holes
    assert [q.passage for q in hole.quotes] == [1, 2]


def test_a_right_quote_under_a_wrong_number_gets_the_files_number() -> None:
    (hole,) = _review(holes=[_hole("motive", (7, STAIR[1]))]).holes
    assert hole.quotes[0].passage == 2


def test_a_scene_carries_the_files_text_up_to_the_next_scene() -> None:
    review = _review(
        scenes=[
            {"title": "The ferry", "passage": 1, "quote": "Osric counts your coins"},
            {"title": "Made up", "passage": 1, "quote": "nothing of the kind here"},
            {"title": "The stair", "passage": 2, "quote": "Scene 2: The stair"},
        ],
        # The third scene of the reply is the second one kept.
        holes=[_hole("motive", STAIR, scene=3), _hole("motive", FERRY, scene=2)],
    )
    ferry, stair = review.scenes
    assert ferry.text.startswith("Osric counts") and ferry.text.endswith("chapel.")
    assert stair.text.endswith("to feed it.")
    assert [hole.scene for hole in review.holes] == [1, None]


@pytest.mark.parametrize("reply", ["", "No holes found.", "[1, 2]", '{"holes": '])
def test_a_reply_that_is_not_the_object_asked_for_raises(reply: str) -> None:
    with pytest.raises(ValueError):
        read_review(reply, READ)


def test_ill_typed_parts_are_skipped() -> None:
    review = _review(scenes="x", hooks=[1], holes=[{"quotes": 3}], ideas=[1, " A "])
    assert review.holes == () and review.ideas == ("A",)


def test_passages_repeat_nothing_and_lose_nothing() -> None:
    # Letters: lines that differ only by a number read as a running head.
    names = [a + b for a in "abcde" for b in "klmnopqr"]
    paragraphs = [f"The tale of {name} goes on. " + f"{name} " * 60 for name in names]
    chunks = chunk_pages(
        [Page(n + 1, [Block(p.strip())]) for n, p in enumerate(paragraphs)]
    )
    assert len(chunks) > 2
    whole = "\n\n".join(p.text for p in passages(chunks))
    for name in names:
        assert whole.count(f"The tale of {name} goes on.") == 1


def test_a_page_range_takes_the_passages_that_touch_it() -> None:
    assert in_pages(READ, None, None) == READ
    assert in_pages(READ, 9, None) == READ[1:]
    assert in_pages(READ, None, 3) == READ[:1]
    assert in_pages(READ, 4, 7) == []
    loose = passages([Chunk(0, "A page-less file.", None, None, None)])
    assert in_pages(loose, 1, 5) == []
