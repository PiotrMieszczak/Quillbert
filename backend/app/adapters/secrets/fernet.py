from cryptography.fernet import Fernet, InvalidToken


class FernetBox:
    """SecretBox with Fernet (AES-128-CBC + HMAC). The key is a urlsafe base64
    32-byte value, made with `Fernet.generate_key()`; a malformed key fails here, at
    start-up, not on the first save."""

    def __init__(self, key: str) -> None:
        self._fernet = Fernet(key)

    def seal(self, secret: str) -> str:
        return self._fernet.encrypt(secret.encode()).decode()

    def open(self, sealed: str) -> str:
        try:
            return self._fernet.decrypt(sealed.encode()).decode()
        except InvalidToken as exc:
            raise ValueError("sealed under another key") from exc
