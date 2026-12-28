from __future__ import annotations

import os

# Settings read the real .env too. The tests must never write to the real Discord channel
# or call a real model.
os.environ["ALERTS_DISCORD_WEBHOOK_URL"] = ""
for provider in ("GEMINI", "OPENAI", "GROQ", "OPENROUTER"):
    os.environ[f"{provider}_API_KEY"] = "not-a-real-key"
