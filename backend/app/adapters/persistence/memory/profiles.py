import dataclasses

from app.domain.profiles import Profile


class InMemoryProfileRepo:
    def __init__(self) -> None:
        self._profiles: dict[str, Profile] = {}

    def get(self, user_id: str) -> Profile | None:
        profile = self._profiles.get(user_id)
        return None if profile is None else dataclasses.replace(profile)

    def save(self, profile: Profile) -> None:
        self._profiles[profile.user_id] = dataclasses.replace(profile)
