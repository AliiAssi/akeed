from __future__ import annotations

import io

import pypdfium2 as pdfium
from PIL import Image, ImageOps

from app.application.dtos.vision_dto import ImageDTO
from app.core.exceptions import BadFileError

_MEDIA_TYPES = {"PNG": "image/png", "JPEG": "image/jpeg"}
_BIG_FILE = 3_000_000  # some services refuse bigger pictures
_MAX_PIXELS = 50_000_000
_PDF_SCALE = 200 / 72  # 200 dots per inch


def prepare_image(data: bytes) -> ImageDTO:
    """A picture the model can read: upright, not too heavy, and without the phone's GPS data."""
    if data.startswith(b"%PDF"):
        return _to_jpeg(_pdf_page(data))
    try:
        picture = Image.open(io.BytesIO(data))
        if picture.width * picture.height > _MAX_PIXELS:
            raise BadFileError("The picture is too large")
        picture.load()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        raise BadFileError("This file is not a picture or PDF we can open") from exc

    media_type = _MEDIA_TYPES.get(picture.format or "")
    if media_type and len(data) <= _BIG_FILE and not picture.getexif():
        return ImageDTO(data=data, media_type=media_type)
    return _to_jpeg(ImageOps.exif_transpose(picture))


def _pdf_page(data: bytes) -> Image.Image:
    try:
        document = pdfium.PdfDocument(data)
        pages = len(document)
        if pages == 1:
            page = document[0]
            width, height = page.get_size()
            if width * height * _PDF_SCALE**2 > _MAX_PIXELS:
                raise BadFileError("The PDF page is too large")
            return page.render(scale=_PDF_SCALE).to_pil()
    except pdfium.PdfiumError as exc:
        raise BadFileError("This PDF could not be opened") from exc
    raise BadFileError(f"Please upload one page per invoice (this PDF has {pages})")


def _to_jpeg(picture: Image.Image) -> ImageDTO:
    out = io.BytesIO()
    picture.convert("RGB").save(out, "JPEG", quality=92)
    return ImageDTO(data=out.getvalue(), media_type="image/jpeg")
