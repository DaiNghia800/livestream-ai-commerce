"""Boundary values for parse_purchase_intent (M3.3, TEST_PLAN appendix C.3).

Quantity limits come from Commerce: consume-ai-results.job.ts validates
intent.quantity (and items[].quantity) as int, positive, max 100. A worker
result above 100 fails that schema and is redelivered forever (D-16).
Comment length comes from livestream-comment.schema.ts: max 1000 chars.
"""

import time
from unittest.mock import patch

import pytest

from intent_policy import apply_decision
from parse_intent import _regex_parse, parse_purchase_intent

COMMERCE_MAX_QUANTITY = 100
COMMERCE_MAX_CONTENT = 1000


def _parse(content):
    with patch("parse_intent._try_ai", side_effect=AssertionError("AI must not be called")):
        return parse_purchase_intent(content, use_ai=False)


@pytest.mark.parametrize("raw,decision,quantity,reasons", [
    pytest.param("-1", "needs_clarification", None, ["invalid_quantity"], id="min-2: -1"),
    pytest.param("0", "needs_clarification", None, ["invalid_quantity"], id="min-1: 0"),
    pytest.param("1", "purchase_candidate", 1, [], id="min: 1"),
    pytest.param("2", "purchase_candidate", 2, [], id="min+1: 2"),
    pytest.param("99", "purchase_candidate", 99, [], id="max-1: 99"),
    pytest.param("100", "purchase_candidate", 100, [], id="max: 100"),
    pytest.param("101", "needs_clarification", None, ["invalid_quantity"], id="max+1: 101 (D-16)"),
    pytest.param("1" + "0" * 100, "needs_clarification", None, ["invalid_quantity"], id="101 digits"),
])
def test_quantity_boundaries(raw, decision, quantity, reasons):
    result = _parse(f"Chốt A12 {raw} cái")
    assert result["decision"] == decision
    assert result["reason_codes"] == reasons
    assert result["quantity"] == quantity


@pytest.mark.parametrize("quantity,ok", [(100, True), (101, False)])
def test_ai_path_gate_enforces_the_same_quantity_limit(quantity, ok):
    # apply_decision là cổng chung; kết quả AI cũng đi qua đây (_ground_ai_result).
    result = apply_decision({"has_intent": True, "confidence": "high", "source": "gemini",
                             "product_code": "A12", "quantity": quantity, "color": None,
                             "size": None, "raw": "x"})
    assert (result["decision"] == "purchase_candidate") is ok


def test_quantity_written_in_words_is_not_a_number():
    result = _parse("Chốt A12 hai cái")
    assert result["quantity"] is None
    assert "missing_quantity" in result["reason_codes"]


@pytest.mark.parametrize("length", [1, COMMERCE_MAX_CONTENT - 1, COMMERCE_MAX_CONTENT])
def test_comment_length_up_to_commerce_limit(length):
    order = "Chốt A12 2 cái"
    content = order if length == 1 else order + " " + "x" * (length - len(order) - 1)
    if length == 1:
        content = "x"
    assert len(content) == length
    result = _parse(content)
    expected = "no_purchase" if length == 1 else "purchase_candidate"
    assert result["decision"] == expected


def test_comment_ten_times_commerce_limit_stays_fast():
    # Commerce chặn > 1000 ký tự, nhưng worker không được treo nếu nhận chuỗi dài (regex lùi).
    content = "Chốt A12 2 cái " + "a-b1 " * 2000
    started = time.perf_counter()
    _parse(content)
    assert time.perf_counter() - started < 2.0


@pytest.mark.parametrize("content,confidence", [
    pytest.param("Chốt A12", "low", id="mạnh + mã, thiếu trường thứ hai"),
    pytest.param("Chốt A12 2 cái", "high", id="mạnh + mã + số lượng"),
    pytest.param("Chốt A12 size M", "high", id="mạnh + mã + size"),
    pytest.param("lấy A12 2 cái", "low", id="chỉ từ yếu + mã + số lượng"),
    pytest.param("Chốt 2 cái size M màu đen", "low", id="mạnh, không mã, ba trường khác"),
    pytest.param("A12 2 cái", None, id="không từ mua"),
])
def test_regex_confidence_threshold(content, confidence):
    result, _ = _regex_parse(content)
    assert result["confidence"] == confidence


@pytest.mark.parametrize("quantity,expected", [
    (0, None), (-1, None), (101, None), (True, None), ("2", None), (2.0, None),
    (1, 1), (100, 100), (None, None),
])
def test_invalid_quantity_is_not_shipped_in_intent(quantity, expected):
    # D-17: Commerce kiểm intent.quantity (int 1..100 hoặc null) ở mọi decision.
    result = apply_decision({"has_intent": True, "confidence": "high", "source": "gemini",
                             "product_code": "A12", "quantity": quantity, "color": None,
                             "size": None, "raw": "x"})
    assert result["quantity"] == expected
    assert type(result["quantity"]) is type(expected)
