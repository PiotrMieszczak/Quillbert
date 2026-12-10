import io

from PIL import Image, ImageOps, UnidentifiedImageError

from app.domain.profiles import AVATAR_SIZE
from app.domain.shared import UnsupportedFileType

# 2 MB of compressed PNG can still declare a huge canvas; refuse it before decoding.
MAX_PIXELS = 40_000_000


class PillowAvatarEncoder:
    """Decodes the upload and writes a fresh WebP, so no EXIF or other metadata from
    the original survives."""

    def encode(self, data: bytes) -> bytes:
        try:
            with Image.open(io.BytesIO(data)) as image:
                if image.width * image.height > MAX_PIXELS:
                    raise UnsupportedFileType("avatar is too large to process")
                # Apply the camera's rotation before its EXIF is dropped.
                upright = ImageOps.exif_transpose(image)
                square = ImageOps.fit(
                    upright.convert("RGBA"),
                    (AVATAR_SIZE, AVATAR_SIZE),
                    Image.Resampling.LANCZOS,
                )
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
            raise UnsupportedFileType("avatar could not be read as an image") from error
        out = io.BytesIO()
        square.save(out, format="WEBP", quality=85)
        return out.getvalue()
