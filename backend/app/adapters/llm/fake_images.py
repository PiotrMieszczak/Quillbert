import base64

from app.ports.images import GeneratedImage, ImageRefused

# A 1x1 PNG. Enough for every path that checks the bytes.
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


class FakeImages:
    """Deterministic image adapter. No network. A description containing `REFUSE`
    is declined, as a provider's filter would."""

    model = "fake-image"

    def __init__(self) -> None:
        self.calls: list[tuple[str, str]] = []
        self.settings: list[str | None] = []

    def portrait(
        self, *, description: str, style: str, setting: str | None = None
    ) -> GeneratedImage:
        self.calls.append((description, style))
        self.settings.append(setting)
        if "REFUSE" in description:
            raise ImageRefused("the image model declined this description")
        return GeneratedImage(
            data=PNG, media_type="image/png", model=self.model, cost_usd=None
        )
