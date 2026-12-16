"""Equivalence partitions for parse_purchase_intent (M3.2).

One representative per class, regex path only (use_ai=False, AI forbidden).
Class IDs (EC-*) match TEST_PLAN.md appendix C.2. Accented/unaccented
classes are in test_accent_free.py (appendix C.1).
"""

from unittest.mock import patch

import pytest

from parse_intent import parse_purchase_intent


def _parse(content):
    with patch("parse_intent._try_ai", side_effect=AssertionError("AI must not be called")):
        return parse_purchase_intent(content, use_ai=False)


# id, comment, decision, reason_codes, product_code, quantity
CLASSES = [
    # Mã sản phẩm
    ("EC-M1 chữ+số", "Chốt A12 2 cái", "purchase_candidate", [], "A12", 2),
    ("EC-M2 nhiều đoạn có số", "Chốt SP-POLO-012 2 cái", "purchase_candidate", [], "SP-POLO-012", 2),
    ("EC-M3 chữ nối gạch, không số", "Chốt AO-SM-LUA 2 cái", "purchase_candidate", [], "AO-SM-LUA", 2),
    ("EC-M4 dạng mã <số>", "Chốt mã 5 2 cái", "purchase_candidate", [], "MÃ 5", 2),
    ("EC-M5 token ngoài luật", "Chốt A12/RED 2 cái", "needs_clarification", ["missing_product_code"], None, None),
    ("EC-M6 không có mã", "Chốt 2 cái", "needs_clarification", ["missing_product_code", "uncertain_intent"], None, 2),
    ("EC-M7 nhiều mã", "Chốt A12 B05 2 cái", "needs_clarification", ["multiple_products"], None, None),
    ("EC-M8 mã dài hơn 50", "Chốt " + "A" * 50 + "1 2 cái", "needs_clarification", ["missing_product_code"], None, None),
    # Số lượng
    ("EC-Q1 số + đơn vị", "Chốt A12 3 cái", "purchase_candidate", [], "A12", 3),
    ("EC-Q2 nhãn số lượng", "Chốt A12 sl: 3", "purchase_candidate", [], "A12", 3),
    ("EC-Q3 dạng gọn", "Chốt A12 3", "purchase_candidate", [], "A12", 3),
    ("EC-Q4 không có số", "Chốt A12", "needs_clarification", ["missing_quantity", "uncertain_intent"], "A12", None),
    ("EC-Q5 số 0", "Chốt A12 0 cái", "needs_clarification", ["invalid_quantity"], "A12", 0),
    ("EC-Q6 số âm", "Chốt A12 -2 cái", "needs_clarification", ["invalid_quantity"], "A12", -2),
    ("EC-Q7 số thập phân", "Chốt A12 1.5 cái", "needs_clarification", ["invalid_quantity"], "A12", None),
    ("EC-Q8 hai số lượng", "Chốt A12 2 cái 3 cái", "needs_clarification", ["ambiguous_quantity"], "A12", None),
    ("EC-Q9 số là giá", "Chốt A12 giá 200k 2 cái", "purchase_candidate", [], "A12", 2),
    ("EC-Q10 số bằng chữ", "Chốt A12 hai cái", "needs_clarification", ["missing_quantity", "uncertain_intent"], "A12", None),
    # Từ mua
    ("EC-K1 không có từ mua", "A12 2 cái", "no_purchase", ["no_purchase_intent"], None, None),
    ("EC-K2 chỉ từ mua yếu", "lấy A12 2 cái", "needs_clarification", ["uncertain_intent"], "A12", 2),
]


@pytest.mark.parametrize(
    "content,decision,reasons,code,quantity",
    [pytest.param(*c[1:], id=c[0]) for c in CLASSES],
)
def test_code_quantity_and_keyword_classes(content, decision, reasons, code, quantity):
    result = _parse(content)
    assert result["decision"] == decision
    assert result["reason_codes"] == reasons
    assert result["product_code"] == code
    assert result["quantity"] == quantity
    assert result["raw"] == content


@pytest.mark.parametrize("content,color", [
    pytest.param("Chốt A12 màu đen 2 cái", "đen", id="EC-C1 một màu có dấu"),
    pytest.param("Chốt A12 xanh dương 2 cái", "xanh dương", id="EC-C2 màu nhiều chữ"),
    pytest.param("Chốt A12 2 cái", None, id="EC-C3 không có màu"),
])
def test_single_color_classes(content, color):
    result = _parse(content)
    assert result["decision"] == "purchase_candidate"
    assert result["color"] == color


def test_alternative_colors_class():
    # EC-C4 hai màu nối bằng "hoặc/hay": phải hỏi lại.
    result = _parse("Chốt A12 đỏ hoặc đen 2 cái")
    assert result["decision"] == "needs_clarification"
    assert result["reason_codes"] == ["ambiguous_color"]


@pytest.mark.xfail(strict=True, reason="D-15: unaccented colour words (den, trang) are not recognized")
@pytest.mark.parametrize("content", [
    pytest.param("Chốt A12 mau den 2 cái", id="EC-C5 màu không dấu: den"),
    pytest.param("chot a12 mau trang 2 cai", id="EC-C5 màu không dấu: trang"),
])
def test_unaccented_color_class(content):
    assert _parse(content)["color"] is not None


@pytest.mark.parametrize("content,size", [
    pytest.param("Chốt A12 size M 2 cái", "M", id="EC-S1 size có nhãn"),
    pytest.param("Chốt A12 M 2 cái", "M", id="EC-S2 size trần"),
    pytest.param("Chốt A12 size XXL 2 cái", "XXL", id="EC-S3 size nhiều chữ"),
    pytest.param("Chốt A12 2 cái", None, id="EC-S4 không có size"),
])
def test_single_size_classes(content, size):
    result = _parse(content)
    assert result["decision"] == "purchase_candidate"
    assert result["size"] == size


@pytest.mark.xfail(strict=True, reason="D-14: several sizes/colours without a choice still yield purchase_candidate")
@pytest.mark.parametrize("content", [
    pytest.param("Chốt A12 size M hay XL 2 cái", id="EC-S5 hai size nối hay"),
    pytest.param("Chốt A12 size M, L 2 cái", id="EC-S5 hai size liệt kê"),
    pytest.param("Chốt A12 đỏ đen 2 cái", id="EC-C6 hai màu liệt kê"),
])
def test_several_attribute_values_must_not_pick_one(content):
    # Yêu cầu tối thiểu: không được tự chọn một giá trị rồi tạo đơn.
    assert _parse(content)["decision"] != "purchase_candidate"
