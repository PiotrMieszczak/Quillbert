"""A drafted session summary (#277, ADR-0042): which parts rest on the log, and which
are ideas (ADR-0026)."""

import re
from collections.abc import Sequence
from dataclasses import dataclass

# The longest log read whole. A longer one is refused, never cut (ADR-0042).
MAX_SUMMARY_LOG = 60_000

_CITE = re.compile(r"\s*\[(L\d+(?:[,\s]+L\d+)*)\]")
_IDEA = re.compile(r"^idea:\s*", re.IGNORECASE)


@dataclass(frozen=True)
class LogLine:
    number: int
    text: str


@dataclass(frozen=True)
class SummaryPart:
    """One paragraph. With no log line behind it, it is an idea, not a record."""

    text: str
    sources: tuple[LogLine, ...] = ()


def log_lines(log: str) -> list[str]:
    """The log's lines that hold text, in order: what a summary can cite."""
    return [line.strip() for line in log.splitlines() if line.strip()]


def read_summary(reply: str, lines: Sequence[str]) -> list[SummaryPart]:
    """The model's reply as parts. A line number the log does not have is dropped, so
    a paragraph resting only on made-up ones reads as an idea."""
    parts = []
    for block in re.split(r"\n\s*\n|\n(?=[ \t]*idea:)", reply, flags=re.IGNORECASE):
        text = " ".join(_CITE.sub("", block).split())
        if not text:
            continue
        marked = _IDEA.match(text) is not None
        numbers = {
            int(n)
            for group in _CITE.findall(block)
            for n in re.findall(r"\d+", group)
            if 1 <= int(n) <= len(lines)
        }
        sources = (
            () if marked else tuple(LogLine(n, lines[n - 1]) for n in sorted(numbers))
        )
        text = _IDEA.sub("", text)
        if text:
            parts.append(SummaryPart(text, sources))
    return parts
