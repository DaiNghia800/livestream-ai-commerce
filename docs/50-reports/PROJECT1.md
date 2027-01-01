# Báo cáo Project 1 — AI Worker trong hệ thống Livestream AI Commerce

| Mục | Nội dung |
|---|---|
| Sinh viên thực hiện | [EM ĐIỀN] (họ tên, MSSV, lớp) |
| Giảng viên hướng dẫn | [EM ĐIỀN] |
| Nhóm / vai trò | [EM ĐIỀN] (tên nhóm, danh sách thành viên); tác giả phụ trách `services/ai-worker` và giữ vai trò leader duyệt PR/mốc (xem Chương 6) |
| Ngày nộp / bảo vệ | [EM ĐIỀN] (PROGRESS ghi: đóng băng code tối 22/12, hạn nộp 24/12) |
| Repo | [EM ĐIỀN] (link GitHub), nhánh `chore/ai-worker-report-outline`, PR #103 vào `dev` |

Báo cáo giữ cấu trúc 10 chương của dàn ý ban đầu. Mỗi chương gồm phần trình bày, **Nguồn** (số liệu, commit, file), hình/bảng và **Câu hỏi vấn đáp dự kiến** kèm trả lời ngắn. Phần kiểm thử chi tiết nằm ở [KIEM_THU.md](KIEM_THU.md); ở đây chỉ dẫn số chốt.

**Quy tắc số liệu.** Mọi con số lấy từ bảng chuẩn [SO_LIEU_DOI_CHIEU.md](SO_LIEU_DOI_CHIEU.md) hoặc nguồn bảng đó dẫn (CI run id, file trong repo, commit). Nguồn CI chính là run `50645296882` (PR #103, HEAD `25fdda3`, cả 6 job xanh): AI Worker 1140 passed; Commerce 1724 passed / 103 file, coverage lệnh 94.14% / nhánh 90.29% / hàm 96.58% / dòng 94.14%; Playwright 361 passed, 13 skipped, 0 flaky; Gitleaks xanh. Số coverage của AI Worker là đo local (lượt W4) vì CI không đo coverage worker. Số local của Commerce chỉ ghi kèm cách đo: trên Windows, V8 đếm đôi đường dẫn `e:\` và `E:\`, phải gộp bằng `scripts/testdocs/merge_coverage_case.cjs` mới dùng được. Các đoạn đánh dấu `[CẦN EM DUYỆT]` là bản nháp dựng từ dữ kiện trong PROGRESS/NIGHT_LOG/ADR, tác giả cần đọc lại trước khi nộp; chỗ `[EM ĐIỀN]` là thông tin chỉ tác giả biết.

Nguồn chung: [ARCHITECTURE.md](../00-overview/ARCHITECTURE.md), [PROGRESS.md](../90-project/PROGRESS.md), [NIGHT_LOG.md](../90-project/NIGHT_LOG.md), [DEFECTS.md](../40-defects/DEFECTS.md), [TEST_PLAN.md](../10-test-plan/TEST_PLAN.md), [TECH_DEBT.md](../40-defects/TECH_DEBT.md), [CLAUDE.md](../../CLAUDE.md), [AGENTS.md](../../AGENTS.md), [.github/workflows/ci.yml](../../.github/workflows/ci.yml).

---

## Chương 1. Bài toán

**Bối cảnh.** Trong bán hàng qua livestream, khách chốt đơn bằng bình luận tự do tiếng Việt: có dấu hoặc không dấu, viết tắt, lẫn mã sản phẩm, size, màu và số lượng trong cùng một câu, ví dụ "chốt A12 2 cái size M". Khi phiên đông, người bán không đọc kịp; đọc sai thì tạo đơn sai và giữ nhầm hàng trong kho, còn bỏ sót thì mất doanh thu.

**Mục tiêu của AI Worker.** Với mỗi comment, worker trả về một quyết định `intent.decision` thuộc đúng ba giá trị — `no_purchase`, `needs_clarification`, `purchase_candidate` — kèm `reason_codes` đọc được bằng máy. Chỉ khi đủ chắc chắn (có mã, có số lượng hợp lệ, độ tin cao) worker mới trả `purchase_candidate` để Commerce tạo đơn nháp; còn lại worker trả `needs_clarification` để hệ thống hỏi lại khách.

**Ràng buộc nghiệp vụ cốt lõi** (CLAUDE.md gốc, mục "AI Worker"; ARCHITECTURE mục 1 và 3):
- AI không tự cho phép tạo đơn: `status=ok` chỉ nghĩa là xử lý không lỗi kỹ thuật; `purchase_candidate` vẫn phải qua Commerce kiểm SKU, giá và tồn kho.
- Thiếu bằng chứng thì hỏi lại, không đoán: mọi trường AI trả về phải có bằng chứng trong comment; AI vắng mặt không bao giờ dẫn tới `purchase_candidate` (ADR-01).
- Không bao giờ ghi nội dung comment vào log; ID chỉ được log nếu đúng bộ ký tự opaque-ID.
- Lỗi Gemini giữ `status=error` kèm `error_type`, không bị hạ thành "hỏi lại" (trừ ngoại lệ fallback đã duyệt ở ADR-01).

**Phạm vi cá nhân.** Service `services/ai-worker` (Python, AWS Lambda, không có DB) và phần phối hợp hợp đồng dữ liệu với Commerce: contract `comment.created` v1 ở đầu vào, envelope `ai-worker.intent-result` v1 ở đầu ra. Khi phát hiện lỗi phía Commerce, tác giả ghi nợ kỹ thuật (TD-16..TD-20) thay vì sửa từ nhánh ai-worker; riêng M11.7/M11.8 sửa Commerce theo quyết định leader 2026-12-19 và có test kèm (Chương 6).

**Bảng 1.1 — Comment mẫu và quyết định** (lớp tương đương theo TEST_PLAN phụ lục C.2; kết quả kiểm lại bằng `process_comment_event(..., use_ai=False)` trên HEAD `25fdda3`, 2026-12-20):

| Comment | Decision | Lý do chính |
|---|---|---|
| `Chốt A12 2 cái size M` | `purchase_candidate` | `reason_codes` rỗng: đủ từ mua, mã, số lượng, confidence cao |
| `chot a12 2` (không dấu, dạng gọn) | `purchase_candidate` | sửa D-11 (`5e6c4b3`): bản không dấu đọc số lượng như bản có dấu |
| `Chốt A12 size M hay XL` | `needs_clarification` | nhiều size chưa chọn → `missing_size` (D-14) |
| `Chốt A12 101 cái` | `needs_clarification` | `invalid_quantity`, `quantity = null` (D-16, D-17) |
| `Nếu còn hàng thì chốt A12` | `needs_clarification` | `conditional_purchase`: câu điều kiện bị `guard_comment` chặn trước regex (ADR-03) |
| `A12 còn size M không?` | `no_purchase` | `question`: câu hỏi, không phải lệnh mua |

**Nguồn:** CLAUDE.md gốc mục "AI Worker"; ARCHITECTURE mục 1, 3; [contracts/examples/comment-created.v1.json](../../contracts/examples/comment-created.v1.json); [services/ai-worker/examples/](../../services/ai-worker/examples); golden file `services/commerce/tests/fixtures/ai-worker-golden/` (8 file, sinh bằng `services/ai-worker/scripts/generate_golden.py`).

**Câu hỏi vấn đáp dự kiến**
- *Vì sao không để AI quyết toàn bộ mà còn regex và guard?* — Guard và regex rẻ, chạy offline, dễ đoán và kiểm thử được bằng bảng quyết định; AI chỉ nhận phần regex không chắc (ADR-03). Lambda ZIP cũng chỉ chạy được client REST một lần gọi (ADR-01), nên phần lớn quyết định phải đúng mà không cần AI.
- *`needs_clarification` có làm mất đơn không?* — Có thể làm khách phải gõ lại, nhưng không tạo đơn sai. Đánh đổi được chọn rõ ở bảng D-13 trong ADR-03: nhận nhầm từ thường thành mã (hậu quả: hỏi lại, mức Thấp) chấp nhận được hơn bỏ sót mã thật (mất đơn, mức Cao). Phía Commerce, TD-20 chọn chiều ngược lại (Zero-Drop, Chương 9).
- *Vì sao `purchase_candidate` vẫn chưa phải là đơn?* — Worker không có DB, không biết giá, tồn kho hay SKU nào đang bán trong phiên. Commerce đối chiếu mã với `products.code` / `product_skus.sku_code` / `ai_code` của phiên; không khớp đúng 1 SKU thì trả `SKU_NOT_FOUND` (Nhật ký 2026-12-16, M3.0 bước a).

---

## Chương 2. Kiến trúc

### 2.1 Kiến trúc tổng thể hệ thống

Hệ thống là một monorepo gồm: `apps/web` (Next.js 16, giao diện khách và người bán), `services/commerce` (Express 4 + TypeScript, sở hữu `commerce_db` trên PostgreSQL), `services/ai-worker` (Python, chạy trên AWS Lambda, không có DB), `services/realtime` (Express + Redis: đếm người xem và lượt thích) và `contracts/` (ví dụ contract và fixture sự kiện sai).

Ranh giới service được giữ chặt: worker chỉ nói chuyện với Commerce qua hai hàng đợi SQS — nhận `comment.created` v1 và trả `ai-worker.intent-result` v1 — và không truy cập DB của Commerce. Commerce ghi sự kiện miền vào bảng `outbox_events` trong **cùng transaction** với thay đổi dữ liệu (transactional outbox); trên staging `REALTIME_EVENTS_URL` chưa đặt và `services/realtime` chưa có endpoint nhận sự kiện, nên publisher mới chỉ ghi log. Gemini chỉ được gọi khi regex không chắc **và** cờ `AI_WORKER_USE_AI` cho phép.

**Hình 2.1 — Kiến trúc tổng thể**
```mermaid
flowchart LR
    U["Khach va nguoi ban - trinh duyet"] --> WEB["apps web - Nextjs 16"]
    WEB -- "REST api" --> COM["services commerce - Express va PostgreSQL"]
    COM --> DB[("commerce_db")]
    COM -- "comment.created v1" --> Q1["SQS comments"]
    Q1 --> AIW["services ai-worker - AWS Lambda Python"]
    AIW -- "ai-worker.intent-result v1" --> Q2["SQS ket qua"]
    Q2 --> COM
    AIW -. "chi khi duoc phep" .-> GEM["Gemini API"]
    WEB -- "nguoi xem, luot thich" --> RT["services realtime - Express va Redis"]
```

**Hình 2.1b — Triển khai trên AWS staging**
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

**Nguồn:** CLAUDE.md gốc, bảng Layout và mục Architecture; ARCHITECTURE mục 1, 4, 8; `infra/terraform/envs/staging`.

**Câu hỏi vấn đáp dự kiến**
- *Vì sao worker không gọi thẳng API Commerce mà đi qua SQS?* — Tách thời gian sống của hai service: Commerce không phải chờ AI, worker chậm hay lỗi thì message nằm lại trong hàng đợi và được giao lại; worker cũng không cần đường mạng tới Commerce (lý do này được dùng lại để chọn phương án push ở ADR-04).
- *Worker không có DB thì dedupe khi SQS giao lại ở đâu?* — Ở Commerce, theo `event_id`. Worker publish trước rồi mới xác nhận, nên một comment có thể được publish hai lần (at-least-once, ARCHITECTURE 4.1).
- *Vì sao chọn Lambda thay vì container chạy liên tục?* — `[CẦN EM DUYỆT]` Dữ kiện có trong repo: worker không trạng thái, không DB, kích hoạt theo sự kiện SQS và báo lỗi theo từng record bằng `batchItemFailures`; Docker image của worker chỉ là CLI demo offline. Lý do giữ lựa chọn này và so sánh với Kubernetes nằm ở ADR-05 (2026-12-31). Lý do gốc lúc chọn Lambda, trước Project 1: [EM ĐIỀN].

### 2.2 Kiến trúc bên trong AI Worker

Lõi domain là một hàm thuần `process_comment.process_comment_event(event, *, use_ai=True, catalog=None)`, không biết gì về transport. Có hai transport dùng chung lõi này: `lambda_handler.py` (production, đọc batch `Records[]` của SQS) và `sqs_worker.py` (chạy local, long-poll). Hai CLI `read_example.py` và `smoke_gemini.py` dùng để demo và chạy smoke, mặc định offline.

Pipeline xử lý một comment (ARCHITECTURE mục 3):
1. **Validate contract**: `event_type == "comment.created"`, `schema_version == 1`, 4 ID là chuỗi khác rỗng, `occurred_at` ISO-8601 có múi giờ, `content` khác rỗng. Sai ở bước nào trả `status=error` với `error_type` của bước đó.
2. **`intent_policy.guard_comment`**: chuẩn hoá NFC + casefold; chặn câu hỏi, phủ định, câu điều kiện, mã ngoài luật mã, nhiều màu/size chưa chọn.
3. **Regex** (`parse_intent`, `quantity_parser`, `product_codes`): trích mã, số lượng, màu, size và gán confidence.
4. **AI**: chỉ khi confidence `low` **và** được phép dùng AI; kết quả AI phải khớp bằng chứng regex mới được giữ.
5. **`intent_policy.apply_decision`**: cổng cuối, chỉ trả `purchase_candidate` khi đủ mã + số lượng hợp lệ + confidence cao.

Lambda ZIP chỉ chứa thư viện chuẩn Python: 10 module trong `MODULES` của `scripts/build_lambda_zip.py` (`lambda_handler`, `process_comment`, `parse_intent`, `intent_policy`, `quantity_parser`, `product_codes`, `catalog`, `ai_errors`, `prompt_text`, `gemini_rest`). Client AI duy nhất trong ZIP là `gemini_rest` (dùng `urllib`); các client SDK (`gemini_client`, `openai_client`) chỉ chạy local. CLAUDE.md gốc còn ghi "eight modules" — đây là lỗi tài liệu đã ghi ở D-08.

**Bảng 2.1 — `error_type` → hành vi** (rút gọn ARCHITECTURE mục 5)

| Nhóm | `error_type` | Kết quả processor | Lambda → SQS |
|---|---|---|---|
| Input lỗi | `invalid_event`, `wrong_event_type`, `missing_field`, `invalid_type`, `unsupported_schema`, `invalid_format`, `empty_content` | `status=error` | `invalid_input` → giao lại tới khi hết `maxReceiveCount` (DLQ: TD-13) |
| AI lỗi tạm thời | `ai_timeout`, `ai_network`, `ai_rate_limit`, `ai_transient`, `ai_invalid_response` | SDK: `status=error`; `gemini_rest`: fallback regex, gắn `ai_unavailable` | chỉ SDK mới giao lại; Lambda xác nhận và vẫn publish |
| Cấu hình / xác thực | `ai_configuration`, `ai_authentication` | `status=error` ở mọi client | `technical` → giao lại |
| Thông tin | `ai_unavailable` | `status=ok`, không bao giờ `purchase_candidate` | xác nhận, vẫn publish |

**Hình 2.2 — Module bên trong AI Worker**
```mermaid
flowchart TB
    LH["lambda_handler - Lambda"] --> PC["process_comment - loi domain"]
    SW["sqs_worker - local"] --> PC
    CLI["read_example va smoke_gemini - CLI"] --> PC
    PC --> PI["parse_intent - dieu phoi"]
    PI --> IP["intent_policy - guard va apply_decision"]
    PI --> QP["quantity_parser"]
    PI --> PCD["product_codes"]
    PI --> CAT["catalog"]
    IP --> PCD
    PI -. "import luoi, trong ZIP" .-> GR["gemini_rest - urllib"]
    PI -. "import luoi, chi local" .-> GC["gemini_client - SDK"]
    PI -. "import luoi, chi local" .-> OC["openai_client - SDK"]
```

**Nguồn:** ARCHITECTURE mục 2 (bảng module, cột ZIP), mục 3, mục 5; [scripts/build_lambda_zip.py](../../services/ai-worker/scripts/build_lambda_zip.py). Kích thước ZIP: 25 100 byte nén / 67 005 byte chưa nén (Nhật ký 2026-12-17, M5.2, sau khi sửa D-19). `tests/test_architecture_doc.py` kiểm mọi module, tên hàm transport và mọi `error_type` nêu trong ARCHITECTURE có thật trong code.

**Câu hỏi vấn đáp dự kiến**
- *Vì sao tách lõi domain khỏi transport?* — Lõi là hàm thuần nhận `dict` trả `dict`, nên phần lớn test là unit test không cần SQS, boto3 hay mạng (1140 test worker chạy hoàn toàn offline; `tests/conftest.py` chặn socket và `time.sleep`). Golden file M11.3 cũng sinh được trực tiếp từ lõi rồi đưa vào test Commerce.
- *Vì sao ZIP không có thư viện bên thứ ba? Hệ quả với client Gemini?* — ZIP chỉ đóng source trong `MODULES`, không kèm site-packages. Hệ quả là D-01 (Cao): `gemini_client` cần SDK `google-genai` nên AI không chạy được trên Lambda; sửa bằng `gemini_rest` chỉ dùng `urllib` (`73ab382`). `test_lambda_package.py` kiểm mọi import của code trong ZIP là stdlib hoặc module đã đóng gói.
- *Local và Lambda xử lý cùng một lỗi AI khác nhau thế nào?* — Local (SDK) retry rồi ném lỗi → `status=error`, message được giao lại. Lambda (`gemini_rest`) gọi đúng một lần, lỗi tạm thời thì fallback regex và hạ mức (ADR-01). Envelope không mang `error_type`, nên Commerce chỉ thấy `needs_clarification` + `uncertain_intent`.

---

## Chương 3. Luồng dữ liệu

**Luồng chính.** Khách gửi comment → Commerce lưu comment, lọc sơ bộ và phát `comment.created` v1 (có `event_id`) vào SQS → Lambda nhận theo batch `Records[]` → mỗi record đi qua validate, guard, regex, AI (tuỳ chọn) và `apply_decision` → Lambda gửi `ai-worker.intent-result` v1 vào SQS kết quả → consumer ở Commerce đọc kết quả, dedupe theo `event_id`, resolve SKU, giá, tồn kho → tạo purchase request / đơn nháp kèm giữ hàng, hoặc gửi câu hỏi lại cho khách.

**At-least-once.** Lambda publish kết quả trước, xác nhận message đầu vào sau. Nếu Lambda chết giữa hai bước, message được giao lại và kết quả được publish lần nữa; Commerce phải dedupe theo `event_id` (ARCHITECTURE 4.1). Ở worker local, `sqs_worker` chỉ xoá message đầu vào sau khi gửi kết quả thành công.

**Lỗi theo record.** Handler trả `batchItemFailures` theo `messageId` thật; lỗi một record không làm hỏng cả batch. Lỗi cấp batch (thiếu `Records`, record thiếu `messageId`, `AI_WORKER_USE_AI` sai giá trị) thì handler raise và cả batch được giao lại.

**Điểm yếu đã biết trên luồng này:**
- Envelope không mang `error_type`, nên Commerce không phân biệt được kết quả fallback `ai_unavailable` với một lần hỏi lại bình thường.
- Commerce có hai consumer song song cho hai envelope (`ConsumeAiResultsJob` và `AiResultsConsumerJob`, TD-07).
- TD-18: consumer thứ hai từng "self-heal" kết quả hỏi lại thành đơn; đã sửa ở M11.7 (`4db5de7`). TD-17: message sai schema bị giao lại mãi; đã sửa ở M11.8 (`2ebc2a9`). Phần còn lại là TD-20 (reconciler Zero-Drop, Chương 9).

**Hình 3.1 — Luồng một comment** (các bước đánh số theo thứ tự)
```mermaid
flowchart TD
    K["1 Khach gui comment"] --> C["2 Commerce luu comment, phat comment.created v1 co event_id"]
    C --> QI["3 SQS comments giao batch Records"]
    QI --> L["4 Lambda: validate, guard, regex"]
    L --> D{"5 confidence low va AI duoc bat?"}
    D -- "co" --> G["6 gemini_rest goi 1 lan, loi thi fallback regex"]
    D -- "khong" --> A["7 apply_decision"]
    G --> A
    A --> QO["8 Gui ai-worker.intent-result v1 vao SQS ket qua"]
    A --> F["9 batchItemFailures chi gom record loi"]
    QO --> CC["10 Commerce consumer dedupe event_id, resolve SKU, gia, ton kho"]
    CC --> R["11 Don nhap hoac cau hoi lai cho khach"]
```

**Nguồn:** ARCHITECTURE mục 4.1, 4.2; [lambda_handler.py](../../services/ai-worker/lambda_handler.py); TECH_DEBT TD-07, TD-17, TD-18, TD-20. Test: `test_lambda_handler.py::test_mixed_batch_reports_only_failures_and_continues` (batch lẫn record lỗi), `test_sqs_worker.py::test_input_is_deleted_only_after_result_send` (xoá sau khi gửi); golden file liên service M11.3 đưa output thật của worker vào **cả hai** consumer trên DB thật (`ai-worker-golden.integration.test.ts`, 21 pass, 0 expected fail — SO_LIEU_DOI_CHIEU, lượt C10 và CI).

**Câu hỏi vấn đáp dự kiến**
- *Nếu Lambda chết sau khi publish nhưng trước khi xác nhận?* — Message được SQS giao lại, worker xử lý lại và publish lần hai cùng `event_id`; Commerce dedupe. Đây là lựa chọn có chủ đích: thà gửi trùng còn hơn mất kết quả.
- *Message hỏng (JSON sai) có bị giao lại mãi không? Vai trò DLQ?* — Ở worker, lỗi input nằm trong `batchItemFailures` nên được giao lại tới khi hết `maxReceiveCount`; có tới DLQ hay không phụ thuộc cấu hình queue ở `infra/` mà chưa kiểm được (TD-13). Ở Commerce, trước M11.8 kết quả sai schema làm consumer ném lỗi và message quay lại mãi (TD-17); từ `2ebc2a9`, consumer 1 ghi `REJECTED INVALID_AI_RESULT` rồi xoá, consumer 2 xoá message không phải JSON object; lỗi DB/mạng vẫn để SQS giao lại. DLQ là lưới an toàn cuối cho mọi loại lỗi, còn sửa TD-17 là không để lỗi dữ liệu (không bao giờ tự khỏi) chiếm lượt giao lại.
- *Vì sao payload mang trạng thái hiện tại thay vì delta?* — Theo thiết kế outbox của Commerce (CLAUDE.md gốc): giao at-least-once có thể trùng và đảo thứ tự; payload trạng thái hiện tại cho phép consumer xử lý lại hoặc nhận lệch thứ tự mà không cộng dồn sai.

---

## Chương 4. Quyết định kiến trúc (ADR-01..05) và đánh đổi

Mỗi ADR được trình bày theo: bối cảnh → quyết định → được gì → mất gì → trạng thái. Toàn văn ở ARCHITECTURE mục 6; test `test_every_adr_links_to_a_commit_or_pr` bắt buộc mỗi ADR dẫn tới commit hoặc PR.

**ADR-01 — `gemini_rest` lỗi tạm thời thì fallback regex, không bao giờ ra `purchase_candidate`.** *Bối cảnh:* Lambda ZIP không có SDK nên chỉ chạy được `gemini_rest` (D-01); client này gọi đúng một lần, không retry, vì retry khi 429 làm tăng chi phí và độ trễ trong khi DLQ chưa được kiểm chứng (TD-13). *Quyết định:* với `gemini_rest`, năm lỗi tạm thời (`ai_timeout`, `ai_network`, `ai_rate_limit`, `ai_transient`, `ai_invalid_response`) chuyển thành `AIRestFallbackError`; `parse_intent` dùng kết quả regex, hạ `purchase_candidate` xuống `needs_clarification` + `uncertain_intent`, gắn `error_type="ai_unavailable"`; lỗi cấu hình/xác thực vẫn ném lên. *Được:* trả lời nhanh, không tạo đơn sai khi AI vắng mặt (sửa D-04). *Mất:* khách có thể bị hỏi lại thay vì chốt được; local và Lambda xử lý cùng một lỗi khác nhau. *Trạng thái:* leader duyệt 2026-12-12 (ghi nhận ở `5815c3e`); code `73ab382`, `5d73e77`, merge qua PR #90 (`1fdc03d`).

**ADR-02 — Bỏ cache kết quả trong `gemini_rest`.** *Bối cảnh:* cache khoá theo `(session_id, content)` nhưng caller không truyền `session_id`, nên hai phiên live với hai danh mục khác nhau dùng chung kết quả (D-03, Cao). *Quyết định:* bỏ hẳn cache. *Được:* không lẫn kết quả giữa các phiên. *Mất:* nhiều request Gemini hơn, dễ chạm rate limit (TD-12); chỉ bật lại khi `session_id` được truyền xuống. *Trạng thái:* `941c89f`, PR #90.

**ADR-03 — Guard-first.** *Bối cảnh:* commit `2d60c64` (2026-11-02) thêm 8 test cho luồng "AI-first" mà code không bao giờ đi theo; `f1d7437` (2026-11-10) skip các test này kèm ghi chú hoãn tới lúc refactor (xem commit message), nên hai thiết kế cùng tồn tại mà không ai chọn (TD-14). *Quyết định:* `guard_comment` → regex → AI chỉ khi confidence `low` và được phép; câu hỏi, phủ định, nhiều mã, mã ngoài luật mã và câu không có từ mua không bao giờ tới AI. *Được:* rẻ, dễ đoán, khớp CLAUDE.md. *Mất:* câu hợp lệ nhưng diễn đạt lạ bị hỏi lại. *Trạng thái:* leader duyệt 2026-12-16 (câu hỏi Q1 ở M2.3); test viết lại ở `672cf35`, định nghĩa "mã lạ" theo luật mã D-13 ở `a471c04`.

Đánh đổi của luật mã D-13 (leader chọn phương án 1 ngày 2026-12-16): luật mã là 1–50 ký tự `[A-Za-z0-9-]` có ít nhất một chữ số hoặc `-`, nên mã thật của Commerce như `AO-SM-LUA`, `AO01TFORMRONG` được nhận ra, nhưng từ thường có gạch nối (`ship-nhanh`) bị đọc thành mã.

| Hướng sai | Ví dụ | Hậu quả | Mức |
|---|---|---|---|
| Bỏ sót mã thật (ngữ pháp MVP cũ) | `Chốt AO-SM-LUA 2 cái` → `missing_product_code` | khách muốn mua mà không chốt được | Cao |
| Nhận nhầm từ thường thành mã (luật hiện tại) | `Chốt ship-nhanh 2 cái` → Commerce `SKU_NOT_FOUND` | khách bị hỏi lại; không tạo đơn sai | Thấp |

**ADR-04 — Commerce đẩy danh sách mã của phiên trong `comment.created` v2 (ĐỀ XUẤT, chưa duyệt).** *Bối cảnh:* Commerce không có quy tắc ký tự cho mã (chuỗi trim 1–50), nên worker không thể phân biệt mã thật với mã bịa chỉ bằng định dạng. Cách pull hiện có (`catalogue.py` gọi API danh mục) không nằm trong ZIP (TD-10), không nhận `session_id` (TD-11) và API không trả `aiCode`. *Đề xuất:* thêm trường `catalog_codes` vào `comment.created` `schema_version: 2`; worker đối chiếu mã với danh sách này, v1 vẫn dùng luật định dạng. *Được:* worker không cần mạng tới Commerce, đóng TD-10, TD-11. *Mất:* đổi contract dùng chung, payload lớn hơn (ước lượng ~36 KB cho 200 SKU × 3 mã, dưới giới hạn SQS 256 KiB), cần trần số mã. *Trạng thái:* ghi theo yêu cầu leader 2026-12-16 (sau `ed4ec4a`), chờ chủ Commerce duyệt → mốc M10, nay thuộc Hướng mở rộng.

**Bảng 4.1 — Tổng hợp ADR**

| ADR | Vấn đề | Chọn | Được | Mất | Trạng thái |
|---|---|---|---|---|---|
| 01 | AI lỗi tạm thời trên Lambda | fallback regex + hạ mức | không tạo đơn sai, nhanh | hỏi lại nhiều hơn | đã duyệt |
| 02 | cache lẫn phiên | bỏ cache | đúng dữ liệu | chi phí, rate limit | đã merge |
| 03 | AI-first hay guard-first | guard-first | rẻ, dễ đoán | kém linh hoạt | đã duyệt |
| 04 | worker không biết mã thật | push mã trong v2 | không cần mạng tới Commerce | đổi contract, payload lớn hơn | đề xuất |

**Bảng 4.2 — Pull và push cho ADR-04** (rút gọn ARCHITECTURE mục 6)

| Tiêu chí | Pull (Lambda gọi API danh mục) | Push (mã đi kèm `comment.created` v2) |
|---|---|---|
| Hạ tầng | Lambda phải tới được Commerce qua mạng, thêm URL, timeout, xử lý lỗi; đổi ZIP để thêm `catalogue.py` | không đổi mạng hay IAM; Commerce thêm một truy vấn khi phát event |
| Độ trễ | thêm một round-trip HTTP mỗi comment (cache 60 s mỗi instance) | không thêm round-trip ở worker |
| Kích thước payload | không ảnh hưởng | ~36 KB cho 200 SKU × 3 mã; cần trần và quy tắc khi vượt |
| Nhất quán | danh mục lệch tối đa 60 s, rỗng khi Commerce lỗi | ảnh chụp lúc nhận comment; Commerce vẫn kiểm lại bằng `resolveAnalyzedSku` |

*Bổ sung 2026-12-31:* riêng `ai_rate_limit` được trả về SQS để thử lại trước khi hỏi khách. Lần giao 1 chờ 10 giây, lần giao 2 chờ 15 giây, lần giao 3 trả lời bằng regex như cũ. Lý do: hết lượt gọi là lỗi tự hết theo thời gian, và queue đã có DLQ với `maxReceiveCount` 5.

**Hình 4.1 — Luồng fallback của ADR-01**
```mermaid
flowchart TD
    A["gemini_rest goi 1 lan"] --> B{"Co loi?"}
    B -- "khong" --> OK["Ket qua AI, doi chieu bang chung, apply_decision"]
    B -- "429, lan giao 1 hoac 2" --> Q["Tra ve SQS, cho 10 s roi 15 s"]
    Q --> A
    B -- "429 lan giao 3, timeout, network, 5xx, JSON sai" --> F["AIRestFallbackError"]
    B -- "401, 403, cau hinh" --> E["Nem len: status error"]
    F --> R["Ket qua regex"]
    R --> H{"purchase_candidate?"}
    H -- "co" --> D["Ha xuong needs_clarification, them uncertain_intent, error_type ai_unavailable"]
    H -- "khong" --> K["Giu nguyen, gan ai_unavailable"]
```

**Nguồn:** ARCHITECTURE mục 6; DEFECTS D-01, D-03, D-04, D-13; TECH_DEBT TD-10..TD-14.

**Câu hỏi vấn đáp dự kiến**
- *ADR-01: tại sao không retry như client SDK?* — Retry ngay trong Lambda thì vừa giữ máy chờ vừa dễ dính 429 tiếp. Vì vậy chỉ 429 được thử lại, và thử qua SQS: message nằm trong queue chứ không giữ Lambda. Hết lượt thử thì hạ về `needs_clarification`: tệ nhất khách bị hỏi lại, không có đơn sai.
- *ADR-05: sao không dùng Kubernetes?* — Chỉ có hai service chạy liên tục, chưa đủ để bù công vận hành một cụm. ECS Fargate vẫn chạy container chuẩn nên sau này chuyển sang EKS được.
- *ADR-03: khi nào nên chuyển sang AI-first?* — Khi tỷ lệ comment hợp lệ bị hỏi lại vì diễn đạt lạ đủ lớn để đáng chi phí AI. Muốn chuyển phải mở mốc riêng để thiết kế lại guard (ARCHITECTURE ADR-03, mục Hệ quả) và đo lại bảng quyết định; repo hiện chưa có số đo tỷ lệ này.
- *ADR-04: nếu Commerce từ chối thì sao? Push có rủi ro nhất quán nào?* — Giữ luật định dạng D-13; mã bịa đúng dạng sẽ bị Commerce trả `SKU_NOT_FOUND` và khách thấy "Không nhận ra mã sản phẩm" (đường hỏi lại đã kiểm ở M3.0 bước 1). Rủi ro của push: sản phẩm thêm vào phiên sau khi comment được gửi sẽ không có trong danh sách; Commerce vẫn kiểm lại nên không tạo đơn sai.

---

## Chương 5. Quy trình làm việc

**Kế hoạch theo mốc.** Công việc chia thành mốc M0–M11 trong PROGRESS.md. Mỗi task làm xong trong không quá một buổi và có cột "Xong khi" kiểm chứng được bằng lệnh, file hoặc số liệu. Mốc gắn **[cần duyệt]** (M6 staging, M8 hiệu năng staging, M9 chi phí AWS, M10 contract v2) không được tự làm khi chưa có ghi duyệt của leader trong Nhật ký; ngày 2026-12-19 leader chuyển cả bốn mốc này sang Hướng mở rộng và thêm M11 (bổ sung theo đề môn Kiểm thử).

**Nhánh và PR.** Mỗi mốc một nhánh `feat/ai-worker-m<N>-<tên>` tạo từ `origin/dev` mới nhất → PR vào `dev` → leader review → merge → `dev` vào `main`. Commit theo Conventional Commits; commitlint trong CI giới hạn type (feat, fix, docs, refactor, test, chore, style, perf, revert). Merge bằng **merge commit**, không squash, để hash của từng commit sửa lỗi vẫn tồn tại sau merge và dẫn chứng được trong DEFECTS/ADR.

**CI 6 job** chạy trên mọi PR/push vào `dev`/`main` (không lọc theo đường dẫn): Commit message lint, Secret scan (Gitleaks), Web — TypeScript & ESLint, Web — Playwright E2E, AI Worker — Pytest, Commerce — Vitest với cổng coverage 90%. Chỉ merge khi đủ 6 job xanh.

**Ghi chép.** PROGRESS.md (trạng thái + Nhật ký kèm số liệu test mỗi dòng), DEFECTS.md (D-01..D-27), TECH_DEBT.md (TD-xx), ADR trong ARCHITECTURE.md, NIGHT_LOG.md cho các lượt chạy tự động; bảng chuẩn số liệu SO_LIEU_DOI_CHIEU.md.

**Bảng 5.1 — PR của ai-worker** (kiểm bằng `gh pr list --state all`, 2026-12-20)

| PR | Mốc / nội dung | Merge commit |
|---|---|---|
| #90 | M0 Gemini REST + fallback | `1fdc03d` |
| #91 | Tạo PROGRESS/TEST_PLAN/DEFECTS + slash command | `a35c681` |
| #93 | `/next`: nhánh theo mốc, PR vào dev | `246eb4a` |
| #94 | M1 Architecture | `5c89ff8` |
| #97 | M2 Test plan, D-10, ADR-03 | `a52a48d` |
| #98 | M3 Hộp đen | `484bad3` |
| #99 | M4 Hộp trắng | `5bb6777` |
| #100 | M5 Contract + ZIP, D-20 | `359afe4` |
| #101 | M7 Số liệu báo cáo | `185d8b2` |
| #102 | Dàn ý báo cáo Kiểm thử và Project 1 | `2fded1d` |
| #103 | M11 bộ nộp môn Kiểm thử (draft, CI `50645296882` xanh 6/6) | đang mở, không merge |
| #92 | Tách CLAUDE.md, sửa D-08 | đang mở |

**Hình 5.1 — Vòng đời một mốc**
```mermaid
flowchart LR
    DEV["origin dev moi nhat"] --> BR["Nhanh feat ai-worker mN"]
    BR --> T["Task: test truoc, code, chay toan bo pytest"]
    T --> CM["Commit va tick PROGRESS"]
    CM --> PR["PR vao dev"]
    PR --> CI{"CI 6 job xanh?"}
    CI -- "khong" --> T
    CI -- "co" --> RV["Leader review"]
    RV --> MG["Merge commit vao dev"]
    MG --> MAIN["dev vao main"]
```

**Hình 5.2 — Sáu job CI**
```mermaid
flowchart LR
    PR["PR hoac push vao dev, main"] --> J1["Commit message lint"]
    PR --> J2["Secret scan Gitleaks"]
    PR --> J3["Web TypeScript va ESLint"]
    PR --> J4["Web Playwright E2E"]
    PR --> J5["AI Worker Pytest"]
    PR --> J6["Commerce Vitest va coverage 90"]
    J1 --> M{"6 tren 6 xanh?"}
    J2 --> M
    J3 --> M
    J4 --> M
    J5 --> M
    J6 --> M
    M -- "co" --> MG["Leader merge bang merge commit"]
    M -- "khong" --> FIX["Sua tren nhanh moc"]
```

**Ví dụ CI chặn thật.** Run `50643039793` (PR #103, `b382701`) đỏ 2 job: AI Worker — Pytest đỏ 1 test tài liệu (`test_report_defect_table_matches_defects_md`: commit `b382701` thêm D-25 vào DEFECTS.md mà chưa cập nhật bảng TEST_PLAN G.4; sửa tài liệu ở `748c881`), và Gitleaks bắt 2 JWT trong summary k6 (D-25; che ở `2904aa5`). Run kế tiếp `50645296882` (HEAD `25fdda3`) xanh cả 6 job.

**Nguồn:** PROGRESS.md đầu file (quy ước) và Checklist; [.github/workflows/ci.yml](../../.github/workflows/ci.yml); commitlint config ở gốc repo; `git log --merges --oneline --first-parent dev`; NIGHT_LOG mục "Đêm 2026-12-20 – Việc 1: CI"; `gh run view 50645296882`.

**Câu hỏi vấn đáp dự kiến**
- *Vì sao merge commit thay vì squash?* — DEFECTS và ADR dẫn hash từng commit sửa lỗi (vd. D-10 `a985a73`, D-13 `a471c04`); squash sẽ làm các hash đó không còn trên `dev`. Nhược điểm: lịch sử nhiều commit nhỏ, khó đọc hơn, và một commit lỡ chứa thứ không nên có (D-25) vẫn nằm lại.
- *PR của ai-worker sao phải chờ cả job Web và Commerce?* — `ci.yml` không lọc theo đường dẫn nên mọi job chạy trên mọi PR. Điều này có ích thật ở M11.7/M11.8: PR #103 vừa sửa Commerce vừa sửa tài liệu worker, và cổng coverage Commerce (nhánh 90.29% ở run `50645296882`, chỉ dư 0.29 điểm) là thứ cần CI xác nhận.
- *CI không có gì? Rủi ro?* — Không chạy contract test gốc `tests/contracts/`, không build Docker, không deploy Lambda (CLAUDE.md gốc); không đo coverage worker; E2E không stub (`apps/web/e2e/`) và k6 chỉ chạy tay. Rủi ro: lệch giữa ZIP thật và test (giảm bằng `test_lambda_package.py`), coverage worker có thể tụt mà không ai biết.

---

## Chương 6. Vai trò leader và phối hợp liên service

`[CẦN EM DUYỆT]` **Phân vai.** Dự án tách hai vai (TEST_PLAN mục 11): người phát triển viết test, ghi lỗi, mở PR; leader duyệt PR, quyết các câu hỏi nghiệp vụ và duyệt các mốc **[cần duyệt]**. Trong Project 1, phần lớn việc của vai người phát triển do AI agent làm (Chương 7); tác giả giữ vai leader. Mỗi quyết định của leader được ghi thành một dòng "Leader: …" có ngày trong Nhật ký PROGRESS, để mốc sau không "quên" quyết định của mốc trước.

`[CẦN EM DUYỆT]` **Các quyết định leader đã ghi** (theo Nhật ký PROGRESS.md, theo thứ tự thời gian):

| Ngày | Quyết định | Dẫn chứng |
|---|---|---|
| 2026-12-12 | Duyệt ngoại lệ fallback của `gemini_rest` (thành ADR-01) | M0.6, `5815c3e` |
| 2026-12-14 | Merge PR #94; thêm M2.0 (D-07) làm task đầu M2 | Nhật ký 2026-12-14; D-07 sửa ở `cf8a13f` |
| 2026-12-16 | Sửa D-10 (log nội dung comment) ngay; Q1 giữ guard-first (ADR-03); Q2 kiểm mã thật trong seed Commerce; D-11 sang M3.1; bỏ skip 21 test | Nhật ký 2026-12-16; `a985a73`, `672cf35` |
| 2026-12-16 | Merge PR #97; nâng D-13 lên Cao, làm M3.0 trước | `a52a48d` |
| 2026-12-16 | D-13: lần đầu chọn phương án 3 (đọc thêm đường `SKU_NOT_FOUND` phía Commerce, ghi ADR-04 đề xuất, thêm M10); sau khi agent dừng báo luật mã mới làm 48 test đổi kết quả, chốt phương án 1 (luật định dạng, chấp nhận nhận nhầm từ có gạch nối) | Nhật ký 2026-12-16; `a471c04`; ADR-03 bảng đánh đổi |
| 2026-12-16 | Merge PR #98; M4.0: D-14 hỏi lại, không tách đơn, dùng reason có sẵn `missing_size`/`ambiguous_color` (không đổi contract); D-15 màu không dấu | `484bad3`; PROGRESS M4.0 |
| 2026-12-17 | Merge PR #99; TD-18 lên Cao sau khi đọc Terraform (chỉ đọc) thấy job bật trên staging | `5bb6777`; TECH_DEBT TD-18 |
| 2026-12-17 | D-17 phương án (a) `quantity = null`; D-18 → TD-19; M6 chặn bởi TD-17/TD-18; tiếp theo M7 | Nhật ký 2026-12-17 |
| 2026-12-17 | Đo lại mutation (D-20: số 97.1% không tái lập được); merge PR #100; M7.0 xoá code chết (D-21) | `efb5b24`, `359afe4`, `d6c8163` |
| 2026-12-19 | Phạm vi toàn hệ thống; worker > 90% cả lệnh và nhánh; sửa Commerce phải kèm test; TD-18 thu hẹp điều kiện self-heal, log không in comment; E2E thật chạy tay; thêm M11 (11.1 → 11.8); M6, M8 staging, M9, M10 → Hướng mở rộng | Nhật ký 2026-12-19; RUBRIC_GAP.md (`163947c`) |
| 2026-12-20 | TD-20 không sửa: severity Cao, priority Thấp, đánh đổi Zero-Drop | TECH_DEBT TD-20; DEFECTS ghi chú |

`[CẦN EM DUYỆT]` **Nguyên tắc liên service.** Khi phát hiện lỗi ở service của người khác: đọc code (chỉ đọc), ghi TD kèm file/dòng, rủi ro, đề xuất và người phụ trách; **không sửa từ nhánh ai-worker**. Các trường hợp đã áp dụng:
- **TD-16**: Commerce log nội dung comment khi giả lập SQS (cùng loại với D-10 ở worker) — ghi ngày 2026-12-16 kèm gợi ý test.
- **TD-17**: Commerce giao lại mãi kết quả sai schema — phát hiện khi làm D-16 (giá trị biên M3.3); worker chặn phía mình bằng D-16/D-17.
- **TD-18**: Commerce self-heal biến "hỏi lại" thành đơn — phát hiện ở M4.0 khi sửa D-14, nâng Cao 2026-12-17.
- **TD-19 / ADR-04**: thay đổi `contracts/` dùng chung cần chủ Commerce đồng ý.

Ngoại lệ có chủ đích: ở M11.7/M11.8 (2026-12-20), theo quyết định leader 2026-12-19, TD-18, TD-16, D-22 và TD-17 được sửa trực tiếp trong Commerce với điều kiện kèm test (`4db5de7`: `allowsSelfHeal` + 37 test self-heal + 8 test log; `2ebc2a9`: 22 test unit + 4 ca golden trên DB thật). Bốn test cũ phải đổi kỳ vọng vì chúng khẳng định đúng hành vi lỗi (1 ở M11.7, 3 ở M11.8, NIGHT_LOG Mốc 7 và 8). Phần đổi kiến trúc consumer (nối kênh `purchase_requests` cho consumer thứ hai) và reconciler Zero-Drop (TD-20) vẫn để chủ Commerce quyết.

Thay đổi phía worker được thiết kế để không đổi contract khi có thể: D-14 dùng lại reason có sẵn mà Commerce đã map; D-17 đặt `quantity = null` thay vì thêm trường.

**Hình 6.1 — Lỗi worker dẫn tới phát hiện nợ phía Commerce**
```mermaid
flowchart LR
    D10["D-10 worker log comment"] -. "cung loai" .-> TD16["TD-16 Commerce log comment, da sua M11.7"]
    D16["D-16 qty lon hon 100"] -. "phat hien" .-> TD17["TD-17 giao lai mai, da sua M11.8"]
    D14["D-14 nhieu size mau"] -. "phat hien" .-> TD18["TD-18 self-heal thanh don, da sua M11.7"]
    TD18 -. "khi sua thi thay" .-> TD20["TD-20 reconciler Zero-Drop, khong sua"]
    D18["D-18 example lech"] -. "chuyen" .-> TD19["TD-19 example contract"]
    D13["D-13 ma that"] -. "giai triet de" .-> A04["ADR-04 catalog_codes v2, de xuat"]
```

**Nguồn:** PROGRESS.md Nhật ký (các dòng "Leader: …") và "Task tiếp theo"; TECH_DEBT TD-16..TD-20; ARCHITECTURE ADR-04; NIGHT_LOG Mốc 7, 8.

**Câu hỏi vấn đáp dự kiến**
- *Phát hiện lỗi nghiêm trọng ở service người khác, sao không sửa luôn cho nhanh?* — `[CẦN EM DUYỆT]` Người sửa từ nhánh khác không nắm hết lý do thiết kế: TD-20 là ví dụ — reconciler trông như lỗi nhưng là tính năng Zero-Drop có chủ đích. Khi đã được leader cho phép sửa (M11.7/M11.8), mọi thay đổi đều kèm test và ghi rõ kỳ vọng nào bị đổi.
- *Mức Cao của TD-18 dựa trên bằng chứng gì? Phần nào chưa kiểm được?* — Đọc code consumer (self-heal theo regex, bỏ qua `reason_codes`) và đọc Terraform staging (chỉ đọc) thấy job được bật; golden M11.3 tái hiện 4 ca hỏi lại bị biến thành đơn (4 expected fail `it.fails`). Chưa kiểm được trên môi trường thật vì cần quyền AWS (M6).
- *Làm sao quyết định của leader không bị quên ở mốc sau?* — Ghi vào Nhật ký PROGRESS có ngày, đưa vào ADR nếu là kiến trúc, và ghim bằng test (vd. `test_unaccented_hyphenated_words_are_read_as_codes` ghim đánh đổi D-13; test tài liệu bắt bảng số lệch).

---

## Chương 7. Làm việc với AI agent

**Công cụ và phân vai.** Claude Code là agent phát triển; con người giữ vai leader (duyệt, quyết, merge). Truy vết đóng góp bằng trailer `Co-Authored-By` trong commit: trong dải `1fdc03d..185d8b2` có 51 commit mang trailer; 49 commit không phải merge chạm `services/ai-worker` trong cùng dải (đo 2026-12-19). Trong dải `185d8b2..25fdda3`, cả 20 commit đều mang trailer (`git log --format=%B 185d8b2..25fdda3 | grep -c "Co-Authored-By: Claude"`, đếm 2026-12-20).

**Cơ chế kiểm soát:**
- Lệnh `/next` (`.claude/commands/next.md`): làm liên tục task chưa xong; dừng ở **ĐIỂM DỪNG CỨNG** (aws, terraform, deploy, workflows, infra, migration, force push, secret) hoặc khi gặp quyết định nghiệp vụ chưa rõ; không merge PR.
- Lệnh `/wrap` (`.claude/commands/wrap.md`): cập nhật PROGRESS.md và thêm một dòng Nhật ký có số liệu test.
- Luật "không báo test pass nếu chưa chạy"; mỗi task: viết test trước → sửa code → chạy toàn bộ pytest → tự review diff → commit.
- Tiêu chí "Xong khi" kiểm chứng bằng lệnh hoặc commit, không bằng lời agent.
- Mốc **[cần duyệt]** chặn agent tự mở rộng phạm vi.
- Tài liệu do agent viết được ghim bằng test tài liệu (`test_architecture_doc.py`, `test_test_plan_doc.py`): bảng lỗi, tổng số test, số REQ lệch là CI đỏ (ví dụ thật ở run `50643039793`, Chương 5).

**Lúc agent dừng đúng chỗ:** M2.3 (10 test skip cần quyết định nghiệp vụ → hỏi Q1/Q2, 2026-12-16); M3.0 bước b (Commerce không có ngữ pháp ký tự cho mã → dừng hỏi); M3.1 (thử luật mã mới làm 48 test đổi kết quả, 3 từ thường có gạch nối bị nhận thành mã → dừng hỏi, không commit).

**Lượt chạy tự động không người duyệt (đêm 2026-12-19 → 20).** Agent chạy M11.1 → M11.8 và viết lại KIEM_THU.md, mỗi quyết định ghi theo dạng "Quyết định – lý do (phương án an toàn hơn)" trong NIGHT_LOG.md. Ví dụ: tách commit ngưỡng k6 (`c7a0719`) khỏi commit kết quả (`526499b`) để chứng minh không chỉnh ngưỡng theo kết quả; khi push bị chặn vì credential GitHub cần đăng nhập tương tác, agent không đụng credential mà tiếp tục commit cục bộ và ghi việc cần làm sáng hôm sau.

`[CẦN EM DUYỆT]` **Rủi ro đã gặp và bài học:**
- **D-20 — số do agent đo không tái lập được.** Mutation 97.1% ở M4.3 cộng 81 mutant timeout như đã phát hiện; đo lại trên `5bb6777` chỉ còn điểm chặt 88.3%. Bài học: yêu cầu script một lệnh (`scripts/run_mutation.py`), báo số thô, đo lặp; số chính thức `d6c8163` là 94.1% / chặt 93.8%.
- **D-05 — test viết để khớp code, không khớp môi trường thật.** Code bắt `AssertionError` của cơ chế chặn import trong test thay vì mô phỏng đúng `ModuleNotFoundError` của Lambda.
- **TD-14 — skip hàng loạt với ghi chú hoãn refactor (`f1d7437`) che lỗi** D-07, D-10, D-11; chỉ lộ ra khi phân loại 33 test skip ở M2.3. Từ đó lỗi đã biết chỉ được ghi bằng `xfail(strict=True)` / `it.fails` kèm mã lỗi.
- **Fixture che lỗi** (NIGHT_LOG Mốc 3): golden file ban đầu dùng SKU duy nhất nên ca nhiều size/màu bị chặn ở `invalid_variant` và test xanh dù TD-18 có thật; agent đổi fixture cho đúng kịch bản D-14 và ghi 4 expected fail thay vì "sửa" kỳ vọng.
- **Sơ suất thao tác** (NIGHT_LOG Mốc 4, 5, 7): `CFG.md` lọt vào commit M11.3 (`fb04675`) do `git add docs`; script thay bảng coverage từng xoá nhầm phụ lục E–F, phát hiện qua `git diff --stat` trước khi commit; một lượt golden lỡ dùng `commerce_test_db` (sai tên biến) khiến global-setup truncate DB test local.
- **D-25 — kết quả test cũng là dữ liệu nhạy cảm.** Summary k6 do agent commit ở `526499b` chứa 2 JWT local và đã được push lên repo public; Gitleaks trong CI chặn PR. Token đã được che ở HEAD và ở `2904aa5` thêm vào `.gitleaksignore` đúng 2 dấu vân tay của commit `526499b`, nhưng **vẫn còn trong lịch sử Git**. Xử lý 2026-12-21: **không viết lại lịch sử**; 2 token đã hết hạn (exp 2026-12-21 00:37); khoá ký staging tách riêng khỏi khoá local (Terraform `random_password` → SSM → ECS, theo cấu hình hạ tầng trong repo; chưa kiểm drift trên AWS); `handleSummary` của k6 nay bỏ `setup_data`, thêm kiểm tra chặn token – D-25 đã sửa. Bài học: **lộ secret → xoay khoá, không xoá lịch sử**. Trace E2E chứa token nên được giữ ngoài repo, chỉ ghi SHA-256.

**Hình 7.1 — Vòng làm việc leader và agent**
```mermaid
flowchart TD
    L["Leader goi next cho moc hien tai"] --> T["Agent: viet test, chay thay FAIL"]
    T --> C["Agent: sua code, chay toan bo pytest"]
    C --> P["Agent: commit, tick PROGRESS"]
    P --> Q{"Gap quyet dinh nghiep vu hoac diem dung cung?"}
    Q -- "co" --> S["Agent dung, hoi kem phuong an"]
    S --> D["Leader quyet dinh, ghi Nhat ky"]
    D --> T
    Q -- "khong" --> N{"Con task trong moc?"}
    N -- "con" --> T
    N -- "het" --> PR["Agent push, tao PR vao dev"]
    PR --> CI["CI 6 job"]
    CI --> M["Leader review, merge khi xanh"]
```

**Nguồn:** [.claude/commands/next.md](../../.claude/commands/next.md), [.claude/commands/wrap.md](../../.claude/commands/wrap.md); [AGENTS.md](../../AGENTS.md) (giải thích tiếng Việt, lập kế hoạch trước, một task nhỏ mỗi lần); PROGRESS.md đầu file và Nhật ký các lần dừng; NIGHT_LOG.md; DEFECTS D-05, D-20, D-25; TECH_DEBT TD-14.

**Câu hỏi vấn đáp dự kiến**
- *Làm sao biết agent không "bịa" số liệu?* — Mỗi số phải có lệnh tái lập hoặc CI run id (SO_LIEU_DOI_CHIEU.md); test tài liệu so bảng số với DEFECTS/pytest; số Commerce lấy từ CI, không lấy số local. D-20 là ví dụ số sai đã bị phát hiện chính nhờ yêu cầu tái lập.
- *Phần nào bạn tự làm, phần nào agent làm?* — `[CẦN EM DUYỆT]` Agent viết phần lớn code, test và tài liệu (trailer `Co-Authored-By`); tác giả đặt mốc và tiêu chí "Xong khi", trả lời các câu hỏi nghiệp vụ (bảng Chương 6), review và merge PR. Điều học được: [EM ĐIỀN].
- *Có quyết định nào agent đề xuất mà bạn bác bỏ hoặc đổi?* — `[CẦN EM DUYỆT]` Bộ test AI-first (`2d60c64`) bị thay bằng guard-first (ADR-03); với D-13, leader không chấp nhận ngay luật mã mới khi agent báo 48 test đổi kết quả, chỉ chốt phương án 1 sau khi xem bảng đánh đổi.

---

## Chương 8. Kết quả (tóm tắt, chi tiết ở KIEM_THU.md)

**Bảng 8.1 — Số chốt** (2026-12-20; nguồn theo [SO_LIEU_DOI_CHIEU.md](SO_LIEU_DOI_CHIEU.md) và CI run `50645296882`)

| Chỉ số | Giá trị | Nguồn |
|---|---|---|
| AI Worker – số test | 1140 passed, 0 fail, 0 skip, 0 xfail (unit 927, integration 188, package 12, doc 13) | CI run `50645296882` (HEAD `25fdda3`), job AI Worker — Pytest: 1140 passed; phân loại theo mức từ lượt local W4, TEST_PLAN phụ lục A, G.1 |
| AI Worker – coverage (bỏ `tests/`) | lệnh 1209/1267 (95.4%), nhánh 387/424 (91.3%) | W4, đo local bằng `pytest --cov=services/ai-worker --cov-branch`; CI không đo coverage worker |
| 2 module lõi | `intent_policy.py` nhánh 46/46 (100%); `parse_intent.py` 52/54 (96.3%) | W4; TEST_PLAN G.2 |
| Mutation (2 module lõi) | 764 mutant, 717 bị giết, 47 sống; điểm thường 94.1%, điểm chặt 93.8% | commit `d6c8163`; TEST_PLAN phụ lục F, G.3 (2 module không đổi từ commit này) |
| Commerce – số test | 1724 passed / 103 file, 0 fail | CI run `50645296882`, job Commerce — Vitest (cùng số ở run `50643039793`) |
| Commerce – coverage | lệnh 94.14%, nhánh 90.29%, hàm 96.58%, dòng 94.14% (cổng 90%) | CI run `50645296882`, dòng `All files` |
| Commerce – local (tham khảo) | lệnh 95.11%, nhánh 90.13%, hàm 96.14% | lượt C10; V8 trên Windows đếm đôi `e:\`/`E:\` (báo cáo gốc 47.55%, sai), đã gộp bằng `scripts/testdocs/merge_coverage_case.cjs` |
| Golden liên service | 21 pass, 0 expected fail (lúc M11.3: 13 pass + 4 expected fail TD-18) | SO_LIEU_DOI_CHIEU (C10/CI); PROGRESS M11.3, M11.7, M11.8 |
| Web Playwright (API stub) | CI `50645296882`: 361 passed, 13 skipped, 0 flaky; CI `50644459573`: 360 passed, **1 failed** (`customer-livestream.spec.ts:647`, D-26), 13 skipped; mới nhất `50649876980`: 360 passed, 1 flaky (cùng test), 13 skipped | CI các run nêu; local P1: 359 passed + 2 flaky + 13 skipped; KIEM_THU 5.1 |
| E2E không stub | 2/2 passed × 3 lượt liên tiếp (retries 0) | E1–E3, `docs/30-test-execution/e2e/README.md` |
| k6 (Commerce local) | 57 455 request, 0 lỗi, 7/7 ngưỡng đạt; p95 245.52 / 178.03 / 340.63 ms | K1, `docs/30-test-execution/perf/README.md`; ngưỡng commit `c7a0719` trước lần chạy |
| Worker offline | p50 0.362 ms, p95 1.047 ms, p99 2.573 ms, 2157 comment/s | B1, `docs/30-test-execution/perf/worker-bench-offline.json` |
| Lỗi D-xx | 27 (Cao 11, TB 7, Thấp 9): 22 đã sửa, 4 mở (D-09, D-23, D-26, D-27), 1 chuyển TD-19; 10/11 lỗi Cao đã sửa (D-27 mở) | DEFECTS.md; TEST_PLAN G.4 |
| TD phía Commerce | TD-16, TD-17, TD-18 đã sửa (`4db5de7`, `2ebc2a9`); TD-20 không sửa (Cao / priority Thấp) | TECH_DEBT.md |

**Những gì chạy được thật:** Lambda ZIP chỉ stdlib (10 module, 25 100 byte nén), import được trong môi trường cô lập kể cả khi bật AI (`test_isolated_zip_with_ai_enabled_routes_to_gemini_rest`); AI bật qua `gemini_rest`; fallback an toàn không bao giờ ra `purchase_candidate`; output thật của worker được hai consumer Commerce xử lý đúng nghiệp vụ trên DB thật (golden 21 pass).

**Trạng thái staging (2027-01-01):**

| Hạng mục | Trạng thái |
|---|---|
| Commerce, Realtime trên ECS | Đang chạy; Deploy run `53154765487` xanh, `/health` trả 200 |
| Queue, DLQ, Lambda, trigger | Đã vào Terraform (PR #116): 6 tài nguyên được import, không tạo lại |
| Gemini trên staging | Chưa bật; bật sau khi Lambda có code mới |
| Test worker | 1162 passed (local, 2027-01-01) |
| Bộ 38 comment có nhãn, chỉ regex | Đúng 18/38, tạo nhầm 3 đơn, sót 12 đơn (2026-12-24, nhãn chờ leader soát) |
| Bộ 38 comment, regex + Gemini | Chưa đo |

**Những gì chưa:** system test trên staging với Gemini thật (M13.5) và đo hiệu năng có độ trễ AWS (M15). Đã thay bằng k6 trên Commerce local (Commerce giả lập SQS, số đo không gồm độ trễ AWS) và đo worker offline.

**Nguồn:** TEST_PLAN phụ lục G; KIEM_THU.md bảng "Số liệu chốt" và mục 5; [2026-12-19-night-runs.md](../30-test-execution/2026-12-19-night-runs.md) (mã lượt W4, C10, P1, E1–E4, K1, B1); `gh run view 50645296882`.

**Câu hỏi vấn đáp dự kiến**
- *Con số nào bạn tin nhất, con số nào ít tin nhất?* — `[CẦN EM DUYỆT]` Tin nhất: số test và coverage Commerce (CI Linux, có run id, tái lập được — hai run `50643039793` và `50645296882` cho cùng số) và mutation điểm chặt 93.8% (đã đo lại sau D-20, tái lập ra cùng số ngày 2026-12-19). Ít tin nhất: k6 (máy local, Commerce giả lập SQS, không có độ trễ AWS) và coverage worker (đo local, CI không đo). Nhánh Commerce 90.29% chỉ dư 0.29 điểm so với cổng nên dễ đỏ khi thêm code.

---

## Chương 9. Hướng phát triển

Các mốc dưới đây đã được leader chuyển sang **Hướng mở rộng** ngày 2026-12-19 (PROGRESS "Task tiếp theo"), không làm trước hạn nộp.

- **TD-20 — đã có công tắc tắt trên staging** (2026-12-31, issue #110). `AI_ORDER_RECOVERY_ENABLED=false` tắt cả reconciler và self-heal; mặc định trong code vẫn là `true`. Bối cảnh lúc quyết định 2026-12-20: Reconciler "Zero-Drop" của Commerce (`AiResultsConsumerJob`, mỗi 3.5 s) có thể tạo đơn từ comment thô mà worker đã cố ý hỏi lại, khi kết quả AI đến sau 3 s hoặc phiên không có chat room. Severity **Cao** (cùng hậu quả với TD-18), priority **Thấp**: đây là đánh đổi có chủ đích của Zero-Drop — thà tạo nhầm đơn (người bán còn huỷ được) còn hơn mất đơn của khách đã chốt. Hướng làm: ghi khoá `ai-comment-<id>` ngay khi nhận kết quả AI (trước mọi nhánh); reconciler chỉ tạo đơn cho comment chưa có kết quả AI sau ngưỡng dài hơn độ trễ worker, hoặc đẩy lại comment vào queue thay vì tự tạo đơn; thêm golden "reconciler chạy trước kết quả AI" (`several-sizes`) trên `livestream_comments` thật.
- **M6 — System test end-to-end trên staging** [cần duyệt]: TD-17, TD-18 đã sửa ở M11.8/M11.7; TD-20 đã chốt không sửa nên phải đưa vào kịch bản như rủi ro đã biết. Không tự chạy `aws` hay deploy.
- **M8 — Hiệu năng trên staging**: k6 đẩy comment vào staging, đo p50/p95 độ trễ đầu-cuối và tỷ lệ `ai_unavailable` (bản local đã có ở M11.2).
- **M9 — Chi phí và tải AWS**: reserved concurrency / rate limit chung cho Gemini (TD-12), DLQ + alarm (TD-13); thay đổi `infra/**` chỉ sau khi duyệt.
- **M10 — ADR-04**: `comment.created` v2 có `catalog_codes`; worker nhận cả v1 và v2; đóng TD-10, TD-11; mã bịa đúng dạng ra `needs_clarification` ở v2.
- **D-27** (Cao, mở): Commerce lùi về khoá ký JWT mặc định công khai khi thiếu `SECRET_KEY`, chặn chỉ chạy khi `NODE_ENV=production` – đảo thành fail-closed (cần chủ Commerce; đề xuất ở DEFECTS.md).
- **Ngoài mốc**: sửa D-09 (`sqs_worker` log nhầm lỗi AI thành "Invalid comment event"); D-23 (test integration Commerce phụ thuộc trạng thái DB, cần chủ Commerce); chọn một consumer kết quả ở Commerce (TD-07); đưa `ai_unavailable` vào envelope; đo coverage worker trong CI; tăng biên an toàn nhánh Commerce trên 90%; đưa E2E không stub vào CI.

### 9.1 Nếu tải tăng 10 lần

Các trần dưới đây đọc từ cấu hình; chưa đo trên staging.

| Thứ tự nghẽn | Trần hiện tại | Khi vượt trần | Cách nâng |
|---|---|---|---|
| 1. Gemini | 2 Lambda song song, mỗi instance cách 8 giây/lượt, tức khoảng 15 lượt/phút | Message quay lại SQS hai lần, sau đó khách được hỏi lại; không ra đơn sai | Gói trả phí, rồi giảm `GEMINI_MIN_INTERVAL_SECONDS` và tăng `maximum_concurrency` |
| 2. API Gateway | 50 req/s, burst 100 | Trả 429 cho trình duyệt | Nâng throttling của stage |
| 3. Pool PostgreSQL | 10 kết nối mỗi task Commerce | Request xếp hàng, p95 tăng | Cho chỉnh kích thước pool, thêm task, rồi mới tới RDS lớn hơn |
| 4. Outbox | 100 sự kiện mỗi 2 giây | Sự kiện trễ, không mất | Tăng kích thước lượt gửi |

Comment mà regex hiểu được không gọi Gemini nên không bị trần số 1. SQS giữ phần dồn lại: comment bị trễ chứ không mất, và queue giữ message 4 ngày.

Số đo tham khảo ở local (PR #104, chưa merge; k6 chạy cùng máy với server): từ 200 lên 500 người dùng ảo, số request chỉ tăng từ 81,9 lên 105,6 mỗi giây, p95 tăng từ 2,2 lên 5,9 giây, không có request lỗi. Chỗ nghẽn là pool 10 kết nối.

Commerce hiện chạy 1 task. Trước khi tăng số task phải kiểm các job nền khi nhiều task chạy cùng lúc.

**Hình 9.1 — Lộ trình**
```mermaid
flowchart LR
    NOW["Hien tai: M0 den M5, M7, M11 xong"] --> C1{"Duyet staging?"}
    C1 -- "co" --> M6["M6 System test staging, tinh ca TD-20"]
    M6 --> M8["M8 Hieu nang staging"]
    M8 --> M9["M9 Chi phi, DLQ, rate limit"]
    NOW --> C2{"Chu Commerce duyet ADR-04?"}
    C2 -- "co" --> M10["M10 contract v2 catalog_codes"]
    C2 -- "khong" --> KEEP["Giu luat dinh dang D-13"]
    NOW --> TD20["TD-20 sua reconciler khi doi priority"]
```

**Nguồn:** PROGRESS.md M6, M8, M9, M10 và "Task tiếp theo"; TECH_DEBT TD-07, TD-10..TD-13, TD-20; DEFECTS D-09, D-23, D-26, D-27; KIEM_THU mục 6.3.

**Câu hỏi vấn đáp dự kiến**
- *Thứ tự ưu tiên các mốc còn lại?* — `[CẦN EM DUYỆT]` Gợi ý từ dữ kiện: M6 trước vì mọi số hiện có đều không gồm AWS thật; trong M6 phải đo tần suất TD-20 xảy ra để quyết lại priority; M9 (DLQ, TD-13) đi cùng vì nhiều lập luận ở ADR-01 và Chương 3 dựa vào DLQ chưa được kiểm chứng; M10 phụ thuộc chủ Commerce.
- *Lượng comment tăng 10 lần thì nghẽn đầu tiên ở đâu?* — Nhánh AI: tối đa khoảng 15 lượt gọi Gemini mỗi phút. Xem mục 9.1.
- *M10 có rủi ro tương thích ngược thế nào?* — Trong thời gian chuyển đổi, worker phải nhận cả v1 và v2; message v1 còn trong hàng đợi hoặc giao lại sau khi deploy vẫn phải xử lý bằng luật định dạng. Commerce và worker deploy không đồng thời nên contract v2 cần là phần mở rộng tuỳ chọn.

---

## Chương 10. Kết luận

**Bài toán đã giải tới đâu.** AI Worker phân loại comment chốt đơn tiếng Việt thành ba quyết định có `reason_codes`, chạy được trên Lambda chỉ với thư viện chuẩn, bật được AI qua `gemini_rest` và không bao giờ cho phép tạo đơn khi AI vắng mặt. Ranh giới trách nhiệm rõ: worker chỉ đưa ra *ứng viên*; Commerce chịu trách nhiệm SKU, giá, tồn kho và dedupe. Chất lượng được đo bằng 1140 test worker (CI `50645296882`), coverage worker 95.4% lệnh / 91.3% nhánh (local W4), mutation điểm chặt 93.8% (`d6c8163`), và 27 lỗi được ghi có nguyên nhân gốc, trong đó 10/11 lỗi Cao đã sửa kèm test hồi quy (D-27, tìm 2026-12-21, còn mở). Phía Commerce, 1724 test với nhánh 90.29% (CI `50645296882`) xác nhận các sửa đổi liên service M11.7/M11.8.

**Ba quyết định quan trọng nhất:**
1. **ADR-01** — AI lỗi thì hạ mức chứ không đoán, nên AI vắng mặt không bao giờ tạo đơn sai.
2. **ADR-03** — Guard-first: luật rẻ, dễ đoán và kiểm thử được đứng trước AI.
3. **Nguyên tắc không sửa service khác từ nhánh của mình** — ghi TD với bằng chứng; chỉ sửa khi leader cho phép và luôn kèm test (M11.7/M11.8). TD-20 cho thấy nguyên tắc này đúng: thứ trông như lỗi có thể là đánh đổi nghiệp vụ có chủ đích.

`[CẦN EM DUYỆT]` **Bài học quy trình:**
- Mốc nhỏ + tiêu chí "Xong khi" kiểm chứng được + leader duyệt + CI 6 job giúp mỗi quyết định có ngày, có commit và có test giữ nó (Chương 5, 6).
- Làm việc với AI agent cần cơ chế kiểm chứng độc lập với lời agent: số đo phải tái lập được (D-20), tài liệu phải có test (CI đỏ ở `50643039793` khi bảng lỗi lệch), lỗi đã biết ghi bằng `xfail(strict=True)` / `it.fails` thay vì `skip` (TD-14).
- Lỗi nghiêm trọng nhất nằm ở chỗ ghép hai service: mỗi bên tự đúng nhưng ghép lại sai (D-16/D-17 với TD-17, D-14 với TD-18); test liên service bằng output thật (golden file) là kỹ thuật hiệu quả nhất để bắt loại lỗi này.
- Kết quả test và artefact cũng có thể chứa bí mật (D-25): cần quét secret trước khi commit, không chỉ dựa vào CI chặn sau khi đã push.
