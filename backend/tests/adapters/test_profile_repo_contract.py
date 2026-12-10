from app.domain.profiles import Profile
from app.ports.repositories import ProfileRepo


def test_a_profile_round_trips_every_field(profile_repo: ProfileRepo) -> None:
    profile = Profile(
        "gm", "Mira", table_name="Ashfall", avatar_key="abc", style_guide="Grim."
    )
    profile_repo.save(profile)
    assert profile_repo.get("gm") == profile


def test_save_replaces_and_can_clear_fields(profile_repo: ProfileRepo) -> None:
    profile_repo.save(Profile("gm", "Mira", table_name="Ashfall", avatar_key="abc"))
    profile_repo.save(Profile("gm", "Mira Vell"))
    assert profile_repo.get("gm") == Profile("gm", "Mira Vell")


def test_one_user_never_reads_another(profile_repo: ProfileRepo) -> None:
    profile_repo.save(Profile("gm", "Mira"))
    assert profile_repo.get("rival") is None
