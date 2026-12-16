"""Decision table for intent_policy.apply_decision (M3.4).

One parametrize case per column of TEST_PLAN.md appendix C.4 (ids R1-R13).
apply_decision is the shared gate for regex and AI results: only R2 may
produce purchase_candidate.
"""

import pytest

from intent_policy import apply_decision


def _intent(has_intent=True, code="A12", quantity=2, confidence="high"):
    return {"has_intent": has_intent, "confidence": confidence, "source": "regex",
            "product_code": code, "quantity": quantity, "color": None, "size": None, "raw": "x"}


# id, has_intent, code, quantity, confidence, quantity_issue, decision, reason_codes
COLUMNS = [
    ("R1", False, None, None, None, None, "no_purchase", ["no_purchase_intent"]),
    ("R2", True, "A12", 2, "high", None, "purchase_candidate", []),
    ("R3", True, None, 2, "high", None, "needs_clarification", ["missing_product_code"]),
    ("R4", True, "  ", 2, "high", None, "needs_clarification", ["missing_product_code"]),
    ("R5", True, "A12", None, "high", None, "needs_clarification", ["missing_quantity"]),
    ("R6", True, "A12", 0, "high", None, "needs_clarification", ["invalid_quantity"]),
    ("R7", True, "A12", 101, "high", None, "needs_clarification", ["invalid_quantity"]),
    ("R8", True, "A12", True, "high", None, "needs_clarification", ["invalid_quantity"]),
    ("R9", True, "A12", 2, "low", None, "needs_clarification", ["uncertain_intent"]),
    ("R10", True, "A12", None, "high", "ambiguous_quantity", "needs_clarification", ["ambiguous_quantity"]),
    ("R11", True, "A12", None, "low", "invalid_quantity", "needs_clarification", ["invalid_quantity"]),
    ("R12", True, None, None, "high", "ambiguous_quantity", "needs_clarification",
     ["ambiguous_quantity", "missing_product_code"]),
    ("R13", True, None, None, "low", None, "needs_clarification",
     ["missing_product_code", "missing_quantity", "uncertain_intent"]),
]


@pytest.mark.parametrize(
    "has_intent,code,quantity,confidence,issue,decision,reasons",
    [pytest.param(*c[1:], id=c[0]) for c in COLUMNS],
)
def test_apply_decision_table(has_intent, code, quantity, confidence, issue, decision, reasons):
    result = apply_decision(_intent(has_intent, code, quantity, confidence), quantity_issue=issue)
    assert result["decision"] == decision
    assert result["reason_codes"] == reasons


def test_only_one_column_allows_an_order():
    assert [c[0] for c in COLUMNS if c[6] == "purchase_candidate"] == ["R2"]
