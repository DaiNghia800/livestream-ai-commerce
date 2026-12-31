"""Build docs/20-test-design/test-cases.xlsx from cases.py and real result files.

Usage (from Git root; result files come from a real run, see docs/30-test-execution):
  python scripts/testdocs/build_test_cases_xlsx.py \
      --junit <pytest junit.xml> --vitest <vitest json> [--playwright <playwright json>] \
      [--run-note "<commit, date>"] --out docs/20-test-design/test-cases.xlsx

Statuses are only taken from those files. A case whose test is not found in
any file is "Chưa chạy"; a case without an automated test is "Chưa có test"
with the reason from cases.py. Vitest ``it.fails`` that pass are reported as
"Expected fail" (never merged into Pass). Exits non-zero if a linked test file
does not exist, so a renamed test cannot silently drop out of the sheet.
"""

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cases import CASES, REQUIREMENTS  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
TEST_PLAN = ROOT / "docs" / "10-test-plan" / "TEST_PLAN.md"


def appendix_d_tests():
    """REQ-xx -> automated tests listed in TEST_PLAN appendix D (worker RTM)."""
    section = TEST_PLAN.read_text(encoding="utf-8").split("### D. Ma trận truy vết", 1)[1].split("\n### ", 1)[0]
    out = {}
    for line in section.splitlines():
        if line.startswith("| REQ-"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            out[cells[0]] = cells[-1].replace("`", "")
    return out


def load_junit(path):
    """Map 'services/ai-worker/tests/<file>.py' -> {test name: status}."""
    out = defaultdict(dict)
    if not path:
        return out
    for case in ET.parse(path).getroot().iter("testcase"):
        parts = case.get("classname").split(".")
        while parts and not parts[-1].startswith("test_"):
            parts.pop()  # drop test class names (TestEventTypeValidation)
        file = "/".join(parts) + ".py"
        if case.find("failure") is not None or case.find("error") is not None:
            status = "Fail"
        elif case.find("skipped") is not None:
            status = "Expected fail" if "xfail" in (case.find("skipped").get("type") or "") else "Skip"
        else:
            status = "Pass"
        out[file][case.get("name")] = status
    return out


def load_vitest(path, prefix):
    """Map '<prefix>/<relative test path>' -> {title: status}. Works for vitest and playwright JSON."""
    out = defaultdict(dict)
    if not path:
        return out
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if "testResults" in data:  # vitest
        for suite in data["testResults"]:
            rel = Path(suite["name"]).as_posix()
            rel = rel[rel.index(prefix):] if prefix in rel else rel
            for a in suite["assertionResults"]:
                status = {"passed": "Pass", "failed": "Fail", "skipped": "Skip",
                          "pending": "Skip", "todo": "Skip"}.get(a["status"], a["status"])
                # Vitest JSON does not flag it.fails; by convention every it.fails title
                # carries the debt/defect code, e.g. "... [TD-18 self-heal]".
                if status == "Pass" and re.search(r"\[(TD|D)-\d+", a["title"]):
                    status = "Expected fail"
                out[rel][a["title"]] = status
        return out

    def walk(suite, file):  # playwright
        file = suite.get("file", file)
        for spec in suite.get("specs", []):
            results = [t.get("status") for t in spec.get("tests", [])]
            if all(r == "expected" for r in results):
                status = "Pass"
            elif any(r == "unexpected" for r in results):
                status = "Fail"
            elif all(r == "skipped" for r in results):
                status = "Skip"
            else:
                status = "Pass (flaky, retry)" if "flaky" in results else "/".join(results)
            prev = out[prefix + file].get(spec["title"])
            out[prefix + file][spec["title"]] = status if prev in (None, status) else f"{prev}; {status}"
        for child in suite.get("suites", []):
            walk(child, file)

    for s in data.get("suites", []):
        walk(s, s.get("file", ""))
    return out


def resolve(link, results):
    file, _, name = link.partition("::")
    if not (ROOT / file).exists():
        raise SystemExit(f"linked test file missing: {file}")
    found = results.get(file, {})
    if name.endswith("*]") or name.endswith("*"):
        stem = name[:-2] if name.endswith("*]") else name[:-1]
        hits = [s for n, s in found.items() if n.startswith(stem)]
    else:
        hits = [s for n, s in found.items() if n == name or n.startswith(name + "[")]
    if not hits:
        return "Chưa chạy", "Không tìm thấy trong file kết quả của lần chạy này"
    if all(h == "Pass" for h in hits):
        return "Pass", f"Đúng như mong đợi ({len(hits)}/{len(hits)} lượt pass)"
    if all(h in ("Pass", "Expected fail") for h in hits):
        return "Expected fail", f"Lỗi đã biết, test ghi it.fails/xfail ({hits.count('Expected fail')} lượt)"
    fails = sum(h.startswith("Fail") for h in hits)
    return ("Fail" if fails else hits[0]), f"{fails}/{len(hits)} lượt fail" if fails else ", ".join(hits)


FILL = {"Pass": "C6EFCE", "Pass (chạy tay)": "C6EFCE", "Fail": "FFC7CE", "Expected fail": "FFEB9C",
        "Chưa có test": "D9D9D9", "Chưa chạy": "D9D9D9"}


def write_sheet(ws, headers, rows, widths):
    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="305496")
        cell.alignment = Alignment(wrap_text=True, vertical="top")
    for row in rows:
        ws.append(row)
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for row in ws.iter_rows(min_row=2):
        for cell in row:
            cell.alignment = Alignment(wrap_text=True, vertical="top")
    ws.freeze_panes = "B2"
    ws.auto_filter.ref = ws.dimensions


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--junit")
    ap.add_argument("--vitest")
    ap.add_argument("--playwright")
    ap.add_argument("--playwright-e2e")
    ap.add_argument("--run-note", default="")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    results = {}
    results.update(load_junit(args.junit))
    results.update(load_vitest(args.vitest, "tests/"))
    for k, v in load_vitest(args.playwright, "apps/web/tests/").items():
        results[k] = v
    for k, v in load_vitest(args.playwright_e2e, "apps/web/e2e/").items():
        results[k] = v
    # vitest paths are relative to services/commerce
    results = {("services/commerce/" + k if k.startswith("tests/") else k): v for k, v in results.items()}

    req_ids = {r[0] for r in REQUIREMENTS}
    rows, by_req, counts = [], defaultdict(list), defaultdict(int)
    for c in CASES:
        assert c["req"] in req_ids, c["id"]
        if c["link"].startswith("docs/"):
            # Đo tay (k6, bench): link tới file kết quả đã commit, số lấy từ file đó.
            if not (ROOT / c["link"]).exists():
                raise SystemExit(f"linked result file missing: {c['link']}")
            status, actual, link = "Pass (chạy tay)", c["manual"], c["link"]
        elif c["link"]:
            status, actual = resolve(c["link"], results)
            link = c["link"]
        else:
            status, actual, link = "Chưa có test", c["manual"], "(chưa có test tự động)"
        counts[status] += 1
        by_req[c["req"]].append((c["id"], c["type"], status))
        rows.append([c["id"], c["req"], c["type"], c["technique"], c["pre"], c["steps"],
                     c["data"], c["expected"], actual, status, link])

    wb = Workbook()
    ws = wb.active
    ws.title = "TestCases"
    write_sheet(ws, ["ID", "Yêu cầu", "Loại test", "Kỹ thuật", "Tiền điều kiện", "Bước",
                     "Dữ liệu vào", "Kết quả mong đợi", "Kết quả thực tế", "Trạng thái", "Link test"],
                rows, [8, 9, 11, 9, 24, 30, 30, 32, 30, 13, 60])
    for row in ws.iter_rows(min_row=2):
        fill = FILL.get(row[9].value)
        if fill:
            row[9].fill = PatternFill("solid", fgColor=fill)

    rtm = []
    auto = appendix_d_tests()
    for req, name, source, types in REQUIREMENTS:
        cases = by_req.get(req, [])
        ok = [cid for cid, _, s in cases if s in ("Pass", "Pass (chạy tay)", "Expected fail")]
        cover = "Có ca pass" if ok else ("Có ca, chưa có test tự động" if cases else
                "Không có ca trong sheet; test tự động ở TEST_PLAN phụ lục D")
        rtm.append([req, name, source, types, ", ".join(cid for cid, *_ in cases),
                    ", ".join(sorted({t for _, t, _ in cases})), cover, auto.get(req, "")])
    write_sheet(wb.create_sheet("RTM"),
                ["Mã yêu cầu", "Yêu cầu", "Nguồn", "Loại test dự kiến", "Test case",
                 "Loại test có ca", "Tình trạng phủ", "Test tự động (TEST_PLAN phụ lục D)"],
                rtm, [10, 50, 22, 16, 22, 16, 24, 70])

    total = len(CASES)
    plan = [
        ["Mã / phiên bản", "TP-AIW-01 v0.3 (toàn hệ thống); bản đầy đủ: docs/10-test-plan/TEST_PLAN.md"],
        ["Đối tượng", "AI Worker (Python, kiểm thử sâu); Commerce (Express + Postgres); Web (Next.js)"],
        ["Mục tiêu", "Không tạo purchase_candidate khi thiếu bằng chứng / AI không khả dụng; đơn và tồn kho đúng; UI hiển thị đúng"],
        ["Unit", "pytest (worker), vitest + pg giả (Commerce)"],
        ["Integration", "pytest trong process (worker); vitest + Postgres thật commerce_test_db (Commerce); golden file liên service (M11.3)"],
        ["API", "supertest (Commerce tests/api/**)"],
        ["UI / E2E", "Playwright trên bản build, API stub (CI); 1 spec không stub chạy tay (M11.6)"],
        ["Hiệu năng", "k6 cho Commerce local; script đo worker offline (M11.2)"],
        ["Kỹ thuật hộp đen", "EP (31 lớp), BVA (số lượng, độ dài comment, độ dài mã, ngưỡng confidence), bảng quyết định apply_decision (13 cột)"],
        ["Kỹ thuật hộp trắng", "Coverage lệnh + nhánh, CFG + V(G) cho 3 hàm (docs/20-test-design/cfg), mutation testing"],
        ["Tiêu chí vào", "Code đã merge vào nhánh kiểm thử; commerce_test_db đã migrate; không cần AWS"],
        ["Tiêu chí ra", "0 test fail; worker coverage lệnh và nhánh > 90%; Commerce CI ≥ 90% (4 chỉ số); mỗi REQ có ≥ 1 ca hoặc lý do; k6 đạt ngưỡng TEST_PLAN mục 6"],
        ["Tạm dừng", "Cần AWS/deploy/secret; quyết định nghiệp vụ chưa rõ"],
        ["Rủi ro", "Commerce nhánh sát ngưỡng 90% (gộp local 90.13% sau M11.8); Playwright: D-26 (test customer-livestream.spec.ts:647 fail ở CI); local không đo được độ trễ SQS/Lambda; TD-20 reconciler còn mở"],
        ["Lịch", "Đóng băng code 22/12, nộp 24/12 (PROGRESS.md M11)"],
        ["Sheet này", f"{total} ca; Pass {counts['Pass']}, Fail {counts['Fail']}, Expected fail {counts['Expected fail']}, "
                      f"Pass (chạy tay) {counts['Pass (chạy tay)']}, Chưa chạy {counts['Chưa chạy']}, Chưa có test {counts['Chưa có test']}"],
        ["Nguồn kết quả", args.run_note or "(không ghi)"],
        ["CI Web (ngoài 80 ca)", "Sheet chỉ phản ánh lượt local P1. CI PR #103: apps/web/tests/customer-livestream.spec.ts:647 (không thuộc 80 ca) FAIL cả 2 lượt ở run 50644459573 (360 passed, 1 failed, 13 skipped) → D-26 (mở); đỏ lượt đầu ở 5/7 run, xanh khi retry ở 4 run (mới nhất 50649876980: 360 passed, 1 flaky, 13 skipped). Nguồn: gh run view --job <id> --log; KIEM_THU mục 5.1"],
    ]
    write_sheet(wb.create_sheet("TestPlan"), ["Mục", "Nội dung"], plan, [22, 110])

    out = ROOT / args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out)
    print(f"{total} cases -> {args.out}: " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items())))
    missing = [r[0] for r in REQUIREMENTS if r[0] not in by_req]
    print("REQ without case (covered in TEST_PLAN appendix D):", ", ".join(missing) or "none")


if __name__ == "__main__":
    main()
