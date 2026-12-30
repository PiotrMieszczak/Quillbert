"""An uploaded adventure upgraded with fixes on the real model (#315, ADR-0057).

    python -m evals.rewrite --env ../.env --runs 5

Checks an invented adventure with planted holes, makes it an adventure with every fix
picked and read again, as the page does, and checks the result. A run passes when every
scene is there, every fix is in and no planted hole is reported again; the criterion is
4 of 5 (#334). `--fixes 1` picks only
the first fix and prints what changed, to read. Not part of pytest: it spends money.
"""

import argparse
import re
import time
from concurrent.futures import ThreadPoolExecutor

from app.adapters.llm.openrouter import OpenRouterChat
from app.application.adventures.rewrite import repaired
from app.config import Settings
from app.domain.adventures import Adventure, Hook, Names, Scene, source_text
from app.domain.documents import (
    Block,
    Fix,
    Page,
    Passage,
    Review,
    Rewrite,
    SceneMark,
    chunk_pages,
    passages,
    read_review,
    read_rewrite,
)
from app.ports.llm import LLMError
from dotenv import dotenv_values

from evals.review import HOLES, PARTY, _load

# The same planted holes in the words of an adventure made from the file, by kind and
# problem: the quotes there are new. Why it takes people, or where the healer's thread
# goes, is another question than the one that was fixed.
AGAIN = {
    "Osric was never there, yet his prints are": r"^contradiction.*(Osric|Osryk)",
    "one page is the only way down": r"^(one_way|dead_end).*(hymn|page|stron|kart)",
    "an hour of air, three hours down": r"^(timing|contradiction).*(\bair\b|powietrz)",
    "the Bellmouth lets everyone go": (
        r"^motive.*(Bellmouth|Paszcz).*(releas|lets|let go|wypuszcz)"
    ),
    "the coin leads nowhere": r"^dead_end.*(coin|Marrow|monet[aąęyo])",
    "the healer burns the ropes": r"^motive.*(Cael|Kael|healer|uzdrowiciel)",
}


def made(review: Review, rewrite: Rewrite) -> Adventure:
    """What the page fills in: the outline with every change in its place."""
    outline = rewrite.outline
    parts = {
        key: part.text if (part := getattr(outline, key)) else None
        for key in ("premise", "background", "timeline")
    }
    scenes = [
        {"summary": s.summary, "read_aloud": s.read_aloud} for s in outline.scenes
    ]
    added: dict[int, list[Scene]] = {}
    for change in rewrite.changes:
        if change.part == "scene":
            after = -1 if change.scene is None else change.scene
            added.setdefault(after, []).append(Scene(change.title, summary=change.text))
        elif change.scene is None:
            parts[change.part] = change.text
        else:
            scenes[change.scene][change.part] = change.text
    line = list(added.get(-1, []))
    for at, scene in enumerate(outline.scenes):
        line.append(Scene(scene.title, purpose=scene.purpose, **scenes[at]))
        line.extend(added.get(at, []))
    return Adventure(
        1,
        "ashfall",
        outline.title.text,
        level_range=outline.levels.text if outline.levels else None,
        endings=tuple(e.title for e in review.endings),
        hooks=tuple(Hook(f"{h.title}. {h.draw}") for h in review.hooks),
        scenes=tuple(line),
        **parts,
    )


def _passages(text: str) -> list[Passage]:
    blocks = [
        Block(part.lstrip("# ").strip(), heading=part.startswith("#"))
        for part in text.split("\n\n")
        if part.strip()
    ]
    return passages(chunk_pages([Page(1, blocks)]))


def _planted(kinds: dict[str, str], said: str) -> str | None:
    return next(
        (name for name, seen in kinds.items() if re.search(seen, said, re.I)), None
    )


def run(chat: OpenRouterChat, name: str, most: int) -> tuple[bool, str]:
    read = _load(name)
    started = time.monotonic()
    try:
        first = read_review(chat.review(title=name, passages=read, party=PARTY), read)
        holes = [hole for hole in first.holes if hole.idea][:most]
        marks = [SceneMark(s.title, s.start) for s in first.scenes]
        fixes = [Fix(hole.problem, hole.idea or "") for hole in holes]
        once = read_rewrite(
            chat.rewrite(
                title=name,
                passages=read,
                scenes=[mark.title for mark in marks],
                fixes=fixes,
                is_written=False,
            ),
            read,
            marks,
            len(holes),
        )
        reread = time.monotonic()
        rewrite = repaired(chat, once, fixes, None)
        reread = time.monotonic() - reread
        adventure = made(first, rewrite)
        text = source_text(adventure, Names()) or ""
        again = _passages(text)
        second = read_review(
            chat.review(title=adventure.title, passages=again, party=PARTY), again
        )
    except (LLMError, ValueError) as exc:
        return False, f"{name}: failed, {exc}"
    fixed = {
        _planted(HOLES, f"{h.kind}: " + " ".join(q.text for q in h.quotes))
        for h in holes
    } - {None}
    back = []
    for hole in second.holes:
        planted = _planted(AGAIN, f"{hole.kind}: {hole.problem}")
        if planted in fixed:
            back.append(f"{planted}\n        {hole.problem}")
    used = {n for change in rewrite.changes for n in change.fixes}
    blank = [s.title for s in rewrite.outline.scenes if not s.summary]
    line = (
        f"{name}: {len(marks)} scenes, {len(blank)} with no summary, {len(used)} of"
        f" {len(holes)} fixes worked in, {len(second.holes)} holes after,"
        f" {time.monotonic() - started:.0f} s"
    )
    repairs = [c for c in rewrite.changes if c not in once.changes]
    line += f"\n    second reading: {len(repairs)} parts repaired, {reread:.0f} s"
    line += "".join(
        f"\n    not worked in: {hole.idea}"
        for n, hole in enumerate(holes)
        if n not in used
    )
    line += "".join(f"\n    BACK: {b}" for b in back)
    if back:
        line += "".join(f"\n    picked {n}: {h.idea}" for n, h in enumerate(holes))
    line += "".join(f"\n    after: {h.kind}: {h.problem}" for h in second.holes)
    if most < 40:
        line += "".join(f"\n    fix: {h.problem} -> {h.idea}" for h in holes)
        line += "".join(
            f"\n    {name}: {c.part} {c.scene} {c.title or ''}: {c.text}"
            for name, changes in (("before", once.changes), ("change", rewrite.changes))
            for c in changes
        )
        line += f"\n{text}"
    return (
        len(marks) >= 5 and not blank and not back and len(used) == len(holes)
    ), line


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env", default="../.env")
    parser.add_argument("--runs", type=int, default=5)
    parser.add_argument("--fixes", type=int, default=40)
    args = parser.parse_args()
    env = dotenv_values(args.env)
    known = {k.lower(): v for k, v in env.items() if k.lower() in Settings.model_fields}
    settings = Settings(_env_file=None, **known)
    chat = OpenRouterChat(
        api_key=env["OPEN_ROUTER_API_KEY"],
        model=settings.chat_model,
        provider=settings.chat_provider,
        max_tokens=settings.chat_max_tokens,
        review_max_tokens=settings.review_max_tokens,
        review_effort=settings.review_reasoning_effort,
    )
    names = ["bell_en.md", "bell_pl.md"] * args.runs
    with ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(lambda name: run(chat, name, args.fixes), names))
    for _, line in sorted(results, key=lambda item: item[1]):
        print(line)
    print(f"{sum(passed for passed, _ in results)} of {len(results)} runs passed")


if __name__ == "__main__":
    main()
