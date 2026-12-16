"""D-14 (several sizes/colours) and D-15 (unaccented colours).

D-14, leader decision 2026-12-16: ask again, never split into several items.
Reason codes are reused from the existing vocabulary, no new code:
  - several colours -> ``ambiguous_color`` (already emitted by the worker);
  - several sizes   -> ``missing_size``. Commerce ``AiResultsConsumerJob``
    already maps it to "sản phẩm có nhiều phân loại, bình luận thêm màu sắc
    hoặc size"; ``ConsumeAiResultsJob`` records every clarification as
    ``NEEDS_CLARIFICATION`` without reading reason codes.

D-15: unaccented colour words are recognized. Forms that are also common
words (``do`` = "do"/đỏ, ``be`` = bé/be, ``den`` = đến, ...) only count right
after "màu"/"mau", or chained after another colour ("mau do hay den").
"""

from unittest.mock import patch

import pytest

from catalog import StaticCatalog
from parse_intent import parse_purchase_intent


def _parse(content, **kwargs):
    with patch("parse_intent._try_ai", side_effect=AssertionError("AI must not be called")):
        return parse_purchase_intent(content, use_ai=False, **kwargs)


# ── D-14: several values without a choice ──────────────────────

@pytest.mark.parametrize("content", [
    "Chốt A12 size M hay XL 2 cái",
    "Chốt A12 size M, L 2 cái",
    "Chốt A12 M hoặc L 2 cái",
    "Chốt A12 size S/M 2 cái",
    "chot a12 size m hoac l 2 cai",
    "Chốt A12 size M và L 2 cái",
])
def test_several_sizes_ask_again_with_missing_size(content):
    result = _parse(content)
    assert result["decision"] == "needs_clarification"
    assert result["reason_codes"] == ["missing_size"]
    assert result["size"] is None
    assert result["product_code"] is None


@pytest.mark.parametrize("content", [
    "Chốt A12 đỏ đen 2 cái",
    "Chốt A12 màu đỏ, đen 2 cái",
    "Chốt A12 xanh dương và trắng 2 cái",
    "chot a12 mau do hay den 2 cai",
    "chot a12 mau den, trang 2 cai",
])
def test_several_colors_ask_again_with_ambiguous_color(content):
    result = _parse(content)
    assert result["decision"] == "needs_clarification"
    assert result["reason_codes"] == ["ambiguous_color"]
    assert result["color"] is None


@pytest.mark.parametrize("content", [
    "Chốt A12 size M hay XL 2 cái",
    "Chốt A12 đỏ đen 2 cái",
])
def test_several_values_are_guarded_before_the_ai(content):
    with patch("parse_intent._try_ai", side_effect=AssertionError("AI must not be called")):
        result = parse_purchase_intent(content, use_ai=True)
    assert result["decision"] == "needs_clarification"


@pytest.mark.parametrize("content,size", [
    pytest.param("Chốt A12 size M 2 cái", "M", id="một size"),
    pytest.param("Chốt A12 size M, M 2 cái", "M", id="cùng size lặp lại"),
    pytest.param("Chốt SHIPDEMO-mve51bb3-M size L 2 cái", "L", id="đuôi -M trong mã không phải size"),
    pytest.param("Chốt A12 size L cho m 2 cái", "L", id="m thường đứng một mình không phải size"),
])
def test_one_size_still_orders(content, size):
    result = _parse(content)
    assert result["decision"] == "purchase_candidate"
    assert result["size"] == size


def test_xl_inside_4xl_is_not_a_second_size():
    # Catalogue mặc định không có 4XL: "XL" bên trong "4XL" không được tính
    # là size. Khi catalogue của phiên có 4XL thì "4XL hay L" phải hỏi lại.
    assert _parse("Chốt A12 size 4XL, L 2 cái")["size"] == "L"
    catalog = StaticCatalog(sizes=["M", "L", "XL", "4XL"])
    result = _parse("Chốt A12 size 4XL hay L 2 cái", catalog=catalog)
    assert result["reason_codes"] == ["missing_size"]


@pytest.mark.parametrize("content,color", [
    pytest.param("Chốt A12 xanh dương 2 cái", "xanh dương", id="màu nhiều chữ không tách thành xanh"),
    pytest.param("Chốt A12 màu đỏ, đỏ 2 cái", "đỏ", id="cùng màu lặp lại"),
    pytest.param("Chốt CAM-12 đen 2 cái", "đen", id="cam trong mã không phải màu"),
])
def test_one_color_still_orders(content, color):
    result = _parse(content)
    assert result["decision"] == "purchase_candidate"
    assert result["color"] == color


# ── D-15: unaccented colours ──────────────────────────────────

@pytest.mark.parametrize("content,color", [
    ("Chốt A12 mau den 2 cái", "đen"),
    ("chot a12 mau trang 2 cai", "trắng"),
    ("chot a12 mau do 2 cai", "đỏ"),
    ("chot a12 mau be 2 cai", "be"),
    ("chot a12 màu hong 2 cai", "hồng"),
    ("chot a12 xanh duong 2 cai", "xanh dương"),
    ("chot a12 xanh la 2 cai", "xanh lá"),
    ("CHOT A12 MAU DEN 2 CAI", "đen"),
])
def test_unaccented_color_is_recognized(content, color):
    assert _parse(content)["color"] == color


@pytest.mark.parametrize("content", [
    pytest.param("chot a12 2 cai do shop dep", id="do = 'do' (vì)"),
    pytest.param("chot a12 2 cai cho be", id="be = bé"),
    pytest.param("chot a12 2 cai den mai lay", id="den = đến"),
    pytest.param("chot a12 2 cai cam on shop", id="cam = cảm (ơn)"),
    pytest.param("chot a12 2 cai vang", id="vang = vâng"),
    pytest.param("chot a12 2 cai trang phuc dep", id="trang = trang (phục)"),
])
def test_confusable_form_alone_is_not_a_color(content):
    assert _parse(content)["color"] is None


def test_accented_confusable_word_also_needs_the_color_label():
    # Leader 2026-12-16: "be" chỉ nhận khi đứng ngay sau "màu"/"mau",
    # kể cả khi câu có dấu (thay đổi hành vi, trước đây "be" trần là màu).
    assert _parse("Chốt A12 be 2 cái")["color"] is None
    assert _parse("Chốt A12 màu be 2 cái")["color"] == "be"


def test_unaccented_catalogue_color_maps_to_the_catalogue_spelling():
    catalog = StaticCatalog(colors=["vàng chanh", "đỏ"])
    result = _parse("chot a12 mau vang chanh 2 cai", catalog=catalog)
    assert result["color"] == "vàng chanh"
