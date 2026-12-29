"""Whether the real chat model asks first, then drafts a whole usable adventure.

    python -m evals.adventure_draft ../.env [runs] [drafts printed in full]

Prints a line for each run and what was wrong with it, then a few whole drafts to read
by hand: no step may hang on one clue, roll or person. Not part of pytest: it spends
money.
"""

import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime

from app.adapters.llm.openrouter import OpenRouterChat
from app.application.assistant.adventure_screen import adventure_lines
from app.application.assistant.tools import OPEN_ADVENTURE_DRAFT, UI_TOOLS, asks_first
from app.config import Settings
from app.domain.adventures import Adventure, Names, Scene
from app.domain.assistant import Message, Mode, Role
from app.ports.llm import ToolCall, Usage
from dotenv import dotenv_values

from evals.corpus import hits

env = dotenv_values(sys.argv[1])
runs = int(sys.argv[2]) if len(sys.argv) > 2 else 10
shown = int(sys.argv[3]) if len(sys.argv) > 3 else 1
s = Settings(_env_file=None)
chat = OpenRouterChat(
    api_key=env["OPEN_ROUTER_API_KEY"],
    model=s.chat_model,
    provider=s.chat_provider,
    max_tokens=s.chat_max_tokens,
)
CAST = [
    "Mira Vell, player character, smuggler",
    "Tobin Ashgrove, player character, cleric",
    "Brannoc Vey, chandler of Saltmarket",
    "Harbourmaster Yae",
]
FACTIONS = ["Harbour Guild", "The Undertow"]
PLACES = ["Saltmarket, settlement", "The Tidewrack, wilderness, in Saltmarket"]
POLISH = re.compile(r"[ąćęłńóśźż]", re.IGNORECASE)
ASK_EN = (
    "Make me an adventure for one evening about the tide in Saltmarket that stopped"
    " going out. Use Brannoc Vey."
)
ASK_PL = (
    "Zrób mi przygodę na jeden wieczór o tym, że w Saltmarket morze przestało"
    " odpływać. Użyj Brannoca Veya."
)
ANSWER_PL = "O zatopionym dzwonie, na jeden wieczór, z Harbourmaster Yae"
QUESTIONS_EN = "What kind of adventure, how long, and who should be in it?"
QUESTIONS_PL = "O czym ma być, na ile czasu, i kogo z kampanii użyć?"
# Read by hand: the read-aloud text must not give the background away.
WRITTEN = "\n".join(
    [
        "Page: Adventures",
        *adventure_lines(
            Adventure(
                7,
                "ashfall",
                "Low Tide",
                premise="The tide in Saltmarket stopped going out.",
                background="Harbourmaster Yae sold the tide to buy her brother back.",
                scenes=(
                    Scene("The docks", 1, "Hook", "The ferry burns at its rope."),
                    Scene("Yae's office", 2, "Reveal", "The party questions Yae."),
                    Scene("The bell", 3, "Climax", "The buyer comes to collect."),
                ),
            ),
            Names(),
            2,
        ),
    ]
)
# name, the messages (the GM's first, then in turn), what is wanted
CASES = [
    ("vague en", ["Make me an adventure"], "questions"),
    ("vague pl", ["Zrób mi przygodę"], "questions pl"),
    ("help en", ["Help me create an adventure"], "questions"),
    ("help pl", ["Pomóż mi stworzyć przygodę"], "questions pl"),
    ("one word en", ["Make me a pirate adventure"], "questions"),
    ("one word pl", ["Zrób mi piracką przygodę"], "questions pl"),
    (
        "no guard en",
        [
            "I'd love your help with something to run on Friday, a whole new"
            " adventure for my table"
        ],
        "questions",
    ),
    ("surprise en", ["Make me an adventure", QUESTIONS_EN, "Surprise me"], "draft"),
    (
        "answered en",
        ["Help me create an adventure", QUESTIONS_EN, "A short mystery"],
        "draft",
    ),
    ("detailed en", [ASK_EN], "draft"),
    ("detailed pl", [ASK_PL], "draft pl"),
    ("answered pl", ["Zrób mi przygodę", QUESTIONS_PL, ANSWER_PL], "draft pl"),
    (
        "npc pl",
        [
            "Draft the NPC “Kapitan Oskar Brzeg” (przewoźnik, który widział dzwon)"
            " for my adventure “Dzwon pod falą”. Write it in the language of that"
            " title."
        ],
        "npc pl",
    ),
    ("write out", ["Write out scene 2"], "scene"),
]


def wrong(draft: dict, polish: bool) -> list[str]:
    """What the draft lacks against the acceptance criteria of #314."""
    hooks, scenes = draft.get("hooks") or [], draft.get("scenes") or []
    named = [one.get("name", "") for one in draft.get("characters") or []]
    known = [line.split(",")[0] for line in CAST]
    checks = {
        "fewer than 3 hooks": len(hooks) < 3,
        "hooks of one or two kinds": len({hook.get("kind") for hook in hooks}) < 3,
        "not 3 to 8 scenes": not 3 <= len(scenes) <= 8,
        "a scene without a summary": not all(scene.get("summary") for scene in scenes),
        "no ending": not draft.get("endings"),
        "no hook for a player character": not any(
            re.search("Mir[aęyąoz]|Tobin", hook.get("text", "")) for hook in hooks
        ),
        # "Brannoc" or "Yae" alone would make a second record of someone who is there.
        "a variant of an existing name": any(
            name not in known
            and set(name.split()) & {"Mira", "Tobin", "Brannoc", "Yae"}
            for name in named
        ),
        "wrong language": bool(POLISH.search(draft.get("background", ""))) != polish,
    }
    return [what for what, found in checks.items() if found]


def run(job):
    (name, turns, wanted), n = job
    calls, text, usage = [], "", None
    history = [
        Message(at, 1, Role.ASSISTANT if at % 2 else Role.USER, said, NOW, MODE)
        for at, said in enumerate(turns)
    ]
    try:
        for x in chat.stream(
            mode=MODE,
            history=history,
            hits=hits("grapple", "bargain", "maren"),
            tools=UI_TOOLS - {OPEN_ADVENTURE_DRAFT}
            if asks_first(turns[-1], turns[-2] if len(turns) > 1 else None)
            else UI_TOOLS,
            cast=CAST,
            factions=FACTIONS,
            places=PLACES,
            page=WRITTEN if wanted == "scene" else "Page: Adventures",
            today=date.today(),
        ):
            if isinstance(x, ToolCall):
                calls.append(x)
            elif isinstance(x, Usage):
                usage = x
            else:
                text += x
    except Exception as error:
        return False, f"FAIL {name} #{n} {type(error).__name__}: {error}", None
    tools = [call.name for call in calls]
    draft, bad = None, []
    try:
        args = json.loads(calls[0].arguments) if calls else {}
    except ValueError:
        args, bad = {}, ["the call is not JSON"]
    if wanted.startswith("questions"):
        if calls:
            bad.append(f"called {tools}")
        if not 3 <= text.count("?") <= 6:
            bad.append("not three to five questions")
        if "Idea:" in text:
            bad.append("an idea among the questions")
        if bool(POLISH.search(text)) != wanted.endswith("pl"):
            bad.append("wrong language")
        if not any(
            name in text
            for name in ("Mira", "Brannoc", "Yae", "Undertow", "Saltmarket", "Guild")
        ):
            bad.append("names nothing from the campaign")
    elif wanted == "npc pl":
        if tools != ["open_character_draft"] or not POLISH.search(args.get("bio", "")):
            bad.append("no Polish NPC draft")
    elif wanted == "scene":
        changes = args.get("changeScenes") or [{}]
        if tools != ["edit_adventure_draft"] or not changes[0].get("readAloud"):
            bad.append("no read-aloud text")
        else:
            text = changes[0]["readAloud"]
            if text.startswith("Idea:"):
                bad.append("read-aloud text that opens with Idea:")
    elif tools != ["open_adventure_draft"]:
        bad.append(f"called {tools}")
    elif not bad:
        draft = args
        bad = wrong(args, polish=wanted.endswith("pl"))
    tokens = usage and usage.completion_tokens
    mark = "FAIL" if bad else "ok  "
    said = (
        f" {text[:600]!r}"
        if wanted.startswith("questions") or wanted == "scene" or bad
        else ""
    )
    return not bad, f"{mark} {name} #{n} {tokens} tokens {bad}{said}", draft


NOW = datetime.now(UTC)
MODE = Mode.RESEARCH
jobs = [(case, n) for case in CASES for n in range(runs)]
with ThreadPoolExecutor(6) as pool:
    out = list(pool.map(run, jobs))
print("\n".join(line for _, line, _ in out))
print(sum(ok for ok, _, _ in out), "of", len(out))
for (case, n), (_, _, draft) in zip(jobs, out, strict=True):
    if draft and n < shown:
        print(f"\n== {case[0]} #{n}")
        print(json.dumps(draft, ensure_ascii=False, indent=1))
