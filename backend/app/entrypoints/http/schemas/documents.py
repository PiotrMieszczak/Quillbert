from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.domain.documents import DocumentKind, DocumentStatus

CAMEL = ConfigDict(populate_by_name=True, ser_json_by_alias=True)


class DocumentOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True, ser_json_by_alias=True)

    id: int
    filename: str
    kind: DocumentKind
    page_count: int | None = Field(alias="pageCount")
    meta: str | None
    status: DocumentStatus
    progress: int
    error: str | None
    # Library only (ADR-0027): the systems it applies to; empty means all.
    systems: list[str] = []
    # Set for a note the GM keeps (ADR-0061); null for a file.
    title: str | None = None


class NoteBody(BaseModel):
    title: str
    text: str


class NoteOut(DocumentOut):
    text: str
    saved_at: datetime = Field(alias="savedAt")


class ReviewBody(BaseModel):
    """The pages to read, both ends included; none reads the whole file."""

    model_config = CAMEL

    page_from: int | None = Field(None, alias="pageFrom", ge=1, le=100_000)
    page_to: int | None = Field(None, alias="pageTo", ge=1, le=100_000)


class PlaceOut(BaseModel):
    """Where in the file. No page for a file without pages."""

    model_config = CAMEL

    page_from: int | None = Field(alias="pageFrom")
    page_to: int | None = Field(alias="pageTo")
    heading: str | None


class QuoteOut(PlaceOut):
    """The file's own words."""

    text: str


class ReviewSceneOut(BaseModel):
    title: str
    # Where it opens, and the file's text from there to the next scene.
    at: QuoteOut
    # Its place in the text read, for `RewriteBody`.
    start: int


class HookOut(BaseModel):
    title: str
    kind: str
    draw: str
    missing: str | None
    quote: QuoteOut


class HoleOut(BaseModel):
    kind: str
    problem: str
    quotes: list[QuoteOut]
    idea: str | None
    # Position in `scenes`, from 0.
    scene: int | None


class EndingOut(BaseModel):
    title: str
    quote: QuoteOut


class ReviewOut(BaseModel):
    """Findings with quotes the server found in the file (ADR-0053). `idea` and `ideas`
    are the model's own, never facts."""

    model_config = CAMEL

    document_id: int = Field(alias="documentId")
    filename: str
    # What the file's reading left out, such as "2 unreadable".
    meta: str | None
    scenes: list[ReviewSceneOut]
    hooks: list[HookOut]
    # Worst first.
    holes: list[HoleOut]
    endings: list[EndingOut]
    ideas: list[str]


class SceneMarkIO(BaseModel):
    """A scene of the check, as it was sent."""

    title: str = Field(min_length=1, max_length=120)
    start: int = Field(ge=0)


class FixIO(BaseModel):
    """A plot hole of the check, and its fix."""

    problem: str = Field(min_length=1, max_length=600)
    idea: str = Field(min_length=1, max_length=600)


class RewriteBody(ReviewBody):
    """The pages the check read, its scenes, and the fixes the game master picked. The
    scenes are not needed for an adventure written here."""

    scenes: list[SceneMarkIO] = Field([], max_length=40)
    fixes: list[FixIO] = Field([], max_length=40)


class PartOut(BaseModel):
    text: str
    # None when the file does not say it in so many words.
    at: PlaceOut | None


class RewrittenSceneOut(BaseModel):
    model_config = CAMEL

    title: str
    at: PlaceOut
    purpose: str
    summary: str
    read_aloud: str = Field(alias="readAloud")
    # The file's own words for the scene, and whether their end is left out.
    words: str
    is_cut: bool = Field(alias="isCut")


class NamedOut(BaseModel):
    name: str
    role: str


class OutlineOut(BaseModel):
    model_config = CAMEL

    title: PartOut
    premise: PartOut | None
    background: PartOut | None
    timeline: PartOut | None
    levels: PartOut | None
    place: PartOut | None
    opening: str
    is_opening_cut: bool = Field(alias="isOpeningCut")
    scenes: list[RewrittenSceneOut]
    characters: list[NamedOut]
    factions: list[NamedOut]


class ChangeOut(BaseModel):
    # Positions in the fixes sent, from 0.
    fixes: list[int]
    part: str
    # Position of the scene it changes, or of the one a new scene follows.
    scene: int | None
    title: str | None
    text: str


class RewriteOut(BaseModel):
    """The adventure in parts (ADR-0057). `outline` holds what the file says and is
    null for an adventure written here; every change is an idea."""

    outline: OutlineOut | None
    changes: list[ChangeOut]
