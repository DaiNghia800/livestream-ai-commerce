# Bộ nộp bài – Kiểm thử phần mềm

| Mục | Giá trị |
|---|---|
| Sinh viên / nhóm | [EM ĐIỀN] (họ tên, MSSV, lớp, GVHD, nhóm, thành viên) |
| Ngày nộp | 24/12/2026 |
| Repo | https://github.com/DaiNghia800/livestream-ai-commerce |
| Pull request | https://github.com/DaiNghia800/livestream-ai-commerce/pull/103 (`chore/ai-worker-report-outline` → `dev`) |
| Bản nộp (tag) | `kiem-thu-nop-v1`: https://github.com/DaiNghia800/livestream-ai-commerce/tree/kiem-thu-nop-v1 – tag trên commit cuối của nhánh `chore/ai-worker-report-outline` (commit chứa dòng này); CI của commit nội dung ngay trước (`b7d0710`): run `50831303086` 6/6 job xanh |
| CI tham chiếu | run `50645296882` (HEAD `25fdda3`) – cả 6 job xanh: https://github.com/DaiNghia800/livestream-ai-commerce/actions/runs/50645296882 |
| CI của commit bộ nộp | run `50647760813` trên `7714b05` (commit thêm `submission/`) – 6/6 job xanh, số test/coverage giống hệt `50645296882` (1140 / 1724 / 361 passed + 13 skipped; `All files` 94.14 / 90.29 / 96.58 / 94.14): https://github.com/DaiNghia800/livestream-ai-commerce/actions/runs/50647760813 ; run `50648320398` trên `8a4ae33` – 6/6 job xanh |
| Link Google Sheets (Test Plan, RTM, Test Case) | [EM ĐIỀN] |

## 1. File nộp

| File | Nội dung |
|---|---|
| `KIEM_THU.pdf` | Báo cáo môn Kiểm thử, 6 mục theo đề (giới thiệu, Test Plan & RTM, thiết kế test case, cài đặt 5 loại test, kết quả, kết luận). Nguồn: [`docs/50-reports/KIEM_THU.md`](../docs/50-reports/KIEM_THU.md) |
| `PROJECT1.pdf` | Báo cáo Project 1 (module AI Worker). Nguồn: [`docs/50-reports/PROJECT1.md`](../docs/50-reports/PROJECT1.md) |
| `test-cases.xlsx` | Bản sao [`docs/20-test-design/test-cases.xlsx`](../docs/20-test-design/test-cases.xlsx): sheet `TestCases` (80 ca), `RTM` (46 yêu cầu), `TestPlan` |
| `KICH_BAN_TEST.md` | Mục lục mọi kịch bản test trong repo: loại test, đường dẫn, lệnh chạy, công cụ, số ca |
| `README.md` | File này |

Repo code test: chính repo trên (thư mục test liệt kê trong `KICH_BAN_TEST.md`). Bảng đối chiếu mọi số liệu và nguồn: [`docs/50-reports/SO_LIEU_DOI_CHIEU.md`](../docs/50-reports/SO_LIEU_DOI_CHIEU.md).

## 2. Yêu cầu môi trường

- Git, Docker (Docker Compose v2) – chỉ dựng hạ tầng (PostgreSQL 16 cổng 5432, Redis); service chạy trên máy.
- Python 3.11+ (CI dùng 3.13), Node.js 22 (CI; báo cáo cũng ghi các lượt local chạy Node 20.12.2).
- Chromium cho Playwright: `npx playwright install chromium`.
- k6: **cài riêng**, không nằm trong repo – báo cáo dùng Docker image `grafana/k6` (k6 v2.4.0).
- Không cần tài khoản AWS / khoá Gemini: mọi test đều offline (worker chặn mạng trong `conftest.py`; Commerce perf/E2E chặn AWS bằng `perf/no-aws.cjs`).

## 3. Chạy lại toàn bộ test (từ Git root, Git Bash/Linux shell)

**Bước 1 – Hạ tầng và DB test Commerce**
```sh
docker compose up -d
docker exec liveorder-postgres psql -U postgres -c "CREATE DATABASE commerce_test_db"
cd services/commerce && npm ci
COMMERCE_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_test_db npm run migrate
cd ../..
```
Test Commerce **không tự tạo schema**; `tests/global-setup.ts` chỉ dọn dữ liệu khi tên DB chứa `_test` (hoặc có `CI`). Nên dùng DB mới tạo cho mỗi lượt (test integration phụ thuộc trạng thái DB – lỗi D-23).

**Bước 2 – AI Worker (pytest, 1140 ca)**
```sh
pip install -r services/ai-worker/requirements.txt
python -B -m pytest services/ai-worker/tests -q -p no:cacheprovider --basetemp=<thư mục tạm ngoài repo>
# coverage (cần requirements-dev.txt):
pip install -r services/ai-worker/requirements-dev.txt
python -B -m pytest services/ai-worker/tests --cov=services/ai-worker --cov-branch -q -p no:cacheprovider --basetemp=<tạm>
```

**Bước 3 – Commerce (Vitest unit + integration + API, 1724 ca, cổng coverage 90%)**
```sh
cd services/commerce
npm run typecheck
COMMERCE_TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_test_db npm run test:coverage
cd ../..
```
Trên Windows, báo cáo coverage V8 đếm đôi mỗi file (`e:\…` và `E:\…`) nên tổng sai và lệnh thoát mã 1; gộp lại bằng `node scripts/testdocs/merge_coverage_case.cjs services/commerce/coverage/coverage-final.json`. Số chính thức lấy từ CI Linux (KIEM_THU mục 5.2).

**Bước 4 – Web UI (Playwright, API stub – như CI)**
```sh
cd apps/web
npm ci
npx playwright install chromium
npm run build          # bắt buộc trước npm test: Playwright chạy bản build ở cổng 3100
npm test
cd ../..
```

**Bước 5 – E2E không stub (tuỳ chọn, không có trong CI)**: dựng Commerce `:8100` trên DB riêng `commerce_e2e_db`, build web trỏ `:8100`, chạy `npx playwright test -c playwright.e2e.config.ts` – từng lệnh ở [`docs/30-test-execution/e2e/README.md`](../docs/30-test-execution/e2e/README.md). Build lại web với URL thường sau khi chạy.

**Bước 6 – Hiệu năng k6 (tuỳ chọn, không có trong CI)**: k6 cài riêng (Docker `grafana/k6`); chạy Commerce trên **DB perf riêng** `commerce_perf_db` (migrate + seed livestream), cổng 8010, chặn AWS bằng `node --require ./perf/no-aws.cjs --import tsx src/server.ts`; rồi `docker run … grafana/k6 run /scripts/livestream-load.js` với `BASE_URL`, `LIVESTREAM_ID`, `MERCHANT_ID`. Đầy đủ ở [`docs/30-test-execution/perf/README.md`](../docs/30-test-execution/perf/README.md) và KIEM_THU mục 4.5. **Không** chạy k6 vào DB test hay DB dev. Đo worker offline: `python -X utf8 -B services/ai-worker/scripts/bench_offline.py --count 10000 --out <file.json>`.

**Bước 7 – Kiểm tra bổ sung (tuỳ chọn)**
```sh
python -X utf8 -B services/ai-worker/scripts/generate_golden.py --check   # golden file còn khớp output worker
python scripts/testdocs/cfg_check.py                                     # V(G) và đường cơ sở của CFG
python -X utf8 services/ai-worker/scripts/run_mutation.py                # mutation (mutmut, lâu)
```

## 4. Xem CI
- Workflow: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) – commitlint, Gitleaks, web typecheck + lint, Playwright build + test, pytest worker, Commerce typecheck + `test:coverage`.
- Kết quả: tab **Actions** của repo hoặc tab **Checks** của PR #103; run tham chiếu `50645296882`; commit bộ nộp `7714b05`: run `50647760813` (6/6 xanh); `8a4ae33`: run `50648320398` (6/6 xanh). Kiểm: `gh run view <id> --json conclusion,headSha,jobs`.
- Không có trong CI: E2E không stub, k6, mutation, coverage worker, `tests/contracts/` (schema đề xuất), test `services/realtime`.

## 5. Dựng lại PDF
Công cụ cài **ngoài repo** (không thêm dependency vào `package.json` nào):
```sh
mkdir -p "$TEMP/pdfkit" && cd "$TEMP/pdfkit" && npm init -y && npm i @mermaid-js/mermaid-cli marked
cd <repo> && node scripts/testdocs/build_submission.mjs     # --kit <thư mục pdfkit> nếu khác mặc định
```
Script chạy `scripts/testdocs/check_no_jwt_in_results.mjs` trước (D-25: dừng nếu file kết quả test còn token / `setup_data` của k6), rồi Mermaid → PNG (mermaid-cli), Markdown → HTML (marked), HTML → PDF A4 (puppeteer đi kèm mermaid-cli); chép `test-cases.xlsx`. File trung gian ở `%TEMP%/subbuild`.

## 6. Chỗ còn để trống
- `[EM ĐIỀN]`: bảng đầu file này; KIEM_THU trang bìa (lớp, GVHD, nhóm), mục 1.4 (phân công thành viên) và mục 2 (link Google Sheets); HOC_VAN_DAP Q1.6, Q2.2; PROJECT1 trang đầu (sinh viên, giảng viên, nhóm, ngày nộp, repo) và vài câu hỏi vấn đáp.
- `[CẦN EM DUYỆT]` trong PROJECT1: đoạn nháp vai trò leader / bài học, cần tác giả đọc lại.
- Sau khi điền, dựng lại PDF bằng mục 5.
