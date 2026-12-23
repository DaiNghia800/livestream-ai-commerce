"""Keep docs/00-overview/ARCHITECTURE.md in step with the code it describes.

These checks only read files; they never import provider SDKs.
"""

from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
ARCHITECTURE = SERVICE_DIR.parents[1] / "docs" / "00-overview" / "ARCHITECTURE.md"


def _doc() -> str:
    return ARCHITECTURE.read_text(encoding="utf-8")


def test_every_root_module_is_described():
    doc = _doc()
    modules = sorted(p.name for p in SERVICE_DIR.glob("*.py"))
    assert modules, "no modules found"
    missing = [name for name in modules if f"`{name}`" not in doc]
    assert missing == []


def test_component_and_flow_sections_are_filled():
    doc = _doc()
    for heading in ("## 2. Thành phần", "## 3. Luồng xử lý"):
        section = doc.split(heading, 1)[1].split("\n## ", 1)[0]
        assert "TODO" not in section, heading


def _section(doc: str, heading: str) -> str:
    return doc.split(heading, 1)[1].split("\n## ", 1)[0]


def test_transport_section_matches_lambda_handler():
    import lambda_handler

    section = _section(_doc(), "## 4. Transport")
    assert "TODO" not in section
    envelope = lambda_handler._result_message(
        {"event_id": "e", "comment_id": "c", "session_id": "s", "customer_id": "u",
         "schema_version": 1, "occurred_at": "t", "content": "x"},
        {"intent": {}},
    )
    for term in (
        "batchItemFailures",
        "itemIdentifier",
        lambda_handler._RESULT_QUEUE_ENV,
        lambda_handler._AI_ENV,
        "AWS_LAMBDA_FUNCTION_NAME",
        envelope["schema_name"],
    ):
        assert f"`{term}`" in section, term


def test_transport_section_matches_sqs_worker():
    import sqs_worker

    section = _section(_doc(), "## 4. Transport")
    source = Path(sqs_worker.__file__).read_text(encoding="utf-8")
    for term in ("SQS_QUEUE_URL", "AI_WORKER_RESULT_QUEUE_URL", "comment.analyzed"):
        assert term in source, term
        assert f"`{term}`" in section, term


def _raised_ai_error_types() -> set[str]:
    import re

    found = set()
    for path in SERVICE_DIR.glob("*.py"):
        text = path.read_text(encoding="utf-8")
        found.update(re.findall(r'AIParsingError\(\s*"(ai_[a-z_]+)"', text))
        found.update(re.findall(r'error_type = "(ai_[a-z_]+)"', text))
    return found


def test_error_table_covers_every_error_type():
    import lambda_handler

    section = _section(_doc(), "## 5. Xử lý lỗi")
    assert "TODO" not in section
    raised = _raised_ai_error_types()
    assert raised <= lambda_handler._ERROR_TYPES
    rows = [line for line in section.splitlines() if line.startswith("| `")]
    documented = {line.split("`")[1] for line in rows}
    assert lambda_handler._ERROR_TYPES <= documented


def test_every_adr_links_to_a_commit_or_pr():
    import re

    section = _section(_doc(), "## 6. Quyết định đã duyệt")
    adrs = re.split(r"\n(?=### ADR-)", section)[1:]
    assert len(adrs) >= 2
    for adr in adrs:
        title = adr.splitlines()[0]
        assert re.search(r"`[0-9a-f]{7,40}`|PR #\d+", adr), title
        for heading in ("Bối cảnh", "Quyết định", "Hệ quả"):
            assert f"**{heading}:**" in adr, (title, heading)
