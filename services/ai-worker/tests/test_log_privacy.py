"""Comment text must never reach the logs on any path that calls the AI (D-10).

Every provider entry point is mocked at its lowest level (openai_client,
gemini_client, gemini_rest) so the real routing in parse_intent runs, and
every outcome is covered: answer, fallback error, fatal error. Logs are
captured at DEBUG for all loggers.
"""

import json
import logging
from pathlib import Path
from unittest.mock import patch

import pytest

from ai_errors import AIParsingError
from parse_intent import parse_purchase_intent
from process_comment import process_comment_event

# Không có gạch nối: từ có gạch nối giờ được đọc là mã (D-13) và sẽ đổi luồng.
MARKER = "zzprivatecustomernote"
# Weak buy word + code + quantity: regex confidence is "low", so the AI is asked.
COMMENT = f"lấy A12 2 cái {MARKER}"
AI_REPLY = {"has_intent": True, "product_code": "A12", "color": None, "size": None, "quantity": 2}
CATALOGUE = [{"productCode": "A12", "skuCode": "A12-DEN-M", "productName": "Áo thun A12"}]
SESSION = "f1524476-ab92-40c7-b7ec-e61f946b87a9"

PROVIDERS = ["openai", "gemini_client", "gemini_rest"]
OUTCOMES = {
    "answer": {"return_value": AI_REPLY},
    "transient_error": {"side_effect": AIParsingError("ai_timeout", "timed out")},
    "fatal_error": {"side_effect": AIParsingError("ai_configuration", "bad key")},
}


def _provider_patches(provider, monkeypatch, outcome):
    """Route parse_intent to one provider and mock its network call."""
    if provider == "openai":
        monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
        return [patch("openai_client.parse_with_openai", **OUTCOMES[outcome])]
    if provider == "gemini_client":
        return [patch("gemini_client.parse_with_gemini", **OUTCOMES[outcome])]
    return [
        patch.dict("sys.modules", {"gemini_client": None}),
        patch("gemini_rest.parse_with_gemini", **OUTCOMES[outcome]),
    ]


def _run(callable_, provider, outcome, monkeypatch, caplog):
    patches = _provider_patches(provider, monkeypatch, outcome)
    mocks = [p.start() for p in patches]
    try:
        with caplog.at_level(logging.DEBUG):
            try:
                callable_()
            except AIParsingError:
                pass
    finally:
        for p in reversed(patches):
            p.stop()
    ai_mock = mocks[-1]
    assert ai_mock.called, "the AI path under test was not reached"
    return caplog.text


def _assert_no_comment(log_text):
    assert MARKER not in log_text
    assert COMMENT not in log_text


@pytest.mark.parametrize("outcome", list(OUTCOMES))
@pytest.mark.parametrize("provider", PROVIDERS)
@pytest.mark.parametrize("with_catalogue", [False, True])
def test_parser_ai_paths_never_log_comment(provider, outcome, with_catalogue, monkeypatch, caplog):
    if with_catalogue:
        monkeypatch.setattr("parse_intent.fetch_catalogue", lambda _sid: CATALOGUE)
        call = lambda: parse_purchase_intent(COMMENT, session_id=SESSION)
    else:
        call = lambda: parse_purchase_intent(COMMENT)
    _assert_no_comment(_run(call, provider, outcome, monkeypatch, caplog))


@pytest.mark.parametrize("outcome", list(OUTCOMES))
@pytest.mark.parametrize("provider", PROVIDERS)
def test_processor_ai_paths_never_log_comment(provider, outcome, monkeypatch, caplog):
    root = Path(__file__).resolve().parents[3]
    event = json.loads((root / "contracts/examples/comment-created.v1.json").read_text(encoding="utf-8"))
    event["content"] = COMMENT
    _assert_no_comment(_run(lambda: process_comment_event(event), provider, outcome, monkeypatch, caplog))


@pytest.mark.parametrize("session_id,logged", [
    (SESSION, True),                              # opaque ID: kept for correlation
    (f"live {MARKER} xin chào", False),          # anything else: redacted (D-12)
])
def test_catalogue_failure_logs_only_opaque_session_ids(session_id, logged, caplog):
    import catalogue

    catalogue.clear_cache()
    with patch("catalogue.urllib.request.urlopen", side_effect=OSError("down")):
        with caplog.at_level(logging.DEBUG):
            assert catalogue.fetch_catalogue(session_id) == []
    catalogue.clear_cache()
    assert "Catalogue unavailable" in caplog.text
    assert (session_id in caplog.text) is logged
    assert MARKER not in caplog.text
