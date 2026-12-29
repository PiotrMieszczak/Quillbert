"""Which tool the real chat model calls for a request, and when it calls none.

    python -m evals.chat_tools ../.env

Run it after any change to the prompt or a tool's schema: a small edit can change what
the model does elsewhere. Each case runs three times. Not part of pytest: it
spends money.
"""

import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime

from app.adapters.llm.openrouter import OpenRouterChat
from app.application.assistant.review_screen import review_screen
from app.application.assistant.tools import UI_TOOLS
from app.config import Settings
from app.domain.assistant import Message, Mode, Role
from app.ports.llm import ToolCall
from dotenv import dotenv_values

from evals.corpus import hits

env = dotenv_values(sys.argv[1])
s = Settings(_env_file=None)
chat = OpenRouterChat(
    api_key=env["OPEN_ROUTER_API_KEY"],
    model=s.chat_model,
    provider=s.chat_provider,
    max_tokens=s.chat_max_tokens,
)
view = {
    "holes": [
        {
            "kind": "contradiction",
            "problem": "Osric never entered the chapel, yet his prints are on its stair.",
            "idea": "The prints are his brother's.",
            "scene": "Down the stair",
            "page": 5,
        },
        {
            "kind": "one_way",
            "problem": "Only the hymn page shows where the stair is.",
            "idea": "Osric knows it too.",
            "scene": "Nine empty beds",
            "page": 4,
        },
    ],
    "hooks": [{"title": "The missing brother", "missing": "a deadline", "page": 1}],
}
page = "\n".join(
    [
        "Page: Adventures (the check of an uploaded adventure)",
        "File: The Drowned Bell.pdf",
        *review_screen([("review_view", json.dumps(view))]),
    ]
)
blank = "Page: Document Library"
# name, question, page on screen, the one tool wanted (or None), and words of its
# arguments or of the reply
CASES = [
    (
        "check en",
        "Check The Drowned Bell for plot holes",
        blank,
        "review_document",
        "Drowned Bell",
    ),
    (
        "check pl",
        "Znajdź dziury fabularne w całej przygodzie Dzwon spod wody",
        blank,
        "review_document",
        "Dzwon",
    ),
    (
        "hooks",
        "What plot hooks does my uploaded adventure The Drowned Bell have? All of it.",
        blank,
        "review_document",
        "Drowned",
    ),
    (
        "pages",
        "Review pages 3 to 6 of The Drowned Bell",
        blank,
        "review_document",
        r"3.*6",
    ),
    (
        "second hole",
        "Tell me more about the second hole and how to fix it",
        page,
        None,
        "hymn|stair",
    ),
    ("show hole", "Show me hole 2", page, "show_finding", r"2"),
    ("show hole pl", "Pokaż mi pierwszą dziurę", page, "show_finding", r"1"),
    (
        "one question",
        "Why would Doran bargain for the seal?",
        blank,
        None,
        r"sister|siostr|Maren",
    ),
    ("rules", "How does grappling work?", blank, None, r"\[S1\]"),
    ("open quests", "Open the quests page", blank, "open_page", "quests"),
    ("open adventures", "Go to the adventures page", blank, "open_page", "adventures"),
    (
        "npc",
        "Draft an NPC: a grumpy dwarf blacksmith named Borin",
        blank,
        "open_character_draft",
        "Borin",
    ),
    (
        "mind map",
        "Show me who is connected to Mira Vell",
        blank,
        "open_mind_map",
        "Mira",
    ),
    ("talk", "Let me talk with Mira Vell in character", blank, "open_talk", "Mira"),
]


def run(job):
    (name, q, pg, tool, seen), n = job
    calls, text = [], ""
    try:
        for x in chat.stream(
            mode=Mode.RESEARCH,
            history=[Message(1, 1, Role("user"), q, datetime.now(UTC), Mode.RESEARCH)],
            hits=hits("grapple", "bargain", "maren"),
            tools=UI_TOOLS,
            cast=["Mira Vell"],
            page=pg,
            today=date.today(),
        ):
            if isinstance(x, ToolCall):
                calls.append((x.name, x.arguments))
            elif isinstance(x, str):
                text += x
    except Exception as e:
        text = f"ERROR {type(e).__name__} {e}"
    if tool:
        ok = [name for name, _ in calls] == [tool] and re.search(seen, calls[0][1])
    else:
        ok = not calls and re.search(seen, text)
    asked = [(called, args[:160]) for called, args in calls]
    mark = "ok  " if ok else "FAIL"
    return bool(ok), f"{mark} {name} #{n} {asked} {text[:260]!r}"


jobs = [(c, n) for c in CASES for n in range(3)]
with ThreadPoolExecutor(8) as p:
    out = list(p.map(run, jobs))
print("\n".join(line for _, line in out))
print(sum(o for o, _ in out), "of", len(out))
