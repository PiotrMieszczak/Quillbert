import dataclasses

from app.adapters.persistence.memory.documents import InMemoryDocumentRepo
from app.domain.assistant import SUPERSEDED, Citation, Conversation, Message
from app.domain.shared import NotFound


class InMemoryConversationRepo:
    def __init__(
        self,
        campaigns: set[str] | None = None,
        documents: InMemoryDocumentRepo | None = None,
    ) -> None:
        # None accepts any campaign id. A set mirrors the SQL foreign key, for the
        # contract suite.
        self._campaigns = campaigns
        # Where keep_citations finds the passages; without it they keep no quote.
        self._documents = documents
        self._conversations: dict[int, Conversation] = {}
        self._next_conversation_id = 1
        self._next_message_id = 1

    def next_conversation_id(self) -> int:
        ident = self._next_conversation_id
        self._next_conversation_id += 1
        return ident

    def next_message_id(self) -> int:
        ident = self._next_message_id
        self._next_message_id += 1
        return ident

    def save(self, conversation: Conversation) -> None:
        if (
            self._campaigns is not None
            and conversation.campaign_id not in self._campaigns
        ):
            raise NotFound("campaign not found")
        self._conversations[conversation.id] = conversation

    def get(self, conversation_id: int) -> Conversation | None:
        return self._conversations.get(conversation_id)

    def add_message(self, message: Message) -> None:
        conversation = self._conversations.get(message.conversation_id)
        if conversation is None:
            raise NotFound("conversation not found")
        conversation.messages.append(message)

    def list_for_campaign(
        self, campaign_id: str, character_id: int | None = None
    ) -> list[Conversation]:
        return [
            conversation
            for conversation in reversed(self._conversations.values())
            if conversation.campaign_id == campaign_id
            and conversation.character_id == character_id
        ]

    def keep_citations(self, document_id: int) -> None:
        documents = self._documents.all() if self._documents else []
        document = next((d for d in documents if d.id == document_id), None)
        chunks = self._documents.chunks.get(document_id, []) if self._documents else []
        # The in-memory search's stand-in chunk ids (InMemoryChunkSearch).
        passages = {
            document_id * 100_000 + chunk.ordinal: chunk.content for chunk in chunks
        }

        def kept(citation: Citation) -> Citation:
            if citation.chunk_id is None or citation.document_id != document_id:
                return citation
            return Citation(
                citation.label,
                None,
                None,
                document.filename if document else citation.filename,
                None,
                None,
                SUPERSEDED,
                passages.get(citation.chunk_id),
            )

        for conversation in self._conversations.values():
            conversation.messages[:] = [
                dataclasses.replace(
                    message, citations=tuple(map(kept, message.citations))
                )
                for message in conversation.messages
            ]
