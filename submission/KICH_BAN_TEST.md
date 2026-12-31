# Mục lục kịch bản test

Danh sách lấy bằng `git ls-files` (2026-12-20, nhánh `chore/ai-worker-report-outline`). Lệnh chạy từ **Git root** trừ khi ghi `cd`. Cột "Số ca" chỉ ghi khi có nguồn; mã lượt (W4, C10, P1, E1–E3, K1, B1) tra ở [`docs/30-test-execution/2026-12-19-night-runs.md`](../docs/30-test-execution/2026-12-19-night-runs.md); CI = run `50645296882` (PR #103, HEAD `25fdda3`, cả 6 job xanh). Chi tiết công cụ, lý do chọn, giới hạn: [KIEM_THU.md mục 4](../docs/50-reports/KIEM_THU.md).

## 1. Tổng quan theo loại test

| # | Loại test | Đường dẫn | Lệnh chạy | Công cụ | Số ca (nguồn) | Trong CI? |
|---|---|---|---|---|---|---|
| 1 | Unit – AI Worker | `services/ai-worker/tests/` (29 file mức unit, bảng 2.1) | `python -B -m pytest services/ai-worker/tests -q -p no:cacheprovider --basetemp=<thư mục tạm ngoài repo>` | pytest | 927 (W4; TEST_PLAN phụ lục A) | Có |
| 2 | Integration – AI Worker | `services/ai-worker/tests/` (6 file mức integration, bảng 2.1) | như dòng 1, hoặc chọn file: `python -B -m pytest services/ai-worker/tests/test_processing_integration.py -q` | pytest (SDK thật + HTTP trong bộ nhớ, CLI thật) | 188 (W4) | Có |
| 3 | Package – Lambda ZIP | `services/ai-worker/tests/test_lambda_package.py` | `python -B -m pytest services/ai-worker/tests/test_lambda_package.py -q` | pytest + interpreter cô lập | 12 (W4) | Có |
| 4 | Contract – Worker ↔ Commerce | `services/ai-worker/tests/test_contracts.py`; fixture `contracts/examples/*.json`, `contracts/test-fixtures/*.json` | `python -B -m pytest services/ai-worker/tests/test_contracts.py -q` | pytest + bản sao schema zod | 43, nằm trong 188 integration (W4) | Có |
| 5 | Docs test (tài liệu khớp code/số liệu) | `services/ai-worker/tests/test_test_plan_doc.py`, `test_architecture_doc.py` | `python -B -m pytest services/ai-worker/tests/test_test_plan_doc.py services/ai-worker/tests/test_architecture_doc.py -q -p no:cacheprovider --basetemp=<tạm>` (thu 13 test theo `--collect-only -q`; không dùng `-k "doc"` vì khớp thêm `test_docker_offline.py`, thành 21) | pytest | 13 (W4) | Có |
| 6 | Unit – Commerce | `services/commerce/tests/unit/**` (55 file) | `cd services/commerce && npx vitest run tests/unit` | Vitest 2.1 + mock `pg` | 1065 (C10) | Có (trong `test:coverage`) |
| 7 | Integration – Commerce (DB thật) | `services/commerce/tests/integration/**` (35 file) | `cd services/commerce && COMMERCE_TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_test_db npx vitest run tests/integration` (DB phải migrate trước, xem [README.md](README.md) mục 3, Bước 1) | Vitest + PostgreSQL 16 + Supertest | 467 (C10) | Có |
| 8 | API – Commerce (HTTP) | `services/commerce/tests/api/**` (13 file) | `cd services/commerce && npx vitest run tests/api` | Vitest + Supertest 7 | 192 (C10) | Có |
| 9 | Golden file liên service | Sinh: `services/ai-worker/scripts/generate_golden.py` → `services/commerce/tests/fixtures/ai-worker-golden/*.json` (8 file). Kiểm: `services/ai-worker/tests/test_golden_files.py`, `services/commerce/tests/integration/orders/ai-worker-golden.integration.test.ts` | `python -X utf8 -B services/ai-worker/scripts/generate_golden.py --check`; `python -B -m pytest services/ai-worker/tests/test_golden_files.py -q`; `cd services/commerce && npx vitest run tests/integration/orders/ai-worker-golden.integration.test.ts` | pytest + Vitest | Worker 3 (W4); Commerce 21 (C10/CI) | Có |
| 10 | Coverage Commerce (cổng 90%) | toàn bộ `services/commerce/tests/**` | `cd services/commerce && npm run test:coverage` | Vitest + V8 coverage | 1724 test / 103 file; lệnh 94.14, nhánh 90.29, hàm 96.58, dòng 94.14 (CI) | Có |
| 11 | Coverage Worker | toàn bộ `services/ai-worker/tests/` | `python -B -m pytest services/ai-worker/tests --cov=services/ai-worker --cov-branch -q -p no:cacheprovider --basetemp=<tạm>` (cần `requirements-dev.txt`) | pytest-cov | lệnh 95.4%, nhánh 91.3% (W4, local) | Không |
| 12 | UI (Playwright, API stub) | `apps/web/tests/*.spec.ts` (20 spec) + fixture `apps/web/tests/fixtures/api.ts` (`stubApi()`); config `apps/web/playwright.config.ts` | `cd apps/web && npm ci && npm run build && npm test`; một spec: `npx playwright test tests/orders.spec.ts` | Playwright (desktop + mobile) | CI: 361 passed, 13 skipped, 0 flaky; local P1: 374 lượt | Có |
| 13 | E2E không stub | `apps/web/e2e/auth-real.spec.ts`; config `apps/web/playwright.e2e.config.ts` | Dựng Commerce `:8100` + `commerce_e2e_db` theo [`docs/30-test-execution/e2e/README.md`](../docs/30-test-execution/e2e/README.md), rồi `cd apps/web && NEXT_PUBLIC_COMMERCE_API_URL=http://localhost:8100 npm run build && npx playwright test -c playwright.e2e.config.ts --reporter=list` | Playwright, retries 0 | 2 ca × 3 lượt (E1–E3) | Không |
| 14 | Performance – Commerce (k6) | `services/commerce/perf/k6/livestream-load.js`; chặn AWS: `services/commerce/perf/no-aws.cjs` | Theo [`docs/30-test-execution/perf/README.md`](../docs/30-test-execution/perf/README.md): Commerce trên DB riêng `commerce_perf_db`, cổng 8010, `node --require ./perf/no-aws.cjs --import tsx src/server.ts`; rồi `docker run --rm -i -v "<repo>/services/commerce/perf/k6:/scripts" -e BASE_URL=http://host.docker.internal:8010 -e LIVESTREAM_ID=<uuid> -e MERCHANT_ID=<uuid> grafana/k6 run /scripts/livestream-load.js` (`handleSummary` ghi `/scripts/out/summary.json`, bỏ `setup_data` – D-25); trước khi commit kết quả: `node scripts/testdocs/check_no_jwt_in_results.mjs` | k6 v2.4.0 (Docker `grafana/k6`) | 3 kịch bản × 20 VU × 2 phút; 57 455 request, 7/7 ngưỡng (K1) | Không |
| 15 | Performance – Worker offline | `services/ai-worker/scripts/bench_offline.py`; test của script: `services/ai-worker/tests/test_bench_offline.py` | `python -X utf8 -B services/ai-worker/scripts/bench_offline.py --count 10000 --out <file.json>` | Python | 2157 comment/s, p95 1.047 ms (B1) | Không (chỉ test của script) |
| 16 | Mutation test | `services/ai-worker/scripts/run_mutation.py` (đích: `parse_intent.py`, `intent_policy.py`) | `pip install -r services/ai-worker/requirements-dev.txt` rồi `python -X utf8 services/ai-worker/scripts/run_mutation.py` | mutmut (qua script) | 764 mutant, 717 bị giết; 94.1% / chặt 93.8% (commit `d6c8163`; TEST_PLAN phụ lục F) | Không |
| 17 | Hộp trắng – kiểm CFG / V(G) | `docs/20-test-design/cfg/`, `scripts/testdocs/cfg_check.py`; test nhánh `services/ai-worker/tests/test_white_box_branches.py` | `python scripts/testdocs/cfg_check.py`; `python -B -m pytest services/ai-worker/tests/test_white_box_branches.py -q` | Python thuần (+ radon tuỳ chọn), pytest | V(G) 4 / 9 / 5 (CFG.md); 24 ca nhánh (W4) | Test nhánh: Có; `cfg_check.py`: Không |
| 18 | Smoke – Commerce (luồng đơn qua API thật) | `services/commerce/scripts/smoke.ts` | `cd services/commerce && npm run smoke` (cần service đang chạy) | tsx | – | Không |
| 19 | Smoke – Gemini (xem trước offline) | `services/ai-worker/smoke_gemini.py`, ca `services/ai-worker/examples/gemini-smoke-cases.json`; test `test_gemini_smoke.py` | `python -X utf8 -B services/ai-worker/smoke_gemini.py --dry-run` (không gọi AI; `--allow-ai` mới gọi thật – không dùng khi nộp) | Python | test của script 27 (W4) | Test: Có |
| 20 | Contract schema đề xuất (ngoài phạm vi) | `tests/contracts/test_b1_color_proposal_contracts.py`, `contracts/proposed/**` (**PROPOSED / NOT IMPLEMENTED**) | `pip install -r tests/contracts/requirements.txt && python -B -m pytest tests/contracts -q` | pytest + jsonschema | – | Không |
| 21 | Unit – Realtime (ngoài phạm vi báo cáo) | `services/realtime/tests/unit/**` (7 file), `services/realtime/vitest.config.ts` | `cd services/realtime && npm ci && npm test` | Vitest | – (không đo trong báo cáo) | Không |
| 22 | Công cụ dựng tài liệu test | `scripts/testdocs/build_test_cases_xlsx.py` + `cases.py` (workbook), `merge_coverage_case.cjs` (gộp coverage Windows đếm đôi `e:\`/`E:\`), `build_submission.mjs` (PDF nộp bài), `plot_k6.py` (biểu đồ p50/p95/p99 của K1, cần matplotlib), `check_no_jwt_in_results.mjs` (D-25: chặn chuỗi dạng JWT / `setup_data` trong `docs/30-test-execution/`, thoát mã 1 nếu có) | xem đầu mỗi file; PDF: `node scripts/testdocs/build_submission.mjs` | Python, Node | workbook 80 ca (sheet TestCases) | Không |

## 2. Chi tiết theo thư mục

### 2.1 AI Worker – `services/ai-worker/tests/` (38 file, 1140 ca – W4; mức theo TEST_PLAN phụ lục A)

| Mức | File (số ca thu thập) |
|---|---|
| unit (927) | `test_accent_free.py` (44), `test_ai_evidence.py` (53), `test_ai_first.py` (14), `test_ai_provider.py` (8), `test_ai_unavailable.py` (10), `test_bench_offline.py` (2), `test_boundaries.py` (30, **BVA**), `test_catalog.py` (12), `test_decision_table.py` (14, **bảng quyết định**), `test_docker_offline.py` (5), `test_equivalence_classes.py` (33, **EP**), `test_gemini_client.py` (25), `test_gemini_rest.py` (29), `test_gemini_smoke.py` (27), `test_intent_decision.py` (58), `test_lambda_handler.py` (74), `test_log_privacy.py` (29), `test_openai_client.py` (13), `test_parse_intent.py` (71), `test_process_comment.py` (50), `test_product_code_rule.py` (45), `test_product_identifiers.py` (74), `test_prompt_text.py` (2), `test_quantity_validation.py` (78), `test_regex_confidence.py` (4), `test_sqs_worker.py` (10), `test_variant_choice.py` (37), `test_variant_identifiers.py` (52), `test_white_box_branches.py` (24, **hộp trắng/CFG**) |
| integration (188) | `test_contracts.py` (43, **contract**), `test_gemini_budget.py` (29), `test_gemini_retry_config.py` (19), `test_golden_files.py` (3, **golden**), `test_local_cli.py` (45), `test_processing_integration.py` (49) |
| package (12) | `test_lambda_package.py` (12) |
| doc (13) | `test_architecture_doc.py` (6), `test_test_plan_doc.py` (7) |
| hạ tầng test | `conftest.py` – chặn socket, `time.sleep`, xoá `GEMINI_API_KEY` (test hermetic) |

### 2.2 Commerce – `services/commerce/tests/` (103 file, 1724 ca – CI; theo nhóm C10)

| Nhóm | Thư mục con (số file) | Số ca |
|---|---|---|
| `unit/` (55 file) | `address-book` (1), `app` (1), `config` (1), `database` (1), `ivs` (2), `livestreams` (10), `login` (5), `middleware` (2), `orders` (12), `payments` (2), `privacy` (1), `products` (3), `profile` (2), `queue` (1), `redis` (1), `shipping` (7), `uploads` (2), `utils` (1) | 1065 (C10) |
| `integration/` (35 file) | `address-book` (1), `inventory` (1), `livestreams` (3), `login` (1), `orders` (17, gồm `ai-worker-golden.integration.test.ts`), `payments` (4), `products` (3), `profile` (1), `shipping` (4) | 467 (C10) |
| `api/` (13 file) | `auth/auth.api.test.ts`, `inventory/inventory.api.test.ts`, `livestreams/` (8 file: create, delete, list-and-get, chat, comments, products, report, update), `products/products.api.test.ts`, `products/products.errors.api.test.ts`, `uploads/presign-cover.api.test.ts` | 192 (C10) |
| hạ tầng test | `global-setup.ts` (dọn DB sau lượt chạy, chỉ khi tên DB có `_test` hoặc `CI`), `helpers/catalog.helper.ts`, `fixtures/ai-worker-golden/*.json` (8 golden) | – |

### 2.3 Web – `apps/web/`

| Nhóm | File | Ghi chú |
|---|---|---|
| UI stub (20 spec, `tests/`) | `address-book`, `auth`, `cart-drawer`, `confirm-access`, `customer-confirmation-detail`, `customer-confirmation`, `customer-live-account-menu`, `customer-livestream`, `foundation`, `inventory`, `live-quick-order-address`, `livestream`, `my-orders`, `order-address`, `orders`, `payments`, `product`, `review-queue`, `shipment-detail`, `shipping` (`.spec.ts`) | 13 skip có lý do trong code (12 `cart-drawer`, 1 `review-queue` mobile); `customer-livestream.spec.ts:647` **fail** cả 2 lượt ở CI `50644459573` (D-26, mở), flaky ở 4 run khác (KIEM_THU 5.1) |
| E2E không stub (`e2e/`) | `auth-real.spec.ts` (2 ca) | không chạy bằng `npm test`/CI (testDir khác) |

### 2.4 Hiệu năng – kết quả đã lưu
`docs/30-test-execution/perf/`: `k6-load-stdout.txt`, `k6-load-summary.json` (lượt K1), `k6-smoke-summary.json` (smoke 1 VU × 10 s, chỉ kiểm script), `worker-bench-offline.json` (B1). Log E2E: `docs/30-test-execution/e2e/run1.txt`..`run3.txt`.

### 2.5 Thiết kế test case
`docs/20-test-design/test-cases.xlsx` (bản sao: `submission/test-cases.xlsx`) – sheet `TestCases` (80 ca), `RTM` (46 REQ), `TestPlan`; dựng bằng `scripts/testdocs/build_test_cases_xlsx.py` từ kết quả chạy thật.
