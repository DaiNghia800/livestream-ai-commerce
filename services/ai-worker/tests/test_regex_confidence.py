"""
Regex confidence must never be "high" without a product code.

Quantity + size alone cannot become an order, so such comments go to the
AI. Identifiers outside the code rule (D-13) are stopped by guard_comment
first (ADR-03); long SKU codes such as SHIPDEMO-mve51bb3-M are now inside it.
"""

from unittest.mock import patch

import pytest

from parse_intent import _regex_parse, parse_purchase_intent


@pytest.mark.parametrize("content", [
    # Mã ngoài luật D-13 (có '/') thì regex không có mã, không được "chắc".
    "Chốt SP-LINEN-001/RED 2 cái",
    "mua 2 cái size M màu đen",
])
def test_no_product_code_is_never_high_confidence(content):
    result, _ = _regex_parse(content)
    assert result["has_intent"] is True
    assert result["product_code"] is None
    assert result["confidence"] == "low"


@patch("parse_intent._try_ai")
def test_long_sku_code_is_recognized_without_the_ai(mock_ai):
    # Câu khách gõ thật. Trước D-13 mã dài này bị guard chặn; nay đúng luật mã
    # nên regex nhận ra và không tốn lượt AI.
    content = "tao se vi em ma mua 5 cai SHIPDEMO-mve51bb3-M"
    result = parse_purchase_intent(content)
    mock_ai.assert_not_called()
    assert result["decision"] == "purchase_candidate"
    assert result["product_code"] == "SHIPDEMO-MVE51BB3-M"
    assert result["quantity"] == 5


def test_code_plus_quantity_with_buy_keyword_stays_high():
    # Đường nhanh không đổi: mã ngắn + số lượng + từ mua vẫn không tốn lượt AI.
    with patch("parse_intent._try_ai", side_effect=AssertionError("AI must not be called")):
        result = parse_purchase_intent("Chốt A12 2 cái")
    assert result["decision"] == "purchase_candidate"
    assert result["source"] == "regex"
