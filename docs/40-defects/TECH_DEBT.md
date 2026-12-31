# Nợ kỹ thuật đã biết

Danh sách các điểm lệch giữa code, tài liệu và cấu hình được phát hiện khi rà soát repo (2026-12-10). Mỗi mục gồm mô tả, rủi ro và đề xuất xử lý. Xử lý xong mục nào thì xoá mục đó và bỏ cảnh báo tương ứng trong các file CLAUDE.md.

## TD-01. README ghi sai thông tin
- **Mô tả:** `README.md` có ba chỗ không khớp với thực tế:
  - Ví dụ `COMMERCE_DATABASE_URL` dùng cổng `5433`, trong khi `docker-compose.yml` mặc định là `5432`.
  - README ghi "Seed 5 sản phẩm mẫu vào `commerce_db`", nhưng `infra/postgres/init.sql` chỉ có `CREATE DATABASE`.
  - Link `docs/frontend-guide.md` không tồn tại.
- **Rủi ro:** người mới làm theo README sẽ không kết nối được DB, chờ dữ liệu mẫu không có, và gặp link chết.
- **Đề xuất:** sửa cổng thành `5432`, thay câu seed bằng hướng dẫn `npm run seed:demo` / `seed:product-catalog`, và bỏ hoặc thay link chết.

## TD-02. Phiên bản Node không thống nhất
- **Mô tả:** `.nvmrc` và CI dùng Node 22. `services/commerce/Dockerfile` và `services/realtime/Dockerfile` dùng `node:20-alpine`. Máy dev hiện tại chạy Node 20.12.
- **Rủi ro:** code chạy được trên CI (22) có thể lỗi trên image production (20) nếu dùng API chỉ có ở Node 22, và ngược lại.
- **Đề xuất:** chọn một phiên bản (khuyến nghị 22 theo `.nvmrc`), cập nhật cả hai Dockerfile và ghi rõ yêu cầu `nvm use` trong README.

## TD-03. Tên model Gemini không thống nhất
- **Mô tả:** model Gemini được khai ở bốn nơi với giá trị khác nhau:
  - `services/ai-worker/gemini_client.py` (SDK) hard-code một model.
  - `services/ai-worker/gemini_rest.py` dùng một model mặc định khác và cho đổi qua `GEMINI_MODEL`.
  - `scratch.py` hard-code một model riêng.
  - README của ai-worker mô tả cả hai model.
- **Rủi ro:** chạy local (SDK) và chạy trên Lambda (REST) dùng model khác nhau, nên chất lượng và chi phí khác nhau mà không ai để ý; đổi model ở một nơi không có tác dụng ở nơi khác.
- **Đề xuất:** gom thành một hằng số dùng chung (hoặc cùng đọc `GEMINI_MODEL` với một giá trị mặc định duy nhất) và cập nhật README theo.

## TD-04. CI không chạy test của realtime
- **Mô tả:** `services/realtime` có test vitest và ngưỡng độ phủ trong `vitest.config.ts`, nhưng `.github/workflows/ci.yml` không có job nào chạy chúng. Trong khi đó `deploy.yml` vẫn deploy realtime mỗi khi push lên `dev`.
- **Rủi ro:** code realtime hỏng vẫn được merge và deploy staging.
- **Đề xuất:** thêm job `realtime-test` (`npm ci`, `npm run typecheck`, `npm run test:coverage`) vào `ci.yml`. Cần được duyệt vì đây là thay đổi CI.

## TD-05. Backend FastAPI cũ trong `services/commerce/app/`
- **Mô tả:** `services/commerce/app/*.py` và `services/commerce/requirements.txt` (FastAPI, psycopg) vẫn được git track, nhưng không được chạy, build hay test ở đâu cả. Service thật là bản Express trong `src/`.
- **Rủi ro:** người đọc (hoặc AI) sửa nhầm code chết, hoặc tưởng có hai backend. `pyrightconfig.json` vẫn thêm `services/commerce` vào `extraPaths`.
- **Đề xuất:** xác nhận với nhóm rằng code này không còn cần, rồi xoá (hoặc chuyển vào `docs/archive/`) cùng `requirements.txt` và mục trong `pyrightconfig.json`.

## TD-06. `scratch.py` ở root
- **Mô tả:** đây là script thử nghiệm được git track. Nó nạp `.env` và gọi thẳng Gemini API bằng key thật, với một model hard-code.
- **Rủi ro:** chạy nhầm sẽ tốn quota; nằm ở root nên dễ bị coi là code chính thức. Ngoài ra `pytest.ini` có `testpaths = services tests` nên không gom file này, nhưng các công cụ khác có thể vẫn quét tới.
- **Đề xuất:** xoá file, hoặc chuyển thành smoke test opt-in trong `services/ai-worker/` có cờ `--allow-ai` như `smoke_gemini.py`.

## TD-07. Hai consumer kết quả AI song song trong Commerce
- **Mô tả:** `src/server.ts` khởi động hai job đọc kết quả AI từ hai biến queue khác nhau, mỗi job dùng một schema khác nhau:
  - `ConsumeAiResultsJob` đọc `AI_WORKER_RESULT_QUEUE_URL`, nhận `ai-worker.intent-result` hoặc `comment.analyzed` và tạo purchase request.
  - `AiResultsConsumerJob` đọc `SQS_AI_RESULTS_QUEUE_URL`, nhận `comment.analyzed`, tạo đơn nháp và gửi tin vào IVS chat.

  Nếu hai URL trùng nhau thì job thứ hai tự tắt.
- **Rủi ro:** không rõ đâu là đường chính. Hai luồng có thể tạo đơn theo hai quy tắc khác nhau, và cấu hình sai queue thì comment bị một bên "nuốt" mất.
- **Đề xuất:** chọn một consumer và một schema chính thức (ghi lại trong `contracts/`), sau đó gỡ consumer còn lại và biến môi trường tương ứng.

## TD-08. Outbox không có nơi nhận
- **Mô tả:** `PublishOutboxJob` của Commerce gửi sự kiện tới `REALTIME_EVENTS_URL`, nhưng `services/realtime` chỉ có route presence/likes, không có endpoint nhận sự kiện.
- **Rủi ro:** ai đó đặt `REALTIME_EVENTS_URL` trỏ về realtime thì các sự kiện sẽ lỗi, rồi sau số lần retry tối đa bị chuyển sang `FAILED`.
- **Đề xuất:** thiết kế endpoint nhận sự kiện trong realtime (cần contract), hoặc ghi rõ rằng biến này phải để trống cho tới khi có endpoint.

## TD-09. Trùng số thứ tự migration
- **Mô tả:** trong `services/commerce/migrations/` có nhiều file trùng tiền tố số (vd. ba file `004_*`). Runner sắp xếp theo tên file nên thứ tự chạy phụ thuộc vào phần chữ phía sau số.
- **Rủi ro:** file mới đặt trùng số có thể chạy trước một file mà nó phụ thuộc, làm migrate lỗi trên DB mới trong khi DB cũ vẫn chạy bình thường.
- **Đề xuất:** từ nay dùng số chưa có ai dùng, hoặc chuyển sang tiền tố timestamp. Không đổi tên các file đã áp dụng.

## TD-10. Lambda thiếu một phần tính năng AI so với chạy local
- **Mô tả:** Lambda ZIP (`MODULES` trong `scripts/build_lambda_zip.py`) không đóng gói `openai_client.py`, `gemini_client.py` và `catalogue.py`.
- **Rủi ro:** trên Lambda, provider OpenAI và tính năng đối chiếu danh mục sản phẩm không chạy được, nên kết quả khác với khi test local mà không có cảnh báo nào.
- **Đề xuất:** ghi rõ trong README ai-worker những tính năng chỉ có khi chạy local, hoặc đóng gói thêm các module đó (lưu ý `openai_client` cần thư viện bên thứ ba).

## TD-11. Danh mục sản phẩm không bao giờ tới được AI
- **Mô tả:** ngoài việc ZIP thiếu `catalogue.py` (TD-10), kể cả khi chạy local thì danh mục cũng không được gửi cho AI. Lỗi có từ trước nhánh `feat/ai-worker-gemini-urllib` (kiểm tra bằng git: commit `2d60c64`, `6b75407`):
  - Ở `dev` (`57048fd`), `parse_intent.py` import `fetch_catalogue` nhưng không gọi ở đâu; `_try_ai` luôn nhận `catalogue=None`.
  - `process_comment.process_comment_event` không truyền `session_id` vào `parse_purchase_intent`.
  - Nhánh `feat/ai-worker-gemini-urllib` thêm lời gọi `fetch_catalogue(session_id)`, nhưng vì `session_id` luôn là `None` nên lời gọi này vẫn không chạy.
- **Rủi ro:** AI chỉ thấy dòng "(no product list available for this livestream)", nên không map được tên/mô tả sản phẩm ("áo thun đen size M") sang mã. Prompt và test catalogue tạo cảm giác tính năng đang hoạt động trong khi thực tế không.
- **Đề xuất:** truyền `session_id` từ `process_comment` vào `parse_purchase_intent`, đóng gói `catalogue.py` vào ZIP (cập nhật `test_lambda_package.py`), và thêm test end-to-end chứng minh danh mục có mặt trong prompt. Khi bật lại cache kết quả AI, khoá cache phải có `session_id`.
- **Cập nhật 2026-12-16 (M2.3, Q2):** dù danh mục có tới AI thì vẫn chưa đủ để chốt đơn với mã thật của Commerce: `_ground_ai_result` chỉ nhận mã AI trả về khi mã đó qua ngữ pháp MVP và trùng mã regex tìm được, mà ngữ pháp MVP loại mã không có chữ số (`AO-SM-LUA`) và `aiCode` dạng `AO01TFORMRONG` (D-13). Theo ADR-03 (guard-first), mã thật không có chữ số không bị chặn trước AI (test `test_real_codes_without_digits_are_not_blocked_before_the_ai`), còn mã có chữ số nhưng sai ngữ pháp (`SHIPDEMO-…-M`) vẫn bị guard chặn. Sửa TD-11 phải đi cùng quyết định về D-13.
- **Cập nhật 2026-12-16 (M3.0):** D-13 đã sửa bằng luật định dạng (`a471c04`): mã thật như `AO-SM-LUA`, `AO01TFORMRONG`, `SHIPDEMO-…-M` được regex nhận ra không cần danh mục. Danh mục vẫn cần để phân biệt mã thật với mã bịa đúng dạng; hướng giải được đề xuất là ADR-04 (Commerce gửi mã của phiên trong `comment.created` v2), nếu duyệt thì TD-11 không cần sửa theo hướng pull nữa.

## TD-12. Rate limit Gemini chỉ tính trong một process
- **Mô tả:** `gemini_rest._check_rate_limit` giữ khoảng cách `GEMINI_MIN_INTERVAL_SECONDS` (mặc định 8 s, khoảng 7,5 request/phút) bằng biến toàn cục trong process. Mỗi Lambda instance có bộ đếm riêng.
- **Rủi ro:** khi nhiều Lambda chạy song song (live đông người), tổng số request/phút bằng 7,5 × số instance, có thể vượt quota gói free. Khi đó Gemini trả 429 và comment rơi về regex (`ai_unavailable`).
- **Đề xuất:** đặt reserved concurrency cho Lambda ai-worker, hoặc dùng rate limit chung (vd. Redis/DynamoDB token bucket). Cả hai đều đụng `infra/**` nên cần được duyệt.
- **Cập nhật 2026-12-31:** comment bị giới hạn lượt gọi được trả về SQS và thử lại tối đa 2 lần (ADR-01 bổ sung). Bộ đếm vẫn theo từng process; phần giới hạn số Lambda song song làm ở M13.4.

## TD-13. API key hỏng làm cả batch SQS bị retry liên tục
- **Mô tả:** với `gemini_rest`, lỗi `ai_configuration` / `ai_authentication` (thiếu key, key sai, 401/403, 4xx khác) không quay về regex mà ném ra, nên Lambda trả `batchItemFailures` cho các message đó.
- **Rủi ro:** key hết hạn hoặc bị thu hồi thì mọi comment cần AI đều fail; SQS retry mãi cho tới khi hết `maxReceiveCount`. Nếu không có DLQ/redrive thì message bị xoay vòng hoặc mất, tốn chi phí và không có cảnh báo rõ ràng.
- **Đề xuất:** kiểm tra cấu hình DLQ/redrive policy của queue `comment.created` trong `infra/`, thêm alarm theo `error_type=ai_authentication` trong log. Cần được duyệt vì đụng infra.

## TD-14. 34 test ai-worker bị skip vô thời hạn
- **Mô tả:** commit `f1d7437` ("skip 16 guard_comment design tests - TODO for refactor") gắn `@pytest.mark.skip("TODO: guard_comment design refactor - skip for now")` cho 10 hàm test (commit message ghi 16, nhưng hiện chỉ còn 10 marker). Do có `parametrize`, pytest thực tế bỏ qua 34 test case, nằm trong 7 file:

  | File | Số test skip |
  |---|---|
  | `services/ai-worker/tests/test_product_identifiers.py` | 14 |
  | `services/ai-worker/tests/test_ai_first.py` | 10 |
  | `services/ai-worker/tests/test_processing_integration.py` | 6 |
  | `services/ai-worker/tests/test_accent_free.py` | 1 |
  | `services/ai-worker/tests/test_ai_provider.py` | 1 |
  | `services/ai-worker/tests/test_gemini_budget.py` | 1 |
  | `services/ai-worker/tests/test_regex_confidence.py` | 1 |
  | **Tổng** | **34** |

- **Rủi ro:** con số pass (hơn 800) tạo cảm giác test phủ kín, nhưng các hành vi trong những test này (nhận diện mã sản phẩm, luồng AI-first, guard comment) thực tế không được kiểm tra; lỗi hồi quy ở đó sẽ lọt qua CI.
- **Đề xuất:** rà từng test và xếp vào một trong ba nhóm: xoá (hành vi đã bỏ có chủ ý), sửa cho chạy lại (hành vi vẫn đúng), hoặc chuyển sang `pytest.mark.xfail(strict=True, reason="TD-14: ...")` để test tự báo khi đã được sửa. Không dùng `skip` không có mã TD.
- **Cập nhật 2026-12-16 (M2):** đã xử lý hết 34 test. 1 test gỡ skip khi sửa D-07; 21 test bỏ skip vì pass trên code hiện tại (1 trong đó viết lại cùng nhóm Q1); 1 test gỡ skip khi sửa D-10; 8 test AI-first viết lại thành test guard-first (ADR-03); 2 ca `AO-SM-LUA` đổi thành test "không chặn trước AI" (Q2); 1 test khôi phục thân gốc dạng `xfail(strict=True)` cho D-11. Suite ai-worker không còn `skip`. Bảng chi tiết: `services/ai-worker/docs/TEST_PLAN.md` phụ lục B.

## TD-15. `.env.example` dùng DB `liveorder` thay vì `commerce_db`
- **Mô tả:** `.env.example` đặt `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/liveorder` và `POSTGRES_DB=liveorder`, trong khi `infra/postgres/init.sql` chỉ tạo `commerce_db` và `realtime_db`. `RUN_LOCAL.md` và CLAUDE.md ở root đều ghi Commerce dùng `commerce_db`.
- **Rủi ro:** ai copy `.env.example` thành `.env` rồi chạy Commerce sẽ trỏ vào một DB không tồn tại (hoặc DB mặc định do container tạo ra, không có schema), gây lỗi kết nối hay migration chạy nhầm chỗ.
- **Đề xuất:** sửa `.env.example` cho thống nhất với `commerce_db` ở một PR riêng (không gộp vào nhánh ai-worker), kiểm tra lại `docker-compose.yml` xem `POSTGRES_DB` có được dùng không trước khi đổi.

## TD-16. Commerce log nội dung comment khi giả lập SQS
- **Mô tả:** `services/commerce/src/shared/queue/sqs.service.ts:64`, rơi vào chế độ giả lập mỗi khi thiếu SQS client hoặc queue URL (local, hoặc bất kỳ môi trường nào cấu hình thiếu), và khi đó `console.log` `[SqsService] Simulated comment.created event to queue: comment_id=…, content="${event.content}"`, tức là ghi nguyên nội dung comment của khách vào log. Phát hiện khi viết ADR-04 (2026-12-16).
- **Rủi ro:** comment có thể chứa thông tin cá nhân (số điện thoại, địa chỉ). Log local/dev thường được chia sẻ, dán vào issue hoặc gom về hệ thống log chung. AI Worker đã có luật và test "không bao giờ log nội dung comment" (D-10), Commerce chưa có.
- **Người phụ trách:** chủ service Commerce. Không sửa từ nhánh ai-worker.
- **Đề xuất:** bỏ `content` khỏi dòng log, chỉ giữ ID. Tham khảo `services/ai-worker/tests/test_log_privacy.py`: test bắt log ở mức DEBUG trên mọi nhánh và khẳng định một chuỗi đánh dấu trong comment không xuất hiện trong log; Commerce có thể viết test tương tự với vitest bằng cách spy `console`/logger.

- **Trạng thái:** Đã sửa 2026-12-20 (M11.7): bỏ `content` khỏi cả dòng giả lập và dòng gửi SQS thật; test `services/commerce/tests/unit/privacy/comment-log-privacy.test.ts`. Cùng đợt sửa D-22, D-24.

## TD-17. Commerce giao lại mãi kết quả AI sai schema
- **Mô tả:** `services/commerce/src/modules/order/jobs/consume-ai-results.job.ts`: `AiResultProcessor.process` gọi `aiResultSchema.parse`; nếu kết quả không khớp schema (vd. `quantity` > 100, `event_id` không phải UUID) thì ném lỗi, `runOnce` chỉ `console.error` và không xoá message. SQS giao lại tới khi hết `maxReceiveCount` (nếu có DLQ, xem TD-13), và không có dòng `purchase_requests` nào được ghi. Phát hiện khi làm D-16 (2026-12-16).
- **Rủi ro:** khách thấy "đang xử lý" vô hạn; mỗi lần giao lại tốn một lượt xử lý; message độc chiếm chỗ trong queue.
- **Người phụ trách:** chủ service Commerce. Phía worker đã chặn trường hợp đã biết (`quantity` > 100, D-16).
- **Đề xuất:** phân biệt lỗi schema (không bao giờ tự hết) với lỗi hạ tầng: lỗi schema thì ghi `REJECTED` với lý do riêng (nếu đọc được `comment_id`) rồi xoá message; chỉ lỗi DB/mạng mới để SQS giao lại.

- **Trạng thái:** Đã sửa 2026-12-20 (M11.8). `ConsumeAiResultsJob`/`AiResultProcessor.process`: `SyntaxError`/`ZodError` → nếu đọc được `comment_id` + `session_id`/`customer_id` dạng UUID và phiên tồn tại thì ghi `REJECTED` lý do `INVALID_AI_RESULT` (`ai_result` chỉ chứa đường dẫn + mã lỗi Zod, không chứa nội dung), rồi kết thúc bình thường để job xoá message; lỗi DB khi tra phiên/ghi dòng vẫn ném ra (SQS giao lại). `AiResultsConsumerJob`: message không phải JSON object (JSON hỏng, `null`, số, mảng) → xoá, log chỉ `messageId`. Consumer này không dùng Zod và không có kênh `purchase_requests` (báo khách qua IVS chat) nên **không ghi REJECTED** – giới hạn còn lại, ghi ở đây cho chủ Commerce. Test: `tests/unit/orders/invalid-ai-result.test.ts` (22 ca), golden DB thật thêm 4 ca (quantity 101, decision lạ, thiếu intent, JSON hỏng; giao lại lần hai vẫn đúng 1 dòng). 3 test cũ khẳng định hành vi lỗi (ném lỗi / không xoá message) đã đổi kỳ vọng.

## TD-18. Commerce tự biến kết quả "hỏi lại" thành đơn
- **Mô tả:** `services/commerce/src/modules/order/jobs/ai-results-consumer.job.ts` (`AiResultsConsumerJob`, consumer thứ hai của TD-07): khi `decision = needs_clarification` mà comment có từ chốt (`chốt/lấy/mua/đặt/order`), không có từ phủ định và có mã dạng `mã 1` / `A12` / `SP01`, job "self-heal" thành `purchase_candidate` và tạo đơn, không đọc `reason_codes`. Phát hiện khi đọc cách Commerce dùng reason cho D-14 (2026-12-16).
- **Rủi ro:** các ca worker cố ý hỏi lại vẫn ra đơn: nhiều size/màu (`Chốt A12 size M hay XL 2 cái`, D-14), số lượng mơ hồ hay vượt 100, câu điều kiện, nhiều mã. Chỉ xảy ra khi `SQS_AI_RESULTS_QUEUE_URL` được cấu hình khác `AI_WORKER_RESULT_QUEUE_URL`.
- **Mức độ:** Cao (nâng 2026-12-17 sau khi kiểm cấu hình, xem dưới). Trước đó chưa xếp mức vì chưa biết job có chạy không.
- **Kiểm cấu hình 2026-12-17 (chỉ đọc repo, không gọi AWS):**
  - Staging: `infra/terraform/envs/staging/main.tf` truyền `ai_results_queue_url = data.aws_sqs_queue.ai_results.url` (queue tạo tay `liveorder-dev-ai-worker-results`, `external.tf`); `modules/compute/main.tf` đưa vào task definition Commerce thành `SQS_AI_RESULTS_QUEUE_URL`. Task definition **không** có `AI_WORKER_RESULT_QUEUE_URL`, nên `server.ts` không tắt job → `AiResultsConsumerJob` chạy và là consumer kết quả AI **duy nhất** trên staging (`ConsumeAiResultsJob` tắt). `desired_count = 1`.
  - Production: repo không có (chỉ có `infra/terraform/envs/staging`).
  - File env mẫu: `.env.example` đặt sẵn `SQS_AI_RESULTS_QUEUE_URL` là URL thật của queue dev và để trống `AI_WORKER_RESULT_QUEUE_URL`, nên ai copy file này để chạy local cũng bật job này.
  - Chưa kiểm được (cần quyền AWS): service ECS có đang chạy thật không, và Lambda worker có publish vào đúng queue này không (Lambda không nằm trong Terraform). Lambda có gửi kèm `content`, nên điều kiện self-heal đọc được nội dung comment.
- **Tái hiện bằng test liên service 2026-12-20 (M11.3):** `services/commerce/tests/integration/orders/ai-worker-golden.integration.test.ts` đưa output thật của worker (8 golden file do `services/ai-worker/scripts/generate_golden.py` sinh) vào cả hai consumer với Postgres thật. `ConsumeAiResultsJob`: 8/8 đúng nghiệp vụ. `AiResultsConsumerJob`: self-heal chạy ở 6/7 ca hỏi lại; **4 ca ra đơn sai** (`conditional` "nếu rẻ thì chốt A12 2 cái", `several-codes` "Chốt A12 B05 2 cái", `several-colors` "Chốt A12 đỏ đen 1 cái", `several-sizes` "Chốt A12 size M hay XL 1 cái" khi A12 có biến thể Size M/Size XL), ghi bằng `it.fails` `[TD-18 self-heal]`. 2 ca số lượng (0, 101) cũng đi qua self-heal nhưng không ra đơn vì bị chặn ở bước sau (số lượng 0, trần giữ hàng mỗi phiên) – đúng kết quả nhưng do tình cờ. Ghi chú: nếu sản phẩm chỉ có SKU "mặc định" thì ca nhiều size/màu dừng ở `invalid_variant` và che lỗi.
- **Người phụ trách:** chủ service Commerce. Không sửa từ nhánh ai-worker.
- **Đề xuất:** chỉ self-heal khi `reason_codes` rỗng hoặc chỉ có `uncertain_intent`/`missing_action_keyword`; hoặc bỏ hẳn khi chọn xong consumer chính (TD-07).

- **Trạng thái:** Đã sửa 2026-12-20 (M11.7). `allowsSelfHeal(reason_codes)` trong `ai-results-consumer.job.ts`: chỉ self-heal khi `reason_codes` vắng/rỗng hoặc chỉ gồm `uncertain_intent` / `missing_action_keyword`; giá trị không phải mảng hay phần tử không phải chuỗi → chặn. Dòng log self-heal chỉ còn `commentId`, mã và số lượng. Test: `tests/unit/orders/self-heal-reason-codes.test.ts` (37 ca: 13 reason chặn ở mức hàm và mức `processSingleMessage`, 1 ca vẫn self-heal, log không chứa comment); golden M11.3 bỏ `it.fails`, 17/17 pass và mọi ca không ra đơn còn khẳng định không đi đường self-heal. Test cũ "Chốt mã số 1 số lượng: 3" dùng `missing_variant` để kỳ vọng ra đơn (khẳng định đúng hành vi lỗi) → đổi sang `uncertain_intent`. Phần còn lại chưa xử lý: reconciler, xem TD-20.

## TD-19. Example `comment-analyzed.v1.json` lệch với output thật của worker
- **Mô tả:** `contracts/examples/comment-analyzed.v1.json` mô tả một đơn hai mã: `intent.items` có 2 dòng, có `intent.kind`, `source: openai`. Output thật của worker (`sqs_worker.build_result`, `lambda_handler._result_message`) không có `items`/`kind` và trả `needs_clarification` khi câu có nhiều mã (ADR-03). Ngược lại, output thật có `has_intent`, `raw`, `reason_codes`, mà example không có. Phát hiện bằng contract test M5.1 (D-18, 2026-12-17). (`intent_policy.apply_ai_decision` từng sinh `items`/`kind` nhưng không được gọi ở đâu; đã xoá ở M7.0, D-21.)
- **Rủi ro:** ai viết consumer theo example sẽ nghĩ worker gửi nhiều dòng hàng, hoặc bỏ qua `reason_codes` (gốc của TD-18). Commerce hiện coi `items` là optional nên không gãy.
- **Người phụ trách:** chủ service Commerce cùng AI Worker. `contracts/` là phần dùng chung: sửa ở PR riêng sau khi chủ Commerce đồng ý, không sửa từ nhánh ai-worker.
- **Đề xuất:** đổi example thành output thật của worker cho `comment-created.v1.json` (có `reason_codes`), hoặc thêm một example `needs_clarification`. Khi sửa, cập nhật characterization `services/ai-worker/tests/test_contracts.py::test_example_fields_worker_never_sends_are_documented`.

## TD-20. Reconciler "Zero-Drop" tạo đơn từ comment thô, không cần kết quả AI
- **Mô tả:** `AiResultsConsumerJob.start()` bật `startReconciler()` (mỗi 3.5 s). `reconcileMissingOrders()` lấy comment `buyer` của phiên `live` trong 3 phút gần nhất, cũ hơn 3 s, chưa có khoá `ai-comment-<id>` trong `order_idempotency_keys`, rồi dùng cùng regex self-heal cũ (từ chốt + mã, không phủ định) để **tạo đơn** – không đọc `decision` hay `reason_codes`. Nhánh hỏi lại (`handleNeedsClarification`) chỉ ghi khoá này **sau khi** broadcast IVS thành công và `return` sớm khi phiên không có `chat_room_arn`. Phát hiện khi sửa TD-18 (M11.7, 2026-12-20).
- **Rủi ro:** các ca worker cố ý hỏi lại (nhiều size/màu, nhiều mã, câu điều kiện) vẫn có thể ra đơn: (1) kết quả AI đến sau 3 s (Lambda khởi động lạnh, SQS chậm) – reconciler chạy trước; (2) phiên không có chat room hoặc broadcast lỗi – khoá không được ghi. Mức: **Cao** (cùng hậu quả với TD-18, chỉ xảy ra khi job này chạy – staging, xem TD-18).
- **Người phụ trách:** chủ service Commerce. **Không sửa trong đêm 2026-12-20** vì Zero-Drop là tính năng có chủ đích (đổi nghiệp vụ cần quyết định).
- **Đề xuất:** ghi khoá `ai-comment-<id>` ngay khi nhận kết quả AI (trước mọi nhánh, kể cả `no_purchase`); reconciler chỉ tạo đơn cho comment chưa có kết quả AI sau một ngưỡng dài hơn độ trễ worker, hoặc chỉ đẩy lại comment vào queue thay vì tự tạo đơn. Test cần: integration với `livestream_comments` thật + golden `several-sizes` để reconciler chạy trước kết quả AI.

- **Trạng thái:** Không sửa – quyết định của leader 2026-12-20. Lỗi đã biết, **severity Cao, priority Thấp**. Lý do: đánh đổi có chủ đích của Zero-Drop – thà tạo nhầm đơn (người bán còn huỷ được) còn hơn mất đơn của khách đã chốt. Đề xuất ở trên chuyển vào **Hướng mở rộng** của báo cáo (KIEM_THU mục 6), không làm trước hạn nộp.
- **Cập nhật 2026-12-24 (đọc code, chưa tái hiện trên DB):** phạm vi rộng hơn mô tả trên. Cả hai chỗ ghi khoá `ai-comment-<id>` (`handleNeedsClarification` và `reconcileMissingOrders`) INSERT vào cột `response_payload`, nhưng không migration nào tạo cột này; bảng (migration 005) còn bắt buộc `customer_id` và `order_id`. INSERT lỗi và bị `catch` rỗng nuốt, nên khoá không bao giờ được ghi. Hệ quả: comment AI yêu cầu hỏi lại vẫn bị job quét bù xét lại sau 3 giây, **kể cả khi kết quả AI đến kịp và broadcast thành công**. Quyết định "không sửa" ngày 2026-12-20 dựa trên giả định lỗi chỉ xảy ra ở ca hiếm, nên cần xét lại trước khi bật Gemini (M13.5).
- **Cập nhật 2026-12-31:** leader duyệt thêm công tắc `AI_ORDER_RECOVERY_ENABLED`. `false` tắt cả reconciler lẫn self-heal; Terraform đặt `false` cho staging, mặc định trong code là `true`. Gộp self-heal vì worker gắn `uncertain_intent` khi AI vắng mặt, đúng reason mà self-heal cho phép tạo đơn. Lỗi ghi khoá `response_payload` vẫn còn khi công tắc bật (issue #110). Test: `self-heal-reason-codes.test.ts`.

## TD-21. Terraform state chứa khoá ký JWT staging ở dạng rõ
- **Mô tả:** khoá ký staging sinh bằng `random_password.secret_key` (48 ký tự, `infra/terraform/modules/platform/main.tf`) rồi ghi vào SSM `SecureString` `/<name>/commerce/SECRET_KEY`. Terraform lưu `result` của `random_password` và `value` của `aws_ssm_parameter` trong state ở **dạng rõ** (thuộc tính `sensitive` chỉ ẩn khỏi output CLI, không mã hoá trong state). State nằm ở backend S3 `staging/terraform.tfstate` (`infra/terraform/envs/staging/main.tf`: `encrypt = true` – mã hoá phía máy chủ S3, ai có quyền đọc object vẫn đọc được khoá); `*.tfstate*` bị `.gitignore` chặn nên không vào repo. Ghi nhận khi xác nhận khoá ký cho D-25 (2026-12-21), chỉ đọc file `.tf`, **không đọc state, không chạm AWS**.
- **Rủi ro:** ai có quyền đọc bucket state (hoặc bản state tải về máy khi chạy `terraform`) có khoá ký → giả mạo token mọi user staging. Mức: **Thấp** (staging, quyền đọc bucket đã giới hạn trong tài khoản AWS của nhóm; là hành vi đã biết của Terraform).
- **Người phụ trách:** người quản lý hạ tầng. Không sửa trong đợt kiểm thử (không thay đổi hạ tầng khi chưa được duyệt).
- **Đề xuất:** giới hạn IAM đọc bucket state cho đúng người chạy Terraform, bật versioning + log truy cập; hoặc tạo khoá ngoài Terraform (SSM do script/console tạo, Terraform chỉ đọc ARN) / dùng tham số ghi-một-lần (`value_wo`) nếu provider hỗ trợ; xoay khoá nếu state từng bị tải ra ngoài.
