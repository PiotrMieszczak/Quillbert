"""The check for plot holes on the real model (#218, ADR-0053).

    python -m evals.review --env ../.env --runs 3

Two invented adventures, English and Polish, with six planted holes and four hooks, and
a sound one. Passes when every run finds five holes and all four hooks, and reports at
most two holes in the sound one. Not part of pytest: it spends money.
"""

import argparse
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from app.adapters.llm.openrouter import OpenRouterChat
from app.config import Settings
from app.domain.documents import Block, Page, chunk_pages, passages, read_review
from app.ports.llm import LLMError
from dotenv import dotenv_values

HERE = Path(__file__).parent / "adventures"
PARTY = [
    "Ilsa Brandt, human ranger: owes Mira Vell's father her life.",
    "Dorn, dwarf cleric: looks for the bells his order lost.",
]
# Words of the text that only a finding of that hole or hook quotes.
HOLES = {
    "Osric was never there, yet his prints are": r"^contradiction.*(set foot|postawił stopy)",
    "one page is the only way down": r"only way to learn|DC 20|jedyny sposób|ST 20",
    "an hour of air, three hours down": r"lasts one hour|three hours|na godzinę|trzy godziny",
    "the Bellmouth lets everyone go": r"all nine villagers go|asks for nothing|całą dziewiątkę",
    "the healer burns the ropes": r"lamp oil|not seen again|olejem do lamp|nikt go więcej",
    "the coin leads nowhere": r"House Marrow|old gold|rodu Marrow|starym złotem",
}
# The section whose paragraphs are the four hooks.
HOOK_SECTIONS = ("## Getting the party involved", "## Jak wciągnąć drużynę")


def _hooks(name: str) -> list[str]:
    parts = (HERE / name).read_text().split("\n\n")
    start = next(i for i, part in enumerate(parts) if part in HOOK_SECTIONS)
    return parts[start + 1 : start + 5]


def _load(name: str):
    text = (HERE / name).read_text()
    blocks = [
        Block(part.lstrip("# ").strip(), heading=part.startswith("#"))
        for part in text.split("\n\n")
        if part.strip()
    ]
    return passages(chunk_pages([Page(1, blocks)]))


def run(chat: OpenRouterChat, name: str) -> tuple[bool, str]:
    read = _load(name)
    started = time.monotonic()
    try:
        reply = chat.review(title=name, passages=read, party=PARTY)
        review = read_review(reply, read)
    except (LLMError, ValueError) as exc:
        return False, f"{name}: failed, {exc}"
    took = f"{time.monotonic() - started:.0f} s"
    if name.startswith("clean"):
        said = "".join(f"\n    {h.kind}: {h.problem}" for h in review.holes)
        return len(
            review.holes
        ) <= 2, f"{name}: {len(review.holes)} holes, {took}{said}"
    # The kind goes in front, so a motive hole about Osric is not his contradiction.
    quoted = [
        f"{hole.kind}: " + " ".join(q.text for q in hole.quotes)
        for hole in review.holes
    ]
    missed = [
        w for w, seen in HOLES.items() if not any(re.search(seen, q) for q in quoted)
    ]
    # Any words of a hook's paragraph name it: the model may quote its first sentence.
    pulls = [hook.quote.text for hook in review.hooks]
    lost = [h for h in _hooks(name) if not any(p.strip(" .") in h for p in pulls)]
    extra = [
        hole.problem
        for hole, quote in zip(review.holes, quoted, strict=True)
        if not any(re.search(seen, quote) for seen in HOLES.values())
    ]
    line = f"{name}: {6 - len(missed)} of 6 holes, {4 - len(lost)} of 4 hooks, {took}"
    line += "".join(f"\n    missed: {w}" for w in missed)
    if lost:
        line += "".join(f"\n    missed hook: {h[:60]}" for h in lost)
        line += f"\n    hooks quoted: {pulls}"
    line += "".join(f"\n    also: {w}" for w in extra)
    return len(missed) <= 1 and not lost, line


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env", default="../.env")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--effort", default=None)
    args = parser.parse_args()
    # The same file holds the frontend's and the deploy's values, which Settings refuses,
    # printing them.
    env = dotenv_values(args.env)
    known = {k.lower(): v for k, v in env.items() if k.lower() in Settings.model_fields}
    settings = Settings(_env_file=None, **known)
    chat = OpenRouterChat(
        api_key=env["OPEN_ROUTER_API_KEY"],
        model=settings.chat_model,
        provider=settings.chat_provider,
        max_tokens=settings.chat_max_tokens,
        review_max_tokens=settings.review_max_tokens,
        review_effort=args.effort or settings.review_reasoning_effort,
    )
    names = sorted(path.name for path in HERE.glob("*.md")) * args.runs
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda name: run(chat, name), names))
    for _, line in sorted(results, key=lambda item: item[1]):
        print(line)
    print(f"{sum(passed for passed, _ in results)} of {len(results)} runs passed")


if __name__ == "__main__":
    main()
