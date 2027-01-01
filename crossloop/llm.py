"""Small Gemini client: JSON replies, rate-limit handling, and a disk cache so runs can resume."""
import hashlib
import json
import re
import threading
import time
import urllib.error
import urllib.request

from .config import CACHE, secret

API = "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent"
_lock = threading.Lock()
_next_call = {}
MIN_GAP = 4.2  # seconds between calls to one model, to stay inside free-tier limits
calls = {}


class QuotaExhausted(RuntimeError):
    """The daily quota is used up. Cached work is kept, so the same command can be run again later."""


def _wait_turn(model):
    with _lock:
        start = max(time.time(), _next_call.get(model, 0))
        _next_call[model] = start + MIN_GAP
    time.sleep(max(0, start - time.time()))


def ask(model: str, prompt: str, schema: dict, temperature: float = 0.7, salt: str = ""):
    """Ask for JSON matching `schema`. `salt` separates repeat samples of the same prompt in the cache."""
    key = hashlib.sha256(json.dumps([model, prompt, schema, temperature, salt]).encode()).hexdigest()[:32]
    path = CACHE / "llm" / f"{key}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    body = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": temperature, "responseMimeType": "application/json", "responseSchema": schema},
    }).encode()
    error = ""
    for attempt in range(6):
        _wait_turn(model)
        request = urllib.request.Request(API.format(model), data=body, headers={
            "x-goog-api-key": secret("GEMINI_API_KEY"), "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                reply = json.load(response)
            calls[model] = calls.get(model, 0) + 1
            parts = reply["candidates"][0]["content"]["parts"]
            result = json.loads("".join(p.get("text", "") for p in parts if not p.get("thought")))
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
            return result
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")
            error = f"HTTP {e.code}: {detail[:300]}"
            if e.code == 429 and "PerDay" in detail:
                raise QuotaExhausted(f"Daily quota for {model} is used up. Run the same command later to resume.")
            if e.code not in (429, 500, 502, 503, 504):
                raise RuntimeError(f"Gemini {model}: {error}")
            hint = re.search(r'"retryDelay":\s*"([\d.]+)s"', detail)
            time.sleep(min(65, float(hint.group(1)) + 1) if hint else min(20, 3 * 2 ** attempt))
        except (KeyError, IndexError, ValueError, TimeoutError, urllib.error.URLError) as e:
            error = f"{type(e).__name__}: {e}"
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"Gemini {model} failed after retries: {error}")
