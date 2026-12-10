"""The GM's own profile and avatar (#190). Every use case takes the caller's id from
the token, so one GM can never name another's profile."""

import dataclasses
import io
from dataclasses import dataclass
from typing import BinaryIO

from app.domain.campaigns import SNIFF_BYTES, image_type
from app.domain.profiles import (
    AVATAR_MAX_BYTES,
    Profile,
    default_display_name,
    display_name,
    style_guide,
    table_name,
)
from app.domain.shared import FileTooLarge, NotFound
from app.ports.files import FileStore
from app.ports.images import AvatarEncoder
from app.ports.repositories import ProfileRepo

AVATAR_TYPE = "image/webp"


@dataclass(frozen=True)
class ProfileView:
    display_name: str
    table_name: str | None
    style_guide: str | None
    email: str | None
    # Changes with every new avatar, so a cached image is never stale.
    avatar_version: str | None


def _view(profile: Profile, email: str | None) -> ProfileView:
    return ProfileView(
        display_name=profile.display_name,
        table_name=profile.table_name,
        style_guide=profile.style_guide,
        email=email,
        avatar_version=None if profile.avatar_key is None else profile.avatar_key[:8],
    )


def _load(repo: ProfileRepo, user_id: str, email: str | None) -> Profile:
    """The caller's profile, created with a first name on first use."""
    profile = repo.get(user_id)
    if profile is None:
        profile = Profile(user_id=user_id, display_name=default_display_name(email))
        repo.save(profile)
    return profile


class GetProfile:
    def __init__(self, repo: ProfileRepo) -> None:
        self._repo = repo

    def execute(self, *, user_id: str, email: str | None) -> ProfileView:
        return _view(_load(self._repo, user_id, email), email)


class UpdateProfile:
    """Changes only the fields given; `table_name` or `style_guide` None or empty
    clears it."""

    def __init__(self, repo: ProfileRepo) -> None:
        self._repo = repo

    def execute(
        self, *, user_id: str, email: str | None, changes: dict[str, str | None]
    ) -> ProfileView:
        profile = _load(self._repo, user_id, email)
        if "display_name" in changes:
            profile.display_name = display_name(changes["display_name"] or "")
        if "table_name" in changes:
            profile.table_name = table_name(changes["table_name"])
        if "style_guide" in changes:
            profile.style_guide = style_guide(changes["style_guide"])
        self._repo.save(profile)
        return _view(profile, email)


class SetAvatar:
    """Checks size and magic bytes, re-encodes, stores, and drops the old file."""

    def __init__(
        self, files: FileStore, repo: ProfileRepo, encoder: AvatarEncoder
    ) -> None:
        self._files = files
        self._repo = repo
        self._encoder = encoder

    def execute(
        self, *, user_id: str, email: str | None, content: BinaryIO
    ) -> ProfileView:
        data = content.read(AVATAR_MAX_BYTES + 1)
        if len(data) > AVATAR_MAX_BYTES:
            raise FileTooLarge("avatar must be 2 MB or smaller")
        # The extension and the declared type are the client's claim; the bytes are not.
        image_type(data[:SNIFF_BYTES], "avatar")
        encoded = self._encoder.encode(data)

        profile = _load(self._repo, user_id, email)
        stored = self._files.put(io.BytesIO(encoded), max_bytes=AVATAR_MAX_BYTES)
        previous = profile.avatar_key
        profile = dataclasses.replace(profile, avatar_key=stored.key)
        try:
            self._repo.save(profile)
        except Exception:
            self._files.delete(stored.key)
            raise
        if previous is not None:
            self._files.delete(previous)
        return _view(profile, email)


class RemoveAvatar:
    def __init__(self, files: FileStore, repo: ProfileRepo) -> None:
        self._files = files
        self._repo = repo

    def execute(self, *, user_id: str, email: str | None) -> ProfileView:
        profile = _load(self._repo, user_id, email)
        previous = profile.avatar_key
        if previous is not None:
            profile = dataclasses.replace(profile, avatar_key=None)
            self._repo.save(profile)
            self._files.delete(previous)
        return _view(profile, email)


class GetAvatar:
    def __init__(self, files: FileStore, repo: ProfileRepo) -> None:
        self._files = files
        self._repo = repo

    def execute(self, *, user_id: str) -> bytes:
        profile = self._repo.get(user_id)
        if profile is None or profile.avatar_key is None:
            raise NotFound("avatar not found")
        return self._files.read(profile.avatar_key)
