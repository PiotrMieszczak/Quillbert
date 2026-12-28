import dataclasses

from fastapi import APIRouter, Depends, Request, Response

from app.application.connections import RateLimit
from app.application.sessions import (
    CreateSession,
    DeleteSession,
    DraftSessionSummary,
    ListSessions,
    UpdateSession,
)
from app.domain.sessions import GameSession
from app.entrypoints.http.auth import require_campaign, require_identity
from app.entrypoints.http.schemas.sessions import (
    CreateSessionBody,
    SessionOut,
    SummaryDraftOut,
    UpdateSessionBody,
)
from app.ports.auth import Identity

router = APIRouter(
    prefix="/api/v1/campaigns/{campaign_id}", dependencies=[Depends(require_campaign)]
)


def _out(session: GameSession) -> SessionOut:
    # Extra keys (campaign_id, source_document_id) are ignored.
    fields = dataclasses.asdict(session)
    return SessionOut(**fields | {"tags": list(session.tags)})


@router.post("/sessions", status_code=201, response_model=SessionOut)
def create_session(
    campaign_id: str, body: CreateSessionBody, request: Request
) -> SessionOut:
    create: CreateSession = request.app.state.create_session
    fields = body.model_dump()
    fields["tags"] = tuple(fields["tags"])
    return _out(create.execute(campaign_id=campaign_id, **fields))


# shortcut: unpaged and with full logs; a campaign has tens of sessions. Send the logs
# apart once one has hundreds.
@router.get("/sessions", response_model=list[SessionOut])
def list_sessions(campaign_id: str, request: Request) -> list[SessionOut]:
    sessions: ListSessions = request.app.state.list_sessions
    return [_out(session) for session in sessions.execute(campaign_id=campaign_id)]


@router.patch("/sessions/{session_id}", response_model=SessionOut)
def update_session(
    campaign_id: str, session_id: int, body: UpdateSessionBody, request: Request
) -> SessionOut:
    update: UpdateSession = request.app.state.update_session
    # Only what the client sent: an omitted field is kept, null clears it.
    changes = body.model_dump(exclude_unset=True)
    if changes.get("tags") is not None:
        changes["tags"] = tuple(changes["tags"])
    return _out(
        update.execute(campaign_id=campaign_id, session_id=session_id, changes=changes)
    )


@router.post("/sessions/{session_id}/summary-draft", response_model=SummaryDraftOut)
def draft_summary(
    campaign_id: str,
    session_id: int,
    request: Request,
    identity: Identity = Depends(require_identity),
) -> SummaryDraftOut:
    """A draft from the whole saved log; nothing is stored (ADR-0042)."""
    limit: RateLimit = request.app.state.summary_limit
    limit.hit(identity.user_id)
    draft: DraftSessionSummary = request.app.state.draft_session_summary
    parts = draft.execute(campaign_id=campaign_id, session_id=session_id)
    return SummaryDraftOut.model_validate(
        {"parts": [dataclasses.asdict(part) for part in parts]}
    )


@router.delete("/sessions/{session_id}", status_code=204)
def delete_session(campaign_id: str, session_id: int, request: Request) -> Response:
    delete: DeleteSession = request.app.state.delete_session
    delete.execute(campaign_id=campaign_id, session_id=session_id)
    return Response(status_code=204)
