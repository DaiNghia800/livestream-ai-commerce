# Kế hoạch kiểm thử AI Worker (IEEE 829 rút gọn)

Trạng thái: **khung**, hoàn thiện ở M2 (xem [PROGRESS.md](PROGRESS.md)).

## 1. Định danh
- Mã: TP-AIW-01. Phiên bản 0.1 (2026-12-12).
- Đối tượng: `services/ai-worker` (Python, không DB), nhánh gốc `feat/ai-worker-gemini-urllib`.

## 2. Hạng mục được kiểm thử
- `parse_intent.py` (regex + gọi AI + fallback), `intent_policy.py` (`guard_comment`, `apply_decision`).
- `gemini_rest.py` (client stdlib, rate limit, phân loại lỗi), `ai_errors.py`.
- `process_comment.py` (validate contract, điều phối), `lambda_handler.py` (SQS batch, `batchItemFailures`), `sqs_worker.py`.
- Gói Lambda ZIP (`scripts/build_lambda_zip.py`, hằng `MODULES`).

## 3. Tính năng kiểm thử / không kiểm thử
- Kiểm thử: phân loại `no_purchase` / `needs_clarification` / `purchase_candidate`, `reason_codes`, fallback khi AI không khả dụng, contract `comment.created` và kết quả intent.
- Không kiểm thử trong pytest: gọi Gemini/OpenAI thật (`--allow-ai`), hạ tầng AWS thật. Hai phần này thuộc M6/M8 và cần leader duyệt.

## 4. Cách tiếp cận
| Mức | Kỹ thuật | Mốc |
|---|---|---|
| Unit hộp đen | phân vùng tương đương, giá trị biên, bảng quyết định (`apply_decision`) | M3 |
| Unit hộp trắng | branch coverage, mutation testing (`parse_intent`, `intent_policy`) | M4 |
| Contract / package | đối chiếu `contracts/examples/*.v1.json`, import ZIP không site-packages | M5 |
| System | staging end-to-end | M6 [cần duyệt] |
| Hiệu năng | k6/Locust trên staging | M8 [cần duyệt] |

Ràng buộc: `tests/conftest.py` chặn socket, `time.sleep`, dotenv, biến AI; mọi I/O phải mock.

## 5. Tiêu chí đạt / không đạt
- Đạt: toàn bộ pytest ai-worker pass; không còn `skip` không có mã TD; tiêu chí riêng của từng task trong PROGRESS.md.
- Không đạt: bất kỳ test fail, hoặc có đường đi trả `purchase_candidate` khi AI không khả dụng.

## 6. Tiêu chí tạm dừng / tiếp tục
- Dừng khi gặp quyết định nghiệp vụ chưa rõ hoặc ĐIỂM DỪNG CỨNG (aws, terraform, deploy, workflows, infra, migration, secret). Tiếp tục khi leader trả lời và ghi vào Nhật ký PROGRESS.md.

## 7. Sản phẩm bàn giao
- TEST_PLAN.md, [DEFECTS.md](DEFECTS.md), ma trận truy vết (M3.5), số liệu coverage/mutation (M4, M7).

## 8. Môi trường
- Local: Python theo `.github/workflows/ci.yml`, lệnh `python -B -m pytest services/ai-worker/tests -q --tb=short --basetemp=<thư mục mới>` từ Git root.
- CI: job ai-worker trong `.github/workflows/ci.yml`.

## 9. Rủi ro
- 34 test bị skip (TD-14) làm số liệu pass bị thổi phồng.
- Rate limit chỉ trong một process (TD-12); DLQ chưa xác minh (TD-13).

## 10. Phụ lục (điền ở M2/M3)
- Kiểm kê test theo file (M2.2).
- Bảng phân loại 34 test skip (M2.3).
- Bảng lớp tương đương, giá trị biên, bảng quyết định (M3.2–M3.4).
