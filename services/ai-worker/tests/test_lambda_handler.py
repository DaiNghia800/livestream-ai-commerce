"""Exercise the offline SQS boundary without AWS or Gemini."""

from copy import deepcopy
import importlib
import json
from unittest.mock import Mock

import pytest

from process_comment import process_comment_event


@pytest.fixture
def adapter():
    return importlib.import_module("lambda_handler")


def comment(content="Chốt A12 màu đen size M 2 cái", **overrides):
    event = {
        "schema_version": 1,
        "event_id": "11111111-1111-4111-8111-111111111111",
        "event_type": "comment.created",
        "occurred_at": "2026-10-20T08:00:00Z",
        "comment_id": "22222222-2222-4222-8222-222222222222",
        "session_id": "33333333-3333-4333-8333-333333333333",
        "customer_id": "44444444-4444-4444-8444-444444444444",
        "content": content,
    }
    return dict(event, **overrides)


def record(event=None, message_id="sqs-001"):
    return {"messageId": message_id, "eventSource": "aws:sqs",
            "body": json.dumps(event if event is not None else comment())}


def summaries(caplog):
    return [json.loads(entry.message) for entry in caplog.records
            if entry.name == "lambda_handler"]


@pytest.mark.parametrize("content,decision", [
    ("Chốt A12 màu đen size M 2 cái", "purchase_candidate"),
    ("Chốt A12 đỏ hoặc đen 2 cái", "needs_clarification"),
    ("Chốt A12 sl: 2..5 cái", "needs_clarification"),
    ("Chốt SP-LINEN-001 2 cái", "purchase_candidate"),
    ("Shop đẹp quá", "no_purchase"),
])
def test_business_outcomes_use_actual_processor_offline(
        adapter, monkeypatch, caplog, content, decision):
    event = comment(content)
    original = deepcopy(event)
    processor = Mock(wraps=process_comment_event)
    monkeypatch.setattr(adapter, "process_comment_event", processor)

    assert adapter.handler({"Records": [record(event)]}, None) == {"batchItemFailures": []}
    processor.assert_called_once_with(original, use_ai=False)
    assert event == original
    entry, = summaries(caplog)
    assert entry["decision"] == decision
    assert entry["event_id"] == original["event_id"]
    assert entry["comment_id"] == original["comment_id"]
    assert entry["error_type"] is None
    assert entry["failure_kind"] is None


def test_empty_batch_succeeds_without_processing(adapter, monkeypatch, caplog):
    processor = Mock()
    monkeypatch.setattr(adapter, "process_comment_event", processor)
    assert adapter.handler({"Records": []}, None) == {"batchItemFailures": []}
    processor.assert_not_called()
    assert summaries(caplog) == []


@pytest.mark.parametrize("envelope", [
    None, [], {}, {"Records": None}, {"Records": {}},
    {"Records": [None]}, {"Records": [{}]},
    {"Records": [{"messageId": ""}]},
    {"Records": [{"messageId": "  "}]},
    {"Records": [{"messageId": 123}]},
    {"Records": [record(), {"body": "PRIVATE-ENVELOPE"}]},
])
def test_invalid_envelope_fails_before_processing(adapter, monkeypatch, caplog, envelope):
    processor = Mock()
    monkeypatch.setattr(adapter, "process_comment_event", processor)
    with pytest.raises(ValueError) as error:
        adapter.handler(envelope, None)
    assert "PRIVATE-ENVELOPE" not in str(error.value)
    processor.assert_not_called()
    assert summaries(caplog) == []


@pytest.mark.parametrize("body,error_type", [
    ("{", "invalid_format"),
    ("NaN", "invalid_format"),
    ("[]", "invalid_event"),
    ("null", "invalid_event"),
    (None, "invalid_type"),
    ({"content": "PRIVATE-BODY"}, "invalid_type"),
])
def test_invalid_body_is_a_failed_record(adapter, caplog, body, error_type):
    item = record()
    item["body"] = body
    assert adapter.handler({"Records": [item]}, None) == {
        "batchItemFailures": [{"itemIdentifier": "sqs-001"}]}
    entry, = summaries(caplog)
    assert entry["error_type"] == error_type
    assert entry["failure_kind"] == "invalid_input"
    assert "PRIVATE-BODY" not in caplog.text


def test_missing_body_is_failed_without_fabricating_an_id(adapter, caplog):
    assert adapter.handler({"Records": [{"messageId": "actual-sqs-id"}]}, None) == {
        "batchItemFailures": [{"itemIdentifier": "actual-sqs-id"}]}
    assert summaries(caplog)[0]["error_type"] == "missing_field"


@pytest.mark.parametrize("error_type,failure_kind", [
    ("invalid_type", "invalid_input"),
    ("unsupported_schema", "invalid_input"),
    ("empty_content", "invalid_input"),
    ("ai_timeout", "transient"),
    ("ai_network", "transient"),
    ("ai_rate_limit", "transient"),
    ("ai_transient", "transient"),
    ("ai_authentication", "technical"),
    ("ai_configuration", "technical"),
    ("ai_invalid_response", "technical"),
])
def test_classified_errors_keep_existing_codes(
        adapter, monkeypatch, caplog, error_type, failure_kind):
    processor = Mock(return_value={"status": "error", "error_type": error_type,
                                   "message": "PRIVATE-EXCEPTION"})
    monkeypatch.setattr(adapter, "process_comment_event", processor)
    assert adapter.handler({"Records": [record()]}, None) == {
        "batchItemFailures": [{"itemIdentifier": "sqs-001"}]}
    entry, = summaries(caplog)
    assert entry["error_type"] == error_type
    assert entry["failure_kind"] == failure_kind
    assert "PRIVATE-EXCEPTION" not in caplog.text


def test_actual_invalid_event_retains_correlation_in_log(adapter, caplog):
    event = comment(schema_version=99)
    assert adapter.handler({"Records": [record(event)]}, None) == {
        "batchItemFailures": [{"itemIdentifier": "sqs-001"}]}
    entry, = summaries(caplog)
    assert entry["error_type"] == "unsupported_schema"
    assert entry["event_id"] == event["event_id"]
    assert entry["comment_id"] == event["comment_id"]


def test_mixed_batch_reports_only_failures_and_continues(adapter, monkeypatch, caplog):
    def process(event, *, use_ai):
        assert use_ai is False
        if event["event_id"] == "transient":
            return {"status": "error", "error_type": "ai_transient"}
        if event["event_id"] == "bug":
            raise RuntimeError("PRIVATE-PROGRAMMING-ERROR")
        return process_comment_event(event, use_ai=False)

    monkeypatch.setattr(adapter, "process_comment_event", process)
    bad_json = record(message_id="json-failure")
    bad_json["body"] = "{"
    items = [record(message_id="good-before"), bad_json,
             record(comment(event_id="transient"), "transient-failure"),
             record(comment(event_id="bug"), "unexpected-failure"),
             record(comment("Shop đẹp quá"), "good-after")]
    assert adapter.handler({"Records": items}, None) == {"batchItemFailures": [
        {"itemIdentifier": "json-failure"},
        {"itemIdentifier": "transient-failure"},
        {"itemIdentifier": "unexpected-failure"},
    ]}
    entries = summaries(caplog)
    assert len(entries) == 5
    assert entries[-1]["decision"] == "no_purchase"
    assert entries[3]["failure_kind"] == "unexpected"
    assert entries[3]["decision"] is None
    assert entries[3]["error_type"] is None
    assert "PRIVATE-PROGRAMMING-ERROR" not in caplog.text
    assert all(entry.exc_info is None for entry in caplog.records)


def test_logs_allowlist_metadata_and_fake_latency(adapter, monkeypatch, caplog):
    event = comment("PRIVATE-COMMENT", customer_id="PRIVATE-CUSTOMER")
    result = {"status": "ok", "intent": {"decision": "purchase_candidate",
              "raw": "PRIVATE-RAW"}, "message": "PRIVATE-MESSAGE",
              "content": "PRIVATE-CONTENT", "api_key": "PRIVATE-KEY"}
    monkeypatch.setattr(adapter, "process_comment_event", Mock(return_value=result))
    clock = iter([10.0, 10.125])
    monkeypatch.setattr(adapter.time, "monotonic", lambda: next(clock))
    adapter.handler({"Records": [record(event)]}, None)
    entry, = summaries(caplog)
    assert set(entry) == {"event_id", "comment_id", "sqs_message_id", "decision",
                          "latency_ms", "error_type", "failure_kind"}
    assert entry["latency_ms"] == 125.0
    assert "PRIVATE-" not in caplog.text


@pytest.mark.parametrize("unsafe_id", ["person@example.test", "id\ninjected", "x" * 129,
                                      {"secret": "PRIVATE-ID"}])
def test_unsafe_log_identifiers_are_redacted(adapter, monkeypatch, caplog, unsafe_id):
    monkeypatch.setattr(adapter, "process_comment_event", Mock(return_value={
        "status": "error", "error_type": "invalid_type"}))
    adapter.handler({"Records": [record(comment(event_id=unsafe_id))]}, None)
    assert summaries(caplog)[0]["event_id"] is None
    assert "PRIVATE-ID" not in caplog.text


def test_unknown_error_labels_are_not_logged_as_public_codes(adapter, monkeypatch, caplog):
    monkeypatch.setattr(adapter, "process_comment_event", Mock(return_value={
        "status": "error", "error_type": "PRIVATE-UNKNOWN-ERROR"}))
    assert adapter.handler({"Records": [record()]}, None)["batchItemFailures"]
    entry, = summaries(caplog)
    assert entry["error_type"] is None
    assert entry["failure_kind"] == "unexpected"
    assert "PRIVATE-UNKNOWN-ERROR" not in caplog.text


def test_duplicate_delivery_has_only_repeatable_processing(adapter, monkeypatch, caplog):
    event = comment()
    item = record(event)
    original = deepcopy(item)
    processor = Mock(wraps=process_comment_event)
    monkeypatch.setattr(adapter, "process_comment_event", processor)
    for _ in range(2):
        assert adapter.handler({"Records": [item]}, None) == {"batchItemFailures": []}
    assert item == original
    assert processor.call_count == 2
    assert [entry["decision"] for entry in summaries(caplog)] == ["purchase_candidate"] * 2


def test_api_key_cannot_enable_ai(adapter, monkeypatch, caplog):
    import parse_intent

    monkeypatch.setenv("GEMINI_API_KEY", "synthetic-key-not-a-credential")
    gemini = Mock(side_effect=AssertionError("Gemini must stay disabled"))
    monkeypatch.setattr(parse_intent, "_try_gemini", gemini)
    assert adapter.handler({"Records": [record(comment("Lấy A12 2 cái"))]}, None) == {
        "batchItemFailures": []}
    gemini.assert_not_called()
    assert summaries(caplog)[0]["decision"] == "needs_clarification"


def test_configured_result_queue_receives_versioned_result_with_exact_content(
        adapter, monkeypatch, caplog):
    event = comment("  Chốt A12 2 cái  ")
    client = Mock()
    monkeypatch.setenv("COMMERCE_RESULT_QUEUE_URL", "https://sqs.example/result-queue")
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)
    monkeypatch.setattr(adapter, "_create_sqs_client", lambda: client)

    assert adapter.handler({"Records": [record(event)]}, None) == {"batchItemFailures": []}

    client.send_message.assert_called_once()
    call = client.send_message.call_args.kwargs
    assert call["QueueUrl"] == "https://sqs.example/result-queue"
    payload = json.loads(call["MessageBody"])
    assert payload == {
        "schema_name": "ai-worker.intent-result",
        "schema_version": 1,
        "event_id": event["event_id"],
        "comment_id": event["comment_id"],
        "session_id": event["session_id"],
        "customer_id": event["customer_id"],
        "source_schema_version": event["schema_version"],
        "occurred_at": event["occurred_at"],
        "content": event["content"],
        "intent": process_comment_event(event, use_ai=False)["intent"],
    }
    assert "  Chốt A12 2 cái  " not in caplog.text
    assert "PRIVATE-CUSTOMER" not in caplog.text


def test_result_publish_failure_fails_only_that_record(adapter, monkeypatch, caplog):
    event = comment("Chốt A12 2 cái")
    client = Mock()
    client.send_message.side_effect = RuntimeError("PRIVATE-QUEUE-ERROR")
    monkeypatch.setenv("COMMERCE_RESULT_QUEUE_URL", "https://sqs.example/result-queue")
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)
    monkeypatch.setattr(adapter, "_create_sqs_client", lambda: client)

    assert adapter.handler({"Records": [record(event)]}, None) == {
        "batchItemFailures": [{"itemIdentifier": "sqs-001"}]}
    assert summaries(caplog)[0]["failure_kind"] == "technical"
    assert "PRIVATE-QUEUE-ERROR" not in caplog.text


def test_offline_mode_does_not_create_aws_client(adapter, monkeypatch, caplog):
    monkeypatch.delenv("COMMERCE_RESULT_QUEUE_URL", raising=False)
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)
    client_factory = Mock(side_effect=AssertionError("AWS client must stay disabled"))
    monkeypatch.setattr(adapter, "_create_sqs_client", client_factory)

    assert adapter.handler({"Records": [record()]}, None) == {"batchItemFailures": []}
    client_factory.assert_not_called()


def test_lambda_without_result_queue_fails_valid_records(adapter, monkeypatch, caplog):
    monkeypatch.delenv("COMMERCE_RESULT_QUEUE_URL", raising=False)
    monkeypatch.setenv("AWS_LAMBDA_FUNCTION_NAME", "synthetic-worker")
    client_factory = Mock(side_effect=AssertionError("Queue is not configured"))
    monkeypatch.setattr(adapter, "_create_sqs_client", client_factory)

    assert adapter.handler({"Records": [record()]}, None) == {
        "batchItemFailures": [{"itemIdentifier": "sqs-001"}]}
    entry, = summaries(caplog)
    assert entry["decision"] == "purchase_candidate"
    assert entry["error_type"] is None
    assert entry["failure_kind"] == "technical"
    client_factory.assert_not_called()


@pytest.mark.parametrize("env_val,expected", [
    (None, False),
    ("", False),
    ("   ", False),
    ("false", False),
    ("False", False),
    ("FALSE", False),
    ("  false  ", False),
    ("true", True),
    ("True", True),
    ("TRUE", True),
    ("  true  ", True),
])
def test_use_ai_enabled_configuration(adapter, monkeypatch, env_val, expected):
    if env_val is None:
        monkeypatch.delenv("AI_WORKER_USE_AI", raising=False)
    else:
        monkeypatch.setenv("AI_WORKER_USE_AI", env_val)
    assert adapter._use_ai_enabled() is expected


@pytest.mark.parametrize("invalid_val", [
    "yes", "no", "1", "0", "enabled", "disabled", "t", "f", "truthy",
])
def test_use_ai_enabled_invalid_fails_safely(adapter, monkeypatch, invalid_val):
    monkeypatch.setenv("AI_WORKER_USE_AI", invalid_val)
    with pytest.raises(ValueError, match="Invalid AI_WORKER_USE_AI value"):
        adapter._use_ai_enabled()


def test_handler_passes_use_ai_true_when_configured(adapter, monkeypatch):
    monkeypatch.setenv("AI_WORKER_USE_AI", "true")
    processor = Mock(return_value={"status": "ok", "intent": {"decision": "no_purchase"}})
    monkeypatch.setattr(adapter, "process_comment_event", processor)

    assert adapter.handler({"Records": [record(comment("Shop đẹp quá"))]}, None) == {
        "batchItemFailures": []
    }
    processor.assert_called_once_with(comment("Shop đẹp quá"), use_ai=True)


def test_handler_fails_entire_batch_on_invalid_ai_env(adapter, monkeypatch):
    monkeypatch.setenv("AI_WORKER_USE_AI", "invalid-value")
    processor = Mock()
    monkeypatch.setattr(adapter, "process_comment_event", processor)

    with pytest.raises(ValueError, match="Invalid AI_WORKER_USE_AI value"):
        adapter.handler({"Records": [record(comment())]}, None)
    processor.assert_not_called()


def test_ai_fallback_with_successful_publish(adapter, monkeypatch, caplog):
    monkeypatch.setenv("AI_WORKER_USE_AI", "true")
    monkeypatch.setenv("COMMERCE_RESULT_QUEUE_URL", "https://sqs.example/result-queue")
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)
    client = Mock()
    monkeypatch.setattr(adapter, "_create_sqs_client", lambda: client)

    import parse_intent
    monkeypatch.setattr(parse_intent, "_try_ai", Mock(side_effect=parse_intent.AIRestFallbackError("ai_rate_limit")))

    evt = comment("Lấy A12 2 cái")
    res = adapter.handler({"Records": [record(evt, "sqs-001")]}, None)

    assert res == {"batchItemFailures": []}
    entry, = summaries(caplog)
    assert entry["error_type"] == "ai_unavailable"
    assert entry["failure_kind"] is None
    client.send_message.assert_called_once()


def test_ai_fallback_with_publish_failure(adapter, monkeypatch, caplog):
    monkeypatch.setenv("AI_WORKER_USE_AI", "true")
    monkeypatch.setenv("COMMERCE_RESULT_QUEUE_URL", "https://sqs.example/result-queue")
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)
    client = Mock()
    client.send_message.side_effect = RuntimeError("SQS publish failed")
    monkeypatch.setattr(adapter, "_create_sqs_client", lambda: client)

    import parse_intent
    monkeypatch.setattr(parse_intent, "_try_ai", Mock(side_effect=parse_intent.AIRestFallbackError("ai_rate_limit")))

    evt = comment("Lấy A12 2 cái")
    res = adapter.handler({"Records": [record(evt, "sqs-001")]}, None)

    assert res == {"batchItemFailures": [{"itemIdentifier": "sqs-001"}]}
    entry, = summaries(caplog)
    assert entry["error_type"] == "ai_unavailable"
    assert entry["failure_kind"] == "technical"


def test_ai_fallback_in_lambda_without_result_queue(adapter, monkeypatch, caplog):
    monkeypatch.setenv("AI_WORKER_USE_AI", "true")
    monkeypatch.delenv("COMMERCE_RESULT_QUEUE_URL", raising=False)
    monkeypatch.setenv("AWS_LAMBDA_FUNCTION_NAME", "worker-function")

    import parse_intent
    monkeypatch.setattr(parse_intent, "_try_ai", Mock(side_effect=parse_intent.AIRestFallbackError("ai_rate_limit")))

    evt = comment("Lấy A12 2 cái")
    res = adapter.handler({"Records": [record(evt, "sqs-001")]}, None)

    assert res == {"batchItemFailures": [{"itemIdentifier": "sqs-001"}]}
    entry, = summaries(caplog)
    assert entry["error_type"] == "ai_unavailable"
    assert entry["failure_kind"] == "technical"


def test_ai_fallback_published_envelope_keys_and_no_error_type_in_intent(adapter, monkeypatch):
    monkeypatch.setenv("AI_WORKER_USE_AI", "true")
    monkeypatch.setenv("COMMERCE_RESULT_QUEUE_URL", "https://sqs.example/result-queue")
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)
    client = Mock()
    monkeypatch.setattr(adapter, "_create_sqs_client", lambda: client)

    import parse_intent
    monkeypatch.setattr(parse_intent, "_try_ai", Mock(side_effect=parse_intent.AIRestFallbackError("ai_rate_limit")))

    evt = comment("Lấy A12 2 cái")
    adapter.handler({"Records": [record(evt, "sqs-001")]}, None)

    client.send_message.assert_called_once()
    body = json.loads(client.send_message.call_args.kwargs["MessageBody"])

    expected_envelope_keys = {
        "schema_name", "schema_version", "event_id", "comment_id",
        "session_id", "customer_id", "source_schema_version",
        "occurred_at", "content", "intent"
    }
    assert set(body.keys()) == expected_envelope_keys
    assert "error_type" not in body["intent"]


# ---------- M13.2: Gemini key from SSM ----------


@pytest.fixture
def ssm(adapter, monkeypatch):
    """Fake boto3 whose ssm client returns a synthetic key."""
    import sys
    from types import SimpleNamespace

    client = Mock()
    client.get_parameter.return_value = {"Parameter": {"Value": "synthetic-key\n"}}
    monkeypatch.setitem(sys.modules, "boto3", SimpleNamespace(client=Mock(return_value=client)))
    monkeypatch.setenv("GEMINI_API_KEY_SSM_PARAM", "/test/GEMINI_API_KEY")
    # Register the variable so monkeypatch removes what the handler writes to os.environ.
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setattr(adapter, "process_comment_event",
                        lambda event, use_ai: process_comment_event(event, use_ai=False))
    return client


def test_gemini_key_is_read_from_ssm_once(adapter, monkeypatch, ssm):
    import os

    monkeypatch.setenv("AI_WORKER_USE_AI", "true")
    adapter.handler({"Records": [record()]}, None)
    adapter.handler({"Records": [record()]}, None)
    ssm.get_parameter.assert_called_once_with(Name="/test/GEMINI_API_KEY", WithDecryption=True)
    assert os.environ["GEMINI_API_KEY"] == "synthetic-key"


@pytest.mark.parametrize("name,value", [
    ("AI_WORKER_USE_AI", "false"),
    ("GEMINI_API_KEY", "already-set"),
    ("GEMINI_API_KEY_SSM_PARAM", ""),
])
def test_ssm_is_not_called_when_not_needed(adapter, monkeypatch, ssm, name, value):
    monkeypatch.setenv("AI_WORKER_USE_AI", "true")
    monkeypatch.setenv(name, value)
    adapter.handler({"Records": [record()]}, None)
    ssm.get_parameter.assert_not_called()


def test_ssm_failure_keeps_regex_comments_working_and_hides_details(
        adapter, monkeypatch, ssm, caplog):
    monkeypatch.setenv("AI_WORKER_USE_AI", "true")
    ssm.get_parameter.side_effect = RuntimeError("arn:aws:ssm:x:123456789012:secret")
    assert adapter.handler({"Records": [record()]}, None) == {"batchItemFailures": []}
    assert "Cannot read the Gemini key from SSM (RuntimeError)" in caplog.text
    assert "123456789012" not in caplog.text
    ssm.get_parameter.side_effect = None
    adapter.handler({"Records": [record()]}, None)
    assert ssm.get_parameter.call_count == 2  # retried on the next invocation


def rate_limited_record(attempt, message_id="sqs-001", content="lấy A12 2 cái"):
    return dict(
        record(comment(content), message_id),
        receiptHandle=f"handle-{message_id}",
        eventSourceARN="arn:aws:sqs:ap-southeast-1:123456789012:comments",
        attributes={"ApproximateReceiveCount": attempt},
    )


@pytest.fixture
def rate_limited(adapter, monkeypatch):
    """Gemini always answers 429; return the fake SQS client."""
    import parse_intent
    client = Mock()
    monkeypatch.setenv("AI_WORKER_USE_AI", "true")
    monkeypatch.setenv("COMMERCE_RESULT_QUEUE_URL", "https://example.invalid/results")
    monkeypatch.setattr(adapter, "_create_sqs_client", lambda: client)
    monkeypatch.setattr(parse_intent, "_try_ai",
                        Mock(side_effect=parse_intent.AIRestFallbackError("ai_rate_limit")))
    return client


@pytest.mark.parametrize("attempt,delay", [("1", 10), ("2", 15)])
def test_rate_limited_comment_returns_to_the_queue(adapter, caplog, rate_limited, attempt, delay):
    response = adapter.handler({"Records": [rate_limited_record(attempt)]}, None)

    assert response == {"batchItemFailures": [{"itemIdentifier": "sqs-001"}]}
    rate_limited.send_message.assert_not_called()
    rate_limited.change_message_visibility.assert_called_once_with(
        QueueUrl="https://sqs.ap-southeast-1.amazonaws.com/123456789012/comments",
        ReceiptHandle="handle-sqs-001", VisibilityTimeout=delay)
    entry = json.loads(caplog.records[-1].message)
    assert (entry["error_type"], entry["failure_kind"], entry["decision"]) == (
        "ai_rate_limit", "transient", None)


@pytest.mark.parametrize("attempt", ["3", "4", "0", "bad", None])
def test_rate_limited_comment_is_answered_when_retries_are_over(adapter, rate_limited, attempt):
    response = adapter.handler({"Records": [rate_limited_record(attempt)]}, None)

    assert response == {"batchItemFailures": []}
    rate_limited.change_message_visibility.assert_not_called()
    intent = json.loads(rate_limited.send_message.call_args.kwargs["MessageBody"])["intent"]
    assert intent["decision"] == "needs_clarification"
    assert not {"error_type", "ai_error_type"} & intent.keys()


def test_rate_limited_comment_is_answered_when_it_cannot_be_delayed(
        adapter, caplog, rate_limited):
    rate_limited.change_message_visibility.side_effect = RuntimeError("secret arn")

    assert adapter.handler({"Records": [rate_limited_record("1")]}, None) == {
        "batchItemFailures": []}
    rate_limited.send_message.assert_called_once()
    assert "secret arn" not in caplog.text


def test_rate_limit_retry_does_not_hold_back_the_rest_of_the_batch(adapter, rate_limited):
    records = [rate_limited_record("1", "limited"),
               rate_limited_record("1", "clear", "Chốt A12 2 cái")]

    assert adapter.handler({"Records": records}, None) == {
        "batchItemFailures": [{"itemIdentifier": "limited"}]}
    intent = json.loads(rate_limited.send_message.call_args.kwargs["MessageBody"])["intent"]
    assert intent["decision"] == "purchase_candidate"


def test_other_ai_errors_are_answered_without_a_retry(adapter, monkeypatch, rate_limited):
    import parse_intent
    monkeypatch.setattr(parse_intent, "_try_ai",
                        Mock(side_effect=parse_intent.AIRestFallbackError("ai_timeout")))

    assert adapter.handler({"Records": [rate_limited_record("1")]}, None) == {
        "batchItemFailures": []}
    rate_limited.change_message_visibility.assert_not_called()
    rate_limited.send_message.assert_called_once()
