"""Process SQS batches offline and report failed records without external calls."""

import json
import logging
import os
import re
import time

from process_comment import process_comment_event


logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)

_DECISIONS = {"purchase_candidate", "needs_clarification", "no_purchase"}
_INPUT_ERRORS = {
    "invalid_event", "wrong_event_type", "missing_field", "invalid_type",
    "unsupported_schema", "invalid_format", "empty_content",
}
_TRANSIENT_ERRORS = {"ai_timeout", "ai_network", "ai_rate_limit", "ai_transient"}
_TECHNICAL_ERRORS = {"ai_authentication", "ai_configuration", "ai_invalid_response"}
_INFORMATIONAL_ERRORS = {"ai_unavailable"}
_ERROR_TYPES = _INPUT_ERRORS | _TRANSIENT_ERRORS | _TECHNICAL_ERRORS | _INFORMATIONAL_ERRORS
_LOG_ID = re.compile(r"[A-Za-z0-9_.:-]{1,128}")
_RESULT_QUEUE_ENV = "COMMERCE_RESULT_QUEUE_URL"
_AI_ENV = "AI_WORKER_USE_AI"
_GEMINI_KEY_ENV = "GEMINI_API_KEY"
# Seconds a rate-limited comment waits in SQS after its 1st and 2nd delivery; the 3rd
# delivery asks the customer again. About 25 s in total, because the customer page stops
# polling after 60 s. The queue's maxReceiveCount must be higher than 3.
_RATE_LIMIT_DELAYS = (10, 15)
_GEMINI_KEY_PARAM_ENV = "GEMINI_API_KEY_SSM_PARAM"


def _use_ai_enabled() -> bool:
    """Return whether AI fallback is enabled from environment configuration.

    Defaults to False if unset or blank.
    Accepts case-insensitive 'true' or 'false' (whitespace stripped).
    Raises ValueError on unrecognized values to fail safely without silently enabling AI.
    """
    raw = os.environ.get(_AI_ENV)
    if raw is None:
        return False
    val = raw.strip().lower()
    if not val:
        return False
    if val == "true":
        return True
    if val == "false":
        return False
    raise ValueError(f"Invalid {_AI_ENV} value: {raw!r}. Expected 'true' or 'false'.")


def _load_gemini_key():
    """Read the Gemini key from SSM once per process when only its name is configured.

    The key stays out of the Lambda configuration and the Terraform state. A failed
    read leaves the key unset: comments that need AI then fail as ai_configuration and
    SQS redelivers them, while the rest of the batch is unaffected. The next invocation
    tries again.
    """
    name = os.environ.get(_GEMINI_KEY_PARAM_ENV, "").strip()
    if not name or os.environ.get(_GEMINI_KEY_ENV, "").strip():
        return
    try:
        import boto3

        response = boto3.client("ssm").get_parameter(Name=name, WithDecryption=True)
        os.environ[_GEMINI_KEY_ENV] = response["Parameter"]["Value"].strip()
    except Exception as error:
        # The exception text can hold the ARN and account ID; log only its type.
        logger.error("Cannot read the Gemini key from SSM (%s)", type(error).__name__)


def _safe_id(value):
    """Keep bounded opaque IDs; redact other values without changing processing."""
    return value if isinstance(value, str) and _LOG_ID.fullmatch(value) else None


def _failure_kind(error_type):
    """Classify diagnostics only; do not add processor error types or retry loops."""
    if error_type in _INFORMATIONAL_ERRORS:
        return None
    if error_type in _INPUT_ERRORS:
        return "invalid_input"
    if error_type in _TRANSIENT_ERRORS:
        return "transient"
    if error_type in _TECHNICAL_ERRORS:
        return "technical"
    return "unexpected"


def _reject_constant(value):
    """Reject NaN and Infinity, which are not JSON values."""
    raise ValueError("Invalid JSON constant")


def _create_sqs_client():
    """Load the Lambda-provided AWS SDK only when result publishing is enabled."""
    import boto3

    return boto3.client("sqs")


def _result_message(event, result):
    """Build a versioned result envelope while preserving the original comment text."""
    return {
        "schema_name": "ai-worker.intent-result",
        "schema_version": 1,
        "event_id": event["event_id"],
        "comment_id": event["comment_id"],
        "session_id": event["session_id"],
        "customer_id": event["customer_id"],
        "source_schema_version": event["schema_version"],
        "occurred_at": event["occurred_at"],
        "content": event["content"],
        "intent": result["intent"],
    }


def _publish_result(event, result, queue_url):
    """Publish one successful intent result; callers handle and sanitize failures."""
    client = _create_sqs_client()
    client.send_message(
        QueueUrl=queue_url,
        MessageBody=json.dumps(_result_message(event, result), ensure_ascii=False),
    )


def _requeue_rate_limited(record):
    """Delay redelivery of a rate-limited record; return False when it must be answered now.

    Without the shorter visibility timeout the comment would wait for the queue default,
    which can outlast the customer's page, so any failure here means "do not retry".
    """
    attributes = record.get("attributes")
    if not isinstance(attributes, dict):
        return False
    try:
        attempt = int(attributes["ApproximateReceiveCount"])
        if not 1 <= attempt <= len(_RATE_LIMIT_DELAYS):
            return False
        _, _, _, region, account, name = record["eventSourceARN"].split(":")
        _create_sqs_client().change_message_visibility(
            QueueUrl=f"https://sqs.{region}.amazonaws.com/{account}/{name}",
            ReceiptHandle=record["receiptHandle"],
            VisibilityTimeout=_RATE_LIMIT_DELAYS[attempt - 1],
        )
        return True
    except Exception as error:
        logger.warning("Cannot delay a rate-limited record (%s)", type(error).__name__)
        return False


def handler(event, context):
    """Return SQS partial failures; malformed acknowledgment metadata fails the batch."""
    if not isinstance(event, dict) or not isinstance(event.get("Records"), list):
        raise ValueError("Expected an SQS Records list")

    records = event["Records"]
    # Validate all acknowledgment IDs before processing any record.
    for record in records:
        if (not isinstance(record, dict)
                or not isinstance(record.get("messageId"), str)
                or not record["messageId"].strip()):
            raise ValueError("Every SQS record must have a non-empty messageId")

    use_ai = _use_ai_enabled()
    if use_ai:
        _load_gemini_key()

    failures = []
    for record in records:
        started = time.monotonic()
        comment = None
        decision = error_type = failure_kind = None
        try:
            if "body" not in record:
                error_type = "missing_field"
            elif not isinstance(record["body"], str):
                error_type = "invalid_type"
            else:
                try:
                    comment = json.loads(record["body"], parse_constant=_reject_constant)
                except (ValueError, RecursionError):
                    error_type = "invalid_format"
                else:
                    result = process_comment_event(comment, use_ai=use_ai)
                    if result["status"] == "error":
                        candidate = result.get("error_type")
                        error_type = (candidate if isinstance(candidate, str)
                                      and candidate in _ERROR_TYPES else None)
                        failure_kind = _failure_kind(error_type)
                    elif (result["status"] == "ok"
                          and result.get("ai_error_type") == "ai_rate_limit"
                          and _requeue_rate_limited(record)):
                        error_type = "ai_rate_limit"
                        failure_kind = "transient"
                    elif result["status"] == "ok":
                        decision = result["intent"]["decision"]
                        if decision not in _DECISIONS:
                            raise ValueError("Unexpected processor decision")
                        if result.get("error_type") == "ai_unavailable":
                            error_type = "ai_unavailable"
                        queue_url = os.environ.get(_RESULT_QUEUE_ENV)
                        if queue_url:
                            try:
                                _publish_result(comment, result, queue_url)
                            except Exception:
                                failure_kind = "technical"
                        elif os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
                            # Never acknowledge a live event when its result has nowhere to go.
                            failure_kind = "technical"
                    else:
                        raise ValueError("Unexpected processor status")
            if failure_kind is None and error_type is not None:
                failure_kind = _failure_kind(error_type)
        except Exception:
            # The batch boundary reports bugs as failures without exposing exception data.
            decision = error_type = None
            failure_kind = "unexpected"

        correlation = comment if isinstance(comment, dict) else {}
        logger.info(json.dumps({
            "event_id": _safe_id(correlation.get("event_id")),
            "comment_id": _safe_id(correlation.get("comment_id")),
            "sqs_message_id": _safe_id(record["messageId"]),
            "decision": decision,
            "latency_ms": round((time.monotonic() - started) * 1000, 3),
            "error_type": error_type,
            "failure_kind": failure_kind,
        }))
        if failure_kind is not None:
            failures.append({"itemIdentifier": record["messageId"]})

    return {"batchItemFailures": failures}
