import dataclasses
from dataclasses import dataclass
from enum import StrEnum

from app.domain.campaigns import clean_name
from app.domain.cast import clean_text
from app.domain.shared import ValidationFailed

# A quest with more steps than this is a list, not a counter.
MAX_STEPS = 99


class QuestStatus(StrEnum):
    """The quest log's five tabs (docs/mvp-scope.md, Quests)."""

    AVAILABLE = "available"
    IN_PROGRESS = "inprogress"
    COMPLETED = "completed"
    FAILED = "failed"
    INACTIVE = "inactive"


@dataclass
class Quest:
    """Mirrors docs/data-model.md `quest`. Belongs to one campaign; only the title is
    required. The tile's colour and glyph are not stored: the client draws them from
    the status and the title (DEC-017)."""

    id: int
    campaign_id: str
    title: str
    status: QuestStatus = QuestStatus.AVAILABLE
    parent_quest_id: int | None = None
    summary: str | None = None
    description: str | None = None
    reward: str | None = None
    # GM-private, as on a character (DEC-004).
    notes: str | None = None
    steps_done: int = 0
    # 0 means progress is not tracked.
    steps_total: int = 0
    giver_character_id: int | None = None
    # Where it takes place (#250).
    region_id: int | None = None
    # The adventure it belongs to (#219); None stands alone.
    adventure_id: int | None = None


def clean_quest(quest: Quest) -> Quest:
    """The quest with its text cleaned and its counter checked, or ValidationFailed;
    create and update both pass through here."""
    if not 0 <= quest.steps_total <= MAX_STEPS:
        raise ValidationFailed(f"steps total must be between 0 and {MAX_STEPS}")
    if not 0 <= quest.steps_done <= quest.steps_total:
        raise ValidationFailed("steps done must be between 0 and the steps total")
    if quest.parent_quest_id is not None and quest.parent_quest_id == quest.id:
        raise ValidationFailed("a quest cannot be its own parent")
    return dataclasses.replace(
        quest,
        title=clean_name(quest.title, "quest title"),
        summary=clean_text(quest.summary),
        description=clean_text(quest.description),
        reward=clean_text(quest.reward),
        notes=clean_text(quest.notes),
    )
