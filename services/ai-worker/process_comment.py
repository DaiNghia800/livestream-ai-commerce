"""
Process a comment event from the Realtime service.

This module contains ONLY the processing logic.
It does NOT know where the event came from (file, queue, API).
"""

from datetime import datetime
from typing import Any

from catalog import CatalogProvider
from parse_intent import parse_purchase_intent
from ai_errors import AIParsingError

EXPECTED_EVENT_TYPE: str = "comment.created"
REQUIRED_FIELDS: list[str] = [
    "schema_version",
    "event_id",
    "event_type",
    "occurred_at",
    "comment_id",
    "session_id",
    "customer_id",
    "content"
]


def _make_error(error_type: str, message: str) -> dict[str, Any]:
    """Return a standard error result."""
    return {"status": "error", "error_type": error_type, "message": message}


def process_comment_event(
    event: dict[str, Any],
    *,
    use_ai: bool = True,
    catalog: CatalogProvider | None = None,
) -> dict[str, Any]:
    """
    Validate and process a single comment event.
    
    Args:
        event: A dict parsed from the comment.created contract.
        use_ai: Allow Gemini assistance; False keeps processing fully offline.
        catalog: Optional CatalogProvider for product attributes (colors, sizes).
        
    Returns:
        A dict with status, intent (if valid), and preserved event properties.
    """
    if not isinstance(event, dict):
        return _make_error("invalid_event", "Event is not a JSON object")

    if event.get("event_type") != EXPECTED_EVENT_TYPE:
        return _make_error(
            "wrong_event_type",
            f"Expected '{EXPECTED_EVENT_TYPE}', got '{event.get('event_type')}'",
        )

    for field in REQUIRED_FIELDS:
        if field not in event:
            return _make_error("missing_field", f"Missing '{field}' field")

    # Strict type check for schema_version (bool is a subclass of int in Python, so type() is safer)
    if type(event["schema_version"]) is not int:
        return _make_error("invalid_type", "'schema_version' must be strictly an integer")
    if event["schema_version"] != 1:
        return _make_error("unsupported_schema", "Only schema_version 1 is supported")

    id_fields = ["event_id", "comment_id", "session_id", "customer_id"]
    for f in id_fields:
        val = event[f]
        if not isinstance(val, str) or not val.strip():
            return _make_error("invalid_type", f"'{f}' must be a non-empty string")

    # Validate occurred_at is a valid ISO 8601 string with timezone
    occurred_at_str = event["occurred_at"]
    if not isinstance(occurred_at_str, str):
        return _make_error("invalid_type", "'occurred_at' must be a string")
    
    try:
        dt = datetime.fromisoformat(occurred_at_str.replace('Z', '+00:00'))
        if dt.tzinfo is None:
            return _make_error("invalid_format", "'occurred_at' must include timezone information")
    except ValueError:
        return _make_error("invalid_format", "'occurred_at' is not a valid ISO 8601 timestamp")

    if not isinstance(event["content"], str):
        return _make_error("invalid_type", "'content' is not a string")

    content = event["content"].strip()
    if content == "":
        return _make_error("empty_content", "Empty comment")

    try:
        # Validation passed -> parse intent
        if catalog is not None:
            intent = parse_purchase_intent(content, use_ai=use_ai, catalog=catalog)
        else:
            intent = parse_purchase_intent(content, use_ai=use_ai)
    except AIParsingError as e:
        # Catch known AI errors and return them cleanly for SQS routing
        error_result = _make_error(e.error_type, e.message)
        error_result["event_id"] = event["event_id"]
        error_result["comment_id"] = event["comment_id"]
        return error_result

    clean_intent = intent
    ai_unavailable = False
    ai_error_type = None
    if isinstance(intent, dict) and "error_type" in intent:
        clean_intent = dict(intent)
        ai_error_type = clean_intent.pop("ai_error_type", None)
        if clean_intent.pop("error_type", None) == "ai_unavailable":
            ai_unavailable = True

    res = {
        "status": "ok",
        "event_id": event["event_id"],
        "comment_id": event["comment_id"],
        "session_id": event["session_id"],
        "customer_id": event["customer_id"],
        "content": content,
        "intent": clean_intent,
        "message": f"Processed: {content}",
    }
    if ai_unavailable:
        res["error_type"] = "ai_unavailable"
        if ai_error_type is not None:
            # Lets the transport retry a rate limit; never part of the published intent.
            res["ai_error_type"] = ai_error_type
    return res
