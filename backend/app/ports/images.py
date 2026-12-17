from dataclasses import dataclass
from typing import Protocol

# Looks a GM can pick. The adapter decides what each one tells the model.
PORTRAIT_STYLES = ("painterly", "ink", "watercolour")
DEFAULT_PORTRAIT_STYLE = "painterly"


class ImageRefused(Exception):
    """The provider's content filter declined the prompt or its result. Not billed."""


class ImageUnavailable(Exception):
    """The provider failed or could not be reached. Nothing was made."""


@dataclass(frozen=True)
class GeneratedImage:
    data: bytes
    media_type: str
    model: str
    # What the provider charged, in USD; None when it did not say (the fake).
    cost_usd: float | None


class ImageGenerator(Protocol):
    """The Gateway's image capability (BND-002, ADR-0036). Adapters live in
    app.adapters.llm."""

    def portrait(
        self, *, description: str, style: str, setting: str | None = None
    ) -> GeneratedImage:
        """One portrait of a fictional character. The fixed prompt around
        `description` belongs to the adapter; `setting` names the game system, so the
        image follows its genre. Raises ImageRefused or
        ImageUnavailable."""
        ...


class AvatarEncoder(Protocol):
    def encode(self, data: bytes) -> bytes:
        """`data` as a square WebP of AVATAR_SIZE pixels, with no metadata.

        Raises UnsupportedFileType when `data` does not decode as an image.
        """
        ...
