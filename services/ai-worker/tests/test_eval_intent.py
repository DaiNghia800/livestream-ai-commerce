"""Check the AI evaluation script with a fake AI; nothing here touches the network."""

import importlib.util
import json
from pathlib import Path

import pytest

import parse_intent

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/eval_intent.py"


@pytest.fixture
def ev():
    spec = importlib.util.spec_from_file_location("eval_intent", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


CASES = [
    {"id": "a", "group": "g", "content": "Lấy A12 2 cái", "decision": "purchase_candidate",
     "product_code": "A12", "quantity": 2},
    {"id": "b", "group": "g", "content": "Bạn em lấy A12 2 cái tuần trước", "decision": "no_purchase"},
    {"id": "c", "group": "h", "content": "Shop đẹp quá", "decision": "no_purchase"},
]


def says_buy(content, *args):
    return {"has_intent": True, "confidence": "high", "source": "gemini", "product_code": "A12",
            "color": None, "size": None, "quantity": 2, "raw": content}


def test_labels_are_complete_and_ids_unique(ev):
    cases = json.loads(ev.CASES_FILE.read_text(encoding="utf-8"))
    assert 30 <= len(cases) <= 50
    assert len({c["id"] for c in cases}) == len({c["content"] for c in cases}) == len(cases)
    for case in cases:
        assert case["decision"] in {"purchase_candidate", "needs_clarification", "no_purchase"}
        assert (case["decision"] == ev.BUY) == ("product_code" in case and "quantity" in case)


def test_ai_run_counts_false_and_missed_orders_and_paces_calls(ev, monkeypatch):
    monkeypatch.setattr(parse_intent, "_try_ai", says_buy)
    waits = []
    offline = ev.summarize(ev.evaluate(CASES, use_ai=False))
    with_ai = ev.summarize(ev.evaluate(CASES, use_ai=True, interval=4, sleep=waits.append))

    assert (offline["ai_calls"], offline["false_orders"], offline["missed_orders"]) == (0, 0, 1)
    assert (with_ai["ai_calls"], with_ai["false_orders"], with_ai["missed_orders"]) == (2, 1, 0)
    assert waits == [4]  # only between AI calls, never for regex-only comments
    assert with_ai["by_group"] == {"g": "1/2", "h": "1/1"}
    assert parse_intent._try_ai is says_buy  # the wrapper is removed


def test_purchase_with_wrong_quantity_is_not_correct(ev):
    case = {"id": "q", "group": "g", "content": "Chốt A12 2 cái",
            "decision": "purchase_candidate", "product_code": "A12", "quantity": 3}
    assert ev.summarize(ev.evaluate([case], use_ai=False))["correct"] == 0


def test_live_mode_without_key_is_refused(ev, capsys):
    assert ev.main(["--allow-ai"]) == 2
    assert "GEMINI_API_KEY" in capsys.readouterr().err
