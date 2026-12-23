# Học vấn đáp môn Kiểm thử phần mềm

Tài liệu ôn vấn đáp, sắp theo đúng 6 mục của đề (giống [KIEM_THU.md](KIEM_THU.md)): (1) Giới thiệu, (2) Test Plan và RTM, (3) Thiết kế test case, (4) Cài đặt 5 loại test, (5) Kết quả, (6) Kết luận. Mỗi mục có **Khái niệm cốt lõi** (theo giáo trình) và các câu hỏi kèm đáp án ngắn gắn với dự án thật. Phụ lục cuối giữ các quyết định theo từng mốc của đêm 2026-12-19 → 20.

**Quy tắc số liệu:** mọi số lấy từ [SO_LIEU_DOI_CHIEU.md](SO_LIEU_DOI_CHIEU.md) và KIEM_THU.md, kèm nguồn (CI run id, mã lượt chạy W4/C10/P1/K1/B1/E1–E4 trong [2026-12-19-night-runs.md](../30-test-execution/2026-12-19-night-runs.md), commit). CI chính: run `50645296882` (PR #103, HEAD `25fdda3`, cả 6 job xanh) – pytest worker 1140 passed; Commerce 1724 test / 103 file, coverage lệnh 94.14%, nhánh 90.29%, hàm 96.58%, dòng 94.14%; Playwright 361 passed, 13 skipped.

## Tra nhanh câu bắt buộc

| Câu bắt buộc | Vị trí |
|---|---|
| V(G) và cách đếm điều kiện ghép (9 vs radon 15 của `apply_decision`) | 3 – Q3.5, Q3.6 |
| DLQ vs TD-17 (message kết quả AI sai schema) | 5 – Q5.7 |
| Severity vs priority: TD-20 và D-22 | 5 – Q5.8 |
| 4 test đổi kỳ vọng ở `4db5de7` (1) và `2ebc2a9` (3) | 5 – Q5.9 |
| Coverage Windows đếm đôi `e:\` / `E:\` | 5 – Q5.2 |
| Golden file (output thật worker → 2 consumer Commerce, `fb04675`) | 4 – Q4.4 |
| `it.fails` / `xfail(strict=True)`, vì sao tách cột | 5 – Q5.1 |
| pytest ↔ JUnit | 4 – Q4.1 |
| Playwright ↔ Selenium | 4 – Q4.6 |
| Vì sao k6 bắn vào Commerce, không vào worker | 4 – Q4.8 |
| Bẫy: coverage 100% có nghĩa hết bug? | 5 – Q5.3 |
| Bẫy: mutation score (94.1%) là gì? | 5 – Q5.4 |
| Bẫy: test `customer-livestream.spec.ts:647` – fail hay flaky? (D-26) | 5 – Q5.6 |
| Bẫy: D-25 lộ token học được gì? | 6 – Q6.4 |
| Bẫy: D-27 khoá ký mặc định – vì sao là fail-open? | 6 – Q6.8 |
| Giải thích cho người mới: JWT, fail-open/closed, timing attack, retry che race, xoay khoá | Phụ lục N – N1..N5 |

---

## 1. Giới thiệu

### Khái niệm cốt lõi
- **Đối tượng kiểm thử (test item):** hệ thống/module được kiểm; phải nêu rõ phiên bản (commit) và ranh giới.
- **Phạm vi (scope):** cái gì có kiểm và cái gì **không** kiểm, kèm lý do – không nêu thì người đọc tưởng đã kiểm.
- **Kiểm thử dựa trên rủi ro (risk-based testing):** ưu tiên công sức vào chỗ hỏng thì hậu quả lớn nhất.
- **Kiểm thử hermetic:** test không phụ thuộc mạng, dịch vụ ngoài hay thời gian thật, nên chạy lại cho cùng kết quả.

### Câu hỏi
**Q1.1. Hệ thống của nhóm làm gì, gồm những module nào?**
Khách bình luận "Chốt A12 size M 2 cái" trên livestream. Commerce (Express + PostgreSQL) lưu bình luận rồi đẩy `comment.created` qua SQS; AI Worker (Python, Lambda) trả `decision` ∈ {`no_purchase`, `needs_clarification`, `purchase_candidate`} kèm `reason_codes`; Commerce đọc kết quả, tra SKU/tồn kho, tạo đơn nháp hoặc hỏi lại. Web (Next.js) là giao diện khách và người bán (KIEM_THU 1.1).

**Q1.2. Vì sao AI Worker là đối tượng kiểm sâu nhất?**
Nó quyết định có ra đơn hay không – sai một chiều là giữ hàng sai cho khách chưa chốt, sai chiều kia là mất đơn. Logic là hàm thuần (`process_comment_event`) không phụ thuộc transport, nên áp dụng được đủ hộp đen (EP, BVA, bảng quyết định) và hộp trắng (CFG, coverage nhánh, mutation).

**Q1.3. Phạm vi không kiểm những gì, vì sao?**
Không kiểm AI thật (Gemini/OpenAI), AWS thật (SQS, Lambda, IVS, S3), staging, cổng thanh toán thật – vì quy tắc dự án cấm dùng AWS/secret trong kiểm thử (KIEM_THU 1.3). Bù lại: `services/ai-worker/tests/conftest.py` chặn socket, `time.sleep` và xoá key AI; Commerce chạy hiệu năng/E2E với `perf/no-aws.cjs`. Hạn chế này được ghi lại ở mục giới hạn của từng loại test.

**Q1.4. Rủi ro chính và kỹ thuật tương ứng?**
Ra đơn khi khách chưa chốt rõ → EP, BVA, bảng quyết định, golden file; lộ nội dung bình luận qua log → test chuỗi đánh dấu; message sai định dạng bị giao lại mãi → contract test + TD-17; bán vượt tồn → integration song song trên DB thật; chậm khi tải cao → k6 (KIEM_THU 1.2).

**Q1.5. `status=ok` của worker có nghĩa là đã tạo đơn không?** (câu bẫy)
Không. `status=ok` chỉ là "xử lý không lỗi kỹ thuật"; quyết định nằm ở `intent.decision`. Kể cả `purchase_candidate` vẫn cần Commerce kiểm SKU, giá, tồn kho. Test phải khẳng định `decision`/`reason_codes`, không chỉ `status`.

**Q1.6. Em phụ trách phần nào?**
[EM ĐIỀN] – theo bảng phân công KIEM_THU 1.4.

---

## 2. Test Plan và RTM

### Khái niệm cốt lõi
- **Test Plan (IEEE 829):** mục tiêu, phạm vi, chiến lược, môi trường, tiêu chí vào/ra, tạm dừng/tiếp tục, rủi ro, lịch.
- **Tiêu chí ra (exit criteria):** điều kiện đo được để dừng kiểm thử (0 fail, coverage ≥ ngưỡng, ngưỡng hiệu năng…). Phải đặt **trước** khi chạy.
- **RTM (ma trận truy vết):** liên kết hai chiều yêu cầu ↔ ca test ↔ kết quả; phát hiện yêu cầu chưa được kiểm và test không phục vụ yêu cầu nào.
- **Artefact IEEE 829 / ISO 29119-3:** Test Plan, Test Design/Case Specification, Test Log, Incident Report, Test Summary Report.

### Câu hỏi
**Q2.1. Tài liệu của nhóm tương ứng artefact nào trong IEEE 829?**
Test Plan = `docs/10-test-plan/TEST_PLAN.md`; Test Design/Case Specification = `docs/20-test-design/test-cases.xlsx` + `cfg/`; Test Log = `docs/30-test-execution/`; Incident Report = `docs/40-defects/DEFECTS.md`; Test Summary Report = `KIEM_THU.md`. Thư mục đánh số theo vòng đời (plan → design → execution → incident → completion).

**Q2.2. RTM của nhóm có bao nhiêu yêu cầu, giúp gì?**
27 yêu cầu worker REQ-01..27, mỗi yêu cầu có test tự động (TEST_PLAN phụ lục D); workbook thêm 14 Commerce + 5 Web = 46 yêu cầu, 42 có ca pass, 4 (REQ-05, 09, 10, 19) chỉ có test tự động. Truy vết hai chiều: lúc dựng M11.1 cột "Tình trạng phủ" lộ ra REQ-C04, C05, C13, C14, W05 chưa có test – sau M11.2–M11.8 đều có ca pass (KIEM_THU 2.4). Link Google Sheets: [EM ĐIỀN].

**Q2.3. Làm sao RTM không trỏ tới test đã đổi tên?**
`test_test_plan_doc.py::test_traceability_references_exist` khẳng định mọi `file::test` trong RTM còn tồn tại; workbook sinh bằng script từ `scripts/testdocs/cases.py`, script dừng với lỗi nếu file test không còn. Vì vậy RTM giữ trong TEST_PLAN phụ lục D thay vì tách file (tách là mất lớp bảo vệ này).

**Q2.4. Tiêu chí dừng của nhóm là gì, và vì sao phải đặt trước?**
0 fail ở cả ba bộ; coverage worker lệnh và nhánh > 90%; Commerce ≥ 90% cả 4 chỉ số (cổng CI trong `vitest.config.ts`); mỗi yêu cầu có ≥ 1 ca hoặc lý do; k6 `http_req_failed` < 1%, p95 < 500 ms, check `201` > 99% (KIEM_THU 2.3). Ngưỡng đặt sau khi thấy kết quả thì luôn "đạt" và mất giá trị; ngưỡng k6 được commit ở `c7a0719` trước lần chạy đầu – lịch sử git chứng minh thứ tự.

**Q2.5. Một ca "Chưa có test" có làm Test Plan "không đạt" không?**
Không tự động: tiêu chí ra yêu cầu mỗi REQ có ít nhất một ca **hoặc ghi lý do**. Lúc M11.1 có các ca "Chưa có test" kèm mốc sẽ viết (TD-17, TD-18, D-22, k6, E2E); workbook dựng lại hiện có 80 ca: Pass 78, Pass (chạy tay) 2, Fail 0, Expected fail 0 (đọc bằng openpyxl 2026-12-20).

**Q2.6. Vì sao cột "Kết quả thực tế" không gõ tay?**
Bảng test case là bằng chứng, không phải kế hoạch. Cột thực tế/trạng thái do `build_test_cases_xlsx.py` điền từ file kết quả chạy thật (JUnit XML của pytest, JSON của Vitest/Playwright); điền tay "Pass" là số liệu không kiểm chứng được.

**Q2.7. Vì sao tài liệu cũng có test?**
Tài liệu chứa số liệu (số test, số lỗi, số yêu cầu); 13 test doc (`test_test_plan_doc.py`) đối chiếu số đó với repo. Ví dụ thật: CI run `50643039793` đỏ ở `test_report_defect_table_matches_defects_md` vì bảng G.4 chưa có D-25 – test bắt được tài liệu lệch sổ lỗi (sửa ở `748c881`).

**Q2.8. Khi nào tạm dừng kiểm thử?**
Khi cần AWS/deploy/secret hoặc quyết định nghiệp vụ chưa rõ; tiếp tục khi leader trả lời và câu trả lời được ghi nhật ký (TEST_PLAN mục 7). Ví dụ: TD-20 (đổi Zero-Drop là quyết định nghiệp vụ) được ghi lại, không tự sửa.

---

## 3. Thiết kế test case

### Khái niệm cốt lõi
- **EP (phân vùng tương đương):** chia miền đầu vào thành các lớp mà hệ thống xử lý như nhau; mỗi lớp một đại diện; lớp không hợp lệ thử **riêng từng lớp**.
- **BVA (giá trị biên):** thử tại và sát biên (min−1, min, min+1, max−1, max, max+1) vì lỗi hay nằm ở `<` / `<=`.
- **Bảng quyết định:** điều kiện × hành động; mỗi cột (luật) một ca; gộp cột cho cùng hành động.
- **CFG và V(G) (McCabe):** V(G) = E − N + 2 = P + 1 (P = số nút quyết định nhị phân) = số miền đồ thị phẳng; là số đường độc lập tuyến tính = cận dưới số ca cho basis path testing.
- **Độ phủ:** lệnh (statement) ⊂ nhánh (branch) ⊂ điều kiện/đường; mutation testing đo khả năng **bắt lỗi** của test.

### Câu hỏi
**Q3.1. Khác nhau giữa EP và BVA? Cho ví dụ.**
EP chọn một đại diện cho mỗi lớp hành vi: trường số lượng có 10 lớp EC-Q1..Q10 (ví dụ `Chốt A12 3 cái` hợp lệ; `Chốt A12 2 cái 3 cái` → `ambiguous_quantity`) trong `test_equivalence_classes.py`. BVA thử đúng tại và sát biên của [1, 100]: −1, 0, 1, 2, 99, 100, 101 và số 101 chữ số (`test_boundaries.py::test_quantity_boundaries`). EP tìm ra D-14, D-15; BVA tìm ra D-16 (KIEM_THU 3.1–3.2).

**Q3.2. Biên 100 lấy từ đâu? Lỗi nào nằm đúng ở biên?**
Từ validation thật phía nhận: `intentSchema.quantity` của Commerce là int dương ≤ 100 – không tự đặt. D-16 (Cao): trước `4728727`, 101 ra `purchase_candidate` trong khi Commerce chỉ nhận ≤ 100, message bị từ chối và giao lại mãi; sửa xong, contract test tìm tiếp D-17 (`quantity` sai vẫn nằm trong envelope).

**Q3.3. Bảng quyết định của `apply_decision` có 5 điều kiện, sao chỉ 13 cột?**
Tối đa 2 × 3 × 4 × 2 × 3 = 144 tổ hợp, nhưng C1 `has_intent` = F làm mọi điều kiện khác thành "không ảnh hưởng" (gộp thành R1) và các tổ hợp cho cùng hành động được gộp. 13 cột còn lại phủ mọi hành động khác nhau và mọi giá trị biên của C3; chỉ R2 ra đơn – khẳng định bằng `test_only_one_column_allows_an_order` (KIEM_THU 3.3).

**Q3.4. V(G) cho biết gì? Tính cho `_validate_number`.**
Số đường độc lập tuyến tính tối thiểu để phủ cơ sở – cận dưới số ca của basis path testing; cũng là thước đo độ khó bảo trì (> 10 nên tách hàm). `_validate_number`: E = 13, N = 11 → 13 − 11 + 2 = 4; 3 nút quyết định → 3 + 1 = 4; 3 miền kín + 1 miền ngoài = 4; radon = 4. Bốn đường P1–P4 có bốn ca trong KIEM_THU 3.4.

**Q3.5. Vì sao `apply_decision` bản vẽ ra V(G) = 9 mà radon ra 15?** (bắt buộc)
Bản vẽ là CFG **mức câu lệnh**: 8 quyết định D1..D8 → 8 + 1 = 9, khớp E − N + 2 = 28 − 21 + 2 = 9. radon tính **mức điều kiện con**: mỗi toán tử `and`/`or` là một điểm quyết định thêm (ngắn mạch sinh nhánh riêng). D3 có 1 `or`, D4 1 `and`, D5 1 `and` + 2 `or`, D6 1 `and` = 6 toán tử → 8 + 6 + 1 = 15 (`docs/20-test-design/cfg/CFG.md`, KIEM_THU 3.4). Nhóm giữ cả hai số và giải thích, không "chỉnh" bản vẽ cho khớp công cụ.

**Q3.6. Đếm điều kiện ghép thế nào cho đúng? Muốn phủ 15 đường thì cần gì?**
Quy tắc: điều kiện có k toán hạng nối bằng `and`/`or` đóng góp k điểm quyết định (tức k − 1 điểm thêm ngoài chính `if`); `a if c else b` tính 1. Phủ đủ 15 đường mức điều kiện cần thêm ca cho từng toán hạng ngắn mạch, ví dụ D5 `quantity_issue is None and (A or B or C)` với `True` (sai kiểu), `0`, `101` – chính là R8, R6, R7 đang có trong bảng quyết định. `cfg_check.py` kiểm lại tự động cả E − N + 2, số quyết định + 1 và radon.

**Q3.7. Bảng quyết định 13 cột mà chỉ cần 9 đường cơ sở – thừa không?**
Không thừa. 9 đường B1–B9 phủ cấu trúc; 4 cột còn lại (R4 mã chỉ có khoảng trắng, R7 số 101, R8 `True`, R12) đi lại đường đã có nhưng là giá trị biên/điều kiện con khác. Hộp đen bổ sung cho hộp trắng chứ không trùng lặp.

**Q3.8. Vì sao không lật riêng được D7, D8?**
Chúng phụ thuộc dữ liệu vào quyết định trước: D7 đúng khi và chỉ khi D2..D6 đã thêm lý do; D8 đúng khi có `invalid_quantity`. Đường chỉ lật D7 là không khả thi, nên chọn B9 lật cùng lúc D3, D4, D6; `cfg_check.py` xác nhận hạng ma trận đường–cạnh = 9 (9 đường độc lập tuyến tính).

**Q3.9. Vì sao dùng coverage nhánh thay vì lệnh?**
`if` không có `else` có thể đạt 100% lệnh mà chưa từng đi nhánh sai. Ví dụ thật ở M11.5: HTTP 600 rơi vào nhánh "4xx khác" của bảng HTTP status → `error_type` chỉ lộ ra khi đo nhánh. Mục tiêu: worker lệnh và nhánh > 90%, 3 hàm có CFG 100% đường cơ sở, Commerce ≥ 90% 4 chỉ số (KIEM_THU 3.5).

---

## 4. Cài đặt 5 loại test

### Khái niệm cốt lõi
- **Unit:** một đơn vị (hàm/lớp) cô lập, phụ thuộc thay bằng mock/stub/fake.
- **Integration:** nhiều thành phần thật ghép lại (DB thật, service thật); bắt lỗi giao diện giữa các phần.
- **API test:** gửi request HTTP, kiểm status/body/header; **contract test** kiểm định dạng message giữa hai service.
- **UI/E2E:** điều khiển trình duyệt như người dùng; E2E thật đi xuyên UI → API → DB.
- **Performance/Load:** đo thời gian phản hồi (p50/p95/p99), thông lượng, tỉ lệ lỗi dưới tải; ngưỡng đạt/không đạt khai báo trước.
- **Test double:** dummy, stub, spy, mock, fake.

### Câu hỏi
**Q4.1. pytest tương ứng JUnit thế nào?** (bắt buộc)
Cùng họ xUnit; dự án dùng Python/TypeScript nên chọn framework của chính ngôn ngữ đó.

| JUnit 5 | pytest (worker) | Vitest (Commerce) |
|---|---|---|
| `@Test` | hàm `test_*` | `it(...)` / `test(...)` |
| `@BeforeEach` / `@AfterEach` | fixture (`yield` để dọn) | `beforeEach` / `afterEach` |
| `@BeforeAll` | fixture `scope="session"`/`"module"` | `beforeAll` |
| `@ParameterizedTest` + `@ValueSource`/`@CsvSource` | `@pytest.mark.parametrize` (id đọc được: mã lớp EP, mã cột DT) | `it.each` |
| `assertEquals` / `assertTrue` | `assert a == b` (pytest viết lại assert để in chi tiết) | `expect(a).toBe(b)` |
| `assertThrows` | `pytest.raises` | `expect(...).toThrow` / `rejects` |
| `@Tag` / `@Disabled` | marker (`@pytest.mark.<tên>`) / `skip` | `describe` theo thư mục / `it.skip` |
| Mockito | `unittest.mock`, `monkeypatch` | `vi.fn`, `vi.mock` |

Ví dụ: `test_decision_table.py::test_apply_decision_table[R2]` là một ca của `@ParameterizedTest` với id cột R2.

**Q4.2. Unit test của nhóm cô lập phụ thuộc thế nào?**
Worker: `conftest.py` chặn socket, `time.sleep`, xoá `GEMINI_API_KEY`; client AI dùng HTTP giả. Test `main()` của `sqs_worker` giả `boto3` qua `sys.modules` và cho `run_once` ném ngoại lệ để thoát vòng lặp vô hạn – kiểm được region và thứ tự kiểm cấu hình mà không chạm AWS. Commerce unit mock `pg`, nên không bắt được lỗi SQL – để cho integration (KIEM_THU 4.1).

**Q4.3. Integration test khác unit test của consumer thế nào?**
Unit mock pg và tự dựng payload; integration dùng Postgres 16 thật và payload là output thật của service kia. Nó tìm ra điều unit không thấy: self-heal của `AiResultsConsumerJob` bỏ qua `reason_codes`, 4 ca ra đơn sai (TD-18). Commerce integration 467 ca (C10), nằm trong 1724 của CI `50645296882`.

**Q4.4. Golden file là gì, nhóm dùng thế nào?** (bắt buộc)
Golden file là output "chuẩn" được lưu thành file và so sánh/đưa vào test. Ở commit `fb04675` (M11.3): `services/ai-worker/scripts/generate_golden.py` chạy `process_comment_event(use_ai=False)` bọc bằng đúng hàm `_result_message` của Lambda, sinh 8 file `services/commerce/tests/fixtures/ai-worker-golden/*.json` (`valid-order`, `several-sizes`, `several-colors`, `several-codes`, `conditional`, `no-purchase`, `quantity-zero`, `quantity-101`); `ai-worker-golden.integration.test.ts` đưa cùng file vào **cả hai** consumer (`ConsumeAiResultsJob`, `AiResultsConsumerJob`) với DB thật. Guard hai phía: `test_golden_files.py` đỏ nếu đổi worker mà quên sinh lại file. Không viết tay JSON vì đó chính là cách D-17 lọt qua (contract đúng theo người viết, sai theo code).

**Q4.5. Vì sao golden lúc đầu xanh mà vẫn có lỗi?**
Dữ liệu test: sản phẩm chỉ có biến thể "mặc định" nên ca "size M hay XL" dừng ở bước kiểm biến thể, không tới self-heal. Dữ liệu test phải giống điều kiện mà lỗi xảy ra (sản phẩm nhiều size) – một dạng "test pass vì sai lý do". Sau khi sửa dữ liệu, lượt M11.3: 13 pass + 4 expected fail; hiện 21/21 pass (thêm 4 ca message hỏng ở M11.8).

**Q4.6. Playwright so với Selenium, vì sao chọn Playwright?** (bắt buộc)
Selenium WebDriver điều khiển trình duyệt qua driver riêng, phải tự viết explicit wait và tự dựng Grid/báo cáo. Playwright: **auto-wait** (`expect(locator)` tự chờ phần tử sẵn sàng → ít flaky), **chặn request mạng ngay trong test** (`page.route`, dùng cho fixture `stubApi()` nên UI test chạy CI không cần backend), **browser context** cô lập mỗi test như một hồ sơ trình duyệt mới (nhanh hơn mở trình duyệt mới), giả lập thiết bị (dự án `mobile` Pixel 7) và **trace viewer** xem lại từng bước kèm request/response. Tương ứng: `WebDriver` ↔ `page`; `By.xpath` ↔ `getByRole`/`getByText`; `WebDriverWait` ↔ auto-wait; Selenium Grid ↔ `workers` + `projects` (KIEM_THU 4.4).

**Q4.7. UI test có stub và E2E thật khác nhau ở đâu, sao cần cả hai?**
Stub (`apps/web/tests/*.spec.ts`, 20 spec) kiểm UI với mọi phản hồi kể cả lỗi hiếm, nhanh, chạy CI. E2E thật (`apps/web/e2e/auth-real.spec.ts`, 2 ca) kiểm hợp đồng UI ↔ API ↔ DB (tên trường, mã lỗi 401, CORS, migrate) – thứ stub không phát hiện được. "Không stub" được kiểm bằng code: `afterEach` khẳng định mọi request `/api/` tới `localhost:8100`, token kiểm bằng `POST /api/auth/refresh` lên chính backend; config E2E riêng `retries: 0` (retry sẽ giấu flaky), trace bật.

**Q4.8. Vì sao k6 bắn vào Commerce chứ không vào worker?** (bắt buộc)
Worker là Lambda nhận message từ SQS, **không có endpoint HTTP** để k6 gọi; điểm chịu tải giờ cao điểm là API Commerce nhận comment và trả sản phẩm/bình luận. Worker đo riêng bằng `scripts/bench_offline.py` gọi thẳng `process_comment_event(use_ai=False)`: p95 1.047 ms, 2157 comment/s một luồng (B1) – nút thắt nằm ở Commerce/AI chứ không ở regex. Ngưỡng k6 (p95 < 500 ms, lỗi < 1%, check `201` > 99%) commit ở `c7a0719` **trước** lần chạy đầu.

**Q4.9. k6 so với JMeter? Làm sao tránh "số đẹp giả"?**
JMeter dựng kịch bản bằng GUI lưu XML khó review; k6 viết bằng JavaScript, `thresholds` khai báo trong script nên k6 tự trả mã lỗi khi trượt (Thread Group ↔ `scenarios`, Assertion ↔ `check`). Chống số giả: `setup()` đưa phiên về `live` và kiểm lại (comment vào phiên không live bị từ chối nhanh); nội dung comment khác nhau mỗi lượt (tránh bộ chống trùng 2 s); preload `perf/no-aws.cjs` để không đẩy comment vào SQS thật. Lượt thử đầu dừng do 409 `MerchantAlreadyLiveError` được loại – k6 vẫn in ✓ khi không có mẫu nào, phải đọc số request.

**Q4.10. API test dùng gì, sao không dùng Postman?**
Supertest + Vitest (13 file `tests/api/**`, 192 ca – C10) gọi app Express **trong process**, không cần mở cổng, chạy cùng `npm run test:coverage` nên được tính coverage; Postman cần server chạy sẵn và không đóng góp coverage. Worker không có HTTP nên "API" của nó là hợp đồng message – `test_contracts.py` so envelope với bản sao schema zod của Commerce (tìm ra D-17, D-18).

---

## 5. Kết quả

### Khái niệm cốt lõi
- **Pass / Fail / Skip / Expected fail / Flaky:** flaky = cùng code, lúc đỏ lúc xanh; expected fail = test ghi nhận lỗi đã biết.
- **Coverage report:** số đo đã chạy, không phải số lỗi còn lại.
- **Mutation score:** tỉ lệ mutant (bản code bị sửa nhỏ có chủ đích) bị test "giết" (làm test đỏ).
- **Percentile (p95):** 95% request nhanh hơn giá trị này; trung bình che đuôi chậm.
- **Severity vs priority:** severity = mức nghiêm trọng của hậu quả (góc kỹ thuật/người dùng); priority = mức khẩn cấp phải sửa (góc kinh doanh/lịch). Hai trục độc lập.
- **Defect lifecycle:** mới → xác nhận → sửa → kiểm lại → đóng (hoặc hoãn / không sửa).

### Câu hỏi
**Q5.1. `it.fails` / `xfail(strict=True)` là gì, sao tách cột riêng?** (bắt buộc)
Là test ghi lỗi đã biết chưa sửa: Vitest `it.fails` pass khi thân test **ném lỗi**; pytest `xfail` mong test fail. Test "xanh" nghĩa là lỗi **vẫn còn**, nên gộp vào pass sẽ giấu lỗi – báo cáo tách cột "Expected fail" (KIEM_THU 5.1). `strict=True` biến XPASS (test bất ngờ pass) thành **fail**: khi lỗi được sửa, test tự đỏ buộc gỡ nhãn, tránh nhãn lỗi thời. Lịch sử: worker `xfail(strict=True)` cho D-14, D-15 và 6 ca D-17; Commerce `it.fails` 4 ca golden TD-18 (M11.3), gỡ ở `4db5de7`; hiện 0 expected fail.

**Q5.2. Coverage Commerce là 47% hay 94%?** (bắt buộc)
47.55% là báo cáo V8 gốc trên Windows: mỗi file bị đếm **hai lần** với đường dẫn `e:\…` và `E:\…` (khác hoa/thường ký tự ổ đĩa, 135 file), một bản 0%, nên tổng sai và lệnh thoát mã 1 vì ngưỡng. Gộp theo đường dẫn chữ thường bằng `node scripts/testdocs/merge_coverage_case.cjs <coverage-final.json>` (istanbul-lib-coverage) ra local C10: lệnh 95.11%, nhánh 90.13%, hàm 96.14% – chỉ tham khảo. Số chính thức là CI Linux run `50645296882`: lệnh 94.14%, nhánh 90.29%, hàm 96.58%, dòng 94.14%. Lấy CI vì Linux phân biệt hoa/thường nhất quán (không đếm đôi), chạy Node 22 như cổng chặn thật, tái lập được và ai cũng xem được log.

**Q5.3. Coverage 100% có nghĩa là không còn bug?** (bẫy)
Không. Coverage chỉ nói code **đã chạy**, không nói test **kiểm đúng**: một test không có assert vẫn cho 100%. Ví dụ thật: `intent_policy.py` nhánh 46/46 (100%) nhưng D-16, D-17 là lỗi về **đặc tả** (biên của bên nhận); `sqs_worker.py` 9/10 nhánh vẫn còn lỗi mở D-09. Coverage cũng không thấy lỗi thiếu code (nhánh không tồn tại thì không đo được).

**Q5.4. Mutation score 94.1% là gì?** (bẫy)
mutmut tạo 764 mutant trên `parse_intent.py` + `intent_policy.py` (đổi `<` thành `<=`, đổi hằng, xoá lệnh…); 717 bị test giết, 47 sống, 2 timeout. Điểm thường 94.1% = (717 + 2 timeout)/764; điểm chặt 93.8% = 717/764 sau khi chạy lại 2 timeout đều sống (TEST_PLAN phụ lục F, commit `d6c8163`). Cả 47 mutant sống đã phân loại (chỉ đổi log, tương đương, nhánh chết…). Bài học D-20: số 97.1% cũ không tái lập được vì timeout khi máy bận → báo cả hai điểm.

**Q5.5. Vì sao dùng p95? Kết quả k6 local nói gì về production?**
Trung bình che đuôi chậm: POST comment p95 340.63 ms nhưng max 647.09 ms (K1). k6 K1: 57 455 request, 0 lỗi, 7/7 ngưỡng đạt; p95 products 245.52 ms, comments 178.03 ms, POST 340.63 ms. Chỉ nói năng lực Commerce + Postgres trên một máy dev (không SQS/Lambda/Gemini, Node 20, k6 qua mạng ảo Docker) – dùng làm mốc so sánh hồi quy, không phải cam kết SLA.

**Q5.6. Test `customer-livestream.spec.ts:647` là fail hay flaky, xử lý thế nào?** (bẫy)
Run `50644459573` (`2904aa5`) test fail **cả 2 lượt** (lượt đầu + retry) → job Web Playwright đỏ: đó là **FAIL**, không được gọi là flaky. Trên 7 run của PR #103 test đỏ lượt đầu ở 5 run, cùng dòng 681 (thẻ "Đã giữ hàng cho bạn" không hiện sau khi phát `liveorder:order_detected`); 4 run xanh chỉ nhờ `retries: 1`. Nguyên nhân (log CI + đọc code, không có trace): race trong test – event phát ngay sau `page.goto`, trước khi listener (phụ thuộc `currentUser` nạp sau hydrate) được gắn. Đã ghi **D-26** (Thấp, mở – lỗi test, chưa có bằng chứng lỗi sản phẩm); **không** tăng retry, không xoá test, không sửa code đợt này; đề xuất chờ trang sẵn sàng trước khi phát event (KIEM_THU 5.1). Bài học: "xanh sau retry" không phải pass – phải đọc lượt đầu.

**Q5.7. TD-17 là gì? Đã có DLQ sao còn phải sửa?** (bắt buộc)
TD-17: consumer Commerce gặp kết quả AI sai schema (ví dụ `quantity` > 100, `event_id` không phải UUID) thì ném lỗi, không xoá message → SQS giao lại tới `maxReceiveCount`. DLQ chỉ là lưới an toàn **sau** N lần giao lại: mỗi lần vẫn tốn một lượt xử lý, không có dòng `purchase_requests` nên khách thấy "đang xử lý" vô hạn, và DLQ không phân biệt lỗi tự khỏi với lỗi không bao giờ khỏi; hơn nữa DLQ/redrive của queue chưa được xác minh (TD-13, cần duyệt infra). Sửa ở `2ebc2a9` (M11.8): `SyntaxError`/`ZodError` → ghi `REJECTED` lý do `INVALID_AI_RESULT` (nếu ID là UUID và phiên tồn tại) rồi **xác nhận (xoá)** message; lỗi DB/mạng vẫn ném ra để SQS giao lại. Consumer thứ hai chỉ xoá, không ghi REJECTED (giới hạn còn lại, TECH_DEBT TD-17).

**Q5.8. Severity khác priority thế nào? Ví dụ TD-20 và D-22.** (bắt buộc)
TD-20 (reconciler Zero-Drop tạo đơn từ comment thô, không đọc `reason_codes`): **severity Cao** (có thể tạo đơn cho comment worker đã hỏi lại – cùng hậu quả TD-18) nhưng **priority Thấp**, leader chốt **không sửa** 2026-12-20: đánh đổi có chủ đích của Zero-Drop – thà tạo nhầm đơn (người bán còn huỷ được) còn hơn mất đơn của khách đã chốt; đưa vào Hướng mở rộng (TECH_DEBT TD-20). D-22 (Commerce log nội dung comment ở mọi môi trường): DEFECTS.md ghi mức độ **Cao**; sổ lỗi không có cột priority riêng, nhưng lỗi được sửa ngay trong M11.7 (2026-12-20) cùng TD-16, D-24 – tức được xử lý như priority cao vì vi phạm riêng tư không có lợi ích nào để đánh đổi. Hai ví dụ cho thấy cùng severity Cao mà priority khác nhau.

**Q5.9. Đổi kỳ vọng 4 test cũ có phải "sửa test cho xanh"?** (bắt buộc)
Không: cả 4 test cũ **khẳng định chính hành vi lỗi**, và yêu cầu mới (TD-18, TD-17) có trước khi đổi; mỗi chỗ đổi có chú thích mã TD trong code.
- `4db5de7` (TD-18), `tests/unit/orders/ai-results-consumer.job.test.ts` – "khôi phục đơn hàng khi nhận diện dạng 'Chốt mã số 1 số lượng: 3' …": cũ dùng `reason_codes: ["missing_variant"]` mà vẫn kỳ vọng ra đơn (đúng lỗi TD-18) → đổi sang `uncertain_intent`, reason duy nhất còn được phép; ca `missing_variant` giờ là ca bị chặn trong `self-heal-reason-codes.test.ts`.
- `2ebc2a9` (TD-17), `ai-results-consumer.job.test.ts` – "handles malformed message JSON gracefully without crashing": cũ `processed` = 0 (message không bị xoá, quay lại tới DLQ) → `processed` = 1 và `send` được gọi 2 lần (lần 2 là `DeleteMessageCommand`).
- `2ebc2a9`, `tests/unit/orders/consume-ai-results.test.ts` – "rejects a malformed result before querying the database" và "rejects smoke-test IDs that cannot identify a real session and customer": cũ `rejects.toThrow()` (ném lỗi → giao lại mãi) → `resolves.toBeUndefined()` (job xoá message); vẫn giữ `pool.query` không được gọi.
Phần khẳng định an toàn (không tạo đơn, không chạm DB) được giữ nguyên.

**Q5.10. Có bao nhiêu lỗi, phân bố thế nào?**
27 lỗi D-01..D-27 (DEFECTS.md): Cao 11 (10 sửa, D-27 mở), Trung bình 7 (sửa cả 7 – D-25 sửa 2026-12-21), Thấp 9 (5 sửa, D-09/D-23/D-26 mở, D-18 chuyển TD-19) – tổng 22 sửa, 4 mở, 1 chuyển. TD-20, TD-21 là nợ kỹ thuật, không tính vào 27. Kỹ thuật → lỗi: EP (D-14, D-15), BVA (D-16), contract (D-17, D-18), package (D-19), mutation (D-20, D-21), golden (TD-18), grep log (D-24), đọc code cấu hình (D-27).

**Q5.11. Các lượt đỏ trong đêm có bị giấu không?**
Không. C1 (11 fail – dữ liệu tồn đọng), C3–C5 (1–6 fail), C8 (1 fail – outbox `dueInSeconds` −1.82 khi lượt coverage chạy chậm) được giữ trong KIEM_THU 5.1 và ghi thành D-23 (test phụ thuộc DB/tải máy); không ngưỡng nào bị sửa. Lần đầu E2E đỏ do locator khớp thêm route announcer rỗng của Next.js – lỗi script; sửa locator, giữ nguyên điều kiện, chạy lại 3 lượt mới và ghi cả lần đỏ.

---

## 6. Kết luận

### Khái niệm cốt lõi
- **Test Summary Report:** đối chiếu kết quả với tiêu chí ra, đánh giá chất lượng, rủi ro còn lại, khuyến nghị.
- **Rủi ro tồn đọng (residual risk):** lỗi đã biết chưa sửa và phần không kiểm phải nêu rõ, kèm lý do.
- **Bài học (lessons learned):** rút từ lỗi thật để đổi quy trình, không chỉ sửa một chỗ.

### Câu hỏi
**Q6.1. Hệ thống đạt tiêu chí ra chưa? Đánh giá chất lượng ra sao?**
Đạt 0 fail ở Worker 1140 và Commerce 1724; Web **chưa đạt ổn định** (CI `50644459573` có 1 fail – D-26; `50645296882` 361 passed + 13 skip), coverage worker 95.4% / 91.3% (W4), Commerce 94.14% / 90.29% (CI), k6 7/7 ngưỡng, E2E thật xanh 3 lượt liên tiếp. Điểm yếu: nhánh Commerce chỉ dư 0.29 điểm so với cổng, TD-20 còn đó, D-27 (khoá ký mặc định, fail-open, Cao, mở), D-23, chưa kiểm AI/AWS thật – đủ cho demo và staging có giám sát, chưa đủ an toàn production khi reconciler bật (KIEM_THU 6.1).

**Q6.2. Kỹ thuật nào hiệu quả nhất với lỗi mức Cao?**
Đặt biên của bên nhận cạnh bên gửi (D-16/D-17) và test liên service bằng output thật (TD-18): mỗi service tự đúng, ghép lại mới sai. Unit test hai phía đều xanh nhưng không thấy lỗi ghép nối.

**Q6.3. Bài học về `skip` và số đo?**
`skip` không mã lỗi che lỗi (D-07, D-10, D-11) → dùng `it.fails`/`xfail(strict=True)`. Số đo phải tái lập được: mutation 97.1% chỉ là may mắn khi máy bận (D-20), coverage Windows 47.55% sai vì đếm đôi – nên số chính thức lấy từ CI, số local luôn kèm cách đo. Lỗi riêng tư phải rà theo mẫu: grep toàn bộ `console.*` khi sửa D-22 mới thấy thêm 6 dòng (D-24).

**Q6.4. D-25 lộ token – học được gì?** (bẫy)
Summary k6 (`k6-load-summary.json`, `k6-smoke-summary.json`, commit `526499b`) ghi nguyên `setup_data` gồm 2 JWT local và đã push; Gitleaks trong CI chặn PR. Xử lý ở `2904aa5`: thay token ở HEAD bằng `[REDACTED-D-25]` và allowlist đúng 2 dấu vân tay trong `.gitleaksignore`; token **vẫn còn trong lịch sử**. Xử lý (2026-12-21): **không viết lại lịch sử** (không force push); 2 token đã hết hạn (exp 2026-12-21 00:37); khoá ký staging tách riêng khỏi khoá local – staging lấy `SECRET_KEY` từ `random_password` của Terraform → SSM → task ECS (theo cấu hình hạ tầng trong repo; chưa kiểm drift trên AWS). Chặn tái diễn (D-25 → **Đã sửa** 2026-12-21): `handleSummary` của script k6 bỏ `setup_data` và không ghi file nếu còn chuỗi dạng JWT; xoá khối `setup_data` khỏi 2 file ở HEAD; `scripts/testdocs/check_no_jwt_in_results.mjs` quét `docs/30-test-execution/` (build gói nộp gọi trước). **Bài học: lộ secret → xoay khoá, không xoá lịch sử** – token đã push coi như đã lộ (fork, bản clone, cache có thể giữ), viết lại lịch sử không thu hồi được mà còn phá lịch sử của người khác; việc đúng là vô hiệu hoá (xoay khoá ký / thu hồi / chờ hết hạn). Ngoài ra: kết quả test cũng là dữ liệu nhạy cảm – quét secret trước khi commit, không commit trace/summary chưa lọc (trace E2E vì thế giữ ngoài repo). Khi xác nhận khoá ký lại tìm ra D-27 (Q6.8).

**Q6.5. Hướng mở rộng là gì?**
TD-20: ghi khoá `ai-comment-<id>` ngay khi nhận kết quả AI; reconciler chỉ tạo đơn cho comment chưa có kết quả sau ngưỡng dài hơn độ trễ worker hoặc đẩy lại vào queue; thêm golden "reconciler chạy trước kết quả AI". Ngoài ra: sửa D-27 (fail-closed cho khoá ký), D-23; TD-21 (state Terraform giữ khoá dạng rõ); system test trên staging khi được duyệt (SQS/Lambda thật, DLQ – TD-13); E2E luồng comment → đơn và đưa E2E vào CI; đo coverage worker trong CI; tăng biên nhánh Commerce (KIEM_THU 6.3).

**Q6.6. Vì sao không làm E2E luồng đặt hàng?**
Luồng đó cần SQS và AI Worker; quy tắc không dùng AWS thật. Phần đó được phủ bằng integration golden (output thật của worker → 2 consumer Commerce → DB thật), còn E2E thật chỉ phủ luồng xác thực. Đây là giới hạn ghi rõ, có trong Hướng mở rộng.

**Q6.7. Vì sao không sửa TD-20 khi đã biết severity Cao?**
Zero-Drop là tính năng có chủ đích; đổi nó là quyết định nghiệp vụ của chủ Commerce/leader, không phải của người kiểm thử. Leader đã chốt (2026-12-20) priority Thấp với lý do đánh đổi rõ ràng; người kiểm thử làm đúng vai trò: phát hiện, ghi nhận, đánh giá rủi ro, đề xuất – không tự ý sửa vượt quyền.

**Q6.8. D-27 – khoá ký mặc định là lỗi gì, sao xếp Cao mà không sửa?** (bẫy)
`services/commerce/src/config.ts:179-181`: thiếu `SECRET_KEY` thì dùng chuỗi cố định `change-me-use-a-long-random-string-in-production` – chuỗi này nằm trong repo public. Chặn ở `config.ts:183-188` chỉ chạy khi `NODE_ENV === "production"`, nên ở mọi môi trường khác server vẫn khởi động với khoá ai cũng biết → kẻ xấu tự ký được token cho user bất kỳ. Đó là **fail-open** (thiếu cấu hình thì "mở cửa"). Staging hiện chưa dính vì `services/commerce/Dockerfile:11` đặt `ENV NODE_ENV=production` (task ECS không đặt) – an toàn phụ thuộc một dòng ở chỗ khác. Thêm: chặn chỉ kiểm độ dài ≥ 32, chuỗi mẫu dài 48 nên vẫn lọt. Xếp **Cao** vì hậu quả là giả mạo danh tính; **không sửa** vì quy tắc đợt này không sửa code ứng dụng – người kiểm thử ghi lỗi + đề xuất (fail-closed: thiếu khoá thì không khởi động trừ dev/test; từ chối chuỗi mẫu; đặt `NODE_ENV` trong task ECS; thêm unit test cho config). Đã kiểm luôn so chữ ký: `auth-token.service.ts:64-70`, `auth.middleware.ts:36-42` dùng `timingSafeEqual` → không có lỗi timing attack.

---

## Phụ lục – Quyết định theo mốc (đêm 2026-12-19 → 20)

Giữ lại để trả lời câu "vì sao làm vậy". Số trong ngoặc là ảnh chụp tại thời điểm đó.

| Mốc | Quyết định | Lý do |
|---|---|---|
| 0 – Chuẩn hoá docs | Xếp thư mục theo artefact, đánh số theo vòng đời; `git mv` không copy; RTM giữ trong TEST_PLAN phụ lục D | Người chấm tìm đúng artefact; giữ lịch sử `git log --follow`; giữ test `test_traceability_references_exist`. Lúc đó pytest 1108 passed, 0 link hỏng mới |
| 1 – Test case + RTM (M11.1) | Sinh xlsx bằng script từ `cases.py`; cột thực tế lấy từ file kết quả chạy; 80 ca đại diện, không chép hết ~2 800 test | Bảng không thể trỏ tới test đã đổi tên; không có "Pass" gõ tay; mỗi kỹ thuật và mỗi loại test đều có ca |
| 2 – Hiệu năng (M11.2) | Commit ngưỡng trước (`c7a0719`); preload `perf/no-aws.cjs`; `setup()` kiểm phiên `live`, comment khác nhau mỗi lượt | Ngưỡng đặt sau luôn đạt; `.env` có URL SQS thật – log xác nhận "SQS Queue mode: SIMULATION"; tránh đo đường lỗi |
| 3 – Golden (M11.3, `fb04675`) | Golden = output thật worker; guard hai phía; lỗi đã biết ghi `it.fails` kèm mã TD | JSON viết tay là cách D-17 lọt; staging chạy consumer thứ hai; khi sửa TD-18, `it.fails` tự đỏ buộc gỡ nhãn |
| 4 – CFG (M11.4) | Chọn 3 hàm vẽ được tay (V(G) 4, 9, 5), không vẽ `guard_comment` (radon 28); tính V(G) 3 cách + hạng ma trận; giữ chênh 9 ↔ 15 và giải thích | CFG để chứng minh phương pháp, hàm lớn đã phủ bằng nhánh + mutation; số khớp mà đường không độc lập thì tập ca vẫn thiếu |
| 5 – Coverage worker (M11.5) | Không loại script mới khỏi phép đo (mẫu số 402 → 424); chọn nhánh có giá trị (bảng HTTP status → `error_type`, biên 599/600); test `main()` không chạm AWS | Đổi phạm vi đo sau khi thấy số là "dời cột gôn"; sai `error_type` là mất đơn hoặc spam Gemini. Nhánh cố ý không phủ: `__main__` của `sqs_worker`, 2 nhánh `parse_intent` chỉ chạy trong ZIP, `prompt_text` |
| 6 – E2E không stub (M11.6) | Thư mục `e2e/` và config riêng; `retries: 0`, trace `on`; kiểm "không stub" bằng code | Ca thật cần Postgres + Commerce nên không trộn vào CI; retry giấu flaky; thấy UI chuyển trang chưa chứng minh dữ liệu vào DB |
| 7 – TD-18, log riêng tư (M11.7, `4db5de7`) | Allowlist `{uncertain_intent, missing_action_keyword}` cho self-heal; grep toàn bộ log (tìm thêm D-24); không sửa reconciler, ghi TD-20 | Reason mới mặc định bị chặn; lỗi riêng tư rà theo mẫu, test dùng chuỗi `PRIVACYMARK` + spy mọi `console.*`; đổi Zero-Drop vượt quyền |
| 8 – TD-17 poison message (M11.8, `2ebc2a9`) | Phân loại lỗi theo khả năng tự khỏi; chỉ ghi REJECTED khi ID là UUID và phiên tồn tại; chỉ lưu đường dẫn + mã lỗi Zod (`intent.quantity:too_big`) | Gộp chung thì mất đơn hoặc kẹt queue; ID sai kiểu làm INSERT lỗi → lại bị giao lại; thông điệp Zod có thể chứa nội dung comment |
| 9 – Báo cáo KIEM_THU | Mỗi số gắn mã lượt chạy; giữ các lượt đỏ (C1, C3–C5, C8, E0); không đo lại mutation trong đêm | Tra được bằng chứng; lượt đỏ là bằng chứng của D-23 và cho thấy không nới ngưỡng; đo lại chiếm máy làm lệch các phép đo khác (D-20) |

---

## Phụ lục N – Giải thích cho người mới (có ví dụ đời thường)

Năm khái niệm hay bị hỏi khi nói về D-25, D-26, D-27. Mỗi mục: ý chính → ví dụ đời thường → gắn với dự án.

**N1. JWT và khoá ký là gì?**
- *Ý chính:* JWT (JSON Web Token) là một "thẻ" server phát cho người dùng sau khi đăng nhập. Thẻ gồm 3 phần nối bằng dấu chấm: `header.payload.chữ_ký`. Payload ghi "đây là user số 2, hết hạn lúc 00:37" – ai cũng đọc được (chỉ là base64, **không mã hoá**). Chữ ký được tính từ header + payload bằng một **khoá bí mật** chỉ server biết (HMAC-SHA256). Khi nhận thẻ, server tính lại chữ ký bằng khoá của mình; khớp thì tin, lệch thì từ chối.
- *Ví dụ đời thường:* vé xem phim có in tên phim, giờ chiếu (ai cũng đọc được) và **con dấu nổi** của rạp. Nhân viên soát vé không cần gọi về quầy – chỉ cần thấy con dấu thật. Khoá ký chính là **cái máy đóng dấu**: ai có máy thì tự in được vé thật cho suất bất kỳ.
- *Trong dự án:* Commerce ký token bằng `SECRET_KEY` (`auth-token.service.ts`), kiểm ở `auth.middleware.ts`. D-25 lộ 2 **vé** (đã hết hạn) – thiệt hại có giới hạn. D-27 nguy hiểm hơn: thiếu `SECRET_KEY` thì server dùng **máy đóng dấu mà ai cũng có bản sao** (chuỗi mặc định trong repo public).

**N2. Fail-open và fail-closed khác nhau thế nào?**
- *Ý chính:* khi có trục trặc (thiếu cấu hình, mất điện, lỗi kiểm tra), hệ thống **fail-open** chọn "cho qua", **fail-closed** chọn "chặn lại". Với bảo mật, mặc định phải là fail-closed.
- *Ví dụ đời thường:* cửa từ ở văn phòng khi mất điện. Cửa **thoát hiểm** nên fail-open (mất điện thì mở để người chạy ra). Cửa **kho tiền** phải fail-closed (mất điện thì khoá chặt). Nếu lắp nhầm kiểu cửa thoát hiểm cho kho tiền, cứ cắt điện là vào được.
- *Trong dự án:* `config.ts` viết "nếu là production mà thiếu khoá thì dừng" – tức là **mọi trường hợp khác đều cho chạy** với khoá công khai → fail-open (D-27). Bản fail-closed viết ngược lại: "thiếu khoá thì dừng, **trừ khi** đang ở dev/test". Khác nhau ở chỗ: quên đặt `NODE_ENV` thì bản cũ mở cửa, bản mới vẫn khoá.

**N3. Timing attack là gì, vì sao phải dùng `timingSafeEqual`?**
- *Ý chính:* so sánh chuỗi thông thường dừng ngay ở ký tự sai đầu tiên. Đoán đúng càng nhiều ký tự đầu thì so càng lâu (dù chỉ vài nano giây). Kẻ tấn công gửi rất nhiều lần, đo thời gian, và đoán dần **từng ký tự** của chữ ký đúng. `crypto.timingSafeEqual` luôn so hết mọi byte nên thời gian không lộ gì.
- *Ví dụ đời thường:* ổ khoá số kiểu cũ: xoay đúng một vòng số thì nghe "tách" một tiếng. Kẻ trộm không cần biết cả mã – nghe tiếng từng vòng là mở được. Ổ khoá tốt thì vòng đúng hay sai đều im lặng như nhau.
- *Trong dự án:* đã đọc (chỉ đọc) `auth-token.service.ts:64-70` và `shared/auth/auth.middleware.ts:36-42`: tính chữ ký mong đợi bằng `createHmac`, so độ dài trước (độ dài HMAC-SHA256 cố định 32 byte, không bí mật), rồi `timingSafeEqual` → **đúng cách, không ghi lỗi**.

**N4. Vì sao `retry` có thể che một race condition? (D-26)**
- *Ý chính:* race condition = kết quả phụ thuộc **việc nào xảy ra trước** giữa hai việc chạy song song. Khi test tự chạy lại (retry), lần hai thường may mắn đúng thứ tự, test xanh, CI xanh – lỗi bị gọi nhầm là "flaky" và không ai sửa.
- *Ví dụ đời thường:* bạn gọi điện cho người bạn **trước khi** họ kịp bật máy; cuộc gọi bị nhỡ. Gọi lại lần hai thì máy đã bật, nghe được. Nếu chỉ nhìn "lần hai thành công" bạn sẽ nghĩ đường dây chập chờn, trong khi thật ra **bạn gọi quá sớm** – lần nào máy bật chậm là nhỡ tiếp.
- *Trong dự án:* `customer-livestream.spec.ts:647` phát event `liveorder:order_detected` ngay sau `page.goto("/")`, trong khi listener chỉ gắn sau khi trang hydrate và nạp `currentUser`. Event đến sớm bị bỏ, thẻ giữ hàng không hiện. `retries: 1` làm 4 run "xanh nhờ retry"; run `50644459573` đỏ cả 2 lượt mới lộ ra đây là **fail**. Cách sửa đúng: chờ trang sẵn sàng rồi mới phát event (như test dòng 38), không tăng số retry.

**N5. Lộ secret: vì sao "xoay khoá", không phải "xoá lịch sử"?**
- *Ý chính:* thứ đã push lên repo public phải coi như **đã bị copy** (fork, clone, cache, bot quét secret chạy trong vài phút). Viết lại lịch sử Git (force push) chỉ xoá bản trên server của mình, không thu hồi được bản người khác đã có, lại phá lịch sử của cả nhóm. Việc đúng là làm cho thứ bị lộ **hết giá trị**: xoay (thay) khoá ký, thu hồi token, hoặc xác nhận token đã hết hạn – rồi chặn tái diễn.
- *Ví dụ đời thường:* bạn đánh rơi chìa khoá nhà. Lục lại camera xoá đoạn phim lúc rơi chẳng giúp gì – người nhặt vẫn cầm chìa. Việc đúng là **thay ổ khoá**; lần sau móc chìa vào dây đeo (biện pháp chặn tái diễn).
- *Trong dự án (D-25):* không viết lại lịch sử; 2 token trong commit `526499b` đã hết hạn (00:37 ngày 2026-12-21); khoá ký staging tách riêng khỏi khoá local (Terraform `random_password` → SSM → ECS; chưa kiểm drift trên AWS) nên không cần xoay khoá staging. Chặn tái diễn: `handleSummary` bỏ `setup_data`, script `check_no_jwt_in_results.mjs`, Gitleaks trong CI.
