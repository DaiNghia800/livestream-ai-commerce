"""
Gemini AI REST client using standard library only (urllib.request).

Handles:
  - API key from GEMINI_API_KEY environment variable (header x-goog-api-key)
  - Model from GEMINI_MODEL environment variable (not hardcoded)
  - Pure REST generateContent via urllib.request
  - Vietnamese livestream comment purchase intent parsing
  - Strict hand-validation of response schema
  - In-process rate limiting (GEMINI_MIN_INTERVAL_SECONDS, default 8.0s) without sleeping
  - No result cache: every call goes to the network. A cache keyed without the
    livestream session_id would share answers across sessions (different
    product lists), so it was removed until callers pass session_id through.
  - Typed AIParsingError exceptions for clean error classification
"""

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
# gemini-2.5-flash is past its 2026-12-01 shutdown date; Google routes it to this model.
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_MIN_INTERVAL = 8.0
REQUEST_TIMEOUT_SECONDS = 10.0

# In-process rate limiter tracker
_last_request_time: float = 0.0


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


def _check_rate_limit():
    """Enforce minimum interval between requests in this process without sleeping.

    Giữ khoảng cách mặc định 8 s giữa hai lời gọi (~7,5 request/phút) để nằm
    dưới giới hạn request/phút của gói free Gemini cho model flash. Gọi quá
    sớm thì không chờ (Lambda tính tiền theo thời gian chạy) mà báo
    ai_rate_limit để parse_intent quay về regex.
    Hạn chế: bộ đếm chỉ nằm trong một process; nhiều Lambda chạy song song
    không chia sẻ nó (xem docs/40-defects/TECH_DEBT.md, TD-12).
    """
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
    """Reset the rate limit tracker (for testing). Name kept for existing callers."""
    global _last_request_time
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
        session_id: Optional livestream session ID. Currently unused (no cache).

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

    # 2. Check Rate Limit (no sleep)
    _check_rate_limit()

    # 3. Build Request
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

    # 4. Execute Request (strictly 1 attempt, no retries)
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

    # 5. Parse and Validate Response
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

    return result
