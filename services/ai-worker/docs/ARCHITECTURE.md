# Kiến trúc AI Worker

Trạng thái: **khung**, hoàn thiện ở M1 (xem [PROGRESS.md](PROGRESS.md)). Tóm tắt hiện có nằm ở [../CLAUDE.md](../CLAUDE.md) mục "Kiến trúc".

## 1. Bối cảnh
AI Worker không có DB. Nhận `comment.created` qua SQS, trả kết quả intent cho Commerce qua SQS. Commerce là nguồn sự thật; kết quả AI không tự cho phép tạo đơn.

## 2. Thành phần (M1.1)
TODO: mỗi module `.py` một dòng: vai trò, phụ thuộc, có được đóng vào ZIP (`MODULES`) hay không.

## 3. Luồng xử lý (M1.1)
TODO: validate contract → `intent_policy.guard_comment` → regex (`parse_intent.py`) → AI khi confidence thấp và `use_ai` bật → `intent_policy.apply_decision`.

## 4. Transport (M1.2)
TODO: `lambda_handler.py` (SQS batch, `batchItemFailures`, `COMMERCE_RESULT_QUEUE_URL`) và `sqs_worker.py` (local).

## 5. Xử lý lỗi (M1.3)
TODO: bảng `error_type` (`ai_errors.py`) → raise / fallback regex (`ai_unavailable`) / decision.

## 6. Quyết định đã duyệt (M1.4)
- ADR-01: fallback `gemini_rest` khi lỗi tạm thời, hạ `purchase_candidate` xuống `needs_clarification`. Leader duyệt 2026-12-12.
- ADR-02: bỏ cache kết quả `gemini_rest` cho tới khi caller truyền `session_id` (commit `941c89f`).

## 7. Hạn chế đã biết
TD-10, TD-11, TD-12, TD-13, TD-14 trong [docs/TECH_DEBT.md](../../../docs/TECH_DEBT.md).
