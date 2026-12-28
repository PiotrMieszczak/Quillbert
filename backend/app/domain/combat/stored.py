"""Reading a combatant back from its stored JSON: bad values are refused in words the GM
can act on, whichever rules pack reads them."""

from app.domain.shared import ValidationFailed


def whole(raw: dict, key: str, default: int, lo: int, hi: int, who: str) -> int:
    value = raw.get(key, default)
    if isinstance(value, bool) or not isinstance(value, int) or not lo <= value <= hi:
        raise ValidationFailed(f"{who}: {key} must be a whole number {lo} to {hi}")
    return value


def text(raw: dict, key: str, who: str, limit: int = 120) -> str:
    value = raw.get(key, "")
    if not isinstance(value, str) or len(value) > limit:
        raise ValidationFailed(f"{who}: {key} must be text of at most {limit} letters")
    return value.strip()


def texts(raw: dict, key: str, who: str) -> list[str]:
    value = raw.get(key) or []
    if not isinstance(value, list) or len(value) > 30:
        raise ValidationFailed(f"{who}: {key} must be a list of at most 30 items")
    return [text({"v": v}, "v", who) for v in value if str(v).strip()]
