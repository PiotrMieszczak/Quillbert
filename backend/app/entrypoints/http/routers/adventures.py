import dataclasses
from typing import Any

from fastapi import APIRouter, Depends, Request, Response

from app.application.adventures import (
    CreateAdventure,
    DeleteAdventure,
    ListAdventures,
    UpdateAdventure,
)
from app.domain.adventures import Adventure, Hook, Involved, Scene
from app.entrypoints.http.auth import require_campaign
from app.entrypoints.http.schemas.adventures import (
    AdventureOut,
    CreateAdventureBody,
    UpdateAdventureBody,
)

router = APIRouter(
    prefix="/api/v1/campaigns/{campaign_id}", dependencies=[Depends(require_campaign)]
)

_LISTS = {"hooks": Hook, "scenes": Scene, "characters": Involved, "factions": Involved}


def _out(adventure: Adventure) -> AdventureOut:
    # The extra key, campaign_id, is ignored.
    return AdventureOut(**dataclasses.asdict(adventure))


def _fields(sent: dict[str, Any]) -> dict[str, Any]:
    """The body's lists as the domain's own."""
    for name, kind in _LISTS.items():
        if sent.get(name) is not None:
            sent[name] = tuple(kind(**item) for item in sent[name])
    if sent.get("endings") is not None:
        sent["endings"] = tuple(sent["endings"])
    return sent


@router.post("/adventures", status_code=201, response_model=AdventureOut)
def create_adventure(
    campaign_id: str, body: CreateAdventureBody, request: Request
) -> AdventureOut:
    create: CreateAdventure = request.app.state.create_adventure
    return _out(create.execute(campaign_id=campaign_id, **_fields(body.model_dump())))


# shortcut: unpaged and whole; a campaign has tens of adventures. Send the scenes apart
# once one has hundreds.
@router.get("/adventures", response_model=list[AdventureOut])
def list_adventures(campaign_id: str, request: Request) -> list[AdventureOut]:
    adventures: ListAdventures = request.app.state.list_adventures
    return [_out(a) for a in adventures.execute(campaign_id=campaign_id)]


@router.patch("/adventures/{adventure_id}", response_model=AdventureOut)
def update_adventure(
    campaign_id: str, adventure_id: int, body: UpdateAdventureBody, request: Request
) -> AdventureOut:
    update: UpdateAdventure = request.app.state.update_adventure
    # Only what the client sent: an omitted field is kept, null clears it. The items of
    # a list are whole, so theirs keep their defaults.
    changes = _fields(body.model_dump(include=body.model_fields_set))
    return _out(
        update.execute(
            campaign_id=campaign_id, adventure_id=adventure_id, changes=changes
        )
    )


@router.delete("/adventures/{adventure_id}", status_code=204)
def delete_adventure(campaign_id: str, adventure_id: int, request: Request) -> Response:
    delete: DeleteAdventure = request.app.state.delete_adventure
    delete.execute(campaign_id=campaign_id, adventure_id=adventure_id)
    return Response(status_code=204)
