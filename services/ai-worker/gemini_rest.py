"""
Gemini AI REST client using standard library only (urllib.request).

Handles:
  - API key from GEMINI_API_KEY environment variable (header x-goog-api-key)
  - Model from GEMINI_MODEL environment variable (not hardcoded)
  - Pure REST generateContent via urllib.request
  - Vietnamese livestream comment purchase intent parsing
  - Strict hand-validation of response schema
  - In-process rate limiting (GEMINI_MIN_INTERVAL_SECONDS, default 8.0s) without sleeping
  - LRU memory cache by (session_id, normalized_content) with 120s TTL and max 256 items
  - Typed AIParsingError exceptions for clean error classification
"""

import collections
import json
import logging
import os
import socket
import time
from typing import Any
import urllib.error
import urllib.request

from ai_errors import AIParsingError
from prompt_text import (
    SYSTEM_PROMPT,
    build_user_prompt,
    to_result,
    validate_intent_dict,
)

logger = logging.getLogger(__name__)

# Default model if not specified in env
DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
DEFAULT_MIN_INTERVAL = 8.0
REQUEST_TIMEOUT_SECONDS = 10.0
CACHE_TTL_SECONDS = 120.0
CACHE_MAX_ENTRIES = 256

# In-process rate limiter tracker
_last_request_time: float = 0.0

# Cache: (session_id, normalized_content) -> (timestamp, result_dict)
_ai_cache: collections.OrderedDict[tuple[str, str], tuple[float, dict[str, Any]]] = collections.OrderedDict()


def get_gemini_model() -> str:
    """Read model from env GEMINI_MODEL, default to DEFAULT_GEMINI_MODEL."""
    model = os.environ.get("GEMINI_MODEL", "").strip()
    return model if model else DEFAULT_GEMINI_MODEL


def _get_min_interval() -> float:
    """Read minimum interval seconds from env."""
    val = os.environ.get("GEMINI_MIN_INTERVAL_SECONDS")
    if val is None:
        return DEFAULT_MIN_INTERVAL
    try:
        parsed = float(val)
        if parsed < 0:
            raise ValueError()
        return parsed
    except ValueError:
        raise AIParsingError("ai_configuration", "Invalid GEMINI_MIN_INTERVAL_SECONDS")


def _normalize_content(content: str) -> str:
    """Normalize comment content: lowercase, collapse whitespace."""
    return " ".join(content.strip().lower().split())


def _check_rate_limit():
    """Enforce minimum interval between requests in this process without sleeping."""
    global _last_request_time
    min_interval = _get_min_interval()
    now = time.monotonic()
    elapsed = now - _last_request_time
    if _last_request_time > 0 and elapsed < min_interval:
        logger.warning(
            "Rate limit interval not elapsed (elapsed=%.2fs, min=%.2fs); skipping AI",
            elapsed,
            min_interval,
        )
        raise AIParsingError("ai_rate_limit", "Gemini rate limit interval not elapsed")


def clear_cache() -> None:
    """Clear in-memory cache and reset rate limit tracker (for testing)."""
    global _last_request_time
    _ai_cache.clear()
    _last_request_time = 0.0


def _build_request_payload(content: str, catalogue: list[dict[str, Any]] | None) -> dict[str, Any]:
    user_prompt = build_user_prompt(content, catalogue)
    return {
        "systemInstruction": {
            "parts": [{"text": SYSTEM_PROMPT}]
        },
        "contents": [
            {
                "parts": [{"text": user_prompt}]
            }
        ],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
            "responseSchema": {
                "type": "OBJECT",
                "properties": {
                    "has_intent": {"type": "BOOLEAN"},
                    "kind": {
                        "type": "STRING",
                        "enum": ["purchase", "question", "other"],
                    },
                    "items": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "product_code": {"type": "STRING", "nullable": True},
                                "quantity": {"type": "INTEGER", "nullable": True},
                                "color": {"type": "STRING", "nullable": True},
                                "size": {"type": "STRING", "nullable": True},
                            },
                        },
                    },
                    "product_code": {"type": "STRING", "nullable": True},
                    "quantity": {"type": "INTEGER", "nullable": True},
                    "color": {"type": "STRING", "nullable": True},
                    "size": {"type": "STRING", "nullable": True},
                },
                "required": ["has_intent"],
            },
        },
    }


def parse_with_gemini(
    content: str,
    catalogue: list[dict[str, Any]] | None = None,
    *,
    session_id: str | None = None,
) -> dict[str, Any]:
    """
    Send a comment to Gemini AI via REST generateContent using urllib.request.

    Args:
        content: The validated, stripped comment text.
        catalogue: Optional catalogue list for product resolution.
        session_id: Optional livestream session ID for caching.

    Returns:
        Dict with has_intent, product_code, color, size, quantity, items, kind.

    Raises:
        AIParsingError: On missing configuration, HTTP failure, rate limit, timeout,
                        or schema validation error.
    """
    global _last_request_time

    # 1. Check API Key
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise AIParsingError(
            "ai_configuration",
            "GEMINI_API_KEY not set. Get one at https://aistudio.google.com/app/apikey",
        )

    # 2. Check Cache
    norm_content = _normalize_content(content)
    cache_key = (session_id or "", norm_content)
    now_mono = time.monotonic()
    if cache_key in _ai_cache:
        ts, cached_result = _ai_cache[cache_key]
        if now_mono - ts < CACHE_TTL_SECONDS:
            _ai_cache.move_to_end(cache_key)
            logger.debug("Cache hit for comment")
            return dict(cached_result)
        else:
            del _ai_cache[cache_key]

    # 3. Check Rate Limit (no sleep)
    _check_rate_limit()

    # 4. Build Request
    model = get_gemini_model()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload = _build_request_payload(content, catalogue)
    payload_bytes = json.dumps(payload).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=payload_bytes,
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        method="POST",
    )

    # 5. Execute Request (strictly 1 attempt, no retries)
    _last_request_time = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            status_code = response.status if hasattr(response, "status") else response.getcode()
            resp_body = response.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        status_code = e.code
        err_body = ""
        try:
            err_body = e.read().decode("utf-8", errors="replace")
        except Exception:
            pass

        # Check for 401 / 403
        if status_code in (401, 403):
            raise AIParsingError("ai_authentication", "Gemini authentication failed") from e

        # Check for 429
        if status_code == 429 or "RESOURCE_EXHAUSTED" in err_body:
            raise AIParsingError("ai_rate_limit", "Gemini rate limit exceeded") from e

        # Check for 408 / 5xx
        if status_code == 408 or 500 <= status_code < 600:
            raise AIParsingError("ai_transient", f"Gemini transient error (HTTP {status_code})") from e

        # Other 4xx
        raise AIParsingError("ai_configuration", f"Gemini rejected request (HTTP {status_code})") from e

    except urllib.error.URLError as e:
        reason = getattr(e, "reason", None)
        if isinstance(reason, (socket.timeout, TimeoutError)) or "timed out" in str(reason).lower():
            raise AIParsingError("ai_timeout", "Gemini request timed out") from e
        raise AIParsingError("ai_network", "Gemini network error") from e

    except (socket.timeout, TimeoutError) as e:
        raise AIParsingError("ai_timeout", "Gemini request timed out") from e

    except Exception as e:
        raise AIParsingError("ai_network", f"Unexpected communication error: {type(e).__name__}") from e

    # 6. Parse and Validate Response
    try:
        data = json.loads(resp_body)
    except json.JSONDecodeError as e:
        raise AIParsingError("ai_invalid_response", "AI returned invalid JSON") from e

    try:
        candidates = data.get("candidates")
        if not candidates or not isinstance(candidates, list):
            raise ValueError("Missing candidates in response")
        part = candidates[0].get("content", {}).get("parts", [{}])[0]
        text = part.get("text")
        if not text:
            raise ValueError("Missing text in response candidate")
        parsed_json = json.loads(text)
        validated = validate_intent_dict(parsed_json)
        result = to_result(validated)
    except (ValueError, KeyError, IndexError, json.JSONDecodeError) as e:
        raise AIParsingError("ai_invalid_response", f"AI returned invalid schema: {e}") from e

    # 7. Store in Cache
    if len(_ai_cache) >= CACHE_MAX_ENTRIES:
        _ai_cache.popitem(last=False)
    _ai_cache[cache_key] = (time.monotonic(), dict(result))

    return result
