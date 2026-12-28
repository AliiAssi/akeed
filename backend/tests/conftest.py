from __future__ import annotations

import os

# Settings read the real .env too. The tests must never write to the real Discord channel or bucket.
os.environ["ALERTS_DISCORD_WEBHOOK_URL"] = ""
for name in ("ACCOUNT_ID", "BUCKET", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY"):
    os.environ[f"R2_{name}"] = ""
