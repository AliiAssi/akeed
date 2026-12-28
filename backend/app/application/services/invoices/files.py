from __future__ import annotations

from app.core.exceptions import BadFileError

_SIGNATURES = {
    b"\x89PNG\r\n\x1a\n": "image/png",
    b"\xff\xd8\xff": "image/jpeg",
    b"%PDF": "application/pdf",
}


def file_type(data: bytes) -> str:
    """What the file really is, from its first bytes and never from its name."""
    for signature, media_type in _SIGNATURES.items():
        if data.startswith(signature):
            return media_type
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[4:8] == b"ftyp" and data[8:12] in (b"heic", b"heix", b"mif1", b"hevc"):
        raise BadFileError("iPhone HEIC photos are not supported yet, please send a JPEG")
    raise BadFileError("Please send a photo (JPEG, PNG or WebP) or a PDF")
