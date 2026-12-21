import dataclasses

from fastapi import APIRouter, Depends, Request, Response

from app.application.regions import (
    CreateRegion,
    DeleteRegion,
    GetRegion,
    ListRegions,
    UpdateRegion,
)
from app.domain.regions import Region
from app.entrypoints.http.auth import require_campaign
from app.entrypoints.http.schemas.regions import (
    CreateRegionBody,
    RegionOut,
    UpdateRegionBody,
)

router = APIRouter(
    prefix="/api/v1/campaigns/{campaign_id}", dependencies=[Depends(require_campaign)]
)


def _out(region: Region) -> RegionOut:
    # Extra keys (campaign_id) are ignored.
    fields = dataclasses.asdict(region)
    return RegionOut(**fields | {"tags": list(region.tags)})


@router.post("/regions", status_code=201, response_model=RegionOut)
def create_region(
    campaign_id: str, body: CreateRegionBody, request: Request
) -> RegionOut:
    create: CreateRegion = request.app.state.create_region
    fields = body.model_dump()
    fields["tags"] = tuple(fields["tags"])
    return _out(create.execute(campaign_id=campaign_id, **fields))


# shortcut: unpaged; a campaign's tree holds dozens of places, not thousands.
@router.get("/regions", response_model=list[RegionOut])
def list_regions(campaign_id: str, request: Request) -> list[RegionOut]:
    regions: ListRegions = request.app.state.list_regions
    return [_out(region) for region in regions.execute(campaign_id=campaign_id)]


@router.get("/regions/{region_id}", response_model=RegionOut)
def get_region(campaign_id: str, region_id: int, request: Request) -> RegionOut:
    get: GetRegion = request.app.state.get_region
    return _out(get.execute(campaign_id=campaign_id, region_id=region_id))


@router.patch("/regions/{region_id}", response_model=RegionOut)
def update_region(
    campaign_id: str, region_id: int, body: UpdateRegionBody, request: Request
) -> RegionOut:
    update: UpdateRegion = request.app.state.update_region
    # Only what the client sent: an omitted field is kept, null clears it.
    changes = body.model_dump(exclude_unset=True)
    if changes.get("tags") is not None:
        changes["tags"] = tuple(changes["tags"])
    return _out(
        update.execute(campaign_id=campaign_id, region_id=region_id, changes=changes)
    )


@router.delete("/regions/{region_id}", status_code=204)
def delete_region(campaign_id: str, region_id: int, request: Request) -> Response:
    delete: DeleteRegion = request.app.state.delete_region
    delete.execute(campaign_id=campaign_id, region_id=region_id)
    return Response(status_code=204)
