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


class ReviewBody(BaseModel):
    """The pages to read, both ends included; none reads the whole file."""

    model_config = CAMEL

    page_from: int | None = Field(None, alias="pageFrom", ge=1, le=100_000)
    page_to: int | None = Field(None, alias="pageTo", ge=1, le=100_000)


class QuoteOut(BaseModel):
    """The file's own words. No page for a file without pages."""

    model_config = CAMEL

    text: str
    page_from: int | None = Field(alias="pageFrom")
    page_to: int | None = Field(alias="pageTo")
    heading: str | None


class ReviewSceneOut(BaseModel):
    title: str
    # Where it opens, and the file's text from there to the next scene.
    at: QuoteOut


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
