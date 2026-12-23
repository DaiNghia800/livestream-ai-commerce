# Đối chiếu số liệu tài liệu kiểm thử (2026-12-20)

Soát toàn bộ `docs/00-overview`, `10-test-plan`, `20-test-design`, `30-test-execution`, `40-defects`, `50-reports`, `90-project` (không có `services/ai-worker/docs/`). Quy tắc: mỗi số phải có nguồn (CI run id, file trong repo, commit); Commerce lấy từ CI; số local ghi kèm cách đo; `it.fails`/`xfail` tách riêng; dòng Nhật ký có ngày và các ảnh chụp có ghi ngày (RUBRIC_GAP bảng 2026-12-19, HOC_VAN_DAP theo từng mốc) giữ nguyên, chỉ sửa chỗ khẳng định trạng thái hiện tại.

## 1. Số liệu chuẩn

Tài liệu khác tham chiếu bảng này. "Local" = máy Windows 10, Python 3.13.3, Node 20.12.2; mã lượt (W4, C10, P1, K1, B1, E1–E4) tra ở [2026-12-19-night-runs.md](../30-test-execution/2026-12-19-night-runs.md).

| Chỉ số | Giá trị | Nguồn |
|---|---|---|
| AI Worker – số test (local) | 1140 passed, 0 fail, 0 skip, 0 xfail (unit 927, integration 188, package 12, doc 13) | lượt W4 (sau `2ebc2a9`); TEST_PLAN phụ lục A, G.1 |
| AI Worker – số test (CI) | HEAD `b382701`: 1139 passed, **1 failed** (`test_test_plan_doc.py::test_report_defect_table_matches_defects_md`, bảng G.4 chưa có D-25 – sửa ở commit này). HEAD `25fdda3` **1140 passed**; mới nhất HEAD `34cabae` **1140 passed** | CI run `50643039793` (lịch sử đỏ); `50645296882`; `50649876980` (mới nhất, 2026-12-21), job AI Worker — Pytest |
| AI Worker – coverage (chỉ code, bỏ `tests/`) | lệnh 1209/1267 (95.4%), nhánh 387/424 (91.3%) | W4 (`pytest --cov=services/ai-worker --cov-branch`); CI không đo coverage worker |
| `intent_policy.py` / `parse_intent.py` | nhánh 46/46 (100%) / 52/54 (96.3%) | W4; TEST_PLAN G.2 |
| Mutation (2 module lõi) | 764 mutant, 717 bị giết, 47 sống; điểm thường 94.1%, điểm chặt 93.8% | TEST_PLAN phụ lục F, G.3, commit `d6c8163`; `git log d6c8163..HEAD -- parse_intent.py intent_policy.py` rỗng (kiểm 2026-12-20) |
| Commerce – số test (chính thức) | **1724 passed / 103 file**, 0 fail | CI run `50645296882` (PR #103, HEAD `25fdda3`, cả 6 job xanh), job Commerce — Vitest; cùng số với run `50643039793` (`b382701`) |
| Commerce – coverage (chính thức) | **lệnh 94.14%, nhánh 90.29%, hàm 96.58%, dòng 94.14%** (cổng 90%) | CI run `50645296882` (cùng số run `50643039793`), dòng `All files` |
| Commerce – CI trước M11.7/M11.8 | 1636 passed / 99 file; 94 / 90.09 / 96.56 / 94 | CI run `50500628417` (PR #102, `988652b`) và `50501290585` (push `dev`, `2fded1d`) |
| Commerce – local (tham khảo) | 1724/1724 (unit 1065, integration 467, API 192); gộp `e:`/`E:`: lệnh 18383/19327 (95.11%), nhánh 4430/4915 (90.13%), hàm 924/961 (96.14%) | C10; báo cáo V8 gốc trên Windows đếm đôi đường dẫn `e:\` và `E:\` (47.55%, sai), gộp bằng `scripts/testdocs/merge_coverage_case.cjs` |
| Golden liên service | 21 pass, 0 expected fail (lượt M11.3: 13 pass + 4 expected fail `it.fails` TD-18) | C10/CI; PROGRESS M11.3, M11.7, M11.8 |
| Web Playwright (API stub) | Local: 374 lượt = 359 passed + 2 flaky + 13 skipped, 0 failed. CI `50645296882`: 361 passed, 13 skipped, 0 flaky; CI mới nhất `50649876980` (`34cabae`): 360 passed, 1 flaky (`customer-livestream.spec.ts:647`), 13 skipped; CI trước: 360 passed, 1 flaky, 13 skipped. Run `50644459573` (`2904aa5`): 360 passed, **1 failed** – `customer-livestream.spec.ts:647` fail cả 2 lượt → **FAIL, ghi D-26** (race event ↔ hydrate trong test; đỏ lượt đầu ở 5/7 run của PR #103) (KIEM_THU 5.1) | P1; CI run `50645296882` (hiện tại), `50643039793`, `50644459573`, job Web — Playwright E2E |
| E2E không stub | E1–E3: 2/2 passed × 3 lượt liên tiếp (retries 0). E4: 2 passed (ghi ở e2e/README; file JSON gốc ngoài repo). Workbook TC-080: Pass, "1/1 lượt pass" (chỉ E4) | E1–E3: `docs/30-test-execution/e2e/run1.txt`..`run3.txt`; E4: `docs/30-test-execution/e2e/README.md`; workbook sheet TestCases |
| k6 (Commerce local) | 57 455 request, 0 lỗi, 7/7 ngưỡng đạt; p95 245.52 / 178.03 / 340.63 ms | K1, `docs/30-test-execution/perf/README.md`; ngưỡng commit `c7a0719` trước lần chạy |
| Worker offline | p50 0.362 ms, p95 1.047 ms, p99 2.573 ms, 2157 comment/s | B1, `docs/30-test-execution/perf/worker-bench-offline.json` |
| Workbook test case | 80 ca: Pass 78, Pass (chạy tay) 2, Expected fail 0, Fail 0; kỹ thuật EP 46, BVA 19, DT 8, CFG 5, — 2 | `docs/20-test-design/test-cases.xlsx` sheet TestCases (đọc bằng openpyxl 2026-12-20) |
| RTM | Worker 27 REQ (REQ-01..27) đều có test + 2 yêu cầu phía Commerce không có test pytest; workbook 46 REQ (27 + 14 Commerce + 5 Web), 42 "Có ca pass", 4 chỉ có test tự động (REQ-05, 09, 10, 19) | TEST_PLAN phụ lục D (`test_requirement_count_matches_progress_and_report`); sheet RTM |
| V(G) | `_validate_number` 4, `apply_decision` 9 (radon 15), `_failure_kind` 5 | `docs/20-test-design/cfg/CFG.md`, `scripts/testdocs/cfg_check.py` |
| Lỗi D-xx | 27 (D-01..D-27): Cao 11 (10 sửa, 1 mở D-27), TB 7 (7 sửa – D-25 sửa 2026-12-21), Thấp 9 (5 sửa, 3 mở D-09/D-23/D-26, 1 chuyển TD-19). Tổng 22 sửa, 4 mở, 1 chuyển | `docs/40-defects/DEFECTS.md`; `test_report_defect_table_matches_defects_md` |
| TD-16 / TD-17 / TD-18 | Đã sửa (M11.7 / M11.8 / M11.7) | TECH_DEBT.md; commit `4db5de7`, `2ebc2a9` |
| TD-20 | **Không sửa** – leader 2026-12-20; severity Cao, priority Thấp; đánh đổi Zero-Drop (thà tạo nhầm đơn còn hơn mất đơn); Hướng mở rộng | TECH_DEBT.md TD-20 |

## 2. Chỗ lệch đã sửa

Số dòng là dòng sau khi sửa.

| File:dòng | Số cũ | Số mới | Nguồn |
|---|---|---|---|
| `50-reports/KIEM_THU.md:13` | Commerce 1724 (chỉ C10) | 1724 / 103 file theo CI, C10 ghi kèm | CI `50643039793` |
| `50-reports/KIEM_THU.md:14–15` | Coverage Commerce 95.11 / 90.13 / 96.14 (local gộp) làm số chốt | CI 94.14 / 90.29 / 96.58 / 94.14; local tách dòng "chỉ tham khảo" kèm chú thích đếm đôi | CI `50643039793`; C10 |
| `50-reports/KIEM_THU.md:16` | Web chỉ có số local | thêm CI 360 passed, 1 flaky, 13 skipped | CI `50643039793` |
| `50-reports/KIEM_THU.md:20` | 24 lỗi (TB 6), 2 mở | 25 lỗi (TB 7), 3 mở (D-09, D-23, D-25) | DEFECTS.md D-25 (`b382701`) |
| `50-reports/KIEM_THU.md:151` | Commerce lượt C10 | CI `50643039793`, C10 cùng số | CI |
| `50-reports/KIEM_THU.md:163–164` | Commerce coverage một dòng local | dòng CI + dòng local tham khảo | CI; C10 |
| `50-reports/KIEM_THU.md:167` | "Nhánh chỉ dư 0.13%" | CI 90.29%, dư 0.29 điểm | CI |
| `50-reports/KIEM_THU.md:187` | Trung bình 6 / 6 / 0 / 0 | 7 / 6 / 1 / 0 | DEFECTS.md |
| `50-reports/KIEM_THU.md:198–199` | TD-20 "Mở – cần chủ Commerce quyết"; không có D-25 | TD-20 không sửa (Cao/priority Thấp); thêm D-25 | Quyết định leader 2026-12-20; DEFECTS.md |
| `50-reports/KIEM_THU.md:208, 211–212` | Commerce 95.11 / 90.13; còn mở TD-20; "dư 0.13%" | CI 94.14 / 90.29; thêm D-25; TD-20 sang Hướng mở rộng | CI; quyết định leader |
| `10-test-plan/TEST_PLAN.md:537–542` | G.4: D-01..D-24, 24 lỗi, TB 6/6/0/0, 2 mở; TD-20 "còn chặn M6" | D-01..D-25, 25 lỗi, TB 7/6/1/0, 3 mở; TD-20 không sửa | DEFECTS.md; **làm CI pytest đỏ** ở `50643039793` |
| `10-test-plan/TEST_PLAN.md:54` | Hiệu năng "k6/Locust trên staging, M8" | k6 Commerce local, M11.2 | PROGRESS M11.2 |
| `10-test-plan/TEST_PLAN.md:117` | D-13 "Chờ leader quyết" | Đã sửa `a471c04` | DEFECTS.md D-13 |
| `30-test-execution/2026-12-19-night-runs.md:31` | CI chính thức = run `50501290585` (1636, 90.09%) | thêm run `50643039793` cho code M11.8 (1724, 90.29%); so sánh C10 với CI | CI |
| `30-test-execution/perf/README.md:29` | "đường ghi log nội dung comment" (như hiện tại) | ghi rõ là lúc đo, trước M11.7 | PROGRESS M11.7 |
| `40-defects/TECH_DEBT.md:152` | TD-20 không có trạng thái | Không sửa, Cao / priority Thấp, Hướng mở rộng | Quyết định leader 2026-12-20 |
| `40-defects/DEFECTS.md:34` | – | ghi chú TD-20 (không tính vào bảng D-xx) | như trên |
| `50-reports/PROJECT1.md:394, 396` | 1108 test, nhánh 88.3%, 22 lỗi (9 Cao, D-22 mở); "chưa có hiệu năng" | 1140 (W4), nhánh 91.3%, Commerce 90.29% (CI), 25 lỗi; k6 local đã có | W4; CI; DEFECTS.md; K1 |
| `50-reports/PROJECT1.md:409, 421` | M6 "bị chặn bởi TD-17, TD-18"; "M0–M5, M7 xong" | TD-17/18 đã sửa, TD-20 chốt không sửa; thêm M11 | TECH_DEBT.md; PROGRESS |
| `50-reports/HOC_VAN_DAP.md:80` | "372 ca" stub API | 374 lượt (359 + 2 flaky + 13 skip) | P1 |
| `50-reports/HOC_VAN_DAP.md:122` | Commerce 95.11 / 90.13 không kèm số CI | thêm CI 94.14 / 90.29, local ghi "tham khảo" | CI `50643039793` |
| `50-reports/RUBRIC_GAP.md:5` | trỏ KIEM_THU | thêm bảng này + số CI mới | CI |
| `90-project/PROGRESS.md:7, 9` | "Mốc vừa xong: M7…"; "Test 2026-12-19 nhánh m7" | M11, PR #103; số CI `50643039793`; M7 qua PR #101 (`185d8b2`) | `gh pr list` |
| `90-project/PROGRESS.md:12, 14` | "quyết định TD-20, push + PR"; "nhánh Commerce đang 90.09%" | TD-20 đã chốt, D-25 chờ quyết; 90.29% (CI) | Quyết định leader; CI |
| `90-project/PROGRESS.md:75` | workbook "Pass 74, Chưa có test 6" (lúc M11.1) | giữ, thêm số dựng lại Mốc 9: Pass 78, chạy tay 2 | test-cases.xlsx |
| `90-project/PROGRESS.md:81` | TD-20 "để mở, cần chủ Commerce" | quyết định leader 2026-12-20 | như trên |

Không sửa (đã kiểm, khớp nguồn): mutation 94.1/93.8 và phân nhóm 47 mutant (KIEM_THU 3.5 = TEST_PLAN F); V(G) 4/9/5 (CFG.md, KIEM_THU, RUBRIC_GAP); k6 và worker offline (perf/README = night-runs = KIEM_THU); 27 REQ / 46 REQ / 80 ca; coverage worker W4 ở mọi file.

## 3. Placeholder còn lại
- (đã điền) `[CI PR#103]` → CI run `50645296882` (HEAD `25fdda3`): cả 6 job xanh, pytest worker 1140 passed.
