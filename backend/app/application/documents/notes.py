import io

from app.application.documents.delete_document import DeleteDocument
from app.application.documents.upload_document import UploadDocument
from app.application.documents.views import document_view
from app.application.dto import NoteResult, NoteView
from app.domain.documents import (
    Document,
    DocumentSource,
    Shelf,
    clean_note,
    note_file,
    note_filename,
    note_text,
)
from app.domain.shared import Conflict, NotFound
from app.ports.files import FileStore
from app.ports.repositories import ConversationRepo, DocumentRepo


class GetNote:
    """A saved note with its whole text. Any other document is not found here."""

    def __init__(self, files: FileStore, repo: DocumentRepo) -> None:
        self._files = files
        self._repo = repo

    def execute(self, *, campaign_id: str, document_id: int) -> NoteView:
        document = self._repo.get(Shelf.campaign(campaign_id), document_id)
        if document is None or document.source is not DocumentSource.NOTE:
            raise NotFound("note not found")
        return self.view(document)

    def view(self, document: Document) -> NoteView:
        return NoteView(
            document=document_view(document),
            text=note_text(self._files.read(document.storage_key)),
            saved_at=document.uploaded_at,
        )


class SaveNote:
    """Keeps a new note: a document like any upload, so it is indexed and cited."""

    def __init__(self, upload: UploadDocument, notes: GetNote) -> None:
        self._upload = upload
        self._notes = notes

    def execute(self, *, campaign_id: str, title: str, text: str) -> NoteResult:
        title, text = clean_note(title, text)
        result = self._upload.execute(
            shelf=Shelf.campaign(campaign_id),
            filename=note_filename(title),
            content=io.BytesIO(note_file(title, text)),
            title=title,
        )
        if result.document.title is None:
            # An uploaded file with these very bytes; a campaign keeps one of each.
            raise Conflict(_already(result.document.filename))
        note = self._notes.execute(
            campaign_id=campaign_id, document_id=result.document.id
        )
        return NoteResult(note, created=result.created)


class EditNote:
    """Replaces a note with its new version, as a saved map or session replaces its
    source (ADR-0034). The old one goes only once the new one is stored."""

    def __init__(
        self,
        upload: UploadDocument,
        delete_document: DeleteDocument,
        notes: GetNote,
        conversations: ConversationRepo,
        repo: DocumentRepo,
    ) -> None:
        self._upload = upload
        self._delete_document = delete_document
        self._notes = notes
        self._conversations = conversations
        self._repo = repo

    def execute(
        self, *, campaign_id: str, document_id: int, title: str, text: str
    ) -> NoteView:
        title, text = clean_note(title, text)
        old = self._notes.execute(campaign_id=campaign_id, document_id=document_id)
        shelf = Shelf.campaign(campaign_id)
        result = self._upload.execute(
            shelf=shelf,
            filename=note_filename(title),
            content=io.BytesIO(note_file(title, text)),
            title=title,
        )
        new = result.document
        if new.id == document_id:
            return old
        if not result.created:
            raise Conflict(_already(new.title or new.filename))
        try:
            # Replies that cited the old text keep the passage they showed.
            self._conversations.keep_citations(document_id)
            # Gone by now when another tab saved or deleted it first: this one loses,
            # so a note never ends up with two versions.
            self._delete_document.execute(shelf=shelf, document_id=document_id)
        except NotFound:
            self._delete_document.execute(shelf=shelf, document_id=new.id)
            raise
        except Exception:
            # Only while the old note is still there. When its row went and just its
            # file would not go, the new note is the only copy left.
            if self._repo.get(shelf, document_id) is not None:
                self._delete_document.execute(shelf=shelf, document_id=new.id)
                raise
        return self._notes.execute(campaign_id=campaign_id, document_id=new.id)


def _already(name: str) -> str:
    return f"“{name}” already says exactly this"
