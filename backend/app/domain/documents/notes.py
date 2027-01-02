"""A note the GM keeps (ADR-0060, ADR-0061): a title and a text, stored as a Markdown
file on the campaign's shelf."""

import re
import unicodedata

from app.domain.shared import ValidationFailed

NOTE_TITLE_MAX = 120
NOTE_TEXT_MAX = 20_000


def clean_note(title: str, text: str) -> tuple[str, str]:
    """The note as it is kept: the title on one line, the text without outer blanks."""
    title = " ".join(title.replace("\x00", "").split())
    text = text.replace("\x00", "").replace("\r\n", "\n").strip()
    if not title or len(title) > NOTE_TITLE_MAX:
        raise ValidationFailed(
            f"a note needs a title of up to {NOTE_TITLE_MAX} characters"
        )
    if not text or len(text) > NOTE_TEXT_MAX:
        raise ValidationFailed(f"a note needs text of up to {NOTE_TEXT_MAX} characters")
    return title, text


def note_filename(title: str) -> str:
    """What replies cite it by. Letters of any alphabet stay in the name."""
    name = unicodedata.normalize("NFC", title).lower()
    slug = re.sub(r"[\W_]+", "-", name).strip("-")[:80].strip("-")
    return f"note-{slug or 'untitled'}.md"


def note_file(title: str, text: str) -> bytes:
    return f"# {title}\n\n{text}\n".encode()


def note_text(content: bytes) -> str:
    """The text of a file `note_file` made."""
    return content.decode().partition("\n\n")[2].removesuffix("\n")
