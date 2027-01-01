# Kiến trúc AI Worker

Trạng thái: **hoàn thiện M1** (2026-12-14, xem [PROGRESS.md](../90-project/PROGRESS.md)). Test `tests/test_architecture_doc.py` giữ tài liệu khớp với code. Tóm tắt ngắn nằm ở [CLAUDE.md](../../CLAUDE.md) gốc, mục "AI Worker".

## 1. Bối cảnh
AI Worker không có DB. Nhận `comment.created` qua SQS, trả kết quả intent cho Commerce qua SQS. Commerce là nguồn sự thật; kết quả AI không tự cho phép tạo đơn.

## 2. Thành phần (M1.1)
Cột "ZIP" đối chiếu với `MODULES` trong [scripts/build_lambda_zip.py](../../services/ai-worker/scripts/build_lambda_zip.py) (10 module, không có thư viện bên thứ ba). "stdlib" nghĩa là chỉ dùng thư viện chuẩn Python.

| Module | Vai trò | Phụ thuộc | ZIP |
|---|---|---|---|
| `lambda_handler.py` | Transport Lambda: đọc `Records[].body` của batch SQS, gọi processor, publish kết quả, trả `batchItemFailures` | `process_comment`; `boto3` import lười (Lambda runtime có sẵn) | Có |
| `sqs_worker.py` | Transport chạy local: long-poll queue input, gửi `comment.analyzed` sang queue kết quả rồi mới xoá input | `process_comment`, `dotenv`, `boto3` | Không |
| `read_example.py` | CLI demo: đọc 1 file JSON event, in kết quả; mặc định offline | `process_comment` | Không |
| `smoke_gemini.py` | Chạy các ca smoke trong `examples/gemini-smoke-cases.json` qua `read_example.py`; dry-run trừ khi có `--allow-ai` | subprocess tới `read_example.py` | Không |
| `process_comment.py` | Lõi domain: validate contract `comment.created` v1, gọi `parse_purchase_intent`, đổi `AIParsingError` thành `status=error`; không biết transport | `parse_intent`, `catalog`, `ai_errors` | Có |
| `parse_intent.py` | Điều phối: guard → regex → AI (khi cần) → quyết định; chọn provider AI, fallback khi `gemini_rest` lỗi tạm thời | `intent_policy`, `quantity_parser`, `product_codes`, `catalog`; lười: `openai_client`, `gemini_client` hoặc `gemini_rest`, `catalogue` | Có |
| `intent_policy.py` | Luật nghiệp vụ thuần, không I/O: `guard_comment` (phủ định, câu hỏi, điều kiện, mã không hỗ trợ, nhiều màu/size chưa chọn), `apply_decision` (cổng đầy đủ mã + số lượng + confidence; cũng là cổng cho kết quả AI). `apply_ai_decision` (dạng `kind` + `items`) đã xoá ở M7.0 vì không code nào gọi (D-21) | `product_codes` | Có |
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
Hai transport dùng chung lõi `process_comment_event` nhưng khác nhau về envelope kết quả, biến môi trường và cách xác nhận message. Đối chiếu với [lambda_handler.py](../../services/ai-worker/lambda_handler.py) và [sqs_worker.py](../../services/ai-worker/sqs_worker.py); test `tests/test_architecture_doc.py` kiểm các tên dưới đây có thật trong code.

### 4.1 Lambda (`lambda_handler.handler`)
```text
SQS queue comment.created ──(batch Records[])──► Lambda handler(event, context)
  │
  ├─ Kiểm tra toàn batch TRƯỚC khi xử lý:
  │    event không có Records list, hoặc record thiếu messageId,
  │    hoặc `AI_WORKER_USE_AI` khác true/false/rỗng
  │    → raise ValueError → CẢ batch thất bại, SQS giao lại toàn bộ
  │
  └─ Với từng record:
       body thiếu / không phải chuỗi / JSON sai (kể cả NaN, Infinity)
         → error_type input → failure_kind "invalid_input"
       process_comment_event(comment, use_ai=`AI_WORKER_USE_AI`)
         status=error → failure_kind theo bảng mục 5
         status=ok    → decision phải thuộc 3 giá trị hợp lệ
              │
              ├─ có `COMMERCE_RESULT_QUEUE_URL`
              │     → send_message envelope `ai-worker.intent-result` v1
              │       ──► SQS queue kết quả ──► Commerce (ConsumeAiResultsJob)
              │     lỗi publish → failure_kind "technical"
              ├─ không có URL và đang chạy trên Lambda (`AWS_LAMBDA_FUNCTION_NAME`)
              │     → failure_kind "technical" (không xác nhận khi kết quả không có chỗ đi)
              └─ không có URL, chạy local → xác nhận, không publish
       exception bất ngờ → failure_kind "unexpected"
       ghi 1 dòng log JSON (ID đã che nếu không đúng charset, không log content)
       failure_kind khác None → thêm {`itemIdentifier`: messageId}

return {`batchItemFailures`: [...]}   SQS chỉ giao lại các message trong danh sách
```

Điểm cần nhớ:
- Envelope `ai-worker.intent-result` gồm `schema_name`, `schema_version`, `event_id`, `comment_id`, `session_id`, `customer_id`, `source_schema_version`, `occurred_at`, `content`, `intent`. Không có `error_type`, nên Commerce không phân biệt được kết quả fallback `ai_unavailable` (chỉ thấy `needs_clarification` + `uncertain_intent`).
- Publish trước, xác nhận sau: nếu Lambda chết sau khi publish thì message được giao lại và publish lần nữa. Đây là at-least-once, Commerce phải dedupe theo `event_id`.
- Lỗi input (`invalid_input`) cũng nằm trong `batchItemFailures`, nên message hỏng sẽ được giao lại tới khi hết `maxReceiveCount`; có tới DLQ hay không phụ thuộc cấu hình queue ở `infra/` (TD-13).
- `ai_unavailable` là lỗi "thông tin": kết quả vẫn được publish và message được xác nhận. Ngoại lệ: nguyên nhân là `ai_rate_limit` và message mới được giao lần 1 hoặc 2 thì handler chưa publish, đặt visibility 10 s rồi 15 s (`ChangeMessageVisibility`) và trả message về SQS (ADR-01, bổ sung 2026-12-31).

### 4.2 Worker local (`sqs_worker.py`)
```text
`SQS_QUEUE_URL` ──receive_message(Max=1, Wait=20 s, Visibility=120 s)──► run_once
  json.loads(Body) → build_result → process_comment_event(event)   (use_ai mặc định True)
     status ≠ ok → ValueError → log, KHÔNG xoá message (SQS giao lại sau 120 s)
  send_message envelope `comment.analyzed` ──► `AI_WORKER_RESULT_QUEUE_URL`
  delete_message input   (chỉ sau khi gửi kết quả thành công)
```

Khác với Lambda:
- Envelope `comment.analyzed` (`schema_version`, `event_type`, 4 ID, `status`, `intent`), không có `content`/`occurred_at`.
- Đọc queue kết quả từ biến `AI_WORKER_RESULT_QUEUE_URL`, không phải `COMMERCE_RESULT_QUEUE_URL`; từ chối chạy nếu queue vào và ra trùng nhau.
- Không đọc `AI_WORKER_USE_AI`: luôn cho phép AI nếu có key.
- Commerce hiện có hai consumer cho hai envelope này (TD-07).

## 5. Xử lý lỗi (M1.3)
Lỗi AI đi qua `ai_errors.AIParsingError(error_type, message)`. Lỗi input do `process_comment.py` (và phần đọc body của `lambda_handler.py`) trả về dưới dạng `{status: "error", error_type}`. Tập mã hợp lệ là `_ERROR_TYPES` trong `lambda_handler.py`; mã lạ bị đổi thành `None` và xếp `unexpected`. Test `test_error_table_covers_every_error_type` bắt mã mới chưa có trong bảng.

Hành vi lỗi AI phụ thuộc client (mục 2):
- **SDK** (`gemini_client.py`, `openai_client.py`, chỉ chạy local): mọi `AIParsingError` được ném lên → `status=error`. Riêng lỗi tạm thời được retry trong client trước (Gemini: `GEMINI_MAX_RETRIES`, ngân sách 30 s; OpenAI: `MAX_RETRIES` = 2).
- **REST** (`gemini_rest.py`, client duy nhất trong Lambda ZIP): đúng 1 request, không retry. `parse_intent._try_gemini` quyết định ném lên hay fallback regex (ADR-01).

| error_type | Sinh ra ở đâu | Client SDK | `gemini_rest` | Kết quả processor | `failure_kind` Lambda → SQS |
|---|---|---|---|---|---|
| `invalid_event` | event không phải object | — | — | `status=error` | `invalid_input` → giao lại |
| `wrong_event_type` | `event_type` ≠ `comment.created` | — | — | `status=error` | `invalid_input` → giao lại |
| `missing_field` | thiếu field bắt buộc; record SQS thiếu `body` | — | — | `status=error` | `invalid_input` → giao lại |
| `invalid_type` | sai kiểu `schema_version`/ID/`occurred_at`/`content`; `body` không phải chuỗi | — | — | `status=error` | `invalid_input` → giao lại |
| `unsupported_schema` | `schema_version` ≠ 1 | — | — | `status=error` | `invalid_input` → giao lại |
| `invalid_format` | `occurred_at` không phải ISO-8601 có múi giờ; `body` không phải JSON | — | — | `status=error` | `invalid_input` → giao lại |
| `empty_content` | `content` rỗng sau `strip()` | — | — | `status=error` | `invalid_input` → giao lại |
| `ai_timeout` | hết thời gian chờ / hết ngân sách retry | ném lên | fallback regex | SDK: `status=error`; REST: `ai_unavailable` | `transient` → giao lại (chỉ xảy ra với SDK) |
| `ai_network` | lỗi kết nối, lỗi giao tiếp lạ | ném lên | fallback regex | như trên | `transient` → giao lại (chỉ SDK) |
| `ai_rate_limit` | HTTP 429 / `RESOURCE_EXHAUSTED`; với REST còn do bộ giới hạn trong process (`GEMINI_MIN_INTERVAL_SECONDS`, TD-12) | ném lên (sau retry) | fallback regex | như trên, kèm `ai_error_type` nội bộ | `transient` → giao lại; REST tối đa 2 lần, lần giao thứ 3 thì publish `needs_clarification` |
| `ai_transient` | HTTP 408 / 5xx | ném lên (sau retry) | fallback regex | như trên | `transient` → giao lại (chỉ SDK) |
| `ai_invalid_response` | JSON/schema AI trả về sai | ném lên | fallback regex | như trên | `technical` → giao lại (chỉ SDK) |
| `ai_authentication` | HTTP 401 / 403 | ném lên | **ném lên** | `status=error` | `technical` → giao lại (TD-13) |
| `ai_configuration` | thiếu key, `GEMINI_MAX_RETRIES` sai, HTTP 4xx khác (vd. sai model) | ném lên | **ném lên** | `status=error` | `technical` → giao lại (TD-13) |
| `ai_unavailable` | `parse_intent._fallback_ai_unavailable` sau khi `gemini_rest` fallback | — | — | `status=ok`, decision không bao giờ là `purchase_candidate`, gắn `error_type` | `None` → xác nhận, vẫn publish |

Ngoài bảng:
- Lỗi cấp batch (thiếu `Records`, record thiếu `messageId`, `AI_WORKER_USE_AI` sai giá trị) → `handler` raise, cả batch được giao lại (mục 4.1).
- Lỗi publish kết quả hoặc không có `COMMERCE_RESULT_QUEUE_URL` khi chạy trên Lambda → `technical`.
- Exception không thuộc `AIParsingError` (bug) → `unexpected`; log không chứa nội dung exception.
- `failure_kind` chỉ để chẩn đoán trong log: mọi giá trị khác `None` đều dẫn tới cùng một hành vi là đưa vào `batchItemFailures`.

## 6. Quyết định đã duyệt (M1.4)
Chỉ ghi quyết định đã có người duyệt hoặc đã merge. Quyết định mới thêm `### ADR-NN`, đủ ba mục và dẫn tới commit/PR (test `test_every_adr_links_to_a_commit_or_pr`).

### ADR-01. `gemini_rest` lỗi tạm thời thì fallback regex, không bao giờ ra `purchase_candidate`
- **Trạng thái:** đã duyệt (leader, 2026-12-12). Code: `73ab382` (client REST + fallback), `5d73e77` (hạ mức), merge vào `dev` qua PR #90. Ghi nhận duyệt: `5815c3e` (nhánh `chore/claude-md-split`, chưa merge vào `dev`).
- **Bối cảnh:** Lambda ZIP không có SDK nên chỉ chạy được `gemini_rest` (D-01). Client này chỉ gọi 1 lần, không retry. Retry khi 429 làm tăng chi phí và độ trễ, còn DLQ chưa được kiểm chứng (TD-13), nên ném lỗi tạm thời ra để SQS giao lại là rủi ro.
- **Quyết định:** với `gemini_rest`, `ai_timeout`, `ai_network`, `ai_rate_limit`, `ai_transient`, `ai_invalid_response` chuyển thành `AIRestFallbackError`; `parse_intent` dùng kết quả regex, hạ `purchase_candidate` xuống `needs_clarification` (+ `uncertain_intent`) và gắn `error_type="ai_unavailable"`. `ai_configuration`, `ai_authentication` vẫn ném lên. Client SDK giữ hành vi cũ (ném mọi lỗi).
- **Hệ quả:** comment được trả lời nhanh, không tạo đơn sai khi AI vắng mặt (D-04), nhưng khách có thể bị hỏi lại thay vì chốt được. Hành vi local (SDK) và Lambda (REST) khác nhau với cùng một lỗi (mục 5). Envelope kết quả chưa mang `ai_unavailable` sang Commerce (mục 4.1). Test: `tests/test_ai_unavailable.py`.
- **Bổ sung (leader duyệt 2026-12-31, PR của M13):** riêng `ai_rate_limit` được thử lại qua SQS trước khi hỏi lại khách, vì hết lượt gọi là lỗi tự hết theo thời gian. Lần giao 1 và 2 chờ 10 s và 15 s, tổng khoảng 25 s vì trang khách ngừng tự kiểm tra sau 60 s; lần giao 3 trả lời bằng regex như cũ. Không đổi được visibility thì trả lời ngay, không chờ theo mặc định của queue. Điều kiện hạ tầng: `maxReceiveCount` > 3, Lambda có quyền `sqs:ChangeMessageVisibility`. Test: `test_lambda_handler.py::test_rate_limited_*`.

### ADR-02. Bỏ cache kết quả trong `gemini_rest`
- **Trạng thái:** đã merge, commit `941c89f`, PR #90.
- **Bối cảnh:** cache được thiết kế theo khoá `(session_id, content)` nhưng caller không truyền `session_id`, nên hai phiên live (hai danh mục khác nhau) dùng chung kết quả (D-03).
- **Quyết định:** bỏ hẳn cache; mọi lời gọi đều ra mạng. Tên `clear_cache()` vẫn giữ cho caller cũ, nhưng giờ chỉ reset bộ đếm rate limit.
- **Hệ quả:** tăng số request Gemini, dễ chạm rate limit hơn (TD-12). Chỉ bật lại cache khi `session_id` được truyền từ `process_comment` xuống (cùng thay đổi với TD-11) và khoá cache có `session_id`. Test: `tests/test_gemini_rest.py::test_two_sessions_same_comment_do_not_share_result`.

### ADR-03. Guard-first: `guard_comment` và regex quyết trước, AI chỉ nhận phần còn lại
- **Trạng thái:** đã duyệt (leader, 2026-12-16, câu hỏi Q1 ở M2.3). Test viết lại theo quyết định: `672cf35`; định nghĩa "mã lạ" cập nhật theo D-13 ở `a471c04`.
- **Bối cảnh:** commit `2d60c64` thêm 8 test mô tả luồng "AI-first" (AI quyết cả câu hỏi, phủ định, nhiều mã, mã lạ, câu không có từ mua, và luôn nhận danh mục). Code không bao giờ đi theo luồng đó; `f1d7437` skip các test này (TD-14) nên hai thiết kế cùng tồn tại mà không ai chọn.
- **Quyết định:** giữ thứ tự ở mục 2: `guard_comment` → regex → AI chỉ khi regex confidence `low` và được phép dùng AI. Câu hỏi, phủ định, nhiều mã, mã ngoài luật mã và câu không có từ mua không bao giờ tới AI. Danh mục chỉ lấy khi có `session_id`. "Mã lạ" được định nghĩa theo luật mã D-13 (từ `a471c04`): mã là 1–50 ký tự `[A-Za-z0-9-]`, có ít nhất một chữ số hoặc `-`. Mã thật của Commerce như `AO-SM-LUA`, `AO01TFORMRONG`, `SHIPDEMO-…-M` giờ được regex nhận ra luôn, không cần AI; chỉ token ngoài luật (vd. `A12/RED`, `A12_B05`, `đA12`) mới là "mã lạ" và bị guard chặn.
- **Hệ quả:** rẻ hơn (không tốn lượt AI cho câu guard đã chặn), dễ đoán, khớp `CLAUDE.md`. Đổi lại, comment hợp lệ nhưng diễn đạt lạ sẽ bị hỏi lại thay vì được AI đọc. Muốn chuyển sang AI-first phải mở mốc riêng để thiết kế lại guard. Test: `tests/test_ai_first.py::TestRouting`, `tests/test_regex_confidence.py::test_unsupported_long_sku_code_is_not_handed_to_the_ai`, `tests/test_product_code_rule.py`.
- **Đánh đổi của luật mã D-13** (leader chọn phương án 1, 2026-12-16): luật chỉ nhìn định dạng nên có hai hướng sai.

  | Hướng sai | Ví dụ | Hậu quả | Mức |
  |---|---|---|---|
  | Bỏ sót mã thật (luật quá hẹp, như ngữ pháp MVP cũ) | `Chốt AO-SM-LUA 2 cái` → `missing_product_code` | Khách muốn mua mà không chốt được; mất doanh thu, không có cách tự sửa ngoài gõ lại mã khác | Cao |
  | Nhận nhầm từ thường thành mã (luật hiện tại) | `Chốt A12 ship-nhanh 2 cái` → `multiple_products`; `Chốt ship-nhanh 2 cái` → Commerce `SKU_NOT_FOUND` | Khách bị hỏi lại hoặc thấy "Không nhận ra mã sản phẩm"; không tạo đơn sai | Thấp |

  Chọn chịu hướng sai mức Thấp. Lời giải triệt để là ADR-04 (worker đối chiếu với danh sách mã thật của phiên). Hành vi nhận nhầm được ghim bằng `tests/test_product_identifiers.py::test_unaccented_hyphenated_words_are_read_as_codes`; luật mới ở `tests/test_product_code_rule.py`.

### ADR-04. Commerce đẩy danh sách mã của phiên trong `comment.created` v2 (push) thay vì Lambda gọi API danh mục (pull)
- **Trạng thái:** **ĐỀ XUẤT**, chưa duyệt (leader yêu cầu ghi 2026-12-16, sau bước a của M3.0 tại `ed4ec4a`). Cần chủ service Commerce duyệt vì đổi contract và code Commerce. Nếu duyệt thì giải luôn TD-10 và TD-11. Mốc thực hiện: M10 trong PROGRESS.md.
- **Bối cảnh:** Commerce chỉ coi một mã là thật khi nó khớp `products.code`, `product_skus.sku_code` hoặc `ai_code` của phiên (`resolveAnalyzedSku`). Validation của Commerce không có quy định ký tự (chuỗi trim 1–50), nên worker không thể phân biệt mã thật với mã bịa chỉ bằng định dạng (D-13). Cách hiện có để worker biết danh mục là pull: `catalogue.fetch_catalogue` gọi `GET /api/livestreams/{id}/products`, nhưng `catalogue.py` không có trong ZIP (TD-10), `session_id` không được truyền xuống (TD-11), và API này không trả `aiCode`.
- **Quyết định:** (đề xuất) Commerce thêm vào `comment.created` (`schema_version: 2`) trường `catalog_codes`: danh sách mã đang bán trong phiên (`code`, `sku_code`, `ai_code`, đã bỏ trùng, không phân biệt hoa thường), lấy cùng truy vấn với `resolveAnalyzedSku` tại thời điểm phát event. Worker nhận dạng mã bằng cách đối chiếu với danh sách này; v1 vẫn dùng luật định dạng (phương án 2 của M3.0).

  | Tiêu chí | Pull (Lambda gọi API danh mục) | Push (mã đi kèm `comment.created` v2) |
  |---|---|---|
  | Hạ tầng | Lambda phải tới được Commerce qua mạng (endpoint công khai hoặc VPC + NAT/PrivateLink), thêm `COMMERCE_API_URL`, timeout, xử lý lỗi; Commerce chịu tải từ mọi Lambda instance; đổi ZIP để thêm `catalogue.py` | Không đổi mạng hay IAM; Lambda vẫn không gọi ra ngoài trừ AI và SQS kết quả. Commerce tốn thêm một truy vấn khi phát event (có thể cache theo phiên) |
  | Độ trễ | Thêm một round-trip HTTP mỗi comment (`catalogue` cache 60 s trong một instance, nhưng instance lạnh hoặc mới thì luôn gọi); timeout hiện tại 3 s | Không thêm round-trip ở worker; chỉ thêm thời gian truy vấn phía Commerce |
  | Kích thước payload | Không ảnh hưởng message | Ước lượng: mỗi mã ≤ 50 ký tự, JSON khoảng 60 byte; phiên 200 SKU × 3 mã ≈ 36 KB. Dưới giới hạn SQS 256 KiB (AWS đã nâng giới hạn tối đa lên 1 MiB năm 2025; cấu hình `MaximumMessageSize` của queue thật chưa kiểm được vì queue khai báo dạng `data` trong `infra/terraform/envs/staging/external.tf`). Cần đặt trần số mã và quy tắc khi vượt (vd. gửi rỗng → worker dùng luật định dạng) |
  | Nhất quán | Danh mục đọc lúc worker xử lý, có thể lệch tối đa 60 s do cache, hoặc rỗng khi Commerce lỗi | Danh mục là ảnh chụp lúc comment được nhận; message giao lại (at-least-once) vẫn mang cùng danh sách. Sản phẩm thêm vào sau comment không có trong danh sách; Commerce vẫn kiểm lại bằng `resolveAnalyzedSku` nên không tạo đơn sai |
- **Hệ quả:** nếu duyệt, worker không cần mạng tới Commerce, bỏ được `catalogue.py` khỏi luồng Lambda (TD-10), không cần truyền `session_id` cho việc lấy danh mục (TD-11). Contract mới cần cập nhật `contracts/examples/`, `process_comment` chấp nhận cả v1 và v2 trong thời gian chuyển đổi, Commerce sửa `sqs.service.ts` và `livestream-comment.service.ts`. Nếu không duyệt: giữ luật định dạng; mã bịa đúng dạng để Commerce trả `SKU_NOT_FOUND`.

### ADR-05. Chạy Commerce và Realtime trên ECS Fargate, AI Worker trên Lambda; không dùng Kubernetes
- **Trạng thái:** leader duyệt giữ stack này ngày 2026-12-31. Hạ tầng đưa vào Terraform: phần worker ở PR #116.
- **Bối cảnh:** hai loại tải khác nhau. Commerce và Realtime phục vụ HTTP liên tục; Commerce còn chạy job nền (hết hạn đơn, outbox, đọc kết quả AI) và giữ pool kết nối PostgreSQL. AI Worker không trạng thái, không có DB, chỉ chạy khi có comment.
- **Quyết định:** dịch vụ chạy liên tục dùng ECS Fargate; worker dùng Lambda kích hoạt từ SQS. Giữ Express, không thêm FastAPI hay Kubernetes.

  | Phương án | Được | Mất |
  |---|---|---|
  | ECS Fargate + Lambda (đã chọn) | Không quản lý máy chủ; worker tự tăng theo queue và không tốn tiền compute khi không có comment; lỗi được giao lại theo từng message | Hai cách deploy; Lambda có cold start và giới hạn thời gian chạy |
  | Kubernetes (EKS) | Một nền tảng cho mọi service, tuỳ biến cao | Thêm phí control plane và công vận hành cụm, trong khi chỉ có 2 service chạy liên tục |
  | Đưa cả Commerce lên Lambda | Không tốn compute khi rảnh | Job nền phải tách ra; nhiều instance dễ làm cạn kết nối PostgreSQL |
- **Hệ quả:** hai workflow deploy riêng. Đổi biến môi trường của Commerce cần `terraform apply` rồi chạy lại workflow Deploy, vì ECS service bỏ qua thay đổi `task_definition`. Xem lại quyết định này khi số service chạy liên tục tăng nhiều hoặc cần chạy ngoài AWS.

## 7. Hạn chế đã biết
TD-10, TD-11, TD-12, TD-13, TD-14 trong [docs/40-defects/TECH_DEBT.md](../40-defects/TECH_DEBT.md).

## 8. Hệ thống trên AWS staging
Nguồn: `infra/terraform/envs/staging` và các module nó gọi. Amplify, bucket ảnh và IVS không do Terraform này tạo.

```mermaid
flowchart LR
    U["Trinh duyet: khach, nguoi ban"] --> AMP["Amplify: web Next.js"]
    U -- "HTTPS /api" --> GW["API Gateway HTTP, 50 req/s, burst 100"]
    U -- "xem video" --> IVS["Amazon IVS, ap-northeast-1"]
    U -- "upload anh" --> S3[("S3 anh san pham")]
    subgraph VPC["VPC, 2 AZ"]
        LINK["VPC Link + Cloud Map"]
        subgraph APP["Subnet app, ECS Fargate"]
            COM["Commerce, 1 task"]
            RT["Realtime, 1 task"]
        end
        subgraph DATA["Subnet data, khong ra Internet"]
            PG[("RDS PostgreSQL 16")]
            RD[("ElastiCache Redis")]
        end
        NAT["NAT Gateway"]
    end
    GW --> LINK
    LINK -- "/api/v1/realtime" --> RT
    LINK -- "/api con lai" --> COM
    COM --> PG
    COM --> RD
    RT --> RD
    COM --> NAT
    NAT -- "comment.created v1" --> Q1["SQS comments"]
    Q1 -- "batch 1, toi da 2 song song" --> L["Lambda AI Worker"]
    Q1 -. "qua 5 lan nhan" .-> D1["DLQ comments"]
    L -. "chi khi regex khong chac va AI bat" .-> GEM["Gemini API"]
    L -- "intent-result v1" --> Q2["SQS results"]
    Q2 -- "Commerce long-poll" --> COM
    Q2 -. "qua 5 lan nhan" .-> D2["DLQ results"]
    GH["GitHub Actions, OIDC"] -. "deploy" .-> COM
    GH -. "deploy" .-> RT
    GH -. "deploy" .-> L
```

- RDS và Redis nằm trong subnet không có đường ra Internet, chỉ nhận kết nối từ security group của ECS.
- Lambda nằm ngoài VPC vì chỉ cần gọi SQS, SSM và Gemini; nó không có đường tới database.
- Khoá Gemini lưu ở SSM SecureString, tạo bằng tay nên không nằm trong Terraform state.
- GitHub Actions lấy quyền AWS bằng OIDC, không lưu access key.
