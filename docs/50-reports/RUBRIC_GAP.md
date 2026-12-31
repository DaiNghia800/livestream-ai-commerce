# Đối chiếu yêu cầu đề môn Kiểm thử với bằng chứng hiện có

> Ảnh chụp ngày 2026-12-19, số liệu hiện hành xem [SO_LIEU_DOI_CHIEU.md](SO_LIEU_DOI_CHIEU.md).

Ngày lập: 2026-12-19. Hạn nộp 24/12, đóng băng code tối 22/12.

> **Cập nhật 2026-12-20 (sau đêm M11.1–M11.8):** các khoảng trống của bảng dưới đã được xử lý – workbook 80 ca + RTM + TestPlan (M11.1), k6 7/7 ngưỡng và đo worker (M11.2), golden liên service (M11.3), CFG + V(G) (M11.4), coverage worker nhánh 91.3% (M11.5), E2E không stub (M11.6), TD-18/D-22/TD-16 (M11.7), TD-17 (M11.8). Số chốt và nguồn: [KIEM_THU.md](KIEM_THU.md), bảng đối chiếu [SO_LIEU_DOI_CHIEU.md](SO_LIEU_DOI_CHIEU.md) (Commerce CI run `50643039793`: 1724 test, nhánh 90.29%). Bảng dưới giữ nguyên làm ảnh chụp ngày 2026-12-19.
Chỉ đọc repo và log CI, không sửa code, không sửa PROGRESS.md.

Nguồn số liệu:
- AI Worker: [TEST_PLAN.md](../10-test-plan/TEST_PLAN.md) phụ lục A–G, [PROGRESS.md](../90-project/PROGRESS.md) Nhật ký (1108 test, đo 2026-12-19).
- Commerce + Web: log CI run `50501290585` (push vào `dev`, merge PR #102, 2026-12-19, xanh).
- Nợ kỹ thuật: [docs/40-defects/TECH_DEBT.md](../40-defects/TECH_DEBT.md).

Giả định phạm vi: đề chấm **cả hệ thống**. AI Worker không có HTTP API và không có UI, nên các loại API, UI/E2E và hiệu năng HTTP phải lấy bằng chứng từ Commerce và Web. Nếu đề chỉ chấm AI Worker thì xem câu hỏi Q1 ở cuối.

---

## 1. Bảng đối chiếu

| # | Yêu cầu đề | Bằng chứng hiện có | Mức | Việc cần làm | Giờ |
|---|---|---|---|---|---|
| 1 | Test Plan (Sheets) | `TEST_PLAN.md` đủ 14 mục IEEE 829 rút gọn, nhưng chỉ phạm vi AI Worker, viết bằng Markdown | Yếu | Thêm phạm vi Commerce/Web cho 5 loại test, tiêu chí vào/ra, lịch, rủi ro; xuất sang Google Sheets (tab Plan) | 2 |
| 2 | RTM (Sheets) | Phụ lục D: 27 yêu cầu REQ-01..27 của worker, đều có test (2 yêu cầu phía Commerce chưa có test tự động) | Yếu | Thêm yêu cầu phía Commerce (TD-17, TD-18, API comment, UI xác nhận đơn, hiệu năng), thêm cột loại test (Unit/Integration/API/UI/Perf); xuất Sheets | 2 |
| 3 | Hộp đen: phân vùng tương đương | Phụ lục B, 32 lớp, `tests/test_equivalence_classes.py` | Đủ | Chỉ chép sang file Test Case | 0 |
| 4 | Hộp đen: giá trị biên | Phụ lục C, `tests/test_boundaries.py` (số lượng theo schema Commerce, độ dài comment, độ dài mã, ngưỡng confidence) | Đủ | Như trên | 0 |
| 5 | Hộp đen: bảng quyết định | `apply_decision`: 13 cột, mỗi cột 1 ca, `tests/test_decision_table.py` | Đủ | Như trên | 0 |
| 6 | Hộp trắng: CFG + V(G) | Chưa có CFG vẽ tay. Có branch coverage và mutation testing (94.1% / chặt 93.8%) | Thiếu | Vẽ CFG cho 3 hàm (mục 5), tính V(G) bằng 2 cách, liệt kê đường cơ sở và gắn với test đang có | 2.5 |
| 7 | Unit test | Worker 898 test unit (pytest). Commerce 52 file unit (vitest, mock pg) | Đủ | Thêm test unit cho phần sửa TD-17/18 (tính trong mục 4) | 0 |
| 8 | Integration test | Worker 185 test integration trong process. Commerce 34 file integration với Postgres thật, gồm `consume-ai-results.integration.test.ts` (3 test) | Đủ, nhưng chưa nối 2 service | Test liên service bằng golden file: worker sinh output thật cho các ca (hỏi lại, số lượng sai, nhiều size...) → test integration Commerce đọc vào `AiResultProcessor` với DB thật | 2.5 |
| 9 | API test | Commerce 13 file `tests/api/**` (supertest), 47 file dùng supertest. Worker: contract test 43 test cho envelope SQS | Đủ | Tuỳ chọn: bộ Postman/Newman ~10 request cho luồng comment → đơn, để có ảnh chụp trong báo cáo | 0 (1.5 nếu làm) |
| 10 | UI/E2E test | Web Playwright: 360 lượt pass trên CI (desktop + mobile), nhưng mọi spec đều stub API (`stubApi()`), nên đây là UI test, chưa phải E2E. `npm run smoke` chạy vòng đời đơn qua HTTP thật (API-level E2E, chạy tay) | Yếu | 1 spec Playwright **không stub**, chạy tay với Commerce + Postgres local, lưu trace/video làm bằng chứng. Luồng comment → AI cần SQS thật, nên bơm kết quả AI trực tiếp vào DB/consumer thay vì chạy Lambda | 3 |
| 11 | Hiệu năng (JMeter/k6) | Không có gì. M8 chưa làm | Thiếu | k6 cho Commerce local + script đo thời gian xử lý của worker (mục 3) | 3.5 |
| 12 | Coverage > 90% | Worker (sau M11.5, 2026-12-20): lệnh 1209/1267 (95.4%), **nhánh 387/424 (91.3%)** (trước: 1082/1165, 355/402 = 88.3%); 2 module lõi `intent_policy` 100%, `parse_intent` 96.3%. Commerce (CI): lệnh 94%, **nhánh 90.09%**, hàm 96.56%, dòng 94%; CI chặn dưới 90% | Yếu | Worker: **đã vượt 90%** bằng test nhánh lỗi `gemini_rest` (20/20) và `sqs_worker` (9/10), không loại file nào. Commerce: nhánh chỉ dư 0.09%, mọi thay đổi TD-17/18 phải kèm test đủ nhánh, nếu không CI đỏ | 2 |
| 13 | File Test Case (Excel/Sheets) | Không có. Test chỉ nằm trong code (1108 worker + 1636 Commerce + Playwright) | Thiếu | Chọn khoảng 80–120 ca đại diện (EP/BVA/DT/CFG/Unit/Integration/API/UI/Perf), cột: ID, REQ, loại, kỹ thuật, tiền điều kiện, bước, dữ liệu vào, kết quả mong đợi, kết quả thực tế, trạng thái, test tự động tương ứng | 3 |
| 14 | (Ngoài đề, có ích) Quản lý lỗi | `DEFECTS.md` 21 lỗi (Cao 8, TB 6, Thấp 7), 4 case study trong `KIEM_THU.md` | Đủ | Thêm cột vào Sheets nếu đề chấm phần lỗi | 0 |

Tổng việc cho bảng trên: khoảng 20.5 giờ (chưa tính TD-17/18 ở mục 4, chạy lại số liệu và PR).

Rủi ro chung: Playwright từng đỏ 1 test ở run `50347234535` (2026-12-18, `toBeVisible`), run sau xanh. Theo CLAUDE.md đó là tranh chấp tài nguyên, nhưng cần chạy lại trước khi chốt số.

---

## 2. Trả lời 3 câu hỏi kiến trúc

**Commerce viết bằng ngôn ngữ gì?**
TypeScript trên Node 22, Express 4, ESM `NodeNext`; test bằng Vitest + supertest. Trong `services/commerce/app/` còn một backend FastAPI (Python) cũ, không chạy ở đâu, CLAUDE.md cấm sửa khi chưa duyệt.

**Có UI web không?**
Có: `apps/web`, Next.js 16 App Router + React 19. Khách ở `/`, người bán ở `/shop/...`, đăng nhập ở `/login`, `/register`. UI chỉ gọi Commerce (`NEXT_PUBLIC_COMMERCE_API_URL`). AI Worker không có UI.

**AI Worker được kích hoạt qua đâu?**
Qua **SQS**, không qua API Gateway:
1. Khách gửi `POST /api/livestreams/:id/comments` (cần đăng nhập) → Commerce `shared/queue/sqs.service.ts` gửi `comment.created` v1 vào queue. Thiếu client hoặc URL queue thì Commerce chỉ log, không gửi (TD-16: log cả nội dung comment).
2. Queue là event source của Lambda; `lambda_handler.handler` nhận batch `Records[]`, trả `batchItemFailures`. Event source mapping và bản thân Lambda **không có trong Terraform** (tạo tay), nên repo không chứng minh được cấu hình thật.
3. Worker publish `ai-worker.intent-result` v1 vào `COMMERCE_RESULT_QUEUE_URL`. Commerce đọc bằng `ConsumeAiResultsJob` (`AI_WORKER_RESULT_QUEUE_URL`) hoặc `AiResultsConsumerJob` (`SQS_AI_RESULTS_QUEUE_URL`). Trên staging chỉ `AiResultsConsumerJob` chạy (TD-18).
4. Chạy local không cần Lambda: `sqs_worker.py` tự poll queue (Max 1, Wait 20 s, Visibility 120 s).

---

## 3. Năm loại test: hiện có, phụ thuộc Commerce, công cụ đề xuất

| Loại | Đã có | Phụ thuộc Commerce | Công cụ đề xuất | Lý do |
|---|---|---|---|---|
| Unit | Worker 898 (pytest, chặn socket/sleep, xoá `GEMINI_API_KEY`). Commerce 52 file (vitest, mock pg); `ai-results-consumer.job.test.ts` 43 test, `consume-ai-results.test.ts` 16 test | Worker: không. Sửa TD-17/18 nằm trong 2 file test Commerce trên | Giữ pytest + vitest | Đã có, chạy trong CI; không đổi công cụ khi còn 3 ngày |
| Integration | Worker 185 (cả pipeline trong process). Commerce 34 file với Postgres thật | Test liên service cần `commerce_test_db` đã migrate và `AiResultProcessor` / `AiResultsConsumerJob` | vitest integration + golden file JSON do worker sinh ra | Nối 2 service mà không cần AWS; chính các file này làm test hồi quy cho TD-17/18 và D-16/D-17 |
| API | Commerce 13 file `tests/api/**` (supertest) | Toàn bộ là Commerce | supertest (bằng chứng chính); Postman/Newman tuỳ chọn | supertest chạy trong CI và tính coverage; Postman chỉ để có ảnh minh hoạ |
| UI/E2E | Playwright 360 lượt pass, đều stub API | E2E thật cần Commerce + Postgres + seed chạy local; luồng comment → AI cần SQS (AWS) | Playwright (đã có), thêm 1 spec không stub, chạy tay | Không thêm công cụ mới; tách khỏi CI để tránh flaky và tránh cần Postgres trong job web |
| Hiệu năng | Không có | Commerce chạy local + Postgres; worker không phụ thuộc | **k6** cho HTTP Commerce; script Python `time.perf_counter` cho worker | k6: script JS cùng hệ với Commerce, chạy CLI, có `thresholds` cho kết quả đạt/không đạt, xuất JSON. JMeter: GUI nặng, file `.jmx` XML khó review. Worker là hàm thuần không có HTTP, công cụ tải HTTP không áp dụng được |

Đề xuất kịch bản k6 (chạy local, không chạy staging để khỏi cần AWS và duyệt M6):
- `GET /api/livestreams/:id/products` (đường đọc): smoke 1 VU, load 20–50 VU trong 2–3 phút.
- `POST /api/livestreams/:id/comments` (đường ghi, cần token): load 20 VU. Ở local Commerce giả lập SQS và log nội dung comment (TD-16), nên log sẽ nhiều.
- Ngưỡng đề xuất (giả định, chốt sau lần chạy nền): `http_req_failed < 1%`, `p(95) < 500 ms`.
- Worker: chạy `process_comment_event(use_ai=False)` trên khoảng 10 000 comment lấy từ fixture, báo p50/p95/p99 và số comment/giây. Gemini không đo (cần key, tốn quota, không ổn định).

---

## 4. TD-17 và TD-18

### TD-18. Commerce tự biến "hỏi lại" thành đơn (Cao, đang chạy trên staging)

- **Nguyên nhân:** `services/commerce/src/modules/order/jobs/ai-results-consumer.job.ts` dòng 289–326. Khi `decision === "needs_clarification"`, comment có từ chốt, không có từ phủ định và có mã dạng `mã 1` / `A12` / `SP01`, job gọi `handlePurchaseCandidate` mà không đọc `reason_codes`. Các ca worker cố ý hỏi lại (nhiều size/màu D-14, số lượng sai D-17, câu điều kiện, nhiều mã) vẫn ra đơn. Dòng 312 còn log nguyên nội dung comment.
- **File cần sửa:** `ai-results-consumer.job.ts`; test `services/commerce/tests/unit/orders/ai-results-consumer.job.test.ts`. Hiện không thấy test nào kiểm nhánh self-heal.
- **Cách sửa đề xuất:** chỉ self-heal khi `reason_codes` rỗng hoặc chỉ gồm `uncertain_intent` / `missing_action_keyword` (đúng đề xuất trong TECH_DEBT). Không chọn xoá hẳn nhánh: Lambda chạy `use_ai=False` nên mọi kết quả regex không đạt `confidence=high` đều có `uncertain_intent`, xoá hẳn sẽ làm mất đơn hợp lệ. Bỏ nội dung comment khỏi dòng log 312.
- **Ước lượng:** 2 giờ (sửa 20 phút; 4–6 test: mỗi reason chặn self-heal 1 ca, ca `uncertain_intent` vẫn self-heal, ca không có từ chốt; chạy `test:coverage`).
- **Rủi ro:** nhánh coverage Commerce đang 90.09%; thêm điều kiện mà thiếu test thì CI đỏ. Đổi hành vi trên staging: một số comment trước đây ra đơn giờ ra câu hỏi lại. Đây là sửa đúng, nhưng phải ghi trong báo cáo là thay đổi nghiệp vụ.

### TD-17. Kết quả AI sai schema bị giao lại mãi

- **Nguyên nhân:** `services/commerce/src/modules/order/jobs/consume-ai-results.job.ts`: `process` gọi `aiResultSchema.parse(JSON.parse(body))` (dòng 145); lỗi schema hay JSON đều ném ra, `runOnce` (dòng 303–306) chỉ `console.error` và không xoá message, giống hệt lỗi DB. Lỗi schema không bao giờ tự hết nên message quay vòng tới `maxReceiveCount` (DLQ chưa kiểm chứng, TD-13) và không có dòng `purchase_requests` nào, khách thấy "đang xử lý" mãi.
- **Phát hiện thêm khi đọc lại (chưa có trong TECH_DEBT):** `AiResultsConsumerJob`, consumer thật trên staging, có cùng kiểu lỗi: `JSON.parse` hỏng hoặc `processSingleMessage` ném lỗi (dòng 185–206) đều không xoá message. Nên sửa cả hai, nếu không thì sửa TD-17 không có tác dụng trên staging.
- **File cần sửa:** `consume-ai-results.job.ts`, `ai-results-consumer.job.ts`; test `consume-ai-results.test.ts`, `ai-results-consumer.job.test.ts`, và test integration liên service ở mục 1 dòng 8.
- **Cách sửa đề xuất:** tách 2 loại lỗi. `SyntaxError` / `ZodError` → nếu đọc được `comment_id` thì ghi `REJECTED` với lý do mới `INVALID_AI_RESULT`, sau đó xoá message. Lỗi khác (DB, mạng) → giữ để SQS giao lại như hiện nay. `reject_reason` là `VARCHAR(50)` không có `CHECK` (`migrations/007_create_purchase_requests.sql:53`), nên thêm lý do mới **không cần migration**. Có thêm hằng số trong `REJECT_REASONS`, và UI khách cần một câu hiển thị cho lý do này (kiểm `apps/web`).
- **Ước lượng:** 3 giờ (2 consumer, khoảng 6–8 test unit, 1–2 ca integration, chạy coverage).
- **Rủi ro:** xếp nhầm lỗi hạ tầng thành lỗi schema sẽ làm mất message thật. Giảm rủi ro bằng cách chỉ bắt đúng `SyntaxError` và `ZodError`. Message hỏng mà không có `comment_id` thì chỉ xoá và log, khách vẫn không có trả lời; ghi lại làm giới hạn. Ngoài ra cần chủ Commerce duyệt vì đây là đổi luật xử lý (AGENTS.md); bạn có toàn quyền nên chỉ cần ghi quyết định vào Nhật ký.

Gỡ chặn: sửa xong TD-17 và TD-18 thì lý do chặn M6 không còn, nhưng M6 vẫn cần AWS (xem mục 6).

---

## 5. Ba hàm để vẽ CFG và tính V(G)

Cách tính: V(G) = số nút quyết định + 1 (mỗi `if`/`elif`/biểu thức `a if c else b` tính 1). Khi vẽ, kiểm lại bằng V(G) = E − N + 2. Đường cơ sở cần gắn với test đang có trong cột cuối.

| # | Hàm | Nút quyết định | V(G) | Vì sao chọn | Test đã phủ các đường |
|---|---|---|---|---|---|
| 1 | `quantity_parser._validate_number` (`quantity_parser.py:33`) | (1) `re.fullmatch` thất bại; (2) độ dài số > 100; (3) `value <= 0` | **4** | Ngắn, vẽ tay hết được, làm ví dụ mở đầu. 4 đường cơ sở khớp các giá trị biên: `"2.5"`, số 101 chữ số, `"0"` / `"-3"`, `"2"` | `test_boundaries.py::test_quantity_boundaries`, `test_quantity_validation.py` |
| 2 | `intent_policy.apply_decision` (`intent_policy.py:148`) | (1) `not has_intent`; (2) `quantity_issue`; (3) mã rỗng / không phải chuỗi; (4) thiếu số lượng; (5) `elif` số lượng sai kiểu hoặc ngoài 1..100; (6) `confidence != "high"`; (7) chọn `decision`; (8) `"invalid_quantity" in reasons` | **9** (tính theo điều kiện con trong `and`/`or`: 15) | Hàm quyết định đơn hàng, nối thẳng với bảng quyết định 13 cột ở mục 3.3: so 9 đường cơ sở với 13 cột cho thấy hộp đen và hộp trắng bổ sung cho nhau. Coverage nhánh của module là 100% | `test_decision_table.py`, `test_boundaries.py::test_invalid_quantity_is_not_shipped_in_intent` |
| 3 | `lambda_handler._failure_kind` (`lambda_handler.py:54`) | 4 `if` nối tiếp: thông tin / input / tạm thời / kỹ thuật | **5** | Chuỗi `if` thẳng, dễ vẽ; quyết định message nào được SQS giao lại, nối với TD-13/TD-17 khi trình bày rủi ro retry | `test_lambda_handler.py` (các ca `error_type` → `failure_kind`) |

Không chọn: `guard_comment` (khoảng 17 nút quyết định, V(G) ≈ 18) và `process_comment_event` (trên 15 nút, có vòng lặp và `try`), quá lớn để vẽ tay trong thời gian còn lại. Có thể nhắc trong báo cáo là đã phủ bằng coverage + mutation thay vì vẽ CFG. Số V(G) trên đếm tay từ code ở `d6c8163`; nên kiểm lại khi vẽ.

---

## 6. Các mục chưa xong trong PROGRESS.md

| Mục | Nội dung | Phân loại | Lý do |
|---|---|---|---|
| M6.1 | System test end-to-end trên staging | **Cắt** → Hướng mở rộng | Cần AWS, deploy Lambda (không có trong Terraform), duyệt riêng; không kịp và tốn chi phí. Đề yêu cầu E2E, nhưng phần này thay được bằng test liên service local (mục 1 dòng 8) và Playwright không stub (dòng 10) |
| M8.1 | Hiệu năng k6/Locust trên staging | **Bắt buộc theo đề**, đổi phạm vi | Đề bắt buộc có test hiệu năng. Đổi từ staging sang local (k6 cho Commerce + đo worker offline); bỏ chỉ số `ai_unavailable` vì cần Gemini thật |
| M9.1 | Reserved concurrency, rate limit chung (TD-12), DLQ + alarm (TD-13) | **Cắt** → Hướng mở rộng | Thay đổi `infra/**`, cần duyệt, không phải yêu cầu đề. Báo cáo nêu như rủi ro vận hành |
| M10.1, M10.2 | Contract `comment.created` v2 với `catalog_codes` (ADR-04), đóng TD-10, TD-11 | **Cắt** → Hướng mở rộng | Đổi contract dùng chung và code cả 2 service, không phải yêu cầu đề; rủi ro cao trước hạn đóng băng |
| TD-18 | Self-heal biến hỏi lại thành đơn | **Hỗ trợ** (nên làm) | Không phải yêu cầu đề, nhưng là lỗi Cao do kiểm thử phát hiện; sửa + test là case study "phát hiện → sửa → hồi quy" xuyên 2 service. 2 giờ |
| TD-17 | Message sai schema giao lại mãi | **Hỗ trợ** (nên làm) | Như trên, và gỡ được lý do chặn M6. 3 giờ |
| TD-16 | Commerce log nội dung comment khi giả lập SQS | **Hỗ trợ** (tuỳ thời gian) | Sửa 1 dòng + 1 test, khoảng 30 phút; làm cùng TD-18 (dòng log 312 cùng lỗi) |
| TD-19 | Example `comment-analyzed.v1.json` lệch output thật | **Cắt** → Hướng mở rộng | Không ảnh hưởng chấm điểm; sửa `contracts/` cần PR riêng |
| D-09 | `sqs_worker` ghi sai log cho lỗi AI | **Hỗ trợ** | Lỗi Thấp, nhưng sửa kèm test sẽ thêm nhánh cho `sqs_worker` (đang 4/10), giúp vượt 90% coverage nhánh. Khoảng 1 giờ, gộp vào việc coverage |
| TD-12, TD-13 | Rate limit theo process, retry khi key hỏng | **Cắt** → Hướng mở rộng | Thuộc M9 |
| TD-10, TD-11 | Lambda thiếu module AI, danh mục không tới AI | **Cắt** → Hướng mở rộng | Thuộc M10 |

---

## 7. Thứ tự công việc đề xuất 20/12 → 22/12

Giả định khoảng 9 giờ làm mỗi ngày. Mỗi khối kết thúc bằng lệnh kiểm chứng được. Làm phần đụng code trước (đóng băng tối 22/12), phần Sheets/Excel và báo cáo không đụng code để sau, tràn sang 23/12 được.

### Thứ Bảy 20/12: sửa Commerce, nối 2 service, coverage

| Giờ | Việc | Xong khi |
|---|---|---|
| 08:00–10:00 | TD-18 (+ bỏ log nội dung ở dòng 312) | `npx vitest run tests/unit/orders/ai-results-consumer.job.test.ts` pass |
| 10:00–13:00 | TD-17 cho cả 2 consumer | `npm run test:coverage` xanh, nhánh ≥ 90% |
| 14:00–16:30 | Test integration liên service (golden file từ worker → Commerce, DB thật) | Ca hỏi lại không tạo đơn, ca sai schema ra `REJECTED`, chạy trên `commerce_test_db` |
| 16:30–18:30 | Coverage nhánh worker ≥ 90% (test `sqs_worker`, `gemini_rest`; sửa D-09 nếu kịp) | `pytest --cov --cov-branch` ≥ 362/402 |
| 20:00–21:30 | PR vào `dev`, chờ CI | CI xanh |

### Chủ Nhật 21/12: hiệu năng, E2E, CFG

| Giờ | Việc | Xong khi |
|---|---|---|
| 08:00–10:30 | Script k6 (smoke + load) cho Commerce local; script đo worker offline | Script chạy được, có ngưỡng |
| 10:30–12:00 | Chạy k6 và script đo worker, lưu JSON/ảnh kết quả | Có p50/p95, tỷ lệ lỗi, số request/giây |
| 13:00–16:00 | 1 spec Playwright không stub, chạy tay với Commerce local, lưu trace/video | Spec pass 3 lần liên tiếp |
| 16:00–18:30 | Vẽ 3 CFG (Mermaid), V(G), đường cơ sở ↔ test | Mỗi đường cơ sở có tên test |
| 20:00–21:30 | PR vào `dev` (k6, script đo, spec E2E, tài liệu CFG) | CI xanh |

### Thứ Hai 22/12: tài liệu dạng bảng, chốt số, đóng băng

| Giờ | Việc | Xong khi |
|---|---|---|
| 08:00–10:00 | Test Plan (Sheets): thêm phạm vi Commerce/Web, 5 loại test | Đủ mục, không còn TODO |
| 10:00–12:00 | RTM (Sheets): thêm REQ phía Commerce, cột loại test | Mỗi REQ có ≥ 1 test hoặc ghi lý do |
| 13:00–16:00 | File Test Case (Excel/Sheets) khoảng 80–120 ca | Mỗi ca có REQ và test tự động tương ứng |
| 16:00–17:30 | Chạy lại toàn bộ: worker pytest + cov, Commerce `test:coverage`, web build + Playwright, k6 | Ghi số chốt kèm lệnh/commit |
| 17:30–19:30 | Cập nhật TEST_PLAN phụ lục G, `KIEM_THU.md`, PROGRESS; PR cuối | CI xanh, merge |
| 19:30–22:00 | Dự phòng (CI đỏ, Playwright flaky, review) | **Đóng băng code** |

23–24/12: viết báo cáo, slide, hoàn thiện Sheets nếu còn thiếu; không sửa code.

Nếu thiếu giờ, cắt theo thứ tự: Postman → D-09 → TD-16 → spec Playwright không stub (thay bằng `npm run smoke` + ghi giới hạn). Không cắt k6, CFG, file Test Case, Test Plan/RTM vì đề bắt buộc.

---

## Câu hỏi cần duyệt

- **Q1.** Đề chấm cả hệ thống hay chỉ AI Worker? Bảng trên giả định cả hệ thống. Nếu chỉ AI Worker thì API/UI/hiệu năng HTTP phải giải thích là "không áp dụng" hoặc vẫn lấy từ Commerce/Web.
- **Q2.** Coverage > 90% tính theo nhánh hay theo lệnh? Nếu theo lệnh thì worker (92.9%) đã đạt, khối 16:30–18:30 ngày 20/12 thành Hỗ trợ.
- **Q3.** TD-18: chọn "chỉ self-heal khi `reason_codes` rỗng hoặc chỉ có `uncertain_intent` / `missing_action_keyword`" (đề xuất) hay xoá hẳn self-heal?
- **Q4.** Spec Playwright không stub: chạy tay ngoài CI (đề xuất) hay đưa vào CI (cần Postgres trong job web)?
