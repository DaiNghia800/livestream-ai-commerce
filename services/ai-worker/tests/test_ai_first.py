"""
AI routing with a key configured, under the guard-first rule (ADR-03):
guard_comment and the regex fast path settle what they can without the AI;
only low-confidence comments reach the AI, with the livestream's product
list when a session is known. (File name kept from the earlier AI-first
design for history.)

Providers are mocked at parse_intent._try_ai; the catalogue fetch is mocked
at catalogue.urllib.request.urlopen.
"""

import json
import urllib.error
from unittest.mock import MagicMock, patch

import pytest

import catalogue
from catalogue import fetch_catalogue
from intent_policy import apply_ai_decision
from parse_intent import ai_available, parse_purchase_intent

SESSION = "f1524476-ab92-40c7-b7ec-e61f946b87a9"
CATALOGUE = [
    {"productCode": "SHIPDEMO-mve51bb3", "skuCode": "SHIPDEMO-mve51bb3-M",
     "productName": "Áo thun demo vận chuyển", "variantName": "M"},
    {"productCode": "A12", "skuCode": "A12-DEN-M", "productName": "Áo thun A12", "variantName": "Đen / M"},
]


def ai_says(kind, items, has_intent=None):
    return {
        "has_intent": kind == "purchase" if has_intent is None else has_intent,
        "confidence": "high", "source": "openai", "kind": kind, "items": items,
        "product_code": items[0]["product_code"] if items else None,
        "quantity": items[0]["quantity"] if items else None,
        "color": None, "size": None, "raw": "",
    }


@pytest.fixture(autouse=True)
def with_openai_key(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    catalogue.clear_cache()
    yield
    catalogue.clear_cache()


class TestAvailability:
    def test_key_present_means_ai_first(self):
        assert ai_available() is True

    def test_without_any_key_falls_back_to_regex_only(self, monkeypatch):
        monkeypatch.delenv("OPENAI_API_KEY")
        assert ai_available() is False


class TestRouting:
    @patch("parse_intent.fetch_catalogue", return_value=CATALOGUE)
    @patch("parse_intent._try_ai")
    def test_clear_order_never_pays_for_ai(self, mock_ai, _cat):
        result = parse_purchase_intent("Chốt A12 2 cái", session_id=SESSION)
        mock_ai.assert_not_called()
        assert result["decision"] == "purchase_candidate"
        assert result["source"] == "regex"

    @patch("parse_intent.fetch_catalogue", return_value=CATALOGUE)
    @patch("parse_intent._try_ai")
    def test_pure_chatter_is_dropped_without_ai(self, mock_ai, _cat):
        result = parse_purchase_intent("đẹp quá shop ơi", session_id=SESSION)
        mock_ai.assert_not_called()
        assert result["decision"] == "no_purchase"

    # ADR-03 (leader 2026-12-16): guard-first. Những câu guard hoặc regex đã
    # quyết thì không bao giờ tới AI, kể cả khi có key và có danh mục.
    @pytest.mark.parametrize("content,decision,reason", [
        # Câu hỏi.
        ("mua A12 2 cái được không?", "needs_clarification", "ambiguous_question"),
        # Câu phủ định.
        ("Không lấy A12, lấy B05 2 cái", "needs_clarification", "ambiguous_negation"),
        # Câu nhiều mã.
        ("Chốt A12 2 cái và B05 3 cái", "needs_clarification", "multiple_products"),
        ("shop co ve ban do ngon nhi, tao muon mua hoi nhieu ti, 100 cai SHIPDEMO-mve51bb3-M va 100 cai A12-DEN-M",
         "needs_clarification", "multiple_products"),
        # Mã lạ (ngoài luật mã D-13) hoặc không có từ mua.
        ("Chốt SP-LINEN-001/RED 2 cái", "needs_clarification", "missing_product_code"),
        ("SHIPDEMO-mve51bb3-M 5 cái nữa", "no_purchase", "no_purchase_intent"),
        ("a nham 10 cai", "no_purchase", "no_purchase_intent"),
    ])
    @patch("parse_intent.fetch_catalogue", return_value=CATALOGUE)
    @patch("parse_intent._try_ai")
    def test_guarded_comments_never_reach_the_ai(self, mock_ai, mock_cat, content, decision, reason):
        result = parse_purchase_intent(content, session_id=SESSION)
        mock_ai.assert_not_called()
        mock_cat.assert_not_called()
        assert result["decision"] == decision
        assert reason in result["reason_codes"]
        assert result["raw"] == content

    @patch("parse_intent.fetch_catalogue", return_value=CATALOGUE)
    @patch("parse_intent._try_ai")
    def test_low_confidence_goes_to_the_ai_with_the_catalogue(self, mock_ai, mock_cat):
        # Tên sản phẩm thay vì mã: guard cho qua, regex không chắc → AI kèm danh mục.
        content = "ok the cho 5 cai ao thun demo de"
        mock_ai.return_value = ai_says("purchase", [{"product_code": "A12-DEN-M", "quantity": 5}])
        parse_purchase_intent(content, session_id=SESSION)
        mock_ai.assert_called_once_with(content, CATALOGUE)
        mock_cat.assert_called_once_with(SESSION)

    @patch("parse_intent.fetch_catalogue")
    @patch("parse_intent._try_ai")
    def test_without_session_the_catalogue_is_not_fetched(self, mock_ai, mock_cat):
        # Không có phiên thì không gọi Commerce; AI chỉ nhận nội dung comment.
        mock_ai.return_value = ai_says("purchase", [{"product_code": "A12", "quantity": 1}])
        parse_purchase_intent("lấy a12 1 cái")
        mock_cat.assert_not_called()
        mock_ai.assert_called_once_with("lấy a12 1 cái")


class TestDecisions:
    def test_two_products_become_two_items(self):
        result = apply_ai_decision(ai_says("purchase", [
            {"product_code": "SHIPDEMO-mve51bb3-M", "quantity": 100},
            {"product_code": "A12-DEN-M", "quantity": 100},
        ]))
        assert result["decision"] == "purchase_candidate"
        assert [i["product_code"] for i in result["items"]] == ["SHIPDEMO-mve51bb3-M", "A12-DEN-M"]
        # Trường phẳng = item đầu, cho hợp đồng cũ.
        assert result["product_code"] == "SHIPDEMO-mve51bb3-M"
        assert result["quantity"] == 100

    def test_one_item_without_quantity_asks_for_clarification(self):
        result = apply_ai_decision(ai_says("purchase", [
            {"product_code": "A12-DEN-M", "quantity": 2},
            {"product_code": "SHIPDEMO-mve51bb3-M", "quantity": None},
        ]))
        assert result["decision"] == "needs_clarification"
        assert result["reason_codes"] == ["missing_quantity"]

    def test_name_the_ai_could_not_map_is_missing_product_code(self):
        result = apply_ai_decision(ai_says("purchase", [{"product_code": None, "quantity": 5}]))
        assert result["decision"] == "needs_clarification"
        assert result["reason_codes"] == ["missing_product_code"]

    def test_question_with_product_needs_confirmation(self):
        result = apply_ai_decision(ai_says("question", [{"product_code": "A12", "quantity": 2}], has_intent=True))
        assert result["decision"] == "needs_clarification"
        assert result["reason_codes"] == ["ambiguous_question"]

    def test_plain_question_is_not_a_purchase(self):
        result = apply_ai_decision(ai_says("question", [], has_intent=False))
        assert result["decision"] == "no_purchase"
        assert result["reason_codes"] == ["question"]

    def test_other_is_not_a_purchase(self):
        result = apply_ai_decision(ai_says("other", [{"product_code": "A12", "quantity": 2}], has_intent=False))
        assert result["decision"] == "no_purchase"
        assert result["has_intent"] is False

    def test_zero_quantity_is_invalid(self):
        result = apply_ai_decision(ai_says("purchase", [{"product_code": "A12", "quantity": 0}]))
        assert result["reason_codes"] == ["invalid_quantity"]

    def test_legacy_single_product_result_still_works(self):
        # Helper cũ trả dạng phẳng, không có items/kind.
        legacy = {"has_intent": True, "confidence": "high", "source": "gemini",
                  "product_code": "B05", "quantity": 1, "color": None, "size": None, "raw": "Mua B05"}
        result = apply_ai_decision(legacy)
        assert result["decision"] == "purchase_candidate"
        assert result["items"] == [{"product_code": "B05", "quantity": 1, "color": None, "size": None}]


class TestCatalogue:
    @patch("catalogue.urllib.request.urlopen")
    def test_fetches_products_from_commerce_and_caches(self, mock_urlopen, monkeypatch):
        monkeypatch.setenv("COMMERCE_API_URL", "http://commerce.test/")
        resp = MagicMock()
        resp.read.return_value = json.dumps({"data": CATALOGUE}).encode("utf-8")
        resp.__enter__.return_value = resp
        mock_urlopen.return_value = resp

        assert fetch_catalogue(SESSION) == CATALOGUE
        assert fetch_catalogue(SESSION) == CATALOGUE
        mock_urlopen.assert_called_once()
        req = mock_urlopen.call_args.args[0]
        assert req.full_url == f"http://commerce.test/api/livestreams/{SESSION}/products"

    @patch("catalogue.urllib.request.urlopen", side_effect=Exception("down"))
    def test_unreachable_commerce_means_empty_catalogue(self, _get):
        assert fetch_catalogue(SESSION) == []

    @patch("catalogue.urllib.request.urlopen", side_effect=urllib.error.HTTPError("http://commerce.test", 500, "Server Error", {}, None))
    def test_http_error_means_empty_catalogue(self, mock_urlopen):
        assert fetch_catalogue(SESSION) == []
