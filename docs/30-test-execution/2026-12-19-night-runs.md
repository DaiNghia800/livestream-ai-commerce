# Kết quả chạy test đêm 2026-12-19 → 2026-12-20

Máy: Windows 10, Python 3.13.3, Node 20.12.2 (CI dùng Node 22), Postgres 16 trong Docker (`docker compose up -d`). Nhánh `chore/ai-worker-report-outline`. Mọi số dưới đây là của lần chạy thật; file kết quả thô (JUnit XML, Vitest/Playwright JSON) nằm ngoài repo, chỉ số tổng hợp được chép vào đây.

## 1. AI Worker (pytest)

| Lượt | Commit | Lệnh | Kết quả |
|---|---|---|---|
| W1 | `5564549` (sau Mốc 0) | `python -B -m pytest services/ai-worker/tests -q -p no:cacheprovider --basetemp=<tmp>` | **1108 passed**, 0 fail, 0 skip, 0 xfail (197 s) |
| W2 | `5564549` | như trên + `--junitxml=<tmp> --cov=services/ai-worker --cov-branch` | **1108 passed** (180 s). Coverage chỉ tính code (bỏ `tests/`): lệnh **1082/1165 (92.9%)**, nhánh **355/402 (88.3%)** – khớp số ở TEST_PLAN G.2 |
| W3 | sau `4836cf1` + test M11.5 | như W2 (`--junitxml --cov=services/ai-worker --cov-branch`) | **1140 passed** (111 s). Coverage chỉ tính code: lệnh **1209/1267 (95.4%)**, nhánh **387/424 (91.3%)**. Mẫu số lớn hơn W2 vì có `scripts/bench_offline.py`, `scripts/generate_golden.py` |
| W4 | sau `2ebc2a9` (M11.8; code worker không đổi từ W3) | như W3 | **1140 passed**, 0 fail, 0 skip, 0 xfail (109 s). Coverage chỉ tính code: lệnh 1209/1267 (95.4%), nhánh 387/424 (91.3%) – giống W3. Đây là số chốt của báo cáo |

## 2. Commerce (Vitest, `npx vitest run --coverage`)

Vitest không xuất báo cáo coverage khi có test fail (`coverage.reportOnFailure` mặc định tắt), nên chỉ lượt xanh mới có số coverage.

| Lượt | DB | Kết quả | Ghi chú |
|---|---|---|---|
| C1 | `commerce_test_db` (có dữ liệu cũ) | 1625 passed, **11 failed** / 1636 | Dữ liệu tồn đọng từ trước: outbox > 100 sự kiện chờ, SKU/tồn kho lạ, user id 5 |
| C2 | `commerce_test_db` | bị cắt giữa chừng, không có JSON | Chạy song song với Playwright; teardown không chạy |
| C3 | `commerce_test_db` | 1630 passed, **6 failed** | 4 inventory (user id 5) + 2 payment (dữ liệu C2 để lại). Chạy riêng 2 file trên DB vừa dọn: payment pass, inventory vẫn fail 4 |
| C4 | `commerce_night_test_db` (mới tạo) | 1635 passed, **1 failed** | `publish-outbox` "gửi hỏng thì giữ PENDING…": `dueInSeconds` −2.29 (> 0.5 mong đợi) vì tôi chạy `docker pull` + seed song song; chạy riêng file: 17/17 pass |
| C5 | `commerce_night_test_db` (sau C4) | 1632 passed, **4 failed** | Inventory lại fail: C4 đã tạo user, bảng `users` không bị TRUNCATE nên có user id 5 |
| C6 | `commerce_night_test_db` (xoá, tạo lại, migrate) | **1636 passed**, 0 failed (99 file) | Lượt đầu trên DB mới, không chạy gì song song. Số coverage của lượt này **không dùng**: trên Windows 135 file bị đếm hai lần (`e:\…` và `E:\…`, khác hoa/thường ổ đĩa), một bản 0% → tổng sai (lệnh 47.48%). Xem C7 |
| C7 | `commerce_night_test_db` (xoá, tạo lại, migrate) | **1636 passed**, 0 failed | Thêm reporter `json` để có bản đồ từng lệnh. Báo cáo gốc vẫn đếm đôi (270 mục cho 135 file). Gộp theo vị trí mã nguồn bằng `istanbul-lib-coverage` (`node scripts/testdocs/merge_coverage_case.cjs <coverage-final.json>`): **lệnh 18253/19220 (94.96%), nhánh 4363/4850 (89.95%), hàm 917/953 (96.22%), dòng 18253/19220 (94.96%)** |
| C8 | `commerce_night_test_db` (xoá, tạo lại, migrate), code M11.7 | 1697 passed, **1 failed** / 1698 (419 s) | Ca đỏ: `publish-outbox.integration.test.ts` › "gửi hỏng thì giữ PENDING và giãn lần thử sau" – `dueInSeconds` = −1.82 (ngưỡng > 0.5): ca phụ thuộc thời gian (D-23), lượt có instrument coverage chậm. Chạy riêng file: 17/17 pass. Không sửa ngưỡng; chạy lại cả bộ ở C9 |
| C9 | như C8 (DB tạo lại) | **1698 passed**, 0 failed (102 file) | Gộp coverage (`merge_coverage_case.cjs`): **lệnh 18297/19237 (95.11%), nhánh 4399/4884 (90.06%), hàm 919/956 (96.12%), dòng 95.11%**. Báo cáo gốc vẫn đếm đôi (47.55%) nên lệnh thoát mã 1 vì ngưỡng – như C6/C7 |
| C10 | như C8 (DB tạo lại), code M11.8 | **1724 passed**, 0 failed (103 file, 434 s) | Gộp coverage: **lệnh 18383/19327 (95.11%), nhánh 4430/4915 (90.13%), hàm 924/961 (96.14%), dòng 95.11%**. Báo cáo gốc đếm đôi nên lệnh thoát mã 1 vì ngưỡng (như C6–C9) |

Coverage Commerce chính thức lấy từ CI Linux. Code tới M11.8 (HEAD `b382701`): CI run `50643039793` (PR #103, job Commerce — Vitest xanh) **1724 passed / 103 file; lệnh 94.14%, nhánh 90.29%, hàm 96.58%, dòng 94.14%**. Code trước M11.7 (cùng số test 1636 với C6/C7): run `50501290585` (push `dev`, `2fded1d`) và `50500628417` (PR #102, `988652b`) đều 1636 passed / 99 file; lệnh 94%, nhánh 90.09%, hàm 96.56%, dòng 94%. Số C7 là đo local (Windows, Node 20); nhánh 89.95% thấp hơn CI 0.14 điểm, có thể do khác bản Node (v8 sinh bản đồ nhánh khác) hoặc do phép gộp hai bản đồ nhánh khác nhau. Tương tự C10 (90.13%) thấp hơn CI `50643039793` (90.29%) 0.16 điểm. Cả hai cặp số đều cho thấy nhánh Commerce sát ngưỡng 90%.

Kết luận: các test fail ở C1–C5 đều tái hiện được nguyên nhân môi trường, ghi thành **D-23** (Thấp, Mở). Không có test nào fail vì hành vi sản phẩm.

## 3. Web (Playwright, API stub)

| Lượt | Lệnh | Kết quả |
|---|---|---|
| P1 | `NEXT_PUBLIC_ENABLE_LIVESTREAM_API=true npm run build` rồi `npx playwright test --reporter=json` (desktop + mobile, 2 worker, retries 1) | 374 lượt: **359 passed**, **13 skipped**, **0 failed**, **2 flaky** (đỏ lần 1, xanh lần retry): `orders.spec.ts` "khi IN THẬT…" (mobile), `customer-livestream.spec.ts` "customer can add products…" (desktop). 18 phút 12 s |

13 lượt skip, đều có lý do trong code: 12 của `cart-drawer.spec.ts` (6 ca × 2 project, `test.skip(true, "CustomerLiveConnected không còn ở '/', chờ nối giỏ server vào trang live dev")`) và 1 `review-queue.spec.ts` trên mobile ("Thanh bên bị ẩn trên mobile").

## 4. Hiệu năng

| Lượt | Nội dung | Kết quả |
|---|---|---|
| K0 | k6 smoke (`k6-smoke-summary.json`) | Kiểm kịch bản trước lượt tải; lần đầu 409 `MerchantAlreadyLiveError` với phiên scheduled → dùng phiên đang live |
| K1 | k6 load: 3 kịch bản × 20 VU × 2 phút (`k6-load-summary.json`, `k6-load-stdout.txt`) | **57 455 request, 0 lỗi, 7/7 ngưỡng đạt**; p95 products 245.52 ms, GET comments 178.03 ms, POST comments 340.63 ms |
| B1 | `scripts/bench_offline.py` (`worker-bench-offline.json`) | p50 0.362 ms, p95 1.047 ms, p99 2.573 ms, 2157 comment/s |

Chi tiết cấu hình: [perf/README.md](perf/README.md).

## 5. E2E không stub (M11.6)

| Lượt | Kết quả |
|---|---|
| E0 (3 lượt thử đầu) | 1 pass, 1 fail mỗi lượt – lỗi locator của test, xem [e2e/README.md](e2e/README.md) |
| E1, E2, E3 | **2 passed** mỗi lượt (13.4 s, 12.1 s, 13.1 s), retries 0 |
| E4 | 2 passed, reporter JSON cho workbook |
