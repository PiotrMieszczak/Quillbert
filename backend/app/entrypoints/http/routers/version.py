"""The server's version, so an open tab can tell that it is older (#330)."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.entrypoints.http.auth import require_identity
from app.version import APP_VERSION

router = APIRouter(prefix="/api/v1/version", dependencies=[Depends(require_identity)])


class VersionOut(BaseModel):
    version: str


@router.get("", response_model=VersionOut)
def get_version() -> VersionOut:
    return VersionOut(version=APP_VERSION)
