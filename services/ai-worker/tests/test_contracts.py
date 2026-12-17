"""Contract tests (M5.1): worker input/output against ``contracts/examples/*.v1.json``.

Two sides are checked:
- Input: ``comment-created.v1.json`` is accepted; ``contracts/test-fixtures`` are rejected
  with a stable ``error_type``.
- Output: both result envelopes the worker can publish (``comment.analyzed`` from
  ``sqs_worker``, ``ai-worker.intent-result`` from ``lambda_handler``) satisfy the schema
  Commerce actually parses (``aiResultSchema`` in
  ``services/commerce/src/modules/order/jobs/consume-ai-results.job.ts``), mirrored below.
  The shipped ``comment-analyzed.v1.json`` example must satisfy the same mirror, so the
  mirror cannot drift from the example unnoticed.
"""

import json
import re
import uuid
from datetime import datetime
from pathlib import Path

import pytest

import lambda_handler
import sqs_worker
from process_comment import process_comment_event

ROOT = Path(__file__).resolve().parents[3]
EXAMPLES = ROOT / "contracts" / "examples"
FIXTURES = ROOT / "contracts" / "test-fixtures"

# Every example must be classified, so a new example cannot slip past this file.
WORKER_EXAMPLES = {
    "comment-created.v1.json": "input",
    "comment-analyzed.v1.json": "output",
}
NOT_WORKER_EXAMPLES = {
    "create-livestream.v1.json": "Commerce REST create-livestream, no worker involvement",
}

DECISIONS = {"purchase_candidate", "needs_clarification", "no_purchase"}


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def created_event(content=None):
    event = load(EXAMPLES / "comment-created.v1.json")
    if content is not None:
        event["content"] = content
    return event


# ---------- Mirror of Commerce zod schema (consume-ai-results.job.ts) ----------

def _is_uuid(value):
    if not isinstance(value, str):
        return False
    try:
        uuid.UUID(value)
    except ValueError:
        return False
    return True


def _is_quantity(value):
    # z.number().int().positive().max(100).nullable(); bool is not a JSON number.
    return value is None or (type(value) is int and 1 <= value <= 100)


def _is_nullable_str(value):
    return value is None or isinstance(value, str)


def _item_problems(item, where):
    problems = []
    if not isinstance(item, dict):
        return [f"{where} is not an object"]
    if not _is_nullable_str(item.get("product_code", ...)):
        problems.append(f"{where}.product_code")
    if not _is_quantity(item.get("quantity", ...)):
        problems.append(f"{where}.quantity")
    for key in ("color", "size"):
        if key in item and not _is_nullable_str(item[key]):
            problems.append(f"{where}.{key}")
    return problems


def intent_problems(intent):
    if not isinstance(intent, dict):
        return ["intent is not an object"]
    problems = []
    if intent.get("decision") not in DECISIONS:
        problems.append("intent.decision")
    if intent.get("confidence", ...) not in ("high", "low", None):
        problems.append("intent.confidence")
    if intent.get("source") not in ("regex", "gemini", "openai"):
        problems.append("intent.source")
    if not _is_nullable_str(intent.get("product_code", ...)):
        problems.append("intent.product_code")
    if not _is_quantity(intent.get("quantity", ...)):
        problems.append("intent.quantity")
    if "items" in intent:
        if not isinstance(intent["items"], list):
            problems.append("intent.items")
        else:
            for i, item in enumerate(intent["items"]):
                problems += _item_problems(item, f"intent.items[{i}]")
    return problems


def _id_problems(message):
    problems = []
    for key in ("event_id", "session_id", "customer_id"):
        if not _is_uuid(message.get(key)):
            problems.append(key)
    comment_id = message.get("comment_id")
    if not (isinstance(comment_id, str) and 1 <= len(comment_id) <= 100):
        problems.append("comment_id")
    return problems


def analyzed_problems(message):
    """``analyzedCommentSchema`` (``.strict()``: no extra top-level keys)."""
    allowed = {"schema_version", "event_type", "event_id", "comment_id",
               "session_id", "customer_id", "status", "intent"}
    problems = [f"extra key {k}" for k in sorted(set(message) - allowed)]
    if message.get("schema_version") != 1 or type(message.get("schema_version")) is not int:
        problems.append("schema_version")
    if message.get("event_type") != "comment.analyzed":
        problems.append("event_type")
    if message.get("status") != "ok":
        problems.append("status")
    return problems + _id_problems(message) + intent_problems(message.get("intent"))


_ISO_DATETIME = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$")


def intent_result_problems(message):
    """``intentResultSchema`` (``.passthrough()``). zod ``datetime()`` wants UTC ``Z``."""
    problems = []
    if message.get("schema_name") != "ai-worker.intent-result":
        problems.append("schema_name")
    for key in ("schema_version", "source_schema_version"):
        if message.get(key) != 1 or type(message.get(key)) is not int:
            problems.append(key)
    occurred_at = message.get("occurred_at")
    if not (isinstance(occurred_at, str) and _ISO_DATETIME.match(occurred_at)):
        problems.append("occurred_at")
    if not isinstance(message.get("content"), str):
        problems.append("content")
    return problems + _id_problems(message) + intent_problems(message.get("intent"))


# Comments that reach every decision and the main reason paths offline.
OUTPUT_CASES = {
    "purchase_full": "Chốt A12 màu đen size M, 2 cái",
    "purchase_min": "chốt A12",
    "purchase_qty_100": "Chốt A12 100 cái",
    "qty_over_limit": "Chốt A12 101 cái",
    "qty_zero": "Chốt A12 0 cái",
    "qty_negative": "Chốt A12 -3 cái",
    "several_sizes": "Chốt A12 size M hay XL 2 cái",
    "several_codes": "Chốt A12 và B05",
    "question": "A12 còn size M không?",
    "negation": "Không lấy A12 nữa",
    "conditional": "Nếu còn màu đen thì chốt A12",
    "no_code": "Chốt 2 cái",
    "small_talk": "Shop ơi đẹp quá",
    "accent_free": "chot A12 mau den size M 2 cai",
}


# D-17: decision becomes needs_clarification but intent.quantity keeps the
# out-of-range value, which Commerce zod rejects on every decision (TD-17).
D17_CASES = {"qty_over_limit", "qty_zero", "qty_negative"}


def output_params():
    return [
        pytest.param(
            content,
            id=name,
            marks=[pytest.mark.xfail(strict=True, reason="D-17: invalid quantity kept in intent.quantity")]
            if name in D17_CASES else [],
        )
        for name, content in OUTPUT_CASES.items()
    ]


@pytest.fixture(autouse=True)
def offline_sqs_worker(monkeypatch):
    """sqs_worker calls the processor with AI on; contract checks run offline."""
    monkeypatch.setattr(sqs_worker, "process_comment_event", lambda e: process_comment_event(e, use_ai=False))


# ---------- Examples ----------

def test_every_example_is_classified():
    names = {p.name for p in EXAMPLES.glob("*.v1.json")}
    assert names == set(WORKER_EXAMPLES) | set(NOT_WORKER_EXAMPLES)


@pytest.mark.parametrize("name", sorted(WORKER_EXAMPLES))
def test_worker_examples_load_as_v1_objects(name):
    example = load(EXAMPLES / name)
    assert isinstance(example, dict)
    assert example["schema_version"] == 1


def test_created_example_is_accepted_and_ids_are_echoed():
    event = created_event()
    result = process_comment_event(event, use_ai=False)

    assert result["status"] == "ok"
    for key in ("event_id", "comment_id", "session_id", "customer_id"):
        assert result[key] == event[key]
    assert result["intent"]["decision"] == "purchase_candidate"
    assert result["intent"]["product_code"] == "A12"
    assert result["intent"]["quantity"] == 2


def test_analyzed_example_satisfies_commerce_schema_mirror():
    assert analyzed_problems(load(EXAMPLES / "comment-analyzed.v1.json")) == []


def test_mirror_rejects_what_commerce_rejects():
    """Guard the mirror itself: each mutation must be caught."""
    base = sqs_worker.build_result(created_event())
    assert analyzed_problems(base) == []
    broken = [
        ("schema_version", 2),
        ("event_type", "comment.created"),
        ("event_id", "not-a-uuid"),
        ("comment_id", ""),
        ("status", "error"),
    ]
    for key, value in broken:
        assert analyzed_problems({**base, key: value}) != [], key
    for key, value in [("decision", "maybe"), ("confidence", "medium"), ("source", "rules"),
                       ("quantity", 101), ("quantity", 0), ("quantity", True), ("product_code", 12)]:
        assert intent_problems({**base["intent"], key: value}) != [], (key, value)
    assert analyzed_problems({**base, "content": "x"}) == ["extra key content"]


# ---------- Worker output vs Commerce schema ----------

def test_output_cases_cover_every_decision():
    decisions = {
        process_comment_event(created_event(c), use_ai=False)["intent"]["decision"]
        for c in OUTPUT_CASES.values()
    }
    assert decisions == DECISIONS


@pytest.mark.parametrize("content", output_params())
def test_sqs_worker_comment_analyzed_satisfies_commerce_schema(content):
    message = sqs_worker.build_result(created_event(content))
    assert analyzed_problems(message) == []


@pytest.mark.parametrize("content", output_params())
def test_lambda_intent_result_satisfies_commerce_schema(content):
    event = created_event(content)
    result = process_comment_event(event, use_ai=False)
    message = json.loads(json.dumps(lambda_handler._result_message(event, result), ensure_ascii=False))
    assert intent_result_problems(message) == []
    assert message["content"] == content


def test_analyzed_envelope_matches_example_shape():
    """Same top-level keys as the example; intent covers every flat field the example has."""
    example = load(EXAMPLES / "comment-analyzed.v1.json")
    message = sqs_worker.build_result(created_event())

    assert set(message) == set(example)
    flat = {"decision", "confidence", "source", "product_code", "quantity", "color", "size"}
    assert flat <= set(example["intent"]) and flat <= set(message["intent"])


def test_example_fields_worker_never_sends_are_documented():
    """Characterization (D-18): the example shows ``items``/``kind`` and a two-code
    purchase; the worker sends neither field and asks to clarify several codes.
    Commerce treats both as optional, so this is drift in the example, not a break."""
    example = load(EXAMPLES / "comment-analyzed.v1.json")
    message = sqs_worker.build_result(created_event())
    assert set(example["intent"]) - set(message["intent"]) == {"items", "kind"}

    several = process_comment_event(created_event("Chốt A12 2 cái và SHIPDEMO-mve51bb3-M 1 cái"), use_ai=False)
    assert several["intent"]["decision"] == "needs_clarification"


def test_intent_result_occurred_at_is_parseable():
    event = created_event()
    message = lambda_handler._result_message(event, process_comment_event(event, use_ai=False))
    datetime.fromisoformat(message["occurred_at"].replace("Z", "+00:00"))


# ---------- Invalid input fixtures ----------

@pytest.mark.parametrize(
    "name, error_type",
    [
        ("content-not-string.json", "invalid_type"),
        ("empty-content.json", "empty_content"),
        ("missing-content.json", "missing_field"),
    ],
)
def test_invalid_fixtures_are_rejected_with_stable_error_type(name, error_type):
    result = process_comment_event(load(FIXTURES / name), use_ai=False)
    assert result["status"] == "error"
    assert result["error_type"] == error_type
    assert "intent" not in result or result["intent"] is None


def test_bad_json_fixture_fails_only_its_record(monkeypatch):
    monkeypatch.delenv("COMMERCE_RESULT_QUEUE_URL", raising=False)
    records = [
        {"messageId": "bad", "body": (FIXTURES / "bad-json.json").read_text(encoding="utf-8")},
        {"messageId": "good", "body": (EXAMPLES / "comment-created.v1.json").read_text(encoding="utf-8")},
    ]
    response = lambda_handler.handler({"Records": records}, None)
    assert response["batchItemFailures"] == [{"itemIdentifier": "bad"}]


def test_every_fixture_is_covered():
    covered = {"content-not-string.json", "empty-content.json", "missing-content.json", "bad-json.json"}
    assert {p.name for p in FIXTURES.glob("*.json")} == covered
