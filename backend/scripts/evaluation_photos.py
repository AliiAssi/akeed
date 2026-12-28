"""The photos of ai/evaluation are not in git. This keeps a copy of them in the R2 bucket.

    uv run python -m scripts.evaluation_photos upload
    uv run python -m scripts.evaluation_photos download   # on a new computer

It never changes a photo that is already there, on either side: it stops and names it.
"""

from __future__ import annotations

import hashlib
import sys
from pathlib import Path

from app.core.config import load_settings_or_exit
from app.infrastructure.storage.r2_file_storage import r2_client

HERE = Path(__file__).resolve().parents[2] / "ai" / "evaluation"
FOLDERS = ("akeed_practice/images", "akeed_testset/images")


def md5(data: bytes) -> str:
    return hashlib.md5(data, usedforsecurity=False).hexdigest()


def main(action: str, client=None, bucket: str = "", here: Path = HERE) -> None:
    if client is None:
        settings = load_settings_or_exit()
        if not settings.R2_BUCKET:
            sys.exit("The R2_... lines are missing in .env")
        client, bucket = r2_client(settings), settings.R2_BUCKET

    mine = {
        f"evaluation/{path.relative_to(here).as_posix()}": path
        for folder in FOLDERS
        for path in (here / folder).glob("*.png")
    }
    pages = client.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix="evaluation/")
    # For a file sent in one piece, the ETag is its MD5
    stored = {f["Key"]: f["ETag"].strip('"') for page in pages for f in page.get("Contents", [])}

    different = [key for key in mine.keys() & stored if md5(mine[key].read_bytes()) != stored[key]]
    if different:
        sys.exit(f"Not the same here and in R2, so nothing was copied: {sorted(different)}")

    if action == "upload":
        todo = sorted(mine.keys() - stored)
        for key in todo:
            client.put_object(
                Bucket=bucket, Key=key, Body=mine[key].read_bytes(), ContentType="image/png"
            )
    else:
        todo = sorted(stored.keys() - mine)
        for key in todo:
            data = client.get_object(Bucket=bucket, Key=key)["Body"].read()
            if md5(data) != stored[key]:
                sys.exit(f"{key} arrived damaged. Run the same command again.")
            path = here / key.removeprefix("evaluation/")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    print(f"{action}: {len(todo)} photos copied, {len(mine.keys() & stored)} were already there")


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in ("upload", "download"):
        sys.exit(__doc__)
    main(sys.argv[1])
