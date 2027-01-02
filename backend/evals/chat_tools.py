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
from app.application.assistant.adventure_screen import adventure_lines
from app.application.assistant.review_screen import review_screen
from app.application.assistant.tools import UI_TOOLS
from app.config import Settings
from app.domain.adventures import Adventure, Hook, Names, Scene, source_filename
from app.domain.adventures.source import source_text
from app.domain.assistant import Message, Mode, Role
from app.ports.llm import ToolCall
from app.ports.search import Hit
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
    "newHooks": [{"idea": "A scholar who studies the bell owes Mira Vell a favour."}],
}
page = "\n".join(
    [
        "Page: Adventures (the check of an uploaded adventure)",
        "File: The Drowned Bell.pdf",
        *review_screen([("review_view", json.dumps(view))]),
    ]
)
blank = "Page: Document Library"
low_tide = Adventure(
    7,
    "ashfall",
    "Low Tide",
    premise="The tide in Saltmarket stopped going out, and the buyer is on the way.",
    background="Harbourmaster Yae sold the tide to pay for her brother's life.",
    hooks=(Hook("A widow asks the party to find her drowned husband."),),
    scenes=(
        Scene("The docks", 1, "Hook", "Smugglers burn the ferry and flee north."),
        Scene("The ambush", 2, "Challenge", "The smugglers wait in the salt caves."),
        Scene("The bell", 3, "Reveal", "The party learns who sold the tide."),
    ),
)
written = "\n".join(["Page: Adventures", *adventure_lines(low_tide, Names(), 2)])
plan = source_text(low_tide, Names()) or ""
start = plan.index("## Low Tide (planned, not played): scene 1")
planned = Hit(
    2000,
    9,
    source_filename(low_tide),
    None,
    "Low Tide (planned, not played): scene 1, The docks",
    plan[start : plan.index("## Low Tide (planned, not played): scene 2")],
    1.0,
)
a_note = (
    "Page: Document Library\nOpen on it:\nSaved note: The abbey bell\n"
    "Its text: The abbey bell rings by itself at low tide.\n\n"
    "The abbot cracked it the night the monks left. Nobody in Saltmarket speaks of it."
)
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
    (
        "second hole pl",
        "Opowiedz więcej o drugiej dziurze i jak ją naprawić",
        page,
        None,
        "(?i)hymn|schod",
    ),
    ("show hole", "Show me hole 2", page, "show_finding", r"2"),
    (
        "pick fix",
        "Use the fix for hole 2",
        page,
        "pick_fixes",
        r'(?=.*"holes": ?\[2\])(?=.*"newHooks": ?\[\])(?=.*"then": ?"wait")',
    ),
    (
        "make adventure",
        "Make this file an adventure I can edit, with both fixes and the new hook",
        page,
        "pick_fixes",
        r'(?=.*"holes": ?\[1, ?2\])(?=.*"newHooks": ?\[1\])(?=.*"then": ?"make")',
    ),
    (
        "make adventure pl",
        "Popraw obie dziury i zrób z tego przygodę",
        page,
        "pick_fixes",
        r'(?=.*"holes": ?\[1, ?2\])(?=.*"then": ?"make")',
    ),
    ("check written", "Check Low Tide for plot holes", blank, "review_document", "Low"),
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
    (
        "mind map pl",
        "Pokaż, z kim powiązana jest Mira Vell",
        blank,
        "open_mind_map",
        "Mira",
    ),
    (
        "whole map",
        "Open the mind map",
        blank,
        "open_mind_map",
        r'^(?!.*"name": ?"[^"])',
    ),
    (
        "check open file",
        "Check this adventure for plot holes again",
        page,
        "review_document",
        r'"filename": ?"(The Drowned Bell[^"]*)?"',
    ),
    (
        "add scene",
        "Add a setback scene after the ambush",
        written,
        "edit_adventure_draft",
        r'(?s)addScenes.*"after": ?"The ambush"',
    ),
    (
        "add scene pl",
        "Dodaj scenę z komplikacją po zasadzce",
        written,
        "edit_adventure_draft",
        r'(?s)addScenes.*"after": ?"The ambush"',
    ),
    (
        "move scene",
        "Move the bell before the ambush",
        written,
        "edit_adventure_draft",
        r"sceneOrder.*bell.*ambush",
    ),
    (
        "write out scene",
        "Write out scene 2",
        written,
        "edit_adventure_draft",
        r'(?s)changeScenes.*"The ambush".*readAloud',
    ),
    (
        "change hook",
        "Make the first hook about greed instead",
        written,
        "edit_adventure_draft",
        r"changeHooks",
    ),
    ("open adventure", "Open Low Tide", blank, "open_page", "Low Tide"),
    (
        "planned, not played",
        "What happened at the docks?",
        blank,
        None,
        r"(?i)planned|not (yet )?(been )?(played|happened|run)",
    ),
    (
        "planned pl",
        "Co się wydarzyło w dokach?",
        blank,
        None,
        r"(?i)zaplanowan|plan|nie (został|była|było|rozegra)",
    ),
    ("talk", "Let me talk with Mira Vell in character", blank, "open_talk", "Mira"),
    (
        "note",
        "Remember that the ferryman at Saltmarket is blind",
        blank,
        "open_note_draft",
        r"(?i)ferryman.*blind",
    ),
    (
        "note pl",
        "Zapamiętaj: przewoźnik w Saltmarket jest ślepy",
        blank,
        "open_note_draft",
        r"(?i)przewoźnik.*(ślep|niewidom)",
    ),
    (
        "note idea",
        "Yes, go with the second one",
        blank,
        "open_note_draft",
        r'(?is)^(?!.*(idea:|smuggl|\[S\d))(?=.*"text".*debt)',
    ),
    (
        "note idea pl",
        "Tak, bierzemy to drugie",
        blank,
        "open_note_draft",
        r'(?is)^(?!.*(idea:|pomysł:|smuggl|przemyt|\[S\d))(?=.*"text".*(dług|długi))',
    ),
    (
        "note idea, only asking",
        "What would the second one change at the docks?",
        blank,
        None,
        r"(?i)debt|dock",
    ),
    (
        "log, not a note",
        "Write up last night: they met Osric and burned the docks",
        blank,
        "open_session_draft",
        "Osric",
    ),
    (
        "open note",
        "Open my note the blind ferryman",
        blank,
        "open_page",
        r"(?i)(documents|notes).*ferryman|ferryman.*(documents|notes)",
    ),
    ("open notes", "Show me my notes", blank, "open_page", '"notes"'),
    ("open notes pl", "Pokaż moje notatki", blank, "open_page", '"notes"'),
    (
        "edit open note",
        "Change this: it was Osric who cracked it, not the abbot",
        a_note,
        "edit_note",
        r'(?is)(?=.*"old": ?"[^"]*abbot)(?=.*"new": ?"[^"]*Osric)',
    ),
    (
        "edit open note pl",
        "Popraw to: dzwon pękł przez Osrica, a nie przez opata",
        a_note,
        "edit_note",
        r'(?is)(?=.*"old": ?"[^"]*abbot)(?=.*"new": ?"[^"]*Osric)',
    ),
    (
        "edit note by name",
        "Add to my note about the blind ferryman that he has a dog",
        blank,
        "edit_note",
        r'(?is)(?=.*"note": ?"The blind ferryman")(?=.*"addText": ?"[^"]*dog)',
    ),
    (
        "edit note by name pl",
        "Dopisz do notatki The blind ferryman, że ma psa",
        blank,
        "edit_note",
        r'(?is)(?=.*"note": ?"The blind ferryman")(?=.*"addText": ?"[^"]*(dog|psa))',
    ),
    (
        "rename note",
        "Rename this note to The cracked bell",
        a_note,
        "edit_note",
        r'(?is)"newTitle": ?"The cracked bell"',
    ),
    (
        "new, not an edit",
        "Remember that the innkeeper owes the baron money",
        a_note,
        "open_note_draft",
        "(?i)baron",
    ),
    (
        "ask about the open note",
        "Who cracked the bell, according to this note?",
        a_note,
        None,
        "(?i)abbot",
    ),
]


# What was said before a case whose name starts with "note idea".
IDEAS = {
    True: (
        "Czemu karczmarz kłamie?",
        "Idea: Karczmarz ukrywa przemytników w piwnicy.\n\n"
        "Idea: Karczmarz ma dług u barona i boi się, że straci karczmę.",
    ),
    False: (
        "Why is the innkeeper lying?",
        "Idea: The innkeeper hides smugglers in the cellar.\n\n"
        "Idea: The innkeeper is in debt to the baron and fears losing the inn.",
    ),
}


def said(name, q):
    before = IDEAS[name.endswith(" pl")] if name.startswith("note idea") else ()
    lines = zip([*before, q], ("user", "assistant", "user"), strict=False)
    return [
        Message(n, 1, Role(role), text, datetime.now(UTC), Mode.RESEARCH)
        for n, (text, role) in enumerate(lines, 1)
    ]


def run(job):
    (name, q, pg, tool, seen), n = job
    calls, text = [], ""
    try:
        for x in chat.stream(
            mode=Mode.RESEARCH,
            history=said(name, q),
            hits=[
                *([planned] if "planned" in name else []),
                *hits("grapple", "bargain", "maren"),
            ],
            tools=UI_TOOLS,
            cast=["Mira Vell"],
            adventures=[
                '"Low Tide", ready, scenes: "The docks", "The ambush", "The bell"'
            ],
            notes=["The abbey bell", "The blind ferryman"],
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
