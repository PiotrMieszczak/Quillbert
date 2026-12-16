from app.adapters.llm.prompts import quillbert, route
from app.domain.assistant import Mode
from app.ports.llm import Profile


def profile(mode: Mode) -> Profile:
    """One profile, quillbert, for every conversation (ADR-0026). `mode` stays on the
    conversation for stored rows; it no longer picks a prompt."""
    return Profile(quillbert.PROMPT_ID, quillbert.VERSION, quillbert.REFUSAL)


__all__ = ["profile", "quillbert", "route"]
