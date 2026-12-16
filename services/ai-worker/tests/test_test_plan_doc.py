"""Keep the test inventory in docs/TEST_PLAN.md in step with tests/.

Only reads files. Counts per file are checked by hand against
`pytest --collect-only -q` (see PROGRESS.md M2.2); this guard catches a
test file being added or removed without updating the table.
"""

import re
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
TEST_PLAN = SERVICE_DIR / "docs" / "TEST_PLAN.md"
LEVELS = {"unit", "integration", "package", "doc"}
ROW = re.compile(r"^\| `(test_\w+\.py)` \| (\w+) \| (\d+) \| (\d+) \|", re.MULTILINE)


def _inventory():
    text = TEST_PLAN.read_text(encoding="utf-8")
    section = text.split("### A.", 1)[1].split("\n### ", 1)[0]
    return ROW.findall(section)


def test_inventory_lists_every_test_file_once():
    listed = [name for name, *_ in _inventory()]
    on_disk = sorted(p.name for p in (SERVICE_DIR / "tests").glob("test_*.py"))
    assert sorted(listed) == on_disk


def test_inventory_rows_use_known_levels_and_sane_counts():
    rows = _inventory()
    assert rows
    for name, level, collected, skipped in rows:
        assert level in LEVELS, name
        assert 0 <= int(skipped) <= int(collected), name


def test_traceability_references_exist():
    text = TEST_PLAN.read_text(encoding="utf-8")
    section = text.split("### D. Ma trận truy vết", 1)[1]
    refs = re.findall(r"`(test_\w+\.py)::(test_\w+)`", section)
    assert len(refs) >= 25
    for file_name, test_name in refs:
        source = (SERVICE_DIR / "tests" / file_name).read_text(encoding="utf-8")
        assert re.search(rf"def {test_name}\(", source), f"{file_name}::{test_name}"


def test_every_requirement_has_a_test():
    text = TEST_PLAN.read_text(encoding="utf-8")
    section = text.split("### D. Ma trận truy vết", 1)[1]
    rows = re.findall(r"^\| (REQ-\d+) \|.*\| ([^|]*) \|$", section, re.MULTILINE)
    assert rows
    for req, tests in rows:
        assert "::" in tests, req
