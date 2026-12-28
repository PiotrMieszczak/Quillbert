import io
import logging
from collections.abc import Callable

from app.application.documents.delete_document import DeleteDocument
from app.application.documents.upload_document import UploadDocument
from app.domain.documents import Shelf
from app.domain.shared import NotFound
from app.ports.repositories import ConversationRepo

logger = logging.getLogger(__name__)


class GeneratedSource:
    """The one campaign document that holds a record's saved text, so the assistant can
    cite it (ADR-0034). Maps and sessions each own one."""

    def __init__(
        self,
        upload: UploadDocument,
        delete_document: DeleteDocument,
        conversations: ConversationRepo,
    ) -> None:
        self._upload = upload
        self._delete_document = delete_document
        self._conversations = conversations

    def rebuild(
        self,
        *,
        campaign_id: str,
        filename: str,
        text: Callable[[], str | None],
        previous: int | None,
        link: Callable[[int | None], None],
    ) -> None:
        """Replace document `previous` with one of `text`, or with none when there is no
        text. `link` stores the new document id on the owner. Never fails the caller: a
        failed rebuild leaves the source stale until the next save (decision 5)."""
        try:
            new_id: int | None = None
            content = text()
            if content is not None:
                # Identical text is the same document (same sha256), so a change that
                # is not in the text re-embeds nothing. The text names its owner's id,
                # so two owners never share one.
                result = self._upload.execute(
                    shelf=Shelf.campaign(campaign_id),
                    filename=filename,
                    content=io.BytesIO(content.encode()),
                )
                new_id = result.document.id
            if new_id == previous:
                return
            link(new_id)
            if previous is not None:
                # A rebuild is not the GM deleting a source: replies that cited the
                # old text keep it.
                self._conversations.keep_citations(previous)
                self.drop(campaign_id, previous)
        except Exception:
            logger.exception("could not rebuild the source %s", filename)

    def drop(self, campaign_id: str, document_id: int) -> None:
        try:
            self._delete_document.execute(
                shelf=Shelf.campaign(campaign_id), document_id=document_id
            )
        except NotFound:
            # The GM already deleted it from the library.
            pass
