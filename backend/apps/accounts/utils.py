from io import BytesIO
import base64
import re
from uuid import uuid4

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from PIL import Image, UnidentifiedImageError

ALLOWED_FORMATS = {"PNG", "JPEG", "WEBP"}
DATA_URL_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp);base64,(.+)$", re.IGNORECASE | re.DOTALL)


def normalize_uploaded_image(uploaded_file, max_dim: int = 1280, max_bytes: int = 5 * 1024 * 1024, prefix: str = "img"):
    """Validate and resize an uploaded image file cleanly into a compressed JPEG/PNG ContentFile."""
    if not uploaded_file:
        return None
    if getattr(uploaded_file, "size", 0) > max_bytes:
        raise ValidationError("Image must be smaller than 5 MB.")

    try:
        img = Image.open(uploaded_file)
        img.verify()
        uploaded_file.seek(0)
        img = Image.open(uploaded_file)
    except (UnidentifiedImageError, OSError, ValueError):
        raise ValidationError("Only valid PNG, JPG, or WEBP images are supported.")

    if img.format not in ALLOWED_FORMATS:
        raise ValidationError("Only PNG, JPG, or WEBP images are supported.")

    img.thumbnail((max_dim, max_dim))
    output = BytesIO()
    if img.mode in ("RGBA", "LA", "P") and img.format == "PNG":
        img.save(output, format="PNG", optimize=True)
        ext = "png"
    else:
        if img.mode != "RGB":
            img = img.convert("RGB")
        img.save(output, format="JPEG", quality=85, optimize=True)
        ext = "jpg"

    return ContentFile(output.getvalue(), name=f"{prefix}_{uuid4().hex[:12]}.{ext}")


def decode_base64_image(data_url: str, max_dim: int = 1280, prefix: str = "migrated"):
    """Convert a legacy Base64 data URL from Node.js into a Django ContentFile."""
    if not data_url or not isinstance(data_url, str):
        return None
    match = DATA_URL_RE.match(data_url.strip())
    if not match:
        return None
    try:
        raw = base64.b64decode(match.group(2))
        bio = BytesIO(raw)
        return normalize_uploaded_image(bio, max_dim=max_dim, max_bytes=10 * 1024 * 1024, prefix=prefix)
    except Exception:
        return None
