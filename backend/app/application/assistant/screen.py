"""What the GM has on screen, for the prompt (ADR-0046). The browser says which page and
which record id; the record itself is read here, from the campaign being asked about, so
no text of the browser's reaches the model."""

import json
from collections.abc import Iterable
from dataclasses import dataclass

from app.application.assistant.adventure_screen import (
    adventure_form,
    adventure_lines,
)
from app.application.assistant.review_screen import review_screen
from app.application.documents import GetNote
from app.application.relationships import ConnectionLines, GetGraph, LinkKind
from app.domain.adventures import Names
from app.domain.cast import Relationship
from app.domain.documents import Shelf
from app.domain.quests import Quest, QuestStatus
from app.domain.relationships import End, EndType
from app.domain.shared import NotFound
from app.ports.repositories import (
    AdventureRepo,
    CharacterRepo,
    DocumentRepo,
    FactionRepo,
    MapRepo,
    QuestRepo,
    RegionRepo,
    SessionRepo,
)

SCREEN_VIEW = "screen_view"
_ADVENTURES = "adventures"
_PAGES = {
    "npcs": "NPCs",
    "players": "Party (the player characters)",
    "factions": "Factions",
    "quests": "Quest Log",
    "regions": "Regions",
    "maps": "Maps",
    "mindmap": "Mind map",
    "sessions": "Sessions",
    "documents": "Document Library",
    _ADVENTURES: "Adventures",
    "crucible": "Crucible (fight forecasts)",
}
# What each page's list can be narrowed to; any other filter is dropped.
_FILTERS = {
    "npcs": {r.value for r in Relationship},
    "quests": {s.value for s in QuestStatus},
    "documents": {"campaign", "notes", "library"},
}
# The mind map can show several kinds of record, and one quest status, at once.
_MAP_FILTERS = {t.value for t in EndType} | {s.value for s in QuestStatus}
_LINK_WORDS = {
    LinkKind.GIVER: "gave",
    LinkKind.PLACE: "where",
    LinkKind.SUBQUEST: "subquest of",
    LinkKind.INSIDE: "inside",
}
# Which kind of record a page's id names, for its connections.
_ENDS = {
    "npcs": EndType.CHARACTER,
    "players": EndType.CHARACTER,
    "factions": EndType.FACTION,
    "quests": EndType.QUEST,
    "regions": EndType.REGION,
}
# Longest text one field, and one session log, may add to the prompt.
_FIELD = 2000
_LOG = 8000
_LIST = 60


@dataclass(frozen=True)
class ScreenView:
    page: str
    record_id: int | None = None
    # The marker selected on the open map.
    marker_id: int | None = None
    # A new record is being written in place of a saved one.
    creating: bool = False
    # The open record has writing that is not saved.
    unsaved: bool = False
    filter: str | None = None
    # On the Adventures page: the record is a file being checked (ADR-0053), not a
    # written adventure, and what the check found.
    checking: bool = False
    findings: tuple[str, ...] = ()
    # The open scene of a written adventure, and its form while it has unsaved
    # changes (ADR-0054).
    scene_id: int | None = None
    form: tuple[str, ...] = ()
    # What the record focused on the mind map is; other pages imply it.
    record_type: EndType | None = None


def screen_view(context: list[tuple[str, str]]) -> ScreenView | None:
    """The client's `screen_view` entry against its fixed schema, or None. `context` is
    (description, value) pairs; unknown keys and ill-typed values are dropped."""
    raw = next((value for name, value in context if name == SCREEN_VIEW), None)
    try:
        view = json.loads(raw) if raw else None
    except ValueError:
        return None
    if not isinstance(view, dict):
        return None
    page = view.get("page")
    if not isinstance(page, str) or page not in _PAGES:
        return None
    chosen = view.get("filter")
    known = isinstance(chosen, str) and (
        _MAP_FILTERS.issuperset(chosen.split(","))
        if page == "mindmap"
        else chosen in _FILTERS.get(page, ())
    )
    kind = view.get("recordType")
    ends = {t.value: t for t in EndType}
    return ScreenView(
        page,
        _id(view.get("recordId")),
        _id(view.get("markerId")),
        view.get("creating") is True,
        view.get("unsaved") is True,
        chosen if known else None,
        page == _ADVENTURES and view.get("checking") is True,
        review_screen(context) if page == _ADVENTURES else (),
        _id(view.get("sceneId")),
        adventure_form(context) if page == _ADVENTURES else (),
        ends.get(kind) if isinstance(kind, str) else None,
    )


def _id(value: object) -> int | None:
    # Past a 64-bit id the database would raise, not miss.
    ok = isinstance(value, int) and not isinstance(value, bool) and 0 < value < 2**31
    return value if ok else None


def _cut(value: object, limit: int = _FIELD) -> str:
    text = str(value).strip()
    return text if len(text) <= limit else f"{text[:limit]} (cut here, it goes on)"


def _fields(*pairs: tuple[str, object]) -> list[str]:
    return [f"{label}: {_cut(value)}" for label, value in pairs if value]


def _names(label: str, names: Iterable[str], between: str = ", ") -> list[str]:
    every = list(names)
    if not every:
        return [f"{label}: none yet"]
    more = f", and {len(every) - _LIST} more" if len(every) > _LIST else ""
    return [f"{label}: {between.join(every[:_LIST])}{more}"]


class ScreenReader:
    """Reads what a `ScreenView` points at. GM notes and secrets are never read out
    (DEC-004)."""

    def __init__(
        self,
        characters: CharacterRepo,
        factions: FactionRepo,
        quests: QuestRepo,
        regions: RegionRepo,
        maps: MapRepo,
        sessions: SessionRepo,
        documents: DocumentRepo,
        connections: ConnectionLines | None = None,
        graph: GetGraph | None = None,
        adventures: AdventureRepo | None = None,
        notes: GetNote | None = None,
    ) -> None:
        self._characters = characters
        self._factions = factions
        self._quests = quests
        self._regions = regions
        self._maps = maps
        self._sessions = sessions
        self._documents = documents
        self._connections = connections
        self._graph = graph
        self._adventures = adventures
        self._notes = notes

    def read(self, view: ScreenView, campaign_id: str, owner_id: str | None) -> str:
        lines = [f"Page: {_PAGES[view.page]}"]
        if view.checking:
            lines[0] += " (the check of an uploaded adventure)"
            return "\n".join([*lines, *self._checked(view, campaign_id, owner_id)])
        if view.form:
            lines.append(
                "An adventure is open for editing there. This is the form as it "
                "stands, with changes that are not saved. GM notes are left out:"
            )
            return "\n".join([*lines, *view.form])
        if view.creating:
            lines.append(
                "A new record is being written there. It is not saved, so you cannot "
                "see what it says"
            )
            return "\n".join(lines)
        if view.page == "mindmap":
            return "\n".join([*lines, *self._mind_map(view, campaign_id)])
        record = self._record(view, campaign_id) if view.record_id else None
        if record is None:
            return "\n".join([*lines, *self._list(view, campaign_id, owner_id)])
        lines.append("Open on it:")
        lines += record
        lines += self._connected(view, campaign_id)
        if view.unsaved:
            lines.append(
                "It has changes that are not saved. You see the saved version only"
            )
        return "\n".join(lines)

    def _checked(
        self, view: ScreenView, campaign_id: str, owner_id: str | None
    ) -> list[str]:
        """The file open there, by the server's own name for it, and the findings."""
        shelves = [Shelf.campaign(campaign_id)]
        if owner_id:
            shelves.append(Shelf.gm(owner_id))
        for shelf in shelves:
            document = view.record_id and self._documents.get(shelf, view.record_id)
            if document:
                found = view.findings or ("It has not been checked yet",)
                return [*_fields(("File", document.filename)), *found]
        return ["No file is open there"]

    def _connected(self, view: ScreenView, campaign_id: str) -> list[str]:
        """The connections shown on the open record's page (ADR-0048)."""
        end = _ENDS.get(view.page)
        if end is None or self._connections is None:
            return []
        others = self._connections.of(campaign_id, End(end, view.record_id or 0))
        return _names("Connections", others)

    def _mind_map(self, view: ScreenView, campaign_id: str) -> list[str]:
        """The record in focus with all it is linked to, or the whole map as the
        filters leave it (ADR-0050)."""
        if self._graph is None:
            return []
        graph = self._graph.execute(campaign_id=campaign_id)
        shown = set((view.filter or "").split(","))
        kinds = shown & {t.value for t in EndType}
        statuses = shown & {s.value for s in QuestStatus}
        names = {
            node.end: node.name
            for node in graph.nodes
            if (not kinds or node.end.type.value in kinds)
            and (not statuses or node.status is None or node.status.value in statuses)
        }
        said = []
        pairs = [(e.source, e.target, e.kind.value, e.label) for e in graph.edges]
        pairs += [(k.source, k.target, _LINK_WORDS[k.kind], None) for k in graph.links]
        focus = (
            End(view.record_type, view.record_id)
            if view.record_type and view.record_id
            else None
        )
        for source, target, how, label in pairs:
            if source not in names or target not in names:
                continue
            if focus is not None and focus not in (source, target):
                continue
            # "gave" is said of the giver, the others of the record holding the field.
            first, second = (target, source) if how == "gave" else (source, target)
            words = f"{how}, {label}" if label else how
            said.append(f"{names[first]} - {words} - {names[second]}")
        read = {
            EndType.CHARACTER: self._character,
            EndType.FACTION: self._faction,
            EndType.QUEST: self._quest,
            EndType.REGION: self._region,
        }
        record = read[focus.type](campaign_id, focus.id) if focus else None
        lines = ["In focus on it:", *record] if record else []
        if kinds or statuses:
            lines.append(f"Showing only: {', '.join(sorted(kinds | statuses))}")
        return [*lines, *_names("Connections shown", said, "; ")]

    def _record(self, view: ScreenView, campaign_id: str) -> list[str] | None:
        read = {
            "npcs": self._character,
            "players": self._character,
            "factions": self._faction,
            "quests": self._quest,
            "regions": self._region,
            "sessions": self._session,
            "documents": self._note,
        }.get(view.page)
        if view.page == _ADVENTURES:
            return self._adventure(campaign_id, view.record_id or 0, view.scene_id)
        if view.page == "maps":
            return self._map(campaign_id, view.record_id or 0, view.marker_id)
        return read(campaign_id, view.record_id or 0) if read else None

    def _character(self, campaign_id: str, ident: int) -> list[str] | None:
        c = self._characters.get(campaign_id, ident)
        if c is None:
            return None
        p = c.player_profile
        return _fields(
            ("Player character" if c.is_player else "NPC", c.name),
            ("Role", c.role),
            ("Level", c.level),
            ("Relationship to the party", Relationship(c.relationship).value),
            ("Location", c.location),
            ("Disposition", c.disposition),
            ("Species", c.species),
            ("Appearance", c.appearance),
            ("Voice", c.voice),
            ("Last seen", c.last_seen),
            ("Tags", ", ".join(c.tags)),
            ("Quote", c.quote),
            ("Bio", c.bio),
            ("Player", p and p.player_name),
            ("Class", p and p.character_class),
            ("Race", p and p.race),
            ("Background", p and p.background),
            ("XP", p and p.xp),
            ("Pronouns", p and p.pronouns),
            ("Bonds", p and p.bonds),
            ("Stats", c.stats and json.dumps(c.stats, ensure_ascii=False)),
        )

    def _faction(self, campaign_id: str, ident: int) -> list[str] | None:
        f = self._factions.get(campaign_id, ident)
        return f and _fields(
            ("Faction", f.name),
            ("Type", f.type),
            ("Relationship to the party", Relationship(f.relationship).value),
            ("Influence", f.influence),
            ("Reach", f.reach),
            ("Motto", f.motto),
            ("Goal", f.goal),
        )

    def _quest(self, campaign_id: str, ident: int) -> list[str] | None:
        q = self._quests.get(campaign_id, ident)
        if q is None:
            return None
        parent = q.parent_quest_id and self._quests.get(campaign_id, q.parent_quest_id)
        giver = q.giver_character_id and self._characters.get(
            campaign_id, q.giver_character_id
        )
        return _fields(
            ("Quest", q.title),
            ("Status", QuestStatus(q.status).value),
            ("Steps done", q.steps_total and f"{q.steps_done} of {q.steps_total}"),
            ("Subquest of", parent and parent.title),
            ("Given by", giver and giver.name),
            ("Where", self._place(campaign_id, q.region_id)),
            ("Part of the adventure", self._adventure_title(campaign_id, q)),
            ("Summary", q.summary),
            ("What the party knows", q.description),
            ("Reward", q.reward),
        )

    def _adventure_title(self, campaign_id: str, quest: Quest) -> str | None:
        if self._adventures is None or quest.adventure_id is None:
            return None
        adventure = self._adventures.get(campaign_id, quest.adventure_id)
        return adventure.title if adventure else None

    def _place(self, campaign_id: str, ident: int | None) -> str | None:
        region = ident and self._regions.get(campaign_id, ident)
        return region.name if region else None

    def _region(self, campaign_id: str, ident: int) -> list[str] | None:
        r = self._regions.get(campaign_id, ident)
        if r is None:
            return None
        inside = [
            other.name
            for other in self._regions.list(campaign_id)
            if other.parent_region_id == r.id
        ]
        return _fields(
            ("Place", r.name),
            ("Kind", r.kind.value),
            ("Notable", r.is_notable and "yes"),
            ("Inside", self._place(campaign_id, r.parent_region_id)),
            ("Summary", r.summary),
            ("What the party sees", r.description),
            ("Read aloud", r.read_aloud),
            ("Places in it", ", ".join(inside[:_LIST])),
            ("Tags", ", ".join(r.tags)),
        )

    def _map(
        self, campaign_id: str, ident: int, marker_id: int | None
    ) -> list[str] | None:
        maps = {m.id: m for m in self._maps.list_maps(campaign_id)}
        if ident not in maps:
            return None
        markers = self._maps.list_markers(campaign_id, ident)
        lines = _fields(("Map", maps[ident].name))
        lines += _names("Markers", (m.title for m in markers))
        chosen = next((m for m in markers if m.id == marker_id), None)
        if chosen:
            lines += _fields(
                ("Selected marker", chosen.title),
                ("Its text", chosen.description),
                ("Its tags", ", ".join(chosen.tags)),
            )
        return lines

    def _session(self, campaign_id: str, ident: int) -> list[str] | None:
        s = self._sessions.get(campaign_id, ident)
        return s and [
            *_fields(
                ("Session", s.title),
                ("Played on", s.played_on.isoformat()),
                ("Length", s.duration),
                ("Tags", ", ".join(s.tags)),
                ("Summary", s.summary),
            ),
            f"Log: {_cut(s.log, _LOG)}" if s.log else "Log: empty",
        ]

    def _note(self, campaign_id: str, ident: int) -> list[str] | None:
        if self._notes is None:
            return None
        try:
            note = self._notes.execute(campaign_id=campaign_id, document_id=ident)
        except NotFound:
            return None
        return [
            *_fields(("Saved note", note.document.title)),
            f"Its text: {_cut(note.text, _LOG)}",
        ]

    def _adventure(
        self, campaign_id: str, ident: int, scene_id: int | None
    ) -> list[str] | None:
        a = self._adventures and self._adventures.get(campaign_id, ident)
        if not a:
            return None

        def names(ids: Iterable[int | None], get) -> dict[int, str]:
            found = {i: get(campaign_id, i) for i in ids if i}
            return {i: record.name for i, record in found.items() if record}

        who = Names(
            names((c.id for c in a.characters), self._characters.get),
            names((f.id for f in a.factions), self._factions.get),
            names([a.region_id], self._regions.get),
        )
        lines = adventure_lines(a, who, scene_id)
        quests = [
            q.title for q in self._quests.list(campaign_id) if q.adventure_id == a.id
        ]
        return [*lines, *(_names("Its quests", quests) if quests else [])]

    def _list(
        self, view: ScreenView, campaign_id: str, owner_id: str | None
    ) -> list[str]:
        """The names on a page with no record open."""
        page = view.page
        if page in ("npcs", "players"):
            cast = self._characters.page(
                campaign_id,
                is_player=page == "players",
                relationship=Relationship(view.filter) if view.filter else None,
                name_contains=None,
                after=None,
                limit=200,
            )
            shown = f" ({view.filter} only)" if view.filter else ""
            return _names(f"Listed{shown}", (c.name for c in cast))
        if page == "factions":
            return _names("Listed", (f.name for f in self._factions.list(campaign_id)))
        if page == "quests":
            status = QuestStatus(view.filter) if view.filter else None
            quests = self._quests.list(campaign_id, status)
            shown = f" ({view.filter} only)" if view.filter else ""
            return _names(f"Listed{shown}", (q.title for q in quests))
        if page == "regions":
            return _names("Listed", (r.name for r in self._regions.list(campaign_id)))
        if page == _ADVENTURES and self._adventures is not None:
            written = self._adventures.list(campaign_id)
            return _names("Written", (f"{a.title} ({a.status.value})" for a in written))
        if page == "maps":
            return _names("Listed", (m.name for m in self._maps.list_maps(campaign_id)))
        if page == "sessions":
            headings = self._sessions.headings(campaign_id, _LIST)
            return _names("Listed", (f"{title} ({day})" for _, day, title in headings))
        if page == "documents":
            library = view.filter == "library" and owner_id
            shelf = Shelf.gm(owner_id) if library else Shelf.campaign(campaign_id)
            kept = self._documents.list_shelf(shelf)
            if view.filter == "notes":
                titles = (d.title for d in kept if d.title)
                return ["Tab: Notes", *_names("Saved notes", titles)]
            tab = "My library" if library else "This campaign"
            files = (d.filename for d in kept if d.title is None)
            return [f"Tab: {tab}", *_names("Files", files)]
        return []
