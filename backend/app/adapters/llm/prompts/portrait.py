"""The portrait prompt (ADR-0036 decision 3). The GM edits only the description; the
frame around it is fixed here, so every image request says the same thing about
fiction, lettering and framing."""

PROMPT_ID = "portrait"
VERSION = "2"

# One line per app.ports.images.PORTRAIT_STYLES key: what the model is told.
STYLES = {
    "painterly": "Painterly illustration, soft brushwork, muted palette",
    "ink": "Ink and wash drawing, strong linework, limited colour",
    "watercolour": "Loose watercolour sketch on textured paper",
}
ASPECT_RATIO = "3:4"


def compose(description: str, style: str, setting: str | None = None) -> str:
    # The game names the genre: a Traveller character is far-future science
    # fiction, not fantasy (#234). The style lines name no genre.
    game = f" from {setting}" if setting else ""
    return (
        "Head-and-shoulders portrait of a fictional tabletop roleplaying game "
        f"character{game}, in that game's setting and genre. {STYLES[style]}. No "
        "text, letters, captions, borders or watermarks.\n\n"
        f"Character: {description}"
    )
