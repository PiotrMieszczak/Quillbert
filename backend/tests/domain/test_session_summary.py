from app.domain.sessions import LogLine, SummaryPart, log_lines, read_summary

LINES = ["Three wights.", "Found the ledger.", "Stopped at the stair."]


def test_only_lines_with_text_are_numbered() -> None:
    assert log_lines("Three wights.\r\n\n  \n Found the ledger. ") == LINES[:2]


def test_a_paragraph_keeps_the_log_lines_it_cites() -> None:
    parts = read_summary(
        "They fought wights [L1] and found a ledger. [L2][L1]\n\nThey stopped. "
        "[L2, L3]",
        LINES,
    )
    one, two, three = (LogLine(n, text) for n, text in enumerate(LINES, 1))
    assert parts == [
        SummaryPart("They fought wights and found a ledger.", (one, two)),
        SummaryPart("They stopped.", (two, three)),
    ]


def test_what_the_log_does_not_hold_is_an_idea() -> None:
    parts = read_summary(
        "A dragon came. [L9]\nIdea: Open on the stair. [L3]\n\nNobody knows why.", LINES
    )
    assert parts == [
        SummaryPart("A dragon came."),
        SummaryPart("Open on the stair."),
        SummaryPart("Nobody knows why."),
    ]
