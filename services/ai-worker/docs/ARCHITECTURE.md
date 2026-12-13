# Kiến trúc AI Worker

Trạng thái: **khung**, hoàn thiện ở M1 (xem [PROGRESS.md](PROGRESS.md)). Tóm tắt hiện có nằm ở [../CLAUDE.md](../CLAUDE.md) mục "Kiến trúc".

## 1. Bối cảnh
AI Worker không có DB. Nhận `comment.created` qua SQS, trả kết quả intent cho Commerce qua SQS. Commerce là nguồn sự thật; kết quả AI không tự cho phép tạo đơn.

## 2. Thành phần (M1.1)
Cột "ZIP" đối chiếu với `MODULES` trong [scripts/build_lambda_zip.py](../scripts/build_lambda_zip.py) (10 module, không có thư viện bên thứ ba). "stdlib" nghĩa là chỉ dùng thư viện chuẩn Python.

| Module | Vai trò | Phụ thuộc | ZIP |
|---|---|---|---|
| `lambda_handler.py` | Transport Lambda: đọc `Records[].body` của batch SQS, gọi processor, publish kết quả, trả `batchItemFailures` | `process_comment`; `boto3` import lười (Lambda runtime có sẵn) | Có |
| `sqs_worker.py` | Transport chạy local: long-poll queue input, gửi `comment.analyzed` sang queue kết quả rồi mới xoá input | `process_comment`, `dotenv`, `boto3` | Không |
| `read_example.py` | CLI demo: đọc 1 file JSON event, in kết quả; mặc định offline | `process_comment` | Không |
| `smoke_gemini.py` | Chạy các ca smoke trong `examples/gemini-smoke-cases.json` qua `read_example.py`; dry-run trừ khi có `--allow-ai` | subprocess tới `read_example.py` | Không |
| `process_comment.py` | Lõi domain: validate contract `comment.created` v1, gọi `parse_purchase_intent`, đổi `AIParsingError` thành `status=error`; không biết transport | `parse_intent`, `catalog`, `ai_errors` | Có |
| `parse_intent.py` | Điều phối: guard → regex → AI (khi cần) → quyết định; chọn provider AI, fallback khi `gemini_rest` lỗi tạm thời | `intent_policy`, `quantity_parser`, `product_codes`, `catalog`; lười: `openai_client`, `gemini_client` hoặc `gemini_rest`, `catalogue` | Có |
| `intent_policy.py` | Luật nghiệp vụ thuần, không I/O: `guard_comment` (phủ định, câu hỏi, điều kiện, mã không hỗ trợ), `apply_decision` (cổng đầy đủ mã + số lượng + confidence), `apply_ai_decision` (cho kết quả dạng `kind` + `items`, hiện chỉ test gọi — TD-14) | `product_codes` | Có |
| `quantity_parser.py` | Trích số lượng từ bằng chứng số rõ ràng; trả `issue` (`invalid_quantity`, `ambiguous_quantity`) thay vì đoán | stdlib | Có |
| `product_codes.py` | Nhận diện mã sản phẩm theo ngữ pháp MVP (`A12`, `AO-12`, `mã 5`); che mã khỏi text trước khi tìm màu/size | stdlib | Có |
| `catalog.py` | `CatalogProvider` (Protocol) + `StaticCatalog` mặc định: danh sách màu và size đã biết | stdlib | Có |
| `catalogue.py` | Lấy danh sách sản phẩm của phiên từ Commerce (`GET /api/livestreams/{id}/products`), cache 60 s, lỗi thì trả rỗng. Hiện không bao giờ được gọi (TD-11) | stdlib (`urllib`) | Không (TD-10) |
| `ai_errors.py` | `AIParsingError(error_type, message)`: lỗi AI có phân loại, xem mục 5 | stdlib | Có |
| `prompt_text.py` | `SYSTEM_PROMPT`, `build_user_prompt`, kiểm tra tay schema JSON trả về (`validate_intent_dict`, `to_result`) | stdlib | Có |
| `ai_prompt.py` | Bọc `prompt_text` + schema pydantic (`PurchaseIntentSchema`) cho các client dùng SDK | `pydantic`, `prompt_text` | Không |
| `gemini_rest.py` | Client Gemini bằng `urllib` (chạy được trong ZIP); rate limit trong process (`GEMINI_MIN_INTERVAL_SECONDS`), không cache (ADR-02) | `ai_errors`, `prompt_text` | Có |
| `gemini_client.py` | Client Gemini bằng SDK `google-genai`, retry có ngân sách thời gian (`GEMINI_MAX_RETRIES`) | `google-genai`, `httpx`, `pydantic`, `dotenv`, `ai_prompt`, `ai_errors` | Không |
| `openai_client.py` | Client OpenAI, cùng hợp đồng kết quả và `error_type` với Gemini | `openai`, `pydantic`, `dotenv`, `ai_prompt`, `ai_errors` | Không |

Chọn provider (`parse_intent.ai_provider`): có `OPENAI_API_KEY` thì dùng OpenAI, không thì Gemini. Với Gemini, `_try_gemini` thử import `gemini_client` trước; nếu `ImportError` (trường hợp Lambda ZIP) thì dùng `gemini_rest`. Hệ quả: cùng một lỗi AI, chạy local có SDK thì ném lỗi, còn trên Lambda thì có thể fallback (mục 5).

## 3. Luồng xử lý (M1.1)
Hàm vào duy nhất: `process_comment.process_comment_event(event, *, use_ai=True, catalog=None)`.

```text
event (dict)
  │
  ▼
[1] Validate contract (process_comment.py)
    event là object → event_type == "comment.created" → đủ REQUIRED_FIELDS
    → schema_version là int và == 1 → 4 ID là chuỗi khác rỗng
    → occurred_at ISO-8601 có múi giờ → content là chuỗi, strip() khác rỗng
    sai ở bước nào → {status: "error", error_type: <mã input>}   (dừng)
  │
  ▼
[2] intent_policy.guard_comment(content)          NFC + casefold, không I/O
    câu hỏi / phủ định / điều kiện / mã không hỗ trợ
    → trả luôn no_purchase hoặc needs_clarification     (dừng)
  │ None
  ▼
[3] parse_intent._regex_parse(content)
    không có từ mua mạnh/yếu → no_purchase              (apply_decision)
    quantity_issue (số lượng sai/mơ hồ) → needs_clarification, KHÔNG hỏi AI
    confidence "high" (từ mua mạnh + mã + ≥1 trường khác) → apply_decision
    confidence "low" và use_ai=False → apply_decision (→ needs_clarification, uncertain_intent)
  │ confidence "low" và use_ai=True
  ▼
[4] AI (_try_ai → OpenAI | gemini_client | gemini_rest)
    thành công → _ground_ai_result: chỉ giữ mã/số lượng/màu/size AI trả về
                 nếu khớp bằng chứng regex; lệch số lượng → invalid_quantity
    AIParsingError → process_comment trả {status: "error", error_type}
    gemini_rest lỗi tạm thời → AIRestFallbackError → regex, hạ
                 purchase_candidate xuống needs_clarification, gắn ai_unavailable
  │
  ▼
[5] intent_policy.apply_decision(result, quantity_issue)
    has_intent=False → no_purchase
    thiếu mã / thiếu hoặc sai số lượng / confidence ≠ high → needs_clarification + reason_codes
    đủ hết → purchase_candidate
  │
  ▼
{status: "ok", event_id, comment_id, session_id, customer_id, content,
 intent: {decision, reason_codes, product_code, quantity, color, size, source, ...},
 error_type: "ai_unavailable" (chỉ khi fallback)}
```

Ghi chú:
- `status="ok"` chỉ nghĩa là xử lý không lỗi kỹ thuật, không phải "đã tạo đơn". `purchase_candidate` vẫn phải qua Commerce kiểm SKU, giá, tồn kho.
- AI không bao giờ tự thêm dữ liệu: mọi trường AI trả về phải có bằng chứng trong comment (bước 4), và AI vắng mặt không bao giờ dẫn tới `purchase_candidate` (ADR-01).
- Danh mục sản phẩm (`catalogue.py`) chỉ được lấy khi `parse_purchase_intent` nhận `session_id`, nhưng `process_comment` không truyền tham số này, nên AI hiện không thấy danh mục (TD-11).

## 4. Transport (M1.2)
TODO: `lambda_handler.py` (SQS batch, `batchItemFailures`, `COMMERCE_RESULT_QUEUE_URL`) và `sqs_worker.py` (local).

## 5. Xử lý lỗi (M1.3)
TODO: bảng `error_type` (`ai_errors.py`) → raise / fallback regex (`ai_unavailable`) / decision.

## 6. Quyết định đã duyệt (M1.4)
- ADR-01: fallback `gemini_rest` khi lỗi tạm thời, hạ `purchase_candidate` xuống `needs_clarification`. Leader duyệt 2026-12-12.
- ADR-02: bỏ cache kết quả `gemini_rest` cho tới khi caller truyền `session_id` (commit `941c89f`).

## 7. Hạn chế đã biết
TD-10, TD-11, TD-12, TD-13, TD-14 trong [docs/TECH_DEBT.md](../../../docs/TECH_DEBT.md).
