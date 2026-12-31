"""
Tests for gemini_rest.py verifying pure standard library REST client.

Verifies:
  - Successful REST call parsing via mock urllib.request.urlopen
  - 429 rate limit error mapping and header/status handling
  - Timeout mapping
  - Broken / invalid JSON handling
  - No result cache: two sessions with the same comment each call the network
  - GEMINI_MIN_INTERVAL_SECONDS enforcement (skips AI without sleep)
  - Isolated environment verification (gemini_rest works without gemini_client)
"""

import io
import json
import socket
from unittest.mock import MagicMock, patch
import urllib.error
import urllib.request

import pytest

from ai_errors import AIParsingError
import gemini_rest


@pytest.fixture(autouse=True)
def reset_gemini_rest():
    """Reset rate limiter and cache between tests."""
    gemini_rest.clear_cache()
    yield
    gemini_rest.clear_cache()


def _mock_http_response(status_code: int, body_dict: dict) -> MagicMock:
    """Helper to create a mock HTTP response context manager."""
    resp = MagicMock()
    resp.status = status_code
    resp.getcode.return_value = status_code
    resp.read.return_value = json.dumps(body_dict).encode("utf-8")
    resp.__enter__.return_value = resp
    return resp


def test_missing_api_key_raises_configuration_error(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with pytest.raises(AIParsingError) as exc_info:
        gemini_rest.parse_with_gemini("Chốt A12 2 cái")
    assert exc_info.value.error_type == "ai_configuration"
    assert "GEMINI_API_KEY" in exc_info.value.message


def test_successful_generate_content(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")
    monkeypatch.setenv("GEMINI_MODEL", "custom-model-123")

    ai_json = {
        "has_intent": True,
        "kind": "purchase",
        "items": [
            {"product_code": "A12", "quantity": 2, "color": "đen", "size": "M"}
        ],
        "product_code": None,
        "quantity": None,
        "color": None,
        "size": None,
    }
    body = {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": json.dumps(ai_json)}],
                    "role": "model",
                },
                "finishReason": "STOP",
            }
        ]
    }

    mock_resp = _mock_http_response(200, body)
    with patch("urllib.request.urlopen", return_value=mock_resp) as mock_urlopen:
        result = gemini_rest.parse_with_gemini("Chốt A12 màu đen size M 2 cái")

        assert mock_urlopen.call_count == 1
        req = mock_urlopen.call_args.args[0]
        # Verify URL uses configured model
        assert "models/custom-model-123:generateContent" in req.full_url
        # Verify API key is in header, NOT in URL
        assert "key=" not in req.full_url
        assert req.headers["X-goog-api-key"] == "test-api-key"
        assert req.headers["Content-type"] == "application/json"

        # Verify parsed result contract
        assert result["has_intent"] is True
        assert result["kind"] == "purchase"
        assert result["product_code"] == "A12"
        assert result["quantity"] == 2
        assert result["color"] == "đen"
        assert result["size"] == "M"
        assert len(result["items"]) == 1


def test_429_rate_limit_raises_ai_rate_limit(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")

    err = urllib.error.HTTPError(
        url="https://generativelanguage.googleapis.com",
        code=429,
        msg="Too Many Requests",
        hdrs={},
        fp=io.BytesIO(b'{"error": {"code": 429, "status": "RESOURCE_EXHAUSTED"}}'),
    )

    with patch("urllib.request.urlopen", side_effect=err):
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
        assert exc_info.value.error_type == "ai_rate_limit"


def test_timeout_raises_ai_timeout(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")

    with patch("urllib.request.urlopen", side_effect=TimeoutError("Request timed out")):
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
        assert exc_info.value.error_type == "ai_timeout"


def test_urlerror_timeout_raises_ai_timeout(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")

    err = urllib.error.URLError(reason=socket.timeout("timed out"))
    with patch("urllib.request.urlopen", side_effect=err):
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
        assert exc_info.value.error_type == "ai_timeout"


def test_invalid_json_response_raises_ai_invalid_response(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")

    # Body has malformed candidates text
    body = {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": "NOT_JSON_AT_ALL"}],
                    "role": "model",
                }
            }
        ]
    }
    mock_resp = _mock_http_response(200, body)
    with patch("urllib.request.urlopen", return_value=mock_resp):
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
        assert exc_info.value.error_type == "ai_invalid_response"


def _intent_body(product_code: str) -> dict:
    ai_json = {
        "has_intent": True,
        "kind": "purchase",
        "items": [{"product_code": product_code, "quantity": 1, "color": None, "size": None}],
    }
    return {"candidates": [{"content": {"parts": [{"text": json.dumps(ai_json)}]}}]}


def test_two_sessions_same_comment_do_not_share_result(monkeypatch):
    """No cache: each session's comment goes to the network and gets its own answer."""
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")
    monkeypatch.setenv("GEMINI_MIN_INTERVAL_SECONDS", "0")

    responses = [_mock_http_response(200, _intent_body("A12")),
                 _mock_http_response(200, _intent_body("B34"))]
    with patch("urllib.request.urlopen", side_effect=responses) as mock_urlopen:
        r1 = gemini_rest.parse_with_gemini("chốt áo đen 1 cái", session_id="sess-1")
        r2 = gemini_rest.parse_with_gemini("chốt áo đen 1 cái", session_id="sess-2")

    assert mock_urlopen.call_count == 2
    assert r1["product_code"] == "A12"
    assert r2["product_code"] == "B34"


def test_min_interval_violation_skips_without_sleep(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")
    monkeypatch.setenv("GEMINI_MIN_INTERVAL_SECONDS", "5.0")

    ai_json = {
        "has_intent": True,
        "kind": "purchase",
        "items": [{"product_code": "A12", "quantity": 1, "color": None, "size": None}],
    }
    body = {"candidates": [{"content": {"parts": [{"text": json.dumps(ai_json)}]}}]}
    mock_resp = _mock_http_response(200, body)

    with patch("urllib.request.urlopen", return_value=mock_resp):
        # Call 1 succeeds
        gemini_rest.parse_with_gemini("Comment 1", session_id="sess-1")

        # Call 2 immediately afterwards with different content fails with ai_rate_limit (no sleep)
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Comment 2", session_id="sess-1")
        assert exc_info.value.error_type == "ai_rate_limit"


def test_isolated_rest_fallback_to_regex_on_lambda(monkeypatch):
    """Verify that when gemini_client is absent, parse_purchase_intent falls back to regex."""
    import parse_intent

    # Simulate gemini_client being unimportable
    with patch.dict("sys.modules", {"gemini_client": None}):
        # Mock gemini_rest.parse_with_gemini to raise 429 rate limit
        with patch("gemini_rest.parse_with_gemini", side_effect=AIParsingError("ai_rate_limit", "429")):
            # A low confidence comment that would go to AI
            result = parse_intent.parse_purchase_intent("lấy A12 2 cái", use_ai=True)
            # Must fall back to regex without throwing exception
            assert result["decision"] == "needs_clarification"
            assert result["error_type"] == "ai_unavailable"


# --- M11.5: các nhánh phân loại lỗi còn thiếu (bảng quyết định HTTP → error_type) ---

def _http_error(code: int, body: bytes = b"{}") -> urllib.error.HTTPError:
    return urllib.error.HTTPError(
        url="https://generativelanguage.googleapis.com",
        code=code, msg="error", hdrs={}, fp=io.BytesIO(body),
    )


@pytest.mark.parametrize("value", ["-1", "abc"])
def test_invalid_min_interval_is_configuration_error(monkeypatch, value):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")
    monkeypatch.setenv("GEMINI_MIN_INTERVAL_SECONDS", value)
    with patch("urllib.request.urlopen") as mock_urlopen:
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
    assert exc_info.value.error_type == "ai_configuration"
    mock_urlopen.assert_not_called()


@pytest.mark.parametrize(("code", "expected"), [
    (401, "ai_authentication"),
    (403, "ai_authentication"),
    (408, "ai_transient"),
    (500, "ai_transient"),
    (599, "ai_transient"),
    (400, "ai_configuration"),
    (404, "ai_configuration"),
    (600, "ai_configuration"),
])
def test_http_status_maps_to_error_type(monkeypatch, code, expected):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")
    with patch("urllib.request.urlopen", side_effect=_http_error(code)):
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
    assert exc_info.value.error_type == expected


def test_resource_exhausted_body_is_rate_limit_even_without_429(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")
    err = _http_error(400, b'{"error": {"status": "RESOURCE_EXHAUSTED"}}')
    with patch("urllib.request.urlopen", side_effect=err):
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
    assert exc_info.value.error_type == "ai_rate_limit"


def test_unreadable_error_body_still_classifies_by_status(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")
    err = _http_error(503)
    err.read = MagicMock(side_effect=OSError("body lost"))
    with patch("urllib.request.urlopen", side_effect=err):
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
    assert exc_info.value.error_type == "ai_transient"


def test_urlerror_without_timeout_is_network_error(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")
    err = urllib.error.URLError(reason=ConnectionRefusedError("refused"))
    with patch("urllib.request.urlopen", side_effect=err):
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
    assert exc_info.value.error_type == "ai_network"


def test_unexpected_exception_is_network_error_with_type_only(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")
    with patch("urllib.request.urlopen", side_effect=RuntimeError("secret detail")):
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
    assert exc_info.value.error_type == "ai_network"
    assert "RuntimeError" in exc_info.value.message
    assert "secret detail" not in exc_info.value.message


@pytest.mark.parametrize("body", [
    {},
    {"candidates": []},
    {"candidates": "not-a-list"},
    {"candidates": [{"content": {"parts": [{"text": ""}]}}]},
    {"candidates": [{"content": {"parts": [{}]}}]},
    {"candidates": [{"content": {"parts": [{"text": "not json"}]}}]},
])
def test_malformed_candidates_raise_invalid_response(monkeypatch, body):
    monkeypatch.setenv("GEMINI_API_KEY", "test-api-key")
    with patch("urllib.request.urlopen", return_value=_mock_http_response(200, body)):
        with pytest.raises(AIParsingError) as exc_info:
            gemini_rest.parse_with_gemini("Chốt A12")
    assert exc_info.value.error_type == "ai_invalid_response"
