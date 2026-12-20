# Học vấn đáp: quyết định và câu hỏi dự kiến

Mỗi mốc của đêm 2026-12-19 ghi 3 quyết định quan trọng (kèm lý do) và 3 câu giảng viên có thể hỏi (kèm đáp án ngắn).

## Mốc 0 – Chuẩn hoá tài liệu theo IEEE 829 / ISO 29119-3

Quyết định:
1. **Xếp thư mục theo artefact, đánh số theo vòng đời kiểm thử** (plan → design → execution → incident → completion). Lý do: người chấm tìm đúng artefact đề yêu cầu mà không cần biết cấu trúc code; số đầu thư mục giữ đúng thứ tự đọc.
2. **Dùng `git mv`, không copy.** Lý do: giữ lịch sử từng file (`git log --follow`), tránh hai bản lệch nhau.
3. **Giữ RTM trong TEST_PLAN phụ lục D, không tách file.** Lý do: có test tự động (`test_traceability_references_exist`) kiểm mọi `file::test` trong RTM còn tồn tại; tách ra mất lớp bảo vệ đó.

Câu hỏi dự kiến:
1. *Tài liệu của nhóm tương ứng artefact nào trong IEEE 829?* – Test Plan = TEST_PLAN.md; Test Design/Case Specification = test-cases.xlsx + cfg/; Test Log = 30-test-execution/; Incident Report = DEFECTS.md; Test Summary Report = KIEM_THU.md.
2. *Làm sao biết di chuyển tài liệu không làm hỏng gì?* – Script kiểm mọi link Markdown tương đối (10 link hỏng trước và sau đều là link cũ của docs Commerce, không thêm link hỏng); test tài liệu trong pytest (1108 test) xanh sau khi đổi đường dẫn.
3. *Vì sao tài liệu lại có test?* – Tài liệu kiểm thử chứa số liệu (số test, số lỗi, số yêu cầu); test đối chiếu số đó với repo để báo cáo không lệch code (bài học D-20: số đo không tái lập được).

## Mốc 1 – M11.1 File Test Case + RTM + Test Plan (xlsx)

Quyết định:
1. **Sinh xlsx bằng script từ một file định nghĩa ca (`scripts/testdocs/cases.py`) thay vì gõ tay vào bảng tính.** Lý do: mỗi ca có link tới đúng một test tự động; script dừng với lỗi nếu file test không còn, nên bảng không thể trỏ tới test đã đổi tên. Dựng lại sau mỗi lần chạy chỉ mất vài giây.
2. **Cột "Kết quả thực tế / Trạng thái" chỉ lấy từ file kết quả chạy thật** (JUnit XML của pytest, JSON của Vitest và Playwright). Ca không có kết quả ghi "Chưa chạy", ca chưa viết test ghi "Chưa có test" kèm mốc sẽ viết (TD-17, TD-18, D-22, k6, E2E). Lý do: bảng test case là bằng chứng, không phải kế hoạch; điền tay "Pass" là số liệu không kiểm chứng được.
3. **80 ca đại diện, không chép hết ~2 800 test.** Mỗi kỹ thuật có ca (EP, BVA, bảng quyết định, CFG) và mỗi loại test có ca (Unit, Integration, API, UI, Package, Perf, E2E). Yêu cầu của worker không có ca riêng (REQ-05, 09, 10, 19) vẫn có test tự động trong RTM (cột "Test tự động" lấy từ TEST_PLAN phụ lục D).

Câu hỏi dự kiến:
1. *RTM dùng để làm gì?* – Truy vết hai chiều: từ yêu cầu tìm ra ca/test chứng minh nó (phát hiện yêu cầu chưa được kiểm), và từ test ngược về yêu cầu (phát hiện test không phục vụ yêu cầu nào). Sheet RTM có cột "Tình trạng phủ" để thấy ngay REQ nào chưa có test (REQ-C04, C05, C13, C14, W05).
2. *Khác nhau giữa phân vùng tương đương và giá trị biên trong bảng?* – EP chọn một đại diện cho mỗi lớp hành vi giống nhau (TC-001..012: mã chữ+số, không mã, nhiều mã…); BVA thử đúng tại và sát biên của miền hợp lệ (TC-013..022: số lượng 0/1/100/101, comment 1/1000 ký tự, mã 50/51 ký tự) vì lỗi hay nằm ở so sánh `<` / `<=`. Ví dụ thật: D-16 nằm đúng ở biên 101.
3. *Một ca "Chưa có test" có làm Test Plan "không đạt" không?* – Không tự động; tiêu chí ra yêu cầu mỗi REQ có ít nhất một ca **hoặc ghi lý do**. Các ca đó được lên lịch ở M11.2–M11.8; trạng thái cuối cùng ghi trong KIEM_THU.md mục 5.

## Mốc 2 – M11.2 Kiểm thử hiệu năng (k6 + đo worker offline)

Quyết định:
1. **Commit ngưỡng vào TEST_PLAN trước khi chạy lần đầu** (`c7a0719`). Lý do: ngưỡng đặt sau khi thấy kết quả thì luôn "đạt" và không còn giá trị kiểm thử; lịch sử git chứng minh thứ tự.
2. **Chạy Commerce local với preload `perf/no-aws.cjs`** làm rỗng mọi cấu hình AWS/SQS/S3 trước khi dotenv nạp `.env`. Lý do: `.env` có khoá và URL SQS thật; k6 bắn ~12 000 comment sẽ đẩy cả vào SQS thật và kích hoạt Lambda/Gemini. Log server xác nhận "SQS Queue mode: SIMULATION".
3. **`setup()` đưa phiên về `live` và kiểm lại, nội dung comment khác nhau mỗi lượt.** Lý do: comment vào phiên không live bị từ chối nhanh (400) và comment trùng trong 2 s bị lọc; nếu không chặn thì k6 đo đường lỗi và ra số đẹp giả. Thực tế lượt đầu bị chặn đúng chỗ này (409, mỗi shop chỉ một phiên live).

Câu hỏi dự kiến:
1. *Vì sao dùng p95 mà không dùng trung bình?* – Trung bình che đuôi chậm; p95 nói 95% người dùng nhận phản hồi trong bao lâu. Ví dụ POST comment: trung bình 201 ms nhưng max 647 ms; p95 340.6 ms.
2. *Kết quả local có nói được gì về production không?* – Chỉ về năng lực của Commerce + Postgres: không gồm SQS/Lambda/Gemini, một máy dev, k6 qua mạng ảo Docker, Node 20. Dùng làm mốc so sánh hồi quy, không phải cam kết SLA.
3. *Sao worker không dùng k6?* – Worker không có HTTP (Lambda nhận từ SQS); đo trực tiếp hàm `process_comment_event(use_ai=False)` bằng `time.perf_counter`: p95 ≈ 1 ms, ~2 157 comment/giây một luồng, nên nút thắt nằm ở Commerce/AI chứ không ở regex.

## Mốc 3 – M11.3 Test tích hợp liên service bằng golden file

Quyết định:
1. **Golden file là output thật của worker** (`process_comment_event(use_ai=False)` bọc bằng đúng hàm `_result_message` của Lambda), không viết tay JSON. Lý do: test liên service chỉ có nghĩa khi bên nhận đọc đúng cái bên gửi thật sự gửi; JSON viết tay chính là cách D-17 lọt qua (contract đúng theo người viết, sai theo code).
2. **Guard hai phía:** pytest `test_golden_files.py` đỏ nếu đổi worker mà quên sinh lại file; vitest đọc cùng file vào **cả hai** consumer (`ConsumeAiResultsJob`, `AiResultsConsumerJob`). Lý do: staging chạy consumer thứ hai, chỉ test consumer thứ nhất sẽ cho kết luận sai.
3. **Lỗi đã biết ghi bằng `it.fails` kèm mã TD, không xoá ca, không đổi kỳ vọng.** Lý do: ca vẫn chạy mỗi lần; khi M11.7 sửa TD-18, `it.fails` sẽ tự đỏ (vì test bắt đầu pass) buộc gỡ nhãn – vòng phát hiện → sửa → hồi quy.

Câu hỏi dự kiến:
1. *Integration test này khác unit test của consumer thế nào?* – Unit test mock pg và tự dựng payload; ở đây DB Postgres thật, payload là output thật của service kia. Nó tìm ra điều unit test không thấy: self-heal của `AiResultsConsumerJob` bỏ qua `reason_codes` (4 ca ra đơn sai).
2. *Vì sao lúc đầu test xanh mà vẫn có lỗi?* – Dữ liệu test: sản phẩm chỉ có biến thể "mặc định" nên ca "size M hay XL" dừng ở kiểm biến thể. Dữ liệu test phải giống điều kiện mà lỗi xảy ra (sản phẩm có nhiều size) – một dạng "test pass vì sai lý do".
3. *Expected fail có được tính là pass không?* – Không. Báo cáo tách riêng: 13 pass, 4 expected fail. Expected fail nghĩa là test chứng minh lỗi còn đó.

## Mốc 4 – M11.4 CFG và độ phức tạp chu trình

Quyết định:
1. **Chọn 3 hàm vẽ được tay nhưng có ý nghĩa nghiệp vụ** (`_validate_number` 4, `apply_decision` 9, `_failure_kind` 5), không vẽ `guard_comment` (radon 28). Lý do: CFG để chứng minh hiểu phương pháp; hàm lớn đã phủ bằng coverage nhánh + mutation.
2. **Tính V(G) bằng 3 cách và kiểm hạng ma trận đường** (script `cfg_check.py`). Lý do: số khớp nhau mà đường không độc lập tuyến tính thì tập ca vẫn thiếu; script làm phép kiểm lặp lại được thay vì tin bản vẽ.
3. **Giữ chênh lệch radon 15 ↔ 9 và giải thích**, không "chỉnh" bản vẽ cho khớp công cụ. Lý do: radon đo CFG mức điều kiện (mỗi `and`/`or` là một nhánh ngắn mạch); bản vẽ là mức câu lệnh.

Câu hỏi dự kiến:
1. *V(G) cho biết gì?* – Số đường độc lập tuyến tính tối thiểu cần để phủ cơ sở = cận dưới số ca cho basis path testing; cũng là thước đo độ khó bảo trì (> 10 nên tách hàm).
2. *Bảng quyết định có 13 cột, sao chỉ cần 9 đường?* – Đường cơ sở phủ cấu trúc; 4 cột còn lại (mã chỉ có khoảng trắng; số lượng 101, `True`; R12) đi lại đường đã có nhưng là giá trị biên/điều kiện con khác – hộp đen bổ sung cho hộp trắng chứ không trùng lặp.
3. *Vì sao không lật riêng được D7, D8?* – Chúng phụ thuộc dữ liệu vào các quyết định trước (D7 đúng khi có lý do; D8 đúng khi có `invalid_quantity`), nên đường chỉ lật D7 là không khả thi; chọn đường lật nhiều quyết định (B9) để vẫn đủ 9 đường độc lập.

## Mốc 5 – M11.5 Coverage nhánh worker > 90%

Quyết định:
1. **Không loại script mới khỏi phép đo** dù loại thì vượt 90% dễ hơn. Lý do: sửa phạm vi đo sau khi thấy số là "dời cột gôn"; báo cáo ghi rõ mẫu số tăng 402 → 424 và vì sao.
2. **Chọn nhánh có giá trị kiểm thử, không chọn nhánh dễ**: bảng HTTP status → `error_type` (401/403, 408/5xx, 4xx khác, biên 599/600) quyết định worker retry hay bỏ – sai là mất đơn hoặc spam Gemini. `prompt_text.py` (16 nhánh thiếu) để lại vì chỉ định dạng prompt.
3. **Test `main()` không chạm AWS**: `boto3` giả qua `sys.modules`, `run_once` ném ngoại lệ để thoát vòng lặp vô hạn. Lý do: quy tắc cấm AWS thật; vẫn kiểm được region và thứ tự kiểm tra cấu hình trước khi tạo client.

Câu hỏi dự kiến:
1. *Coverage 91% có nghĩa là ít lỗi?* – Không. `sqs_worker.py` 9/10 nhánh nhưng vẫn còn lỗi mở D-09; coverage chỉ nói code đã chạy, mutation score (94.1%) mới nói test có bắt được thay đổi hay không.
2. *Vì sao dùng coverage nhánh thay vì lệnh?* – `if` không có `else` có thể đạt 100% lệnh mà chưa từng đi nhánh sai; ví dụ HTTP 600 rơi vào "4xx khác" chỉ lộ ra khi đo nhánh.
3. *Nhánh nào cố ý không phủ?* – `if __name__ == "__main__"` của `sqs_worker`, 2 nhánh `parse_intent` chỉ chạy trong ZIP Lambda/không tới được (phụ lục E), `prompt_text` (định dạng prompt khi gọi AI thật).

## Mốc 6 – M11.6 E2E không stub

Quyết định:
1. **Tách config và thư mục `e2e/`, không trộn vào `tests/`.** Lý do: 374 lượt hiện có (lượt P1: 359 pass + 2 flaky + 13 skip) stub API để chạy trong CI không cần backend; ca thật cần Postgres + Commerce nên chỉ chạy tay, nếu trộn thì CI đỏ vì thiếu môi trường.
2. **`retries: 0` và trace `on`.** Lý do: config thường có retry 1 để chống tranh chấp; với tiêu chí "pass 3 lần liên tiếp" retry sẽ giấu flaky. Trace bật luôn để có bằng chứng cả khi xanh.
3. **Kiểm "không stub" bằng code**: `afterEach` khẳng định mọi request `/api/` đi tới `localhost:8100`, và kiểm token bằng `POST /api/auth/refresh` lên chính backend. Lý do: chỉ thấy UI chuyển trang thì chưa chứng minh dữ liệu đã vào DB.

Câu hỏi dự kiến:
1. *Test có stub và E2E thật khác nhau ở đâu, sao cần cả hai?* – Stub kiểm UI với mọi phản hồi (kể cả lỗi hiếm), nhanh, chạy CI; E2E thật kiểm hợp đồng UI ↔ API ↔ DB (tên trường, mã lỗi 401, CORS, migrate) – thứ stub không phát hiện được.
2. *Lần đầu đỏ, sao không tính là lỗi?* – Đã đọc log: banner lỗi đúng nội dung có hiện, nhưng locator khớp 2 phần tử (route announcer rỗng của Next.js) – lỗi của script. Sửa locator, giữ nguyên điều kiện, chạy lại 3 lượt mới; ghi lại cả lần đỏ.
3. *Vì sao không làm E2E luồng đặt hàng?* – Cần SQS và AI Worker; quy tắc không dùng AWS thật. Phần đó phủ bằng test integration golden (output thật của worker → 2 consumer Commerce → DB thật).

## Mốc 7 – M11.7 TD-18 self-heal, log riêng tư (D-22, TD-16, D-24)

Quyết định:
1. **Danh sách cho phép (allowlist), không phải danh sách chặn.** Self-heal chỉ khi reason thuộc `{uncertain_intent, missing_action_keyword}`; reason mới mà worker thêm sau này mặc định bị chặn. Lý do: lỗi "hỏi lại thừa" chỉ làm khách gõ lại; lỗi "tạo đơn sai" giữ hàng sai và mất niềm tin.
2. **Grep toàn bộ log thay vì chỉ sửa dòng đã biết** → tìm thêm 6 dòng (D-24), có dòng in mọi comment kèm username. Lý do: lỗi riêng tư theo mẫu thì phải rà theo mẫu; test dùng chuỗi đánh dấu và spy mọi `console.*` để chặn tái phát.
3. **Không sửa reconciler Zero-Drop, chỉ ghi TD-20.** Lý do: đó là tính năng có chủ đích (không bỏ sót đơn) và đổi nó là quyết định nghiệp vụ; sửa trong đêm không ai duyệt là vượt quyền.

Câu hỏi dự kiến:
1. *Vì sao phải đọc `reason_codes`, không chỉ `decision`?* – `decision=needs_clarification` gộp nhiều lý do khác nhau; chỉ `reason_codes` cho biết worker hỏi vì không chắc (có thể phục hồi) hay vì câu có hai lựa chọn/điều kiện (không được đoán thay khách).
2. *Sửa test cũ có phải "sửa test cho xanh"?* – Test đó kỳ vọng ra đơn khi reason là `missing_variant` – chính là lỗi TD-18. Yêu cầu đổi (M11.7) đến trước kết quả; test mới vẫn giữ ca khôi phục với reason được phép, và ca cũ trở thành ca bị chặn.
3. *Làm sao chứng minh log không lộ comment?* – Chuỗi đánh dấu `PRIVACYMARK` trong comment, spy `console.log/warn/error/info/debug`, đi qua từng nhánh (lọc chat, host, đẩy SQS, giả lập SQS, consumer, reconciler), khẳng định chuỗi không xuất hiện và dòng log vẫn có `commentId` để truy vết.

## Mốc 8 – M11.8 TD-17 message độc (poison message)

Quyết định:
1. **Phân loại lỗi theo khả năng tự khỏi**: `SyntaxError`/`ZodError` là lỗi của chính message – giao lại bao nhiêu lần cũng vậy → ghi REJECTED rồi xoá. Lỗi DB/mạng có thể tự khỏi → ném ra để SQS giao lại. Lý do: nếu gộp chung, hoặc mất đơn (xoá khi DB chập chờn) hoặc kẹt queue (giữ message độc tới DLQ).
2. **Chỉ ghi REJECTED khi ID đúng kiểu UUID và phiên tồn tại.** Lý do: ID sai kiểu làm câu INSERT lỗi → lại bị coi là lỗi hạ tầng → vòng lặp giao lại mà ta đang muốn phá.
3. **Không lưu/log giá trị lỗi Zod, chỉ đường dẫn + mã** (`intent.quantity:too_big`). Lý do: thông điệp Zod có thể chứa giá trị nhận được, mà message có nội dung comment (luật riêng tư của M11.7).

Câu hỏi dự kiến:
1. *Poison message là gì, xử lý thế nào?* – Message không bao giờ xử lý được (sai định dạng); nếu không loại, nó bị giao lại tới `maxReceiveCount` rồi vào DLQ, mỗi lần tốn một lượt xử lý. Cách làm ở đây: ghi kết quả từ chối để khách thấy lý do, rồi xác nhận (xoá) message.
2. *Làm sao test "lỗi DB vẫn giao lại"?* – Mock `pool.query` ném lỗi: `process()` phải ném ra, và ở mức job `runOnce` không gửi `DeleteMessageCommand` (đếm số lần `send`). Ngược lại với message sai schema: lần `send` thứ hai là `DeleteMessageCommand`.
3. *Vì sao consumer thứ hai không ghi REJECTED?* – Nó không có `PurchaseRequestService` và báo khách qua IVS chat; nối thêm là đổi kiến trúc consumer, cần chủ Commerce. Đã xoá message độc (phần an toàn) và ghi giới hạn vào TD-17 thay vì làm quá phạm vi.

## Mốc 9 – Báo cáo KIEM_THU.md

Quyết định:
1. **Mỗi con số gắn mã lượt chạy** (W4, C10, P1, K1…) tra được trong sổ lượt chạy. Lý do: giảng viên hỏi "số này ở đâu ra" thì mở được bằng chứng, và tránh trộn số của các lần chạy khác nhau.
2. **Giữ các lượt đỏ trong báo cáo** (C1, C3–C5, C8, E0) kèm nguyên nhân thay vì chỉ đưa lượt xanh cuối. Lý do: lượt đỏ chính là bằng chứng của D-23 và cho thấy không có ngưỡng nào bị nới.
3. **Không đo lại mutation trong đêm**, ghi rõ là số cũ và chứng minh code đích không đổi. Lý do: đo lại mất nhiều giờ và chiếm máy làm lệch các phép đo thời gian khác (bài học D-20).

Câu hỏi dự kiến:
1. *Năm loại test của nhóm là gì, khác nhau ở đâu?* – Unit (hàm, pg giả), Integration (DB thật, liên service bằng golden), API/Contract (HTTP và hợp đồng message), UI/E2E (stub cho CI và một luồng thật), Hiệu năng (k6 + đo worker). Khác ở phạm vi tích hợp và thứ bị giả lập.
2. *Coverage Commerce 47% hay 95%?* – 47.55% là báo cáo gốc trên Windows đếm mỗi file hai lần (ổ `e:` và `E:`, một bản 0%); gộp theo đường dẫn bằng istanbul-lib-coverage ra 95.11% lệnh, 90.13% nhánh (local C10, chỉ tham khảo). Số chính thức là CI Linux (không bị lỗi này, có cổng 90%): run `50643039793` lệnh 94.14%, nhánh 90.29%.
3. *Expected fail là gì, sao không tính là pass?* – Test ghi `it.fails`/`xfail(strict)` cho lỗi đã biết chưa sửa: test "xanh" nghĩa là lỗi vẫn còn. Gộp vào pass sẽ giấu lỗi; lúc M11.3 có 4 expected fail (TD-18), sau M11.7 về 0.
