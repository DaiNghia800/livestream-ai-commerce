"""Product-code rule after D-13 (M3.0, leader decision 2026-12-16, option 1).

A code is 1-50 characters of [A-Za-z0-9-] with at least one digit or '-'.
Commerce itself only requires a trimmed string of 1-50 characters and
decides whether a code is real by matching the session catalogue
(resolveAnalyzedSku). The worker therefore recognizes the format and lets
Commerce reject codes that do not exist (SKU_NOT_FOUND). ADR-04 proposes
sending the session's codes in comment.created v2 to remove this gap.
"""

from unittest.mock import patch

import pytest

from parse_intent import parse_purchase_intent
from product_codes import find_product_identifiers, is_supported_product_code

# Mã thật trong services/commerce/scripts: seed-livestream-data.ts (AO-SM-LUA,
# VAY-MAXI-HOA), seed-product-catalog.ts (aiCode AO01TFORMRONG),
# shipping-demo.ts (SKU SHIPDEMO-<hậu tố>-M).
REAL_SEED_CODES = ["AO-SM-LUA", "VAY-MAXI-HOA", "AO01TFORMRONG", "SHIPDEMO-mve51bb3-M"]


def _no_ai():
    return patch("parse_intent._try_ai", side_effect=AssertionError("AI must not be called"))


@pytest.mark.parametrize("code", REAL_SEED_CODES)
def test_real_seed_codes_are_recognized_without_ai(code):
    content = f"Chốt {code} 2 cái"
    with _no_ai():
        result = parse_purchase_intent(content)
    assert result["decision"] == "purchase_candidate"
    assert result["product_code"] == code.upper()  # Commerce so khớp UPPER(...)
    assert result["quantity"] == 2
    assert result["raw"] == content


@pytest.mark.parametrize("code", [c.lower() for c in REAL_SEED_CODES])
def test_real_seed_codes_typed_in_lowercase_are_recognized(code):
    with _no_ai():
        result = parse_purchase_intent(f"chot {code} 2 cai")
    assert result["decision"] == "purchase_candidate"
    assert result["product_code"] == code.upper()


@pytest.mark.parametrize("content", [
    "chốt", "chot", "size", "màu", "mau", "cái", "cai",
    "chốt size M màu đen 2 cái", "chot size L mau do 2 cai",
    "size 4XL", "giá 200k", "+2cái", "2", "100", "đẹp quá shop ơi",
])
def test_ordinary_words_and_numbers_are_not_codes(content):
    assert find_product_identifiers(content) == []


@pytest.mark.parametrize("code", ["SP-POLO-012XYZ", "A12--B05", "ZZ-HANG-MOI", "XYZ999"])
def test_invented_codes_in_the_right_format_go_on_to_commerce(code):
    """Đúng định dạng nhưng không có trong danh mục: worker cho đi tiếp.

    Commerce sẽ trả SKU_NOT_FOUND ở resolveAnalyzedSku và trang khách hiện
    "Không nhận ra mã sản phẩm trong phiên này" — không tạo đơn sai.
    """
    with _no_ai():
        result = parse_purchase_intent(f"Chốt {code} 2 cái")
    assert result["decision"] == "purchase_candidate"
    assert result["product_code"] == code.upper()


@pytest.mark.parametrize("token", [
    "A12_B05", "A12/RED", "A12.RED", "đA12", "A12đ", "_A12_", "A12+RED",
    "SP-LINEN-001/RED", "SP-LINEN-001_OLD", "A" * 48 + "123",
])
def test_identifiers_outside_the_rule_still_need_clarification(token):
    content = f"Chốt {token} 2 cái"
    with _no_ai():
        result = parse_purchase_intent(content)
    assert result["decision"] == "needs_clarification"
    assert result["product_code"] is None
    assert "missing_product_code" in result["reason_codes"]


@pytest.mark.parametrize("code,ok", [
    ("A", False),            # không có số hay '-'
    ("1", True),             # đúng luật; việc tách khỏi số lượng do bước tìm mã lo
    ("-", True),
    ("A" * 49 + "1", True),  # 50 ký tự: biên trên
    ("A" * 50 + "1", False), # 51 ký tự
    ("", False),
    ("A12 B05", False),
    ("ÁO-01", False),
])
def test_rule_boundaries(code, ok):
    assert is_supported_product_code(code) is ok
