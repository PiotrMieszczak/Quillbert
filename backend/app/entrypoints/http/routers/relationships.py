import dataclasses

from fastapi import APIRouter, Depends, Request, Response

from app.application.relationships import (
    CreateRelationship,
    DeleteRelationship,
    ListRelationships,
    UpdateRelationship,
)
from app.domain.relationships import Edge, End
from app.entrypoints.http.auth import require_campaign
from app.entrypoints.http.schemas.relationships import (
    CreateRelationshipBody,
    RelationshipOut,
    UpdateRelationshipBody,
)

router = APIRouter(
    prefix="/api/v1/campaigns/{campaign_id}", dependencies=[Depends(require_campaign)]
)


def _out(edge: Edge) -> RelationshipOut:
    # Extra keys (campaign_id) are ignored.
    return RelationshipOut(**dataclasses.asdict(edge))


# shortcut: unpaged; a campaign holds hundreds of connections, not thousands.
@router.get("/relationships", response_model=list[RelationshipOut])
def list_relationships(campaign_id: str, request: Request) -> list[RelationshipOut]:
    edges: ListRelationships = request.app.state.list_relationships
    return [_out(edge) for edge in edges.execute(campaign_id=campaign_id)]


@router.post("/relationships", status_code=201, response_model=RelationshipOut)
def create_relationship(
    campaign_id: str, body: CreateRelationshipBody, request: Request
) -> RelationshipOut:
    create: CreateRelationship = request.app.state.create_relationship
    return _out(
        create.execute(
            campaign_id=campaign_id,
            source=End(body.source.type, body.source.id),
            target=End(body.target.type, body.target.id),
            kind=body.kind,
            label=body.label,
        )
    )


@router.patch("/relationships/{edge_id}", response_model=RelationshipOut)
def update_relationship(
    campaign_id: str, edge_id: int, body: UpdateRelationshipBody, request: Request
) -> RelationshipOut:
    update: UpdateRelationship = request.app.state.update_relationship
    # Only what the client sent: an omitted field is kept, null clears it.
    changes = body.model_dump(exclude_unset=True)
    return _out(
        update.execute(campaign_id=campaign_id, edge_id=edge_id, changes=changes)
    )


@router.delete("/relationships/{edge_id}", status_code=204)
def delete_relationship(campaign_id: str, edge_id: int, request: Request) -> Response:
    delete: DeleteRelationship = request.app.state.delete_relationship
    delete.execute(campaign_id=campaign_id, edge_id=edge_id)
    return Response(status_code=204)
