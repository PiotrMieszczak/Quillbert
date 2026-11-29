from typing import Protocol


class SecretBox(Protocol):
    """Encrypts a secret for storage with a key from the environment (ADR-0031
    decision 9). Neither side ever logs the plain value."""

    def seal(self, secret: str) -> str: ...

    def open(self, sealed: str) -> str:
        """Raises ValueError when the value was sealed under another key."""
        ...
