"""The caller's own profile and avatar (#190). Scoped to the token's user, never a
path parameter, so no request can name another GM."""

from fastapi import APIRouter, Depends, File, Request, Response, UploadFile

from app.application.profiles import (
    GetAvatar,
    GetProfile,
    ProfileView,
    RemoveAvatar,
    SetAvatar,
    UpdateProfile,
)
from app.entrypoints.http.auth import require_identity
from app.entrypoints.http.schemas.settings import SettingsOut, UpdateSettingsBody
from app.ports.auth import Identity

router = APIRouter(prefix="/api/v1/settings")
AVATAR = "/api/v1/settings/avatar"


def _out(view: ProfileView) -> SettingsOut:
    version = view.avatar_version
    return SettingsOut(
        display_name=view.display_name,
        table_name=view.table_name,
        style_guide=view.style_guide,
        email=view.email,
        avatar_url=None if version is None else f"{AVATAR}?v={version}",
    )


@router.get("", response_model=SettingsOut)
def get_settings(
    request: Request, identity: Identity = Depends(require_identity)
) -> SettingsOut:
    get: GetProfile = request.app.state.get_profile
    return _out(get.execute(user_id=identity.user_id, email=identity.email))


@router.patch("", response_model=SettingsOut)
def update_settings(
    body: UpdateSettingsBody,
    request: Request,
    identity: Identity = Depends(require_identity),
) -> SettingsOut:
    update: UpdateProfile = request.app.state.update_profile
    view = update.execute(
        user_id=identity.user_id,
        email=identity.email,
        changes=body.model_dump(exclude_unset=True),
    )
    return _out(view)


@router.post("/avatar", response_model=SettingsOut)
def set_avatar(
    request: Request,
    file: UploadFile = File(),  # noqa: B008 — FastAPI's parameter declaration
    identity: Identity = Depends(require_identity),
) -> SettingsOut:
    set_: SetAvatar = request.app.state.set_avatar
    view = set_.execute(
        user_id=identity.user_id, email=identity.email, content=file.file
    )
    return _out(view)


@router.delete("/avatar", response_model=SettingsOut)
def remove_avatar(
    request: Request, identity: Identity = Depends(require_identity)
) -> SettingsOut:
    remove: RemoveAvatar = request.app.state.remove_avatar
    return _out(remove.execute(user_id=identity.user_id, email=identity.email))


@router.get("/avatar")
def get_avatar(
    request: Request, identity: Identity = Depends(require_identity)
) -> Response:
    get: GetAvatar = request.app.state.get_avatar
    return Response(
        get.execute(user_id=identity.user_id),
        media_type="image/webp",
        headers={
            "Cache-Control": "private, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )
