"""When the AI cannot answer, the regex fallback must never yield purchase_candidate.

gemini_client is made unimportable so _try_gemini takes the gemini_rest path,
and gemini_rest.parse_with_gemini is mocked to raise each error type.
"""

from unittest.mock import patch

import pytest

from ai_errors import AIParsingError
import parse_intent

# Weak buy word + code + quantity: regex is only "low" confidence, so the AI is asked.
LOW_CONFIDENCE_COMMENT = "lấy A12 2 cái"


def _parse_with_rest_error(error_type: str) -> dict:
    with patch.dict("sys.modules", {"gemini_client": None}):
        with patch("gemini_rest.parse_with_gemini", side_effect=AIParsingError(error_type, "boom")):
            return parse_intent.parse_purchase_intent(LOW_CONFIDENCE_COMMENT, use_ai=True)


@pytest.mark.parametrize(
    "error_type",
    ["ai_rate_limit", "ai_transient", "ai_timeout", "ai_network", "ai_invalid_response"],
)
def test_fallback_error_is_never_purchase_candidate(error_type):
    result = _parse_with_rest_error(error_type)
    assert result["decision"] == "needs_clarification"
    assert result["error_type"] == "ai_unavailable"


@pytest.mark.parametrize("error_type", ["ai_configuration", "ai_authentication"])
def test_configuration_errors_still_raise(error_type):
    with pytest.raises(AIParsingError) as exc_info:
        _parse_with_rest_error(error_type)
    assert exc_info.value.error_type == error_type


def _regex_result(**overrides) -> dict:
    base = {
        "has_intent": True,
        "confidence": "high",
        "source": "regex",
        "product_code": "A12",
        "color": None,
        "size": None,
        "quantity": 2,
        "raw": "chốt A12 2 cái",
    }
    base.update(overrides)
    return base


def test_helper_downgrades_purchase_candidate():
    result = parse_intent._fallback_ai_unavailable(_regex_result())
    assert result["decision"] == "needs_clarification"
    assert "uncertain_intent" in result["reason_codes"]
    assert result["error_type"] == "ai_unavailable"


def test_helper_keeps_no_purchase():
    result = parse_intent._fallback_ai_unavailable(
        _regex_result(has_intent=False, confidence=None, product_code=None, quantity=None)
    )
    assert result["decision"] == "no_purchase"
    assert result["reason_codes"] == ["no_purchase_intent"]
    assert result["error_type"] == "ai_unavailable"


def test_helper_keeps_needs_clarification_reasons():
    result = parse_intent._fallback_ai_unavailable(_regex_result(quantity=None))
    assert result["decision"] == "needs_clarification"
    assert result["reason_codes"] == ["missing_quantity"]
