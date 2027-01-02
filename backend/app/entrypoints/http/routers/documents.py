import json
import logging
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as StillRunning

from fastapi import APIRouter, Depends, File, Form, Request, Response, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.application.adventures import RewriteAdventure
from app.application.connections import RateLimit
from app.application.documents import (
    DeleteDocument,
    GetDocument,
    ListDocuments,
    Reading,
    ReviewDocument,
    UploadDocument,
)
from app.application.dto import DocumentView
from app.domain.documents import (
    Fix,
    Outline,
    Part,
    Passage,
    Quote,
    Review,
    Rewrite,
    SceneMark,
    Shelf,
)
from app.domain.shared import ValidationFailed
from app.entrypoints.http.auth import require_campaign, require_identity
from app.entrypoints.http.schemas.documents import (
    ChangeOut,
    DocumentOut,
    EndingOut,
    HoleOut,
    HookOut,
    NamedOut,
    OutlineOut,
    PartOut,
    PlaceOut,
    QuoteOut,
    ReviewBody,
    ReviewOut,
    ReviewSceneOut,
    RewriteBody,
    RewriteOut,
    RewrittenSceneOut,
)
from app.ports.auth import Identity
from app.ports.llm import LLMError

logger = logging.getLogger(__name__)

# Two shelves, one set of handlers (ADR-0027): a campaign's documents and the caller's
# own library.
router = APIRouter(
    prefix="/api/v1/campaigns/{campaign_id}", dependencies=[Depends(require_campaign)]
)
library_router = APIRouter(prefix="/api/v1/library")


def document_out(view: DocumentView) -> DocumentOut:
    return DocumentOut(
        id=view.id,
        filename=view.filename,
        kind=view.kind,
        pageCount=view.page_count,
        meta=view.meta,
        status=view.status,
        progress=view.progress,
        error=view.error,
        systems=list(view.systems),
        title=view.title,
    )


def _systems(request: Request, raw: str) -> tuple[str, ...]:
    """Comma-separated system ids from the form; each must be a known system."""
    wanted = tuple(part.strip() for part in raw.split(",") if part.strip())
    known = {system.id for system in request.app.state.list_systems.execute()}
    unknown = [system for system in wanted if system not in known]
    if unknown:
        raise ValidationFailed(f"unknown system: {', '.join(unknown)}")
    return wanted


def _upload(
    request: Request,
    response: Response,
    shelf: Shelf,
    file: UploadFile,
    systems: tuple[str, ...] = (),
) -> DocumentOut:
    upload: UploadDocument = request.app.state.upload_document
    result = upload.execute(
        shelf=shelf,
        filename=file.filename or "",
        content=file.file,
        systems=systems,
    )
    if not result.created:
        # The same bytes were already on this shelf: that document, nothing new.
        response.status_code = 200
    return document_out(result.document)


def _list(request: Request, shelf: Shelf) -> list[DocumentOut]:
    documents: ListDocuments = request.app.state.list_documents
    return [document_out(view) for view in documents.execute(shelf=shelf)]


def _get(request: Request, shelf: Shelf, document_id: int) -> DocumentOut:
    document: GetDocument = request.app.state.get_document
    return document_out(document.execute(shelf=shelf, document_id=document_id))


def _delete(request: Request, shelf: Shelf, document_id: int) -> Response:
    delete: DeleteDocument = request.app.state.delete_document
    delete.execute(shelf=shelf, document_id=document_id)
    return Response(status_code=204)


# --- a campaign's documents -----------------------------------------------------


@router.post("/documents", status_code=202, response_model=DocumentOut)
def upload_document(
    campaign_id: str,
    request: Request,
    response: Response,
    file: UploadFile = File(),  # noqa: B008 — FastAPI's parameter declaration
) -> DocumentOut:
    return _upload(request, response, Shelf.campaign(campaign_id), file)


@router.get("/documents", response_model=list[DocumentOut])
def list_documents(campaign_id: str, request: Request) -> list[DocumentOut]:
    return _list(request, Shelf.campaign(campaign_id))


@router.get("/documents/{document_id}", response_model=DocumentOut)
def get_document(campaign_id: str, document_id: int, request: Request) -> DocumentOut:
    return _get(request, Shelf.campaign(campaign_id), document_id)


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(campaign_id: str, document_id: int, request: Request) -> Response:
    return _delete(request, Shelf.campaign(campaign_id), document_id)


# --- a review of one file, from either shelf ----------------------------------------

# Cloudflare drops a request that is silent for 100 seconds, and a long review takes
# longer. Spaces may stand before a JSON value, so they keep it open.
_BEAT_S = 10


def _place(passage: Passage) -> PlaceOut:
    return PlaceOut(
        page_from=passage.page_from, page_to=passage.page_to, heading=passage.heading
    )


def _review_out(reading: Reading, review: Review) -> ReviewOut:
    places: dict[int, Passage] = {p.number: p for p in reading.passages}

    def at(text: str, passage: int) -> QuoteOut:
        return QuoteOut(text=text, **_place(places[passage]).model_dump())

    def quoted(quote: Quote) -> QuoteOut:
        return at(quote.text, quote.passage)

    return ReviewOut(
        document_id=reading.document.id,
        filename=reading.document.filename,
        meta=reading.document.meta,
        scenes=[
            ReviewSceneOut(title=s.title, at=at(s.text, s.passage), start=s.start)
            for s in review.scenes
        ],
        hooks=[
            HookOut(
                title=h.title,
                kind=h.kind,
                draw=h.draw,
                missing=h.missing,
                quote=quoted(h.quote),
            )
            for h in review.hooks
        ],
        holes=[
            HoleOut(
                kind=h.kind,
                problem=h.problem,
                quotes=[quoted(q) for q in h.quotes],
                idea=h.idea,
                scene=h.scene,
            )
            for h in review.holes
        ],
        endings=[
            EndingOut(title=e.title, quote=quoted(e.quote)) for e in review.endings
        ],
        ideas=list(review.ideas),
    )


def _kept_open(answer: Callable[[], str], beat_s: float) -> Iterator[str]:
    pool = ThreadPoolExecutor(max_workers=1)
    try:
        running = pool.submit(answer)
        while True:
            try:
                yield running.result(timeout=beat_s)
                return
            except StillRunning:
                yield " "
    finally:
        pool.shutdown(wait=False)


@router.post("/documents/{document_id}/review", response_model=ReviewOut)
def review_document(
    campaign_id: str,
    document_id: int,
    body: ReviewBody,
    request: Request,
    identity: Identity = Depends(require_identity),  # noqa: B008
) -> StreamingResponse:
    """Plot hooks and plot holes of one whole file; nothing is stored (ADR-0053). The
    file may be in the campaign or in the caller's library. A failure of the model comes
    as `{"error": ...}` with status 200, as the answer has begun by then."""
    review: ReviewDocument = request.app.state.review_document
    # Refusals surface here, as HTTP errors, before anything is sent or counted.
    reading = review.read(
        campaign_id=campaign_id,
        owner_id=identity.user_id,
        document_id=document_id,
        page_from=body.page_from,
        page_to=body.page_to,
    )
    limit: RateLimit = request.app.state.review_limit
    limit.hit(identity.user_id)

    return _answered(
        lambda: _review_out(reading, review.review(reading)),
        "Quillbert couldn't check this file right now. Try again.",
    )


def _answered(make: Callable[[], BaseModel], sorry: str) -> StreamingResponse:
    """The answer once it is ready, over a connection kept open until then. A failure
    comes as `{"error": ...}`, as the response has begun by then."""

    def answer() -> str:
        try:
            return make().model_dump_json(by_alias=True)
        except LLMError as exc:
            logger.warning("reading a whole file failed: %s", exc)
        except Exception:
            logger.exception("reading a whole file broke")
        return json.dumps({"error": sorry})

    return StreamingResponse(_kept_open(answer, _BEAT_S), media_type="application/json")


def _rewrite_out(reading: Reading, rewrite: Rewrite) -> RewriteOut:
    places = {p.number: _place(p) for p in reading.passages}

    def part(said: Part | None) -> PartOut | None:
        if said is None:
            return None
        at = None if said.passage is None else places[said.passage]
        return PartOut(text=said.text, at=at)

    def outline(o: Outline) -> OutlineOut:
        return OutlineOut(
            title=part(o.title),
            premise=part(o.premise),
            background=part(o.background),
            timeline=part(o.timeline),
            levels=part(o.levels),
            place=part(o.place),
            opening=o.opening,
            is_opening_cut=o.is_opening_cut,
            scenes=[
                RewrittenSceneOut(
                    title=s.title,
                    at=places[s.passage],
                    purpose=s.purpose,
                    summary=s.summary,
                    read_aloud=s.read_aloud,
                    words=s.words,
                    is_cut=s.is_cut,
                )
                for s in o.scenes
            ],
            characters=[NamedOut(name=c.name, role=c.role) for c in o.characters],
            factions=[NamedOut(name=f.name, role=f.role) for f in o.factions],
        )

    return RewriteOut(
        outline=outline(rewrite.outline) if rewrite.outline else None,
        changes=[
            ChangeOut(
                fixes=list(c.fixes),
                part=c.part,
                scene=c.scene,
                title=c.title,
                text=c.text,
            )
            for c in rewrite.changes
        ],
    )


@router.post("/documents/{document_id}/adventure", response_model=RewriteOut)
def rewrite_document(
    campaign_id: str,
    document_id: int,
    body: RewriteBody,
    request: Request,
    identity: Identity = Depends(require_identity),  # noqa: B008
) -> StreamingResponse:
    """A checked file as an adventure in parts, with the picked fixes worked in; the
    file stays as it is and nothing is stored (ADR-0057). Answers as the review does,
    and shares its limit."""
    rewriting: RewriteAdventure = request.app.state.rewrite_adventure
    job = rewriting.read(
        campaign_id=campaign_id,
        owner_id=identity.user_id,
        document_id=document_id,
        scenes=[SceneMark(s.title, s.start) for s in body.scenes],
        fixes=[Fix(f.problem, f.idea) for f in body.fixes],
        page_from=body.page_from,
        page_to=body.page_to,
    )
    limit: RateLimit = request.app.state.review_limit
    limit.hit(identity.user_id)
    return _answered(
        lambda: _rewrite_out(job.reading, rewriting.rewrite(job)),
        "Quillbert couldn't make this adventure right now. Try again.",
    )


# --- the caller's library: every campaign of theirs reads it ----------------------


@library_router.post("/documents", status_code=202, response_model=DocumentOut)
def upload_library_document(
    request: Request,
    response: Response,
    file: UploadFile = File(),  # noqa: B008
    systems: str = Form(""),
    identity: Identity = Depends(require_identity),  # noqa: B008
) -> DocumentOut:
    shelf = Shelf.gm(identity.user_id)
    return _upload(request, response, shelf, file, _systems(request, systems))


@library_router.get("/documents", response_model=list[DocumentOut])
def list_library_documents(
    request: Request,
    identity: Identity = Depends(require_identity),  # noqa: B008
) -> list[DocumentOut]:
    return _list(request, Shelf.gm(identity.user_id))


@library_router.delete("/documents/{document_id}", status_code=204)
def delete_library_document(
    document_id: int,
    request: Request,
    identity: Identity = Depends(require_identity),  # noqa: B008
) -> Response:
    return _delete(request, Shelf.gm(identity.user_id), document_id)
