from __future__ import annotations

import io

import pypdfium2 as pdfium
import pytest
from PIL import Image

from app.application.services.reading.image import prepare_image
from app.core.exceptions import BadFileError
from tests.unit.fakes import picture

ORIENTATION, GPS = 0x0112, 0x8825


def pdf(pages: int) -> bytes:
    document = pdfium.PdfDocument.new()
    for _ in range(pages):
        document.new_page(200, 100)
    out = io.BytesIO()
    document.save(out)
    return out.getvalue()


def test_a_normal_picture_is_sent_as_it_is():
    data = picture("PNG")
    assert prepare_image(data).data == data
    assert prepare_image(data).media_type == "image/png"


def test_a_phone_photo_is_turned_upright_and_loses_its_location():
    exif = Image.Exif()
    exif[ORIENTATION] = 6
    exif.get_ifd(GPS)[1] = "N"
    result = prepare_image(picture("JPEG", size=(60, 40), exif=exif))
    opened = Image.open(io.BytesIO(result.data))
    assert opened.size == (40, 60)
    assert not opened.getexif()


def test_other_picture_types_become_jpeg():
    assert prepare_image(picture("WEBP")).media_type == "image/jpeg"


def test_a_one_page_pdf_becomes_a_picture():
    result = prepare_image(pdf(1))
    assert result.media_type == "image/jpeg"
    assert Image.open(io.BytesIO(result.data)).width > 500


@pytest.mark.parametrize("data", [b"", b"hello", b"%PDF-broken", pdf(2), picture()[:40]])
def test_files_we_cannot_use(data):
    with pytest.raises(BadFileError):
        prepare_image(data)
