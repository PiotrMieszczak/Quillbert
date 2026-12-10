from typing import Protocol


class AvatarEncoder(Protocol):
    def encode(self, data: bytes) -> bytes:
        """`data` as a square WebP of AVATAR_SIZE pixels, with no metadata.

        Raises UnsupportedFileType when `data` does not decode as an image.
        """
        ...
