from __future__ import annotations

import io
import re

import pytest
from botocore.exceptions import ClientError
from pydantic import ValidationError

from app.core.config import Settings
from app.core.container import Container
from app.core.registry import configure
from app.infrastructure.storage.ifile_storage import IFileStorage
from app.infrastructure.storage.local_file_storage import LocalFileStorage
from app.infrastructure.storage.r2_file_storage import R2FileStorage
from scripts.evaluation_photos import main, md5

R2 = {
    "R2_ACCOUNT_ID": "account",
    "R2_BUCKET": "bucket",
    "R2_ACCESS_KEY_ID": "id",
    "R2_SECRET_ACCESS_KEY": "secret",
}


def settings(**changes) -> Settings:
    base = {
        "DATABASE_URL": "postgresql://x/y",
        "JWT_SECRET": "x" * 32,
        "INTERNAL_API_KEY": "k" * 16,
    }
    return Settings(_env_file=None, **{**base, **changes})


class FakeR2:
    """The few calls we make, kept in a dict."""

    def __init__(self) -> None:
        self.files: dict[str, bytes] = {}
        self.broken = False

    def put_object(self, *, Bucket, Key, Body, ContentType=None):
        assert Bucket == "bucket"
        self.files[Key] = Body

    def get_object(self, *, Bucket, Key):
        if self.broken:
            raise ClientError({"Error": {"Code": "InternalError"}}, "GetObject")
        if Key not in self.files:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        return {"Body": io.BytesIO(self.files[Key])}

    def delete_object(self, *, Bucket, Key):
        self.files.pop(Key, None)

    def get_paginator(self, _):
        return self

    def paginate(self, *, Bucket, Prefix):
        names = sorted(name for name in self.files if name.startswith(Prefix))
        yield {}  # an empty bucket has no "Contents"
        for name in names:
            yield {"Contents": [{"Key": name, "ETag": f'"{md5(self.files[name])}"'}]}


async def test_photos_are_kept_in_r2():
    files = R2FileStorage(settings(**R2))
    assert files._client.meta.endpoint_url == "https://account.r2.cloudflarestorage.com"
    r2 = files._client = FakeR2()

    key = await files.save(b"photo")
    assert re.fullmatch(r"[0-9a-f]{32}", key)
    assert list(r2.files) == [f"uploads/{key}"]
    assert await files.read(key) == b"photo"
    await files.delete(key)
    await files.delete(key)
    assert await files.read(key) is None

    r2.broken = True  # R2 has a problem: that is not the same as "no photo"
    with pytest.raises(ClientError):
        await files.read(key)


def test_r2_is_used_only_when_it_is_set():
    def storage(**changes) -> IFileStorage:
        container = Container()
        configure(container, settings(**changes))
        return container.resolve(IFileStorage)

    assert isinstance(storage(), LocalFileStorage)
    assert isinstance(storage(**R2), R2FileStorage)
    with pytest.raises(ValidationError, match="R2 also needs R2_BUCKET"):
        settings(**{**R2, "R2_BUCKET": ""})


def test_the_evaluation_photos_go_up_and_come_back(tmp_path, capsys):
    here, there = tmp_path / "old", tmp_path / "new"
    for name in ("akeed_practice/images/a.png", "akeed_testset/images/b.png"):
        (here / name).parent.mkdir(parents=True)
        (here / name).write_bytes(name.encode())
    (here / "akeed_testset/answers.jsonl").write_text("stays here")
    r2 = FakeR2()

    main("upload", r2, "bucket", here)
    main("upload", r2, "bucket", here)
    out = capsys.readouterr().out
    assert "2 photos copied, 0" in out
    assert "0 photos copied, 2" in out

    main("download", r2, "bucket", there)
    copied = sorted(p.relative_to(there).as_posix() for p in there.rglob("*") if p.is_file())
    assert copied == ["akeed_practice/images/a.png", "akeed_testset/images/b.png"]
    assert (there / copied[0]).read_bytes() == (here / copied[0]).read_bytes()


@pytest.mark.parametrize("action", ["upload", "download"])
def test_a_different_photo_is_never_replaced(tmp_path, action):
    photo = tmp_path / "akeed_testset/images/b.png"
    photo.parent.mkdir(parents=True)
    photo.write_bytes(b"mine")
    r2 = FakeR2()
    r2.files = {"evaluation/akeed_testset/images/b.png": b"another"}
    with pytest.raises(SystemExit, match=r"images/b\.png"):
        main(action, r2, "bucket", tmp_path)
    assert photo.read_bytes() == b"mine"
    assert list(r2.files.values()) == [b"another"]
