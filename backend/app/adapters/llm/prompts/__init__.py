from app.adapters.llm.prompts import in_character, quillbert, route
from app.domain.assistant import Mode
from app.ports.llm import Profile


def profile(mode: Mode) -> Profile:
    """One profile, quillbert, for every conversation (ADR-0026). `mode` stays on the
    conversation for stored rows; it no longer picks a prompt."""
    return Profile(quillbert.PROMPT_ID, quillbert.VERSION, quillbert.REFUSAL)


def talk_profile() -> Profile:
    """The in-character profile (ADR-0051). It never refuses: a character who does not
    know something says so in their own voice."""
    return Profile(in_character.PROMPT_ID, in_character.VERSION, "")


__all__ = ["in_character", "profile", "quillbert", "route", "talk_profile"]
