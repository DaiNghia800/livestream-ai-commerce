"""SQS adapter tests with a fake client; no AWS or network access."""

import json
from unittest.mock import Mock, patch

from sqs_worker import build_result, run_once


EVENT = {
    "schema_version": 1,
    "event_id": "11111111-1111-4111-8111-111111111111",
    "event_type": "comment.created",
    "occurred_at": "2026-10-01T03:00:00Z",
    "comment_id": "22222222-2222-4222-8222-222222222222",
    "session_id": "33333333-3333-4333-8333-333333333333",
    "customer_id": "44444444-4444-4444-8444-444444444444",
    "content": "Mua A12 2 cái",
}


def test_build_result_preserves_ids_and_intent():
    with patch("sqs_worker.process_comment_event", return_value={
        "status": "ok", "intent": {"decision": "purchase_candidate"}
    }):
        result = build_result(EVENT)
    assert result["event_id"] == EVENT["event_id"]
    assert result["comment_id"] == EVENT["comment_id"]
    assert result["event_type"] == "comment.analyzed"
    assert result["intent"]["decision"] == "purchase_candidate"


def test_input_is_deleted_only_after_result_send():
    sqs = Mock()
    sqs.receive_message.return_value = {"Messages": [{
        "Body": json.dumps(EVENT), "ReceiptHandle": "receipt-1"
    }]}
    with patch("sqs_worker.build_result", return_value={"status": "ok"}):
        assert run_once(sqs, "input", "result") == 1
    assert sqs.send_message.call_count == 1
    assert sqs.delete_message.call_count == 1
    assert sqs.send_message.call_args.kwargs["QueueUrl"] == "result"


def test_failed_result_send_keeps_input_for_retry():
    sqs = Mock()
    sqs.receive_message.return_value = {"Messages": [{
        "Body": json.dumps(EVENT), "ReceiptHandle": "receipt-1"
    }]}
    sqs.send_message.side_effect = RuntimeError("offline")
    with patch("sqs_worker.build_result", return_value={"status": "ok"}):
        assert run_once(sqs, "input", "result") == 0
    sqs.delete_message.assert_not_called()


# --- M11.5: nhánh lỗi xử lý và cấu hình main() (không gọi AWS thật) ---

import pytest

import sqs_worker


def test_build_result_raises_when_processing_fails():
    with patch("sqs_worker.process_comment_event", return_value={
        "status": "error", "error_type": "invalid_event"
    }):
        with pytest.raises(ValueError, match="invalid_event"):
            build_result(EVENT)


def test_invalid_event_keeps_input_for_redrive():
    sqs = Mock()
    sqs.receive_message.return_value = {"Messages": [{
        "Body": "{not json", "ReceiptHandle": "receipt-1"
    }]}
    assert run_once(sqs, "input", "result") == 0
    sqs.send_message.assert_not_called()
    sqs.delete_message.assert_not_called()


def test_empty_receive_processes_nothing():
    sqs = Mock()
    sqs.receive_message.return_value = {}
    assert run_once(sqs, "input", "result") == 0


@pytest.mark.parametrize(("input_url", "result_url", "message"), [
    (None, "result", "Set SQS_QUEUE_URL"),
    ("input", None, "Set SQS_QUEUE_URL"),
    ("same", "same", "must be different"),
])
def test_main_rejects_bad_queue_config(monkeypatch, input_url, result_url, message):
    for name, value in (("SQS_QUEUE_URL", input_url), ("AI_WORKER_RESULT_QUEUE_URL", result_url)):
        if value is None:
            monkeypatch.delenv(name, raising=False)
        else:
            monkeypatch.setenv(name, value)
    fake_boto3 = Mock()
    with patch.dict("sys.modules", {"boto3": fake_boto3}):
        with pytest.raises(RuntimeError, match=message):
            sqs_worker.main()
    fake_boto3.client.assert_not_called()


def test_main_polls_with_configured_region(monkeypatch):
    monkeypatch.setenv("SQS_QUEUE_URL", "input")
    monkeypatch.setenv("AI_WORKER_RESULT_QUEUE_URL", "result")
    monkeypatch.setenv("AWS_REGION", "test-region-1")
    fake_boto3 = Mock()

    class StopLoop(Exception):
        pass

    with patch.dict("sys.modules", {"boto3": fake_boto3}), \
            patch("sqs_worker.run_once", side_effect=StopLoop) as mock_run:
        with pytest.raises(StopLoop):
            sqs_worker.main()
    fake_boto3.client.assert_called_once_with("sqs", region_name="test-region-1")
    mock_run.assert_called_once_with(fake_boto3.client.return_value, "input", "result")
