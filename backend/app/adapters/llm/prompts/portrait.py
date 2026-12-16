"""The portrait prompt (ADR-0036 decision 3). The GM edits only the description; the
frame around it is fixed here, so every image request says the same thing about
fiction, lettering and framing."""

PROMPT_ID = "portrait"
VERSION = "1"

# One line per app.ports.images.PORTRAIT_STYLES key: what the model is told.
STYLES = {
    "painterly": "Painterly fantasy illustration, soft brushwork, muted palette",
    "ink": "Ink and wash drawing, strong linework, limited colour",
    "watercolour": "Loose watercolour sketch on textured paper",
}
ASPECT_RATIO = "3:4"


def compose(description: str, style: str) -> str:
    return (
        "Head-and-shoulders portrait of a fictional tabletop roleplaying game "
        f"character. {STYLES[style]}. No text, letters, captions, borders or "
        f"watermarks.\n\nCharacter: {description}"
    )
