# AI Worker

Python, không có DB. Nhận `comment.created` (`contracts/examples/comment-created.v1.json`) và trả kết quả intent cho Commerce qua SQS. Phiên bản Python của CI xem trong `.github/workflows/ci.yml`. Chạy mọi lệnh từ **Git root**.

Đầu phiên đọc `docs/PROGRESS.md`; cuối task cập nhật nó.

## Lệnh
```sh
pip install -r services/ai-worker/requirements.txt
python -B -m pytest services/ai-worker/tests -q --tb=short --basetemp=<thư mục mới, ngoài repo>
python -B -m pytest services/ai-worker/tests/test_parse_intent.py -q
python -X utf8 -B services/ai-worker/read_example.py --offline [--file <json>]
python -X utf8 -B services/ai-worker/smoke_gemini.py --dry-run
python -X utf8 -B services/ai-worker/scripts/build_lambda_zip.py --output <đường dẫn zip mới>
```
- **Trên Windows luôn chạy pytest kèm `--basetemp=<thư mục mới, ngoài repo>`** (vd. thư mục tạo bằng `mktemp -d`). Không có cờ này, setup `tmp_path` báo `PermissionError` vì không đọc được `%TEMP%\pytest-of-<user>`: lần chạy 2026-12-14 ra 43 lỗi giả dù code không đổi. Không đặt `--basetemp` trong repo.
- CI chạy `python -m pytest services/ai-worker/tests/ -v --tb=short` trên Linux, không cần `--basetemp`.
- `read_example.py` và `smoke_gemini.py` mặc định chạy offline. Chỉ `--allow-ai` mới gọi AI thật (tốn quota, cần key): không dùng cờ này trong test hay CI.
- `pytest.ini` ở root có `testpaths = services tests`. Chạy `pytest` mà không truyền đường dẫn sẽ gom luôn `tests/contracts`, phần mà CI không chạy.

## Kiến trúc
- `process_comment.process_comment_event(event, *, use_ai, catalog)` chứa toàn bộ domain logic và không biết gì về transport. Luồng xử lý: validate contract → `intent_policy.guard_comment` → regex trong `parse_intent.py` → AI **chỉ khi** regex có confidence thấp **và** `use_ai` bật → `intent_policy.apply_decision`.
- Kết quả `intent.decision` là `no_purchase`, `needs_clarification` hoặc `purchase_candidate`, kèm `reason_codes`. `status=ok` chỉ có nghĩa là xử lý không gặp lỗi kỹ thuật, không phải "đã có đơn".
- Transport: `lambda_handler.py` (SQS batch, trả `batchItemFailures`, bật AI qua `AI_WORKER_USE_AI`, publish kết quả nếu có `COMMERCE_RESULT_QUEUE_URL`) và `sqs_worker.py` (worker chạy local).
- Chọn provider AI và client: `parse_intent._try_ai` / `_try_gemini`. Tên model, số lần retry, timeout và rate limit nằm trong các file `*_client.py`/`gemini_rest.py`. Danh sách biến môi trường xem ở `services/ai-worker/README.md` và `.env.example`.
- Danh sách module được đóng vào Lambda ZIP là hằng `MODULES` trong `scripts/build_lambda_zip.py`; `tests/test_lambda_package.py` kiểm tra đúng danh sách này. Module nào không có trong `MODULES` thì không tồn tại trên Lambda. Muốn biết ZIP có những module nào thì đọc `MODULES`; hiện danh sách có `gemini_rest.py` và `prompt_text.py` nhưng không có `gemini_client.py`, `openai_client.py`, `catalogue.py`. Vì vậy `AI_WORKER_USE_AI=true` trên Lambda không gây `ImportError`: `_try_gemini` không import được `gemini_client` thì dùng `gemini_rest`. Đừng ghi số module cố định ở tài liệu khác; dẫn về `MODULES`.

## Cảnh báo để không làm hỏng
- `tests/conftest.py` chặn socket, `time.sleep`, dotenv và xoá các biến AI. Test mới phải mock mọi I/O; đừng nới các chặn này ra.
- `catalog.py` (thuộc tính màu/size) và `catalogue.py` (lấy danh sách sản phẩm từ Commerce) là **hai module khác nhau**.
- Lỗi AI phải giữ `error_type` đã được phân loại (`ai_errors.py`). Không được đổi lỗi kỹ thuật thành một decision nghiệp vụ.
  - **Ngoại lệ đã duyệt (leader, 2026-12-12; PR `feat/ai-worker-gemini-urllib`):** với `gemini_rest`, lỗi tạm thời (timeout, mạng, 429, response sai) rơi về kết quả regex, gắn `error_type=ai_unavailable`, và không bao giờ trả `purchase_candidate` (hạ xuống `needs_clarification`). `ai_configuration` / `ai_authentication` vẫn ném lỗi như cũ. Lý do duyệt: retry khi bị 429 làm tăng chi phí và độ trễ; `needs_clarification` an toàn hơn; DLQ chưa được xác minh (TD-13). Ngoại lệ chỉ áp dụng cho `gemini_rest`; muốn mở rộng sang client khác phải xin duyệt lại.
- Kết quả được publish ít nhất một lần; Commerce dedupe theo `event_id`, nên không được đổi `event_id` của kết quả.
- Không log nội dung comment hay API key. Log dạng JSON và ID được làm sạch trong `lambda_handler.py`.
- Docker image (`Dockerfile`) chỉ là CLI demo offline và cố ý từ chối `--allow-ai`.
