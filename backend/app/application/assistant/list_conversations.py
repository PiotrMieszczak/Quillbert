import re

from app.application.dto import ConversationView
from app.domain.assistant import Conversation, Role
from app.ports.repositories import ConversationRepo

# A check line an in-character reply ends with (ADR-0051): "[Insight — success] …".
_CHECK = re.compile(r"^\s*\[[^\]\n]+?[—–-]\s*success\]", re.IGNORECASE | re.MULTILINE)


def _short(text: str, limit: int) -> str:
    line = " ".join(text.split())
    return line if len(line) <= limit else line[: limit - 1].rstrip() + "…"


def _speech(text: str) -> str:
    """A reply's first spoken line, without gestures or check lines."""
    for line in text.splitlines():
        line = line.strip()
        if line and not line.startswith(("*", "[")):
            return line
    return text.strip()


def view(conversation: Conversation) -> ConversationView:
    users = [m for m in conversation.messages if m.role is Role.USER]
    replies = [m for m in conversation.messages if m.role is Role.ASSISTANT]
    return ConversationView(
        id=conversation.id,
        campaign_id=conversation.campaign_id,
        mode=conversation.mode,
        started_at=conversation.started_at,
        character_id=conversation.character_id,
        first_line=_short(users[0].content, 120) if users else None,
        last_line=_short(_speech(replies[-1].content), 160) if replies else None,
        lines=len(conversation.messages),
        checks=sum(1 for m in replies if _CHECK.search(m.content)),
    )


class ListConversations:
    def __init__(self, repo: ConversationRepo) -> None:
        self._repo = repo

    def execute(
        self, *, campaign_id: str, character_id: int | None = None
    ) -> list[ConversationView]:
        """Newest first: Quillbert's conversations, or one NPC's talks (ADR-0051). The
        caller has already shown it owns the campaign."""
        return [
            view(conversation)
            for conversation in self._repo.list_for_campaign(campaign_id, character_id)
        ]
