def clean(value: object, limit: int = 120) -> str | None:
    """Text the browser sent, on one line and cut short; None when it is not text."""
    if not isinstance(value, str) or not value.strip():
        return None
    return " ".join(value.split())[:limit]
