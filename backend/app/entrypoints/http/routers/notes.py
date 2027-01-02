from fastapi import APIRouter, Depends, Request, Response

from app.application.documents import EditNote, GetNote, SaveNote
from app.application.dto import NoteView
from app.entrypoints.http.auth import require_campaign
from app.entrypoints.http.routers.documents import document_out
from app.entrypoints.http.schemas.documents import NoteBody, NoteOut

# A note is a document too (ADR-0061): it is listed and deleted under /documents.
router = APIRouter(
    prefix="/api/v1/campaigns/{campaign_id}/notes",
    dependencies=[Depends(require_campaign)],
)


def _out(note: NoteView) -> NoteOut:
    return NoteOut(
        **document_out(note.document).model_dump(by_alias=True),
        text=note.text,
        savedAt=note.saved_at,
    )


@router.post("", status_code=202, response_model=NoteOut)
def save_note(
    campaign_id: str, body: NoteBody, request: Request, response: Response
) -> NoteOut:
    save: SaveNote = request.app.state.save_note
    result = save.execute(campaign_id=campaign_id, title=body.title, text=body.text)
    if not result.created:
        response.status_code = 200
    return _out(result.note)


@router.get("/{document_id}", response_model=NoteOut)
def get_note(campaign_id: str, document_id: int, request: Request) -> NoteOut:
    get: GetNote = request.app.state.get_note
    return _out(get.execute(campaign_id=campaign_id, document_id=document_id))


@router.put("/{document_id}", response_model=NoteOut)
def edit_note(
    campaign_id: str, document_id: int, body: NoteBody, request: Request
) -> NoteOut:
    """The new version is a new document, so the answer has a new id."""
    edit: EditNote = request.app.state.edit_note
    return _out(
        edit.execute(
            campaign_id=campaign_id,
            document_id=document_id,
            title=body.title,
            text=body.text,
        )
    )
