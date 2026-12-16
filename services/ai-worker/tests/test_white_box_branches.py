"""Branches that black-box classes did not reach (M4.2, coverage report).

Each test names the branch it covers. Branches judged unreachable are listed
in TEST_PLAN.md appendix E with the reason, not forced with mocks.
"""

from unittest.mock import patch

from intent_policy import apply_ai_decision, guard_comment
from parse_intent import parse_purchase_intent


def test_negation_without_purchase_is_left_to_the_parser():
    # guard_comment: negation found, not a single negated buy, no purchase
    # word -> `elif has_purchase` false, no reason, guard does not decide.
    assert guard_comment("áo này không đẹp lắm") is None


def test_ai_purchase_with_no_items_asks_for_the_code():
    # apply_ai_decision: kind=purchase with an empty item list.
    result = apply_ai_decision({
        "has_intent": True, "kind": "purchase", "items": [],
        "confidence": "high", "source": "gemini", "raw": "x",
    })
    assert result["decision"] == "needs_clarification"
    assert result["reason_codes"] == ["missing_product_code"]


def test_weak_keyword_alone_is_not_an_order():
    # _regex_parse: weak keyword only, no field found -> no intent, AI not used.
    with patch("parse_intent._try_ai", side_effect=AssertionError("AI must not be called")):
        result = parse_purchase_intent("lấy nhé", use_ai=True)
    assert result["decision"] == "no_purchase"
    assert result["reason_codes"] == ["no_purchase_intent"]
