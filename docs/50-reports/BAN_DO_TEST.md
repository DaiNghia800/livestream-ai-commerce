# Bản đồ test của repo

Mục đích: trả lời nhanh "test nằm ở đâu, thuộc loại nào trong 5 loại đề yêu cầu, bao nhiêu ca, chạy bằng công cụ gì". Số liệu lấy từ [SO_LIEU_DOI_CHIEU.md](SO_LIEU_DOI_CHIEU.md) (mục 1) và [TEST_PLAN.md phụ lục A](../10-test-plan/TEST_PLAN.md); AI Worker đã kiểm lại ngày 2026-12-23 bằng `pytest --collect-only` → 1140 ca.

## 1. Cây thư mục

```
livestream-ai-commerce/
├── services/
│   ├── ai-worker/
│   │   ├── tests/                         pytest, 38 file test_*.py + conftest.py  → 1140 ca
│   │   │   ├── conftest.py                chặn mạng (socket), chặn time.sleep, xoá GEMINI_API_KEY
│   │   │   ├── test_parse_intent.py ...   unit (29 file)                           → 927
│   │   │   ├── test_contracts.py ...      integration (6 file)                     → 188
│   │   │   ├── test_lambda_package.py     package: dựng Lambda ZIP rồi import      → 12
│   │   │   └── test_*_doc.py              doc: giữ tài liệu khớp code (2 file)     → 13
│   │   └── scripts/generate_golden.py     sinh golden file cho Commerce
│   ├── commerce/
│   │   ├── tests/                         Vitest, 103 file                          → 1724 ca
│   │   │   ├── unit/        (55 file)     mock pg / fake repository                 → 1065
│   │   │   ├── integration/ (35 file)     Postgres thật (commerce_test_db)          → 467
│   │   │   ├── api/         (13 file)     supertest gọi HTTP vào createApp(fake)    → 192
│   │   │   ├── fixtures/ai-worker-golden/ 8 golden file JSON do AI Worker sinh ra
│   │   │   ├── helpers/, global-setup.ts  dữ liệu mẫu; dọn bảng sau khi chạy
│   │   └── perf/
│   │       ├── k6/livestream-load.js      k6: 3 kịch bản × 20 VU × 2 phút, 7 ngưỡng
│   │       └── no-aws.cjs                 tắt AWS khi chạy Commerce để đo
│   └── realtime/tests/unit/  (7 file)     Vitest, 49 ca — KHÔNG chạy trong CI
├── apps/web/
│   ├── tests/       (20 spec + fixtures/api.ts)  Playwright, API bị stub      → 374 lượt
│   └── e2e/auth-real.spec.ts                     Playwright, KHÔNG stub (E2E thật) → 2 test
├── tests/contracts/                       pytest kiểm schema "proposed" — KHÔNG chạy trong CI
└── docs/30-test-execution/
    ├── e2e/run1..3.txt, README.md         bằng chứng chạy E2E thật
    └── perf/README.md, worker-bench-offline.json   bằng chứng k6 và benchmark worker
```

## 2. Xếp vào 5 loại đề yêu cầu

| Loại | Ở đâu | Số ca | Công cụ | Dữ liệu |
|---|---|---|---|---|
| **Unit** | `services/ai-worker/tests` (mức unit) | 927 | pytest (+ `parametrize`, fixture) | giả: AI, HTTP, SQS bị mock |
| | `services/commerce/tests/unit` | 1065 | Vitest | giả: mock `pg`, fake repository |
| | `services/realtime/tests/unit` | 49 | Vitest | unit, không chạy trong CI |
| **Integration** | `services/ai-worker/tests` (mức integration) | 188 | pytest | SDK thật qua HTTP trong bộ nhớ, CLI + processor thật; không mạng |
| | `services/commerce/tests/integration` | 467 | Vitest | **thật**: PostgreSQL `commerce_test_db` |
| | trong đó golden liên service `integration/orders/ai-worker-golden.integration.test.ts` | 21 | Vitest + pytest | output thật của AI Worker → Commerce + Postgres thật |
| **API** | `services/commerce/tests/api` | 192 | Vitest + supertest | request HTTP thật vào app Express, repository giả |
| **UI / E2E** | `apps/web/tests/*.spec.ts` | 374 lượt (≈187 test × 2 project desktop/mobile): 359 pass + 2 flaky + 13 skip (local) | Playwright | API stub qua `stubApi()` |
| | `apps/web/e2e/auth-real.spec.ts` | 2 test, pass 3 lượt liên tiếp | Playwright | **thật**: web → Commerce → Postgres, không `page.route` |
| **Performance** | `services/commerce/perf/k6/livestream-load.js` | 1 script, 3 kịch bản, 57 455 request, 0 lỗi, 7/7 ngưỡng | k6 (Docker `grafana/k6`) | Commerce + Postgres local |
| | `test_bench_offline.py` + `worker-bench-offline.json` | 2 test + 1 lượt đo (p95 1.047 ms) | pytest / script | worker offline |

Ngoài 5 loại: AI Worker còn 12 test **package** (đóng gói Lambda) và 13 test **doc** (tài liệu khớp code) — vẫn chạy bằng pytest, nằm trong 1140.

## 3. Golden file là gì, nằm ở đâu

Golden file = "đáp án mẫu đã chốt". `services/ai-worker/scripts/generate_golden.py` cho AI Worker xử lý 8 comment mẫu (đơn hợp lệ, số lượng 0, số lượng 101, nhiều mã, nhiều màu, nhiều size, câu điều kiện, không mua) và ghi kết quả vào `services/commerce/tests/fixtures/ai-worker-golden/*.json`.

- Phía Worker: `test_golden_files.py` (3 test) báo đỏ nếu output hiện tại khác file đã lưu → nhắc sinh lại.
- Phía Commerce: `ai-worker-golden.integration.test.ts` (21 ca) đưa đúng các file đó vào Commerce với Postgres thật, kiểm Commerce xử lý đúng.

Nhờ vậy hai service viết bằng hai ngôn ngữ vẫn được kiểm chung một "hợp đồng" dữ liệu.

## 4. Tổng hợp và công cụ

| Service | Tổng | Công cụ chạy | Coverage | Trong CI |
|---|---|---|---|---|
| AI Worker | 1140 | pytest ≥ 8, pytest-cov | lệnh 95.4%, nhánh 91.3% (local) | có (không đo coverage) |
| Commerce | 1724 / 103 file | Vitest 2, supertest 7, @vitest/coverage-v8 | lệnh 94.14%, nhánh 90.29% (CI, cổng 90%) | có |
| Web | 374 lượt stub + 2 E2E thật | Playwright 1.63 | — | có (chỉ bản stub) |
| Realtime | 49 | Vitest | — | không |
| Hiệu năng | k6 + bench worker | k6, Python | — | không (chạy local) |

Lệnh chạy chi tiết: xem `CLAUDE.md` mục Commands.
