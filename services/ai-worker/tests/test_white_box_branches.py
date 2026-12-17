"""Branches that black-box classes did not reach (M4.2) and surviving
mutants from mutmut (M4.3, TEST_PLAN.md appendix F).

Each test names the branch it covers. Branches judged unreachable are listed
in TEST_PLAN.md appendix E with the reason, not forced with mocks.
"""

from unittest.mock import Mock, patch

import pytest

from intent_policy import apply_ai_decision, guard_comment
import parse_intent
from parse_intent import ai_provider, parse_purchase_intent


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


def _parse(content, **kwargs):
    with patch("parse_intent._try_ai", side_effect=AssertionError("AI must not be called")):
        return parse_purchase_intent(content, use_ai=False, **kwargs)


# ── M4.3: mutants that survived in intent_policy ──────────────

def test_lone_lowercase_letter_before_any_size_does_not_crash():
    # previous_end must start as None: "m" is skipped, not chained.
    assert _parse("Chốt A12 2 cái cho m")["decision"] == "purchase_candidate"


def test_lowercase_two_letter_sizes_count_without_a_label():
    assert _parse("chốt a12 xl 2 cái, xs nữa")["reason_codes"] == ["missing_size"]


def test_uppercase_size_label_marks_lowercase_sizes():
    assert _parse("Chốt A12 SIZE m hay l 2 cái")["reason_codes"] == ["missing_size"]


def test_several_sizes_with_cho_but_no_buy_word_ask_again():
    assert _parse("cho A12 size M hay L 2 cái")["reason_codes"] == ["missing_size"]


def test_an_earlier_reason_is_not_replaced_by_ambiguous_color():
    assert _parse("Chốt A12 đỏ đen được không")["reason_codes"] == ["ambiguous_question"]


@pytest.mark.parametrize("content,decision,confidence", [
    ("Chốt A12 size M hay L 2 cái", "needs_clarification", "low"),
    ("Không mua A12", "no_purchase", None),
])
def test_guard_result_shape(content, decision, confidence):
    result = guard_comment(content, known_colors=["đỏ"], known_sizes=["M", "L"])
    assert result["decision"] == decision
    assert result["confidence"] == confidence
    assert result["source"] == "regex"
    assert result["raw"] == content


# ── M4.3: mutants that survived in parse_intent ───────────────

def test_default_provider_is_gemini(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    assert ai_provider() == "gemini"


@pytest.mark.parametrize("provider_key,called,idle", [
    (None, "_try_gemini", "_try_openai"),
    ("sk-test", "_try_openai", "_try_gemini"),
])
@pytest.mark.parametrize("catalogue", [None, [{"code": "A12"}]])
def test_try_ai_forwards_content_and_catalogue(monkeypatch, provider_key, called, idle, catalogue):
    if provider_key:
        monkeypatch.setenv("OPENAI_API_KEY", provider_key)
    else:
        monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    chosen, other = Mock(return_value={"ok": 1}), Mock(side_effect=AssertionError("wrong provider"))
    monkeypatch.setattr(parse_intent, called, chosen)
    monkeypatch.setattr(parse_intent, idle, other)
    assert parse_intent._try_ai("Lấy A12", catalogue) == {"ok": 1}
    if catalogue is None:
        chosen.assert_called_once_with("Lấy A12")
    else:
        chosen.assert_called_once_with("Lấy A12", catalogue)


def test_ai_quantity_zero_is_kept_and_rejected():
    # Characterization: AI's 0 is not grounded away (only positive numbers
    # are checked against the comment); the gate then rejects it.
    answer = {"has_intent": True, "product_code": "A12", "quantity": 0,
              "confidence": "high", "source": "gemini", "raw": "x"}
    with patch("parse_intent._try_ai", return_value=answer):
        result = parse_purchase_intent("Lấy A12", use_ai=True)
    assert result["decision"] == "needs_clarification"
    assert result["reason_codes"] == ["invalid_quantity"]


@pytest.mark.parametrize("content", ["xin chào shop", "lấy nhé"])
def test_no_intent_results_are_labelled_regex(content):
    # Both early returns of _regex_parse (no keyword; weak keyword, no field).
    result = _parse(content)
    assert result["decision"] == "no_purchase"
    assert result["source"] == "regex"
    assert result["raw"] == content


# ── M5 (D-20): mutants that were hidden as timeouts in M4.3 ───────────────

import sys
from types import SimpleNamespace

AI_FIELDS = {"has_intent": True, "product_code": "A12", "color": "đen", "size": "M", "quantity": 2}
INTENT_KEYS = {"has_intent", "confidence", "source", "product_code", "color", "size",
               "quantity", "raw", "decision", "reason_codes"}


@pytest.mark.parametrize("provider,module,function,helper", [
    ("gemini", "gemini_client", "parse_with_gemini", "_try_gemini"),
    ("openai", "openai_client", "parse_with_openai", "_try_openai"),
])
@pytest.mark.parametrize("catalogue", [None, [{"code": "A12"}]])
def test_provider_call_forwards_comment_and_labels_source(monkeypatch, provider, module, function,
                                                          helper, catalogue):
    # source is the Commerce enum (regex | gemini | openai); raw is the comment.
    client = Mock(return_value=dict(AI_FIELDS))
    monkeypatch.setitem(sys.modules, module, SimpleNamespace(**{function: client}))
    result = getattr(parse_intent, helper)("Lấy A12", catalogue)
    if catalogue is None:
        client.assert_called_once_with("Lấy A12")
    else:
        client.assert_called_once_with("Lấy A12", catalogue)
    assert result["source"] == provider
    assert result["raw"] == "Lấy A12"
    assert (result["color"], result["size"], result["quantity"]) == ("đen", "M", 2)


def test_ai_colour_and_size_survive_grounding(monkeypatch):
    # Regex is unsure ("lấy"), the AI reads the same fields as the comment:
    # they must reach the output, under the usual keys and nothing extra.
    monkeypatch.setenv("OPENAI_API_KEY", "synthetic-key-not-a-credential")
    client = Mock(return_value=dict(AI_FIELDS))
    monkeypatch.setitem(sys.modules, "openai_client", SimpleNamespace(parse_with_openai=client))
    content = "lấy A12 màu đen size M 2 cái"
    result = parse_purchase_intent(content, use_ai=True)
    client.assert_called_once()
    assert result["source"] == "openai"
    assert (result["color"], result["size"], result["quantity"]) == ("đen", "M", 2)
    assert set(result) == INTENT_KEYS
    assert result["raw"] == content


@pytest.mark.parametrize("content", ["xin chào shop", "lấy nhé"])
def test_no_purchase_result_has_the_full_intent_shape(content):
    result = _parse(content)
    assert set(result) == INTENT_KEYS
    assert result["color"] is None and result["size"] is None
