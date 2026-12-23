# Kiểm thử hiệu năng (M11.2) – kết quả chạy 2026-12-20

Ngưỡng được ghi ở TEST_PLAN mục 6.1 và commit ở `c7a0719` **trước** lần chạy đầu tiên; không sửa sau khi có kết quả.

## 1. Commerce HTTP (k6)

| Mục | Giá trị |
|---|---|
| Công cụ | k6 v2.4.0 (Docker image `grafana/k6`), script `services/commerce/perf/k6/livestream-load.js` |
| Hệ thống đo | Commerce chạy trên host (Windows 10, Node 20.12.2) với `perf/no-aws.cjs` (SQS chế độ SIMULATION, consumer kết quả AI tắt), cổng 8010; Postgres 16 trong Docker, DB riêng `commerce_perf_db` (migrate + `seed-livestream-data.ts`) |
| Phiên | `e815ce1f-1703-4765-b25a-c4462ed31908` (đang `live`, 5 sản phẩm). `setup()` gọi `PATCH …/status` rồi `GET` kiểm lại `live` trước khi bắn tải; tài khoản khách đăng ký mới và đăng nhập trong `setup()` |
| Tải | 3 kịch bản chạy lần lượt, mỗi kịch bản 20 VU (`constant-vus`) trong 2 phút, cách nhau 10 s |
| Thời điểm | 2026-12-20 00:37:22 → 00:43:51 (giờ máy) |
| File | `k6-load-stdout.txt` (bảng ngưỡng ✓/✗), `k6-load-summary.json` (`--summary-export`), `k6-smoke-summary.json` (smoke 1 VU × 10 s kiểm script, không dùng để đánh giá). **D-25 (2026-12-21):** bản `--summary-export` chép cả `setup_data` (JWT của `setup()`); khối này đã bị xoá khỏi 2 file JSON (số đo không đổi). Script nay ghi kết quả bằng `handleSummary` (bỏ `setup_data`, không ghi file nếu còn chuỗi dạng JWT) – **không dùng `--summary-export` nữa**; trước khi commit kết quả chạy `node scripts/testdocs/check_no_jwt_in_results.mjs` |

| Endpoint | Request | Lỗi (`http_req_failed`) | p50 | p95 | p99 | max | Ngưỡng p95 < 500 ms | Ngưỡng lỗi < 1% |
|---|---|---|---|---|---|---|---|---|
| `GET /api/livestreams/:id/products` | 18 724 (~156/s) | 0.00% | 110.85 ms | 245.52 ms | 379.20 ms | 856.85 ms | **Đạt** | **Đạt** |
| `GET /api/livestreams/:id/comments?limit=50` | 26 816 (~223/s) | 0.00% | 73.69 ms | 178.03 ms | 348.58 ms | 997.52 ms | **Đạt** | **Đạt** |
| `POST /api/livestreams/:id/comments` | 11 911 (~99/s) | 0.00% | 181.64 ms | 340.63 ms | 433.86 ms | 647.09 ms | **Đạt** | **Đạt** |

Check `201` cho đường ghi: 100.00% (ngưỡng > 99%) → **Đạt**. Tổng 57 455 request (4 request của `setup()`), 57 451 check đều đạt. 12 086 comment được ghi vào `livestream_comments` (175 của smoke + 11 911 của lượt đo), mỗi comment một dòng log giả lập SQS, không có lời gọi AWS.

Lần thử đầu dùng phiên `scheduled` `00f9baa6…`: `PATCH status=live` trả 409 `MerchantAlreadyLiveError` (mỗi shop chỉ được một phiên live) và `setup()` dừng k6 trước khi bắn tải, đúng như thiết kế (không đo đường lỗi). Lưu ý cho người đọc số liệu: khi `setup()` thất bại, k6 vẫn in ✓ cho các ngưỡng vì không có mẫu nào; lượt đó **không hợp lệ** và không được dùng.

Giới hạn:
- Không gồm độ trễ SQS/Lambda/Gemini (local giả lập SQS); đây là số đo của Commerce + Postgres trên một máy dev.
- k6 chạy trong Docker gọi `host.docker.internal`, thêm một chặng mạng ảo; Commerce chạy bằng `tsx` (chưa build), Node 20 thay vì 22 như CI.
- Lúc đo (code trước M11.7), đường ghi log nội dung comment cho mỗi request (TD-16/D-22, đã sửa ở M11.7) nên I/O log cũng nằm trong số đo.
- Một lượt duy nhất, không lặp lại để lấy khoảng dao động.

## 2. AI Worker offline (không có HTTP)

Lệnh: `python -X utf8 -B services/ai-worker/scripts/bench_offline.py --count 10000 --out docs/30-test-execution/perf/worker-bench-offline.json` (chạy sau khi đã dừng Commerce, máy không có tải khác).

| Số comment | Mẫu khác nhau | p50 | p95 | p99 | max | Trung bình | Thông lượng | status |
|---|---|---|---|---|---|---|---|---|
| 10 000 (+200 khởi động) | 39 | 0.362 ms | 1.047 ms | 2.573 ms | 20.28 ms | 0.459 ms | **2 157 comment/s** (1 luồng) | 10 000 `ok` |

Không có ngưỡng đạt/không đạt cho số này (TEST_PLAN 6.1). Đây là đường Lambda mặc định (`use_ai=False`): regex + `apply_decision`. Gemini không đo (cần key, tốn quota, không ổn định). Một lần chạy thử trước đó khi Vitest và Playwright đang chạy song song cho p99 95 ms – không dùng, chỉ minh hoạ ảnh hưởng của tải máy.
