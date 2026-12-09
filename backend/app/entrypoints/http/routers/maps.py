import dataclasses

from fastapi import APIRouter, Depends, File, Request, Response, UploadFile

from app.application.maps import Atlas
from app.domain.maps import Map, Marker
from app.entrypoints.http.auth import require_campaign
from app.entrypoints.http.schemas.maps import (
    CreateMarkerBody,
    MapBody,
    MapOut,
    MarkerOut,
    UpdateMarkerBody,
)

router = APIRouter(
    prefix="/api/v1/campaigns/{campaign_id}/maps",
    dependencies=[Depends(require_campaign)],
)


def _atlas(request: Request) -> Atlas:
    return request.app.state.atlas


def _map(a_map: Map) -> MapOut:
    url = f"/api/v1/campaigns/{a_map.campaign_id}/maps/{a_map.id}/image"
    key = a_map.image_key
    # The version changes with the image, so a cached copy is never stale.
    return MapOut(
        id=a_map.id,
        name=a_map.name,
        image_url=None if key is None else f"{url}?v={key[:8]}",
    )


def _marker(marker: Marker) -> MarkerOut:
    # Extra keys (campaign_id, map_id) are ignored.
    return MarkerOut(**dataclasses.asdict(marker))


@router.post("", status_code=201, response_model=MapOut)
def create_map(campaign_id: str, body: MapBody, request: Request) -> MapOut:
    return _map(_atlas(request).create_map(campaign_id=campaign_id, name=body.name))


@router.get("", response_model=list[MapOut])
def list_maps(campaign_id: str, request: Request) -> list[MapOut]:
    return [_map(m) for m in _atlas(request).list_maps(campaign_id=campaign_id)]


# Before /{map_id}, which would read "tags" as an id.
@router.get("/tags", response_model=list[str])
def list_tags(campaign_id: str, request: Request) -> list[str]:
    return _atlas(request).list_tags(campaign_id=campaign_id)


@router.get("/{map_id}", response_model=MapOut)
def get_map(campaign_id: str, map_id: int, request: Request) -> MapOut:
    return _map(_atlas(request).get_map(campaign_id=campaign_id, map_id=map_id))


@router.patch("/{map_id}", response_model=MapOut)
def rename_map(
    campaign_id: str, map_id: int, body: MapBody, request: Request
) -> MapOut:
    return _map(
        _atlas(request).rename_map(
            campaign_id=campaign_id, map_id=map_id, name=body.name
        )
    )


@router.delete("/{map_id}", status_code=204)
def delete_map(campaign_id: str, map_id: int, request: Request) -> Response:
    _atlas(request).delete_map(campaign_id=campaign_id, map_id=map_id)
    return Response(status_code=204)


@router.post("/{map_id}/image", response_model=MapOut)
def set_map_image(
    campaign_id: str,
    map_id: int,
    request: Request,
    file: UploadFile = File(),  # noqa: B008 — FastAPI's parameter declaration
) -> MapOut:
    return _map(
        _atlas(request).set_image(
            campaign_id=campaign_id, map_id=map_id, content=file.file
        )
    )


@router.get("/{map_id}/image")
def get_map_image(campaign_id: str, map_id: int, request: Request) -> Response:
    image = _atlas(request).get_image(campaign_id=campaign_id, map_id=map_id)
    return Response(
        image.data,
        media_type=image.media_type,
        headers={
            "Cache-Control": "private, max-age=31536000, immutable",
            # Only the magic bytes were checked: never let a browser sniff it as more.
            "X-Content-Type-Options": "nosniff",
        },
    )


# shortcut: unpaged; a map has tens of markers. Page it if one ever holds thousands.
@router.get("/{map_id}/markers", response_model=list[MarkerOut])
def list_markers(campaign_id: str, map_id: int, request: Request) -> list[MarkerOut]:
    markers = _atlas(request).list_markers(campaign_id=campaign_id, map_id=map_id)
    return [_marker(marker) for marker in markers]


@router.post("/{map_id}/markers", status_code=201, response_model=MarkerOut)
def create_marker(
    campaign_id: str, map_id: int, body: CreateMarkerBody, request: Request
) -> MarkerOut:
    return _marker(
        _atlas(request).create_marker(
            campaign_id=campaign_id, map_id=map_id, **body.model_dump()
        )
    )


@router.patch("/{map_id}/markers/{marker_id}", response_model=MarkerOut)
def update_marker(
    campaign_id: str,
    map_id: int,
    marker_id: int,
    body: UpdateMarkerBody,
    request: Request,
) -> MarkerOut:
    # Only what the client sent: an omitted field is kept, null clears it.
    return _marker(
        _atlas(request).update_marker(
            campaign_id=campaign_id,
            map_id=map_id,
            marker_id=marker_id,
            changes=body.model_dump(exclude_unset=True),
        )
    )


@router.delete("/{map_id}/markers/{marker_id}", status_code=204)
def delete_marker(
    campaign_id: str, map_id: int, marker_id: int, request: Request
) -> Response:
    _atlas(request).delete_marker(
        campaign_id=campaign_id, map_id=map_id, marker_id=marker_id
    )
    return Response(status_code=204)
