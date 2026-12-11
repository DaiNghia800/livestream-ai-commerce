"""
catalogue.py — Product list of a livestream, fetched from Commerce.

Commerce stays the source of truth; the worker only reads the public
endpoint GET /api/livestreams/{id}/products and keeps a short cache so a
busy session does not hit Commerce for every comment. Any failure yields an
empty list: the AI still runs, just without the name → code mapping.
"""

import json
import logging
import os
import time
from typing import Any
import urllib.error
import urllib.request

logger = logging.getLogger(__name__)

# Danh m\u1ee5c c\u1ee7a m\u1ed9t phi\u00ean \u00edt \u0111\u1ed5i; 60 s l\u00e0 \u0111\u1ee7 \u0111\u1ec3 shop th\u00eam s\u1ea3n ph\u1ea9m gi\u1eefa live
# m\u00e0 v\u1eabn kh\u00f4ng g\u1ecdi Commerce cho t\u1eebng b\u00ecnh lu\u1eadn.
CACHE_TTL_SECONDS = 60.0
REQUEST_TIMEOUT_SECONDS = 3.0

_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}


def commerce_api_url() -> str:
    """Base URL of Commerce, without trailing slash."""
    return (os.environ.get("COMMERCE_API_URL") or "http://localhost:8000").rstrip("/")


def fetch_catalogue(session_id: str) -> list[dict[str, Any]]:
    """Products attached to the livestream, or [] when Commerce is unreachable."""
    now = time.time()
    cached = _cache.get(session_id)
    if cached and now - cached[0] < CACHE_TTL_SECONDS:
        return cached[1]

    url = f"{commerce_api_url()}/api/livestreams/{session_id}/products"
    req = urllib.request.Request(url, headers={"User-Agent": "ai-worker/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            body = response.read().decode("utf-8")
            data = json.loads(body).get("data", [])
            items = [p for p in data if isinstance(p, dict)]
    except Exception as e:  # m\u1ea1ng, 4xx/5xx, JSON h\u1ecfng: AI v\u1eabn ch\u1ea1y, ch\u1ec9 thi\u1ebfu danh m\u1ee5c
        logger.warning(
            "Catalogue unavailable for %s (%s); AI runs without it",
            session_id,
            type(e).__name__,
        )
        items = []

    _cache[session_id] = (now, items)
    return items


def clear_cache() -> None:
    """Forget every cached catalogue (tests)."""
    _cache.clear()
