"""Fixed settings. Nothing in here changes between rounds."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
RUNS = ROOT / "runs"

SIZE, WORDS = 9, 8
TARGET = (5, 6)
TOPICS = ("sports", "entertainment", "current_affairs")
PERSONAS = {
    "sports_fan": {"topic": "sports", "limit": 3, "about": "cricket, football and other sports"},
    "entertainment_fan": {"topic": "entertainment", "limit": 4, "about": "films, music and celebrities"},
    "current_affairs_fan": {"topic": "current_affairs", "limit": 6, "about": "politics, business and tech"},
}
LEARNING_DAYS = ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"]

CREATOR_MODEL = "gemini-3.5-flash-lite"
PLAYER_MODEL = "gemini-3.1-flash-lite"  # a different model, so the creator cannot rely on shared habits


def secret(name: str) -> str:
    """Read a key from .env, so a stale system-wide key is never used by accident. Render has no .env file,
    so there, and only there, keys come from its environment settings."""
    if os.environ.get("RENDER") and os.environ.get(name):
        return os.environ[name]
    path = ROOT / ".env"
    if path.exists():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            key, sep, value = line.partition("=")
            if sep and key.strip() == name and value.strip():
                return value.strip().strip("\"'")
    raise SystemExit(f"{name} is missing. Copy .env.example to .env and fill it in.")
