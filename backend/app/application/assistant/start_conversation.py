from app.application.dto import ConversationView
from app.domain.assistant import Conversation, Mode
from app.domain.shared import NotFound, ValidationFailed
from app.ports.clock import Clock
from app.ports.repositories import CharacterRepo, ConversationRepo


class StartConversation:
    def __init__(
        self,
        repo: ConversationRepo,
        clock: Clock,
        characters: CharacterRepo | None = None,
    ) -> None:
        self._repo = repo
        self._clock = clock
        self._characters = characters

    def execute(
        self, *, campaign_id: str, mode: Mode, character_id: int | None = None
    ) -> ConversationView:
        """With `character_id`, an in-character talk with that NPC (ADR-0051); the
        character must be one of the campaign's."""
        if mode != Mode.RESEARCH:
            raise ValidationFailed("only research mode is available")
        if not campaign_id.strip():
            raise ValidationFailed("campaign_id is required")
        if character_id is not None:
            found = (
                self._characters.get(campaign_id, character_id)
                if self._characters is not None
                else None
            )
            if found is None:
                raise NotFound("character not found")

        conversation = Conversation(
            id=self._repo.next_conversation_id(),
            campaign_id=campaign_id,
            mode=mode,
            started_at=self._clock.now(),
            character_id=character_id,
        )
        self._repo.save(conversation)
        return ConversationView(
            id=conversation.id,
            campaign_id=conversation.campaign_id,
            mode=conversation.mode,
            started_at=conversation.started_at,
            character_id=character_id,
        )
