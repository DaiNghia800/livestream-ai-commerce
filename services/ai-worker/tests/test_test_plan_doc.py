"""Keep the test inventory in docs/10-test-plan/TEST_PLAN.md in step with tests/.

Only reads files. Counts per file are checked by hand against
`pytest --collect-only -q` (see PROGRESS.md M2.2); this guard catches a
test file being added or removed without updating the table.
"""

import re
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
DOCS_DIR = SERVICE_DIR.parents[1] / "docs"
TEST_PLAN = DOCS_DIR / "10-test-plan" / "TEST_PLAN.md"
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


DEFECTS = DOCS_DIR / "40-defects" / "DEFECTS.md"
SEVERITIES = ("Cao", "Trung bình", "Thấp")


def _report_section():
    text = TEST_PLAN.read_text(encoding="utf-8")
    return text.split("### G.", 1)[1].split("\n### ", 1)[0]


def _defect_counts():
    """Count DEFECTS.md rows by severity and status (first words of each cell)."""
    text = DEFECTS.read_text(encoding="utf-8")
    counts = {sev: {"Đã sửa": 0, "Mở": 0, "Chuyển": 0} for sev in SEVERITIES}
    for row in re.findall(r"^\| D-\d+ \|.*$", text, re.MULTILINE):
        cells = [c.strip() for c in row.strip("|").split("|")]
        severity = next(s for s in SEVERITIES if cells[2].startswith(s))
        status = next(s for s in counts[severity] if cells[7].startswith(s))
        counts[severity][status] += 1
    return counts


def test_report_defect_table_matches_defects_md():
    rows = re.findall(
        r"^\| (Cao|Trung bình|Thấp) \| (\d+) \| (\d+) \| (\d+) \| (\d+) \|$",
        _report_section(),
        re.MULTILINE,
    )
    expected = _defect_counts()
    assert {sev for sev, *_ in rows} == set(SEVERITIES)
    for sev, total, fixed, still_open, moved in rows:
        counts = expected[sev]
        assert (int(fixed), int(still_open), int(moved)) == (
            counts["Đã sửa"], counts["Mở"], counts["Chuyển"]
        ), sev
        assert int(total) == sum(counts.values()), sev


def test_report_test_total_matches_inventory():
    text = TEST_PLAN.read_text(encoding="utf-8")
    inventory = text.split("### A.", 1)[1].split("\n### ", 1)[0]
    total = re.search(r"^\| \*\*Tổng\*\* \| \*\*(\d+)\*\*", inventory, re.MULTILINE)
    reported = re.search(r"\*\*(\d+) test\*\*", _report_section())
    assert total and reported
    assert reported.group(1) == total.group(1)


PROGRESS = DOCS_DIR / "90-project" / "PROGRESS.md"
KIEM_THU = DOCS_DIR / "50-reports" / "KIEM_THU.md"


def test_requirement_count_matches_progress_and_report():
    section = TEST_PLAN.read_text(encoding="utf-8").split("### D. Ma trận truy vết", 1)[1]
    section = section.split("\n### ", 1)[0]
    reqs = re.findall(r"^\| REQ-(\d+) \|", section, re.MULTILINE)
    assert [int(n) for n in reqs] == list(range(1, len(reqs) + 1))
    untested = section.split("Yêu cầu chưa có test tự động:", 1)[1]
    n_untested = len(re.findall(r"^- \*\*", untested, re.MULTILINE))

    m35 = next(line for line in PROGRESS.read_text(encoding="utf-8").splitlines()
               if line.startswith("- [x] M3.5"))
    current = re.search(r"Hiện tại: (\d+) yêu cầu \(REQ-01\.\.REQ-(\d+)\), (\d+) chưa có test", m35)
    assert current, "PROGRESS M3.5 must state the current requirement count"
    assert tuple(map(int, current.groups())) == (len(reqs), len(reqs), n_untested)

    report = KIEM_THU.read_text(encoding="utf-8")
    summary = re.search(r"^\| Yêu cầu truy vết \| (\d+) yêu cầu có test; (\d+) yêu cầu", report, re.MULTILINE)
    chapter = re.search(r"^- (\d+) yêu cầu REQ-01\.\.REQ-(\d+) ", report, re.MULTILINE)
    assert summary and chapter
    assert tuple(map(int, summary.groups())) == (len(reqs), n_untested)
    assert tuple(map(int, chapter.groups())) == (len(reqs), len(reqs))
