# Báo cáo kiểm thử phần mềm – Hệ thống bán hàng livestream có AI

| Mục | Thông tin |
|---|---|
| Môn | Kiểm thử phần mềm |
| Lớp | [EM ĐIỀN] |
| Giảng viên hướng dẫn | [EM ĐIỀN] |
| Nhóm | [EM ĐIỀN] – thành viên và phần phụ trách ở mục 1.4 |
| Ngày nộp | 24/12/2026 |
| Repo | https://github.com/DaiNghia800/livestream-ai-commerce (nhánh `chore/ai-worker-report-outline`, PR #103; bản nộp: tag `kiem-thu-nop-v1`) |

Đối tượng: AI Worker (Python, kiểm thử sâu nhất), Commerce (Express + PostgreSQL), Web (Next.js). Tài liệu theo bộ artefact IEEE 829 / ISO/IEC/IEEE 29119-3, chỉ mục ở [docs/README.md](../README.md). Báo cáo gồm đúng 6 mục của đề: (1) Giới thiệu, (2) Test Plan và RTM, (3) Thiết kế test case, (4) Cài đặt 5 loại test, (5) Kết quả, (6) Kết luận.

**Quy tắc số liệu.** Mọi con số đều có nguồn: CI run id, file trong repo hoặc commit. Số đo local lấy từ các lượt chạy đêm 2026-12-19 → 20 (Windows 10, Python 3.13.3, Node 20.12.2, PostgreSQL 16 trong Docker); mỗi số ghi mã lượt chạy (W*, C*, P*, E*, K*, B*) tra được ở [2026-12-19-night-runs.md](../30-test-execution/2026-12-19-night-runs.md). **Commerce (số test + coverage) lấy từ CI Linux** – run `50645296882` (PR #103, HEAD `25fdda3`, cả 6 job xanh; số Commerce trùng run trước `50643039793` trên `b382701`); số local C10 chỉ ghi kèm chú thích vì trên Windows V8 đếm đôi đường dẫn `e:\` và `E:\`. `it.fails` / `xfail` được báo là **expected fail** ở cột riêng, không gộp vào pass. Số không đo trong đêm (mutation) ghi rõ commit đo. Bảng đối chiếu toàn bộ số và nguồn: [SO_LIEU_DOI_CHIEU.md](SO_LIEU_DOI_CHIEU.md).

## Số liệu chốt

| Chỉ số | Giá trị | Nguồn |
|---|---|---|
| AI Worker | 1140 passed, 0 fail, 0 skip, 0 expected fail (unit 927, integration 188, package 12, doc 13) | lượt W4; CI run `50645296882`: 1140 passed; TEST_PLAN phụ lục A, G.1 |
| Coverage Worker (chỉ code, bỏ `tests/`) | lệnh 1209/1267 (95.4%), nhánh 387/424 (91.3%) – đo local, CI không đo coverage worker | W4; TEST_PLAN G.2 |
| Commerce | **1724 passed / 103 file**, 0 fail, 0 expected fail | CI run `50645296882` (`25fdda3`); local C10 cùng số (unit 1065, integration 467, API 192) |
| Coverage Commerce (CI) | **lệnh 94.14%, nhánh 90.29%, hàm 96.58%, dòng 94.14%** (cổng CI 90%) | CI run `50645296882`, dòng `All files` của `npm run test:coverage` |
| Coverage Commerce (local, chỉ tham khảo) | lệnh 18383/19327 (95.11%), nhánh 4430/4915 (90.13%), hàm 924/961 (96.14%) – Windows đếm đôi `e:\`/`E:\`, đã gộp bằng `scripts/testdocs/merge_coverage_case.cjs` | lượt C10 |
| Web (Playwright, API stub) | Local P1 – 374 lượt: 359 passed, 13 skipped, 0 failed, 2 flaky (đỏ rồi xanh khi retry). CI PR #103 (attempt 1 của 7 run, `gh run view --job <id> --log`): run `50644459573` (`2904aa5`) **360 passed, 1 failed, 13 skipped** – `customer-livestream.spec.ts:647` fail cả 2 lượt (**D-26**); 4 run (`50643039793`, `50646380799`, `50648320398`, `50649876980` mới nhất) 360 passed, 1 flaky (cùng test), 13 skipped; 2 run (`50645296882`, `50647760813`) 361 passed, 13 skipped, 0 flaky | lượt P1; CI |
| E2E không stub | E1–E3: 2/2 passed × 3 lượt liên tiếp (retries 0), log `run1.txt`..`run3.txt`. Workbook TC-080: **Pass – "1/1 lượt pass"**, chỉ từ lượt E4 (file JSON gốc của E4 nằm ngoài repo, trong repo chỉ có dòng ghi ở e2e/README); "3 lượt liên tiếp" trong cột Kết quả mong đợi được chứng minh bằng log E1–E3 trong repo, không phải bằng ô kết quả của workbook | E1–E3 (log trong repo), E4 ([e2e/README.md](../30-test-execution/e2e/README.md)) |
| k6 (Commerce local) | 57 455 request, 0 lỗi, 7/7 ngưỡng đạt (ngưỡng commit `c7a0719` trước lần chạy) | K1, [perf/README.md](../30-test-execution/perf/README.md) |
| Mutation (2 module lõi) | điểm thường 94.1%, điểm chặt 93.8% – **đo trước đêm** (`d6c8163`); 2 module đích không đổi từ commit đó (`git log d6c8163..HEAD` rỗng) | TEST_PLAN phụ lục F, G.3 |
| Lỗi | 27 (Cao 11, TB 7, Thấp 9): 22 đã sửa, 4 mở (D-09, D-23, D-26, D-27), 1 chuyển TD-19 | DEFECTS.md D-01..D-27, TEST_PLAN G.4 |
| CI của bộ nộp | run `50647760813` trên commit `7714b05` (commit thêm `submission/`) – **6/6 job xanh**, cùng số với `50645296882`: pytest 1140 passed; Commerce 103 file / 1724 passed, `All files` 94.14 / 90.29 / 96.58 / 94.14; Playwright 361 passed, 13 skipped. Run `50648320398` trên `8a4ae33` – 6/6 job xanh | `gh run view <id> --json conclusion,headSha,jobs`; `gh run view 50647760813 --log` |
| Yêu cầu truy vết | 27 yêu cầu có test; 2 yêu cầu thuộc Commerce không có test tự động trong bộ worker (đã có ca Commerce trong workbook) | TEST_PLAN phụ lục D; workbook sheet RTM |
| Workbook test case | 80 ca: Pass 78, Pass (chạy tay – k6, đo worker) 2, Expected fail 0, Fail 0, Chưa có test 0; kỹ thuật EP 46, BVA 19, DT 8, CFG 5, không áp dụng 2 | [test-cases.xlsx](../20-test-design/test-cases.xlsx) sheet TestCases |

---

## 1. Giới thiệu

### 1.1 Hệ thống và module được kiểm thử
Khách xem livestream và bình luận "Chốt A12 size M 2 cái". **Commerce** lưu bình luận, lọc sơ bộ rồi đẩy sự kiện `comment.created` qua SQS. **AI Worker** (AWS Lambda) phân loại ý định và trả `decision` ∈ {`no_purchase`, `needs_clarification`, `purchase_candidate`} kèm `reason_codes`. Commerce đọc kết quả, tra SKU/tồn kho, tạo đơn nháp hoặc hỏi lại khách. **Web** (Next.js) là giao diện khách và người bán. Kiến trúc chi tiết: [ARCHITECTURE.md](../00-overview/ARCHITECTURE.md).

```mermaid
flowchart LR
    K["Khach - Web"] -- "POST comment" --> C1["Commerce: loc va luu comment"]
    C1 -- "comment.created" --> Q1["SQS dau vao"]
    Q1 --> W["AI Worker: guard, regex, AI, apply_decision"]
    W -- "intent-result v1" --> Q2["SQS ket qua"]
    Q2 --> C2["Commerce consumer: SKU, ton kho, don nhap"]
    C2 --> DB["PostgreSQL"]
    C2 -- "realtime, IVS chat" --> K
```

| Module | Ngôn ngữ / framework | Mã nguồn | Vai trò trong báo cáo |
|---|---|---|---|
| AI Worker | Python 3.11+ (CI 3.13) | `services/ai-worker` | Đối tượng chính: hộp đen + hộp trắng đầy đủ |
| Commerce | Node 22, Express 4, TypeScript, PostgreSQL | `services/commerce` | Unit, integration DB thật, API, hiệu năng |
| Web | Next.js 16, React 19 | `apps/web` | UI (API stub) và E2E không stub |

### 1.2 Rủi ro chính (định hướng kiểm thử)
| Rủi ro | Hậu quả | Kỹ thuật chính |
|---|---|---|
| Ra đơn khi khách chưa chốt rõ (nhiều size, câu điều kiện, số lượng vô lý) | Giữ hàng sai, mất niềm tin | EP, BVA, bảng quyết định, golden file liên service |
| Lộ nội dung bình luận (số điện thoại, địa chỉ) qua log | Vi phạm riêng tư | Test chuỗi đánh dấu (worker và Commerce) |
| Message sai định dạng bị giao lại mãi | Khách thấy "đang xử lý" vô hạn, kẹt queue | Contract test, unit + golden TD-17 |
| Bán vượt tồn khi nhiều người chốt cùng lúc | Thiếu hàng | Integration song song trên DB thật |
| Chậm khi tải cao | Mất bình luận giờ cao điểm | k6, đo worker offline |

### 1.3 Phạm vi
- **Có kiểm:** toàn bộ logic worker (hộp đen + hộp trắng, gói Lambda ZIP), các consumer và luồng đơn/tồn kho/thanh toán sandbox của Commerce trên Postgres thật, API HTTP của Commerce, UI Web (API stub) và một luồng E2E không stub, hiệu năng API Commerce và xử lý worker offline.
- **Không kiểm:** AI thật (Gemini/OpenAI), AWS thật (SQS, Lambda, IVS, S3), staging, cổng thanh toán thật. Lý do: quy tắc dự án không dùng AWS/secret trong kiểm thử; mọi test hermetic (`services/ai-worker/tests/conftest.py` chặn socket, `sleep`, xoá key AI; Commerce chạy hiệu năng/E2E với `services/commerce/perf/no-aws.cjs`).

### 1.4 Phân công thành viên
[EM ĐIỀN]

| Thành viên | MSSV | Phần phụ trách | Tỷ lệ đóng góp |
|---|---|---|---|
| [EM ĐIỀN] | [EM ĐIỀN] | [EM ĐIỀN] | [EM ĐIỀN] |
| [EM ĐIỀN] | [EM ĐIỀN] | [EM ĐIỀN] | [EM ĐIỀN] |
| [EM ĐIỀN] | [EM ĐIỀN] | [EM ĐIỀN] | [EM ĐIỀN] |

---

## 2. Test Plan và RTM

Kế hoạch đầy đủ (IEEE 829 rút gọn, 14 mục): [TEST_PLAN.md](../10-test-plan/TEST_PLAN.md); bản tóm tắt một trang ở sheet **TestPlan** của workbook. Link Google Sheets (Test Plan, RTM, Test Case): [EM ĐIỀN].

### 2.1 Mục tiêu
- Chứng minh AI Worker phân loại comment đúng luật nghiệp vụ và **không bao giờ** tạo `purchase_candidate` khi thiếu bằng chứng (mã, số lượng, ý định rõ) hoặc khi AI không khả dụng (TEST_PLAN mục 2).
- Chứng minh hai service ghép lại vẫn đúng: output thật của worker đi qua consumer Commerce không biến "hỏi lại" thành đơn, message sai schema không bị giao lại mãi.
- Không log nội dung comment ở bất kỳ service nào.
- Gói Lambda chạy được không cần site-packages.
- API Commerce chịu được tải 20 VU mỗi endpoint trong ngưỡng định trước.

### 2.2 Chiến lược
| Mục | Nội dung |
|---|---|
| Mức kiểm thử | Unit → Integration (DB thật, golden file liên service) → API → UI/E2E → Hiệu năng |
| Kỹ thuật | Hộp đen: EP, BVA, bảng quyết định. Hộp trắng: CFG + V(G), coverage lệnh/nhánh, mutation testing. Thêm: hồi quy theo lỗi, contract test, test riêng tư (chuỗi đánh dấu) |
| Công cụ | pytest + pytest-cov + mutmut (worker); Vitest + Supertest + V8 coverage (Commerce); Playwright (Web); k6 (tải) |
| Nguyên tắc | Mỗi lỗi có test hồi quy viết và chạy đỏ trước khi sửa (TEST_PLAN mục 5); lỗi đã biết chưa sửa ghi bằng `it.fails`/`xfail(strict=True)` kèm mã lỗi, không `skip` không lý do |
| Tiêu chí vào | Code ở nhánh kiểm thử; DB test đã migrate; không cần AWS |
| Môi trường | Windows 10 local; Postgres 16 Docker; DB riêng cho từng việc (`commerce_night_test_db`, `commerce_perf_db`, `commerce_e2e_db`), không dùng DB dev; CI GitHub Actions (`.github/workflows/ci.yml`) cho mọi PR |

### 2.3 Tiêu chí dừng (tiêu chí ra) và tạm dừng
| Tiêu chí ra | Ngưỡng | Đạt? (mục 5) |
|---|---|---|
| Test fail | 0 ở cả ba bộ (worker, Commerce, Web) | Worker, Commerce: Đạt. Web: **chưa đạt ổn định** – CI `50644459573` có 1 fail (D-26, mở); các run khác chỉ xanh nhờ retry |
| Coverage worker | lệnh và nhánh > 90% (nhánh `parse_intent.py`, `intent_policy.py` ≥ 90%) | Đạt (95.4% / 91.3%) |
| Coverage Commerce | ≥ 90% cả 4 chỉ số – cổng `thresholds` trong `services/commerce/vitest.config.ts`, CI chặn | Đạt (CI `50645296882`) |
| Truy vết | mỗi yêu cầu có ≥ 1 ca hoặc lý do ghi rõ | Đạt |
| Hiệu năng | `http_req_failed` < 1%, p(95) < 500 ms mỗi endpoint, check ghi comment `201` > 99% – **ghi vào TEST_PLAN mục 6.1 và commit (`c7a0719`) trước lần chạy k6 đầu tiên**, không sửa sau khi thấy kết quả | Đạt 7/7 |
| Không đạt nếu | có đường trả `purchase_candidate` khi AI không khả dụng / thiếu mã hoặc số lượng; log chứa comment; ZIP cần site-packages | Không xảy ra |

**Tạm dừng** khi cần AWS/deploy/secret hoặc quyết định nghiệp vụ chưa rõ; **tiếp tục** khi leader trả lời và câu trả lời được ghi vào nhật ký (TEST_PLAN mục 7).

### 2.4 Ma trận truy vết (RTM)
- 27 yêu cầu REQ-01..REQ-27 của AI Worker (nguồn: CLAUDE.md, contract, ADR, giới hạn Commerce) – mỗi yêu cầu có test tự động; test `test_test_plan_doc.py::test_traceability_references_exist` khẳng định tên test còn tồn tại (TEST_PLAN phụ lục D).
- Workbook bổ sung REQ-C01..C14 (Commerce) và REQ-W01..W05 (Web): tổng 46 yêu cầu, sheet **RTM** liên kết yêu cầu → ca → trạng thái lần chạy; 42 yêu cầu có ca pass trong sheet, 4 yêu cầu worker (REQ-05, 09, 10, 19) chỉ có test tự động ở TEST_PLAN phụ lục D.
- 2 yêu cầu worker không có test trong bộ pytest vì thuộc Commerce (khử trùng `event_id`; SKU/giá/tồn kho) – nay có ca Commerce tương ứng trong workbook (TC-058..TC-061, TC-066).
- Link Google Sheets của RTM: [EM ĐIỀN].

Trích RTM (đầy đủ ở TEST_PLAN phụ lục D và sheet RTM):

| Yêu cầu | Mô tả ngắn | Ca / test đại diện | Loại | Trạng thái |
|---|---|---|---|---|
| REQ-08 | `decision` ∈ 3 giá trị; chỉ đủ mã + số lượng + confidence cao mới ra đơn | TC-023..TC-029, `test_decision_table.py` | Unit (DT) | Pass |
| REQ-15 | `batchItemFailures` theo `messageId` thật | TC-040 | Unit | Pass |
| REQ-18 | Không log nội dung comment | TC-043, `test_log_privacy.py` | Unit | Pass |
| REQ-20 | Lambda ZIP chạy không cần site-packages | TC-044 | Package | Pass |
| REQ-23 | Số lượng trong 1..100 theo schema Commerce | TC-013..TC-017, TC-021 | Unit (BVA) | Pass |
| REQ-C01 | API ghi comment: xác thực, validate | TC-051..TC-054 | API | Pass |
| REQ-C04 | Consumer không tự tạo đơn khi worker hỏi lại | TC-061 (golden, DB thật) | Integration | Pass (M11.3 là expected fail – TD-18, sửa ở M11.7) |
| REQ-C05 | Kết quả AI sai schema không bị giao lại mãi | TC-062 | Unit | Pass (TD-17 sửa ở M11.8) |
| REQ-C13 | Commerce không log nội dung comment | TC-074 | Unit | Pass (D-22 sửa ở M11.7) |
| REQ-C14 | Hiệu năng API comment/sản phẩm | TC-075 (k6) | Perf | Pass (chạy tay) |
| REQ-W02 | Hàng đợi duyệt hiện comment gốc và lý do | TC-077 | UI | Pass |
| REQ-W05 | Luồng thật UI ↔ API ↔ DB | TC-080 (E2E) | E2E | Pass (workbook: 1/1 lượt, E4; 3 lượt E1–E3 ở log riêng) |

---

## 3. Thiết kế test case

Workbook [test-cases.xlsx](../20-test-design/test-cases.xlsx) (sheet TestCases): 80 ca đại diện, cột ID, yêu cầu, loại test, kỹ thuật (EP/BVA/DT/CFG), tiền điều kiện, bước, dữ liệu vào, kết quả mong đợi, kết quả thực tế, trạng thái, link test. Cột "thực tế" và "trạng thái" do `scripts/testdocs/build_test_cases_xlsx.py` điền từ file kết quả của lượt chạy (không gõ tay); ca có `it.fails`/`xfail` hiện "Expected fail". Phân bố kỹ thuật: EP 46, BVA 19, DT 8, CFG 5, không áp dụng 2 (2 ca hiệu năng).

Đối tượng của các ví dụ dưới đây: hàm `parse_purchase_intent` (đường regex, `use_ai=False`) và cổng quyết định `apply_decision` của AI Worker. Đầu vào là chuỗi comment; đầu ra là `decision`, `reason_codes`, `product_code`, `quantity`.

### 3.1 Phân vùng tương đương (EP)
Toàn bộ: 5 trường đầu vào (mã, số lượng, từ chốt, màu, size) → 31 lớp EC-M1..M8, EC-Q1..Q10, EC-K1..K2, EC-C1..C6, EC-S1..S5 (TEST_PLAN C.2), mỗi lớp một đại diện trong `services/ai-worker/tests/test_equivalence_classes.py` (id pytest = mã lớp); thêm lớp có dấu / không dấu (TEST_PLAN C.1, `test_accent_free.py`). Phát hiện: **D-14** (Cao – nhiều size/màu vẫn chốt đơn), **D-15** (màu không dấu bị bỏ), D-11 (bản không dấu cho kết quả khác bản có dấu).

**Ví dụ đầy đủ – trường "số lượng".** Luật (REQ-23, schema Commerce): số lượng phải là một số nguyên viết bằng chữ số, trong 1..100, và chỉ có một số lượng.

| Mã lớp | Lớp | Hợp lệ? | Đại diện (comment) | Kết quả mong đợi |
|---|---|---|---|---|
| EC-Q1 | số + đơn vị | Hợp lệ | `Chốt A12 3 cái` | `purchase_candidate`, quantity 3 |
| EC-Q2 | nhãn số lượng | Hợp lệ | `Chốt A12 sl: 3` | `purchase_candidate`, quantity 3 |
| EC-Q3 | dạng gọn `<mua> <mã> <số>` | Hợp lệ | `Chốt A12 3` | `purchase_candidate`, quantity 3 |
| EC-Q9 | có số là giá (bị bỏ qua) | Hợp lệ | `Chốt A12 giá 200k 2 cái` | `purchase_candidate`, quantity 2 |
| EC-Q4 | không có số | Không hợp lệ | `Chốt A12` | `needs_clarification` + `missing_quantity`, `uncertain_intent` |
| EC-Q5 | số 0 | Không hợp lệ | `Chốt A12 0 cái` | `needs_clarification` + `invalid_quantity`, quantity `null` |
| EC-Q6 | số âm | Không hợp lệ | `Chốt A12 -2 cái` | `needs_clarification` + `invalid_quantity` |
| EC-Q7 | số thập phân | Không hợp lệ | `Chốt A12 1.5 cái` | `needs_clarification` + `invalid_quantity` |
| EC-Q8 | hai số lượng | Không hợp lệ | `Chốt A12 2 cái 3 cái` | `needs_clarification` + `ambiguous_quantity` |
| EC-Q10 | số viết bằng chữ | Không hợp lệ | `Chốt A12 hai cái` | `needs_clarification` + `missing_quantity`, `uncertain_intent` |

Ca test (một ca cho mỗi lớp, tất cả trong `test_equivalence_classes.py::test_code_quantity_and_keyword_classes[<mã lớp>]`). Ca workbook (sheet TestCases) có cùng lớp: TC-005 (EC-Q4), TC-006 (EC-Q7), TC-007 (EC-Q8); lớp không có ca workbook riêng ghi "–" (số 0 có ca biên TC-013 ở mục 3.2):

| Ca | Lớp phủ | Dữ liệu | Mong đợi | Thực tế (W4) | Workbook |
|---|---|---|---|---|---|
| EP-1 | EC-Q1 | `Chốt A12 3 cái` | `purchase_candidate`, 3 | Pass | – |
| EP-2 | EC-Q4 | `Chốt A12` | `missing_quantity` | Pass | TC-005 |
| EP-3 | EC-Q5 | `Chốt A12 0 cái` | `invalid_quantity` | Pass | – (biên: TC-013) |
| EP-4 | EC-Q7 | `Chốt A12 1.5 cái` | `invalid_quantity` | Pass | TC-006 |
| EP-5 | EC-Q8 | `Chốt A12 2 cái 3 cái` | `ambiguous_quantity` | Pass | TC-007 |
| EP-6 | EC-Q10 | `Chốt A12 hai cái` | `missing_quantity` | Pass | – |

Nguyên tắc chọn: các lớp không hợp lệ được thử **riêng từng lớp** (mỗi ca chỉ một trường sai) để biết lý do nào sinh ra `reason_codes` nào.

### 3.2 Phân tích giá trị biên (BVA)
Biên lấy từ validation thật phía nhận (Commerce), không tự đặt: `intentSchema.quantity` là `int`, dương, ≤ 100 (`consume-ai-results.job.ts`); độ dài comment 1–1000 (`livestream-comment.schema.ts`); độ dài mã 1–50 (luật D-13). Toàn bộ ở TEST_PLAN C.3.

**Ví dụ đầy đủ – số lượng, miền hợp lệ [1, 100].** Dùng BVA mở rộng (min−1, min, min+1, max−1, max, max+1) cộng thêm một giá trị ngoài biên xa và một biên kỹ thuật của parser (100 chữ số).

```mermaid
flowchart LR
    a["-1 khong hop le"] --- b["0 khong hop le"] --- c["1 hop le"] --- d["2 hop le"] --- e["99 hop le"] --- f["100 hop le"] --- g["101 khong hop le"]
```

| Ca | Vị trí biên | Dữ liệu (`Chốt A12 <x> cái`) | Mong đợi | Test (`test_boundaries.py::test_quantity_boundaries[...]`) | Workbook |
|---|---|---|---|---|---|
| BVA-1 | min−2 | −1 | `needs_clarification`, `invalid_quantity`, quantity `null` | `min-2: -1` | – |
| BVA-2 | min−1 | 0 | `needs_clarification`, `invalid_quantity` | `min-1: 0` | TC-013 |
| BVA-3 | min | 1 | `purchase_candidate`, 1 | `min: 1` | TC-014 |
| BVA-4 | min+1 | 2 | `purchase_candidate`, 2 | `min+1: 2` | – |
| BVA-5 | max−1 | 99 | `purchase_candidate`, 99 | `max-1: 99` | – |
| BVA-6 | max | 100 | `purchase_candidate`, 100 | `max: 100` | TC-015 |
| BVA-7 | max+1 | 101 | `needs_clarification`, `invalid_quantity` | `max+1: 101 (D-16)` | TC-016 |
| BVA-8 | biên parser | số 101 chữ số | `invalid_quantity`, không treo | `101 digits` | TC-017 |

**Lỗi tìm được nhờ BVA:** **D-16** (Cao) – trước commit `4728727`, 101 ra `purchase_candidate` trong khi Commerce chỉ nhận ≤ 100, nên message bị Commerce từ chối và giao lại mãi. Sửa D-16 xong, contract test tìm tiếp **D-17**: `quantity` sai vẫn nằm trong envelope gửi đi; nay `apply_decision` đặt `quantity = null` khi có `invalid_quantity` (`test_boundaries.py::test_invalid_quantity_is_not_shipped_in_intent`, TC-021). Cổng AI dùng chung biên này: `test_ai_path_gate_enforces_the_same_quantity_limit` (100 đạt, 101 không).

Biên khác (TEST_PLAN C.3): độ dài comment 1, 999, 1000 và ~10 000 ký tự (xong < 2 s, chống regex chạy lâu – TC-018, TC-019); độ dài mã 50/51 (TC-020); ngưỡng confidence regex `high`/`low` (TC-022).

### 3.3 Bảng quyết định (DT)
**Ví dụ đầy đủ – `intent_policy.apply_decision`**, cổng chung cho kết quả regex và AI (TEST_PLAN C.4). Mỗi cột có đúng một ca trong `test_decision_table.py::test_apply_decision_table` (id = mã cột).

Điều kiện: C1 `has_intent`; C2 mã sản phẩm (có / `None` / rỗng); C3 số lượng (int 1..100 / `None` / ngoài biên / sai kiểu); C4 `confidence`; C5 `quantity_issue` do parser báo. Hành động: A1 `decision`, A2 `reason_codes`, A3 đặt `quantity = null`.

| Điều kiện / Hành động | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | R9 | R10 | R11 | R12 | R13 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| C1 `has_intent` | F | T | T | T | T | T | T | T | T | T | T | T | T |
| C2 Mã | — | có | `None` | rỗng | có | có | có | có | có | có | có | `None` | `None` |
| C3 Số lượng | — | 2 | 2 | 2 | `None` | 0 | 101 | `True` | 2 | `None` | `None` | `None` | `None` |
| C4 `confidence` | — | high | high | high | high | high | high | high | low | high | low | high | low |
| C5 `quantity_issue` | — | — | — | — | — | — | — | — | — | ambiguous | invalid | ambiguous | — |
| **A1 decision** | no_purchase | **purchase_candidate** | clarify | clarify | clarify | clarify | clarify | clarify | clarify | clarify | clarify | clarify | clarify |
| **A2 reason_codes** | `no_purchase_intent` | — | `missing_product_code` | `missing_product_code` | `missing_quantity` | `invalid_quantity` | `invalid_quantity` | `invalid_quantity` | `uncertain_intent` | `ambiguous_quantity` | `invalid_quantity` | `ambiguous_quantity`, `missing_product_code` | `missing_product_code`, `missing_quantity`, `uncertain_intent` |
| A3 quantity = null | – | – | – | – | – | x | x | x | – | – | x | – | – |

("—" = không ảnh hưởng; clarify = `needs_clarification`; `bool` không tính là `int`.) Quy tắc rút ra: có `quantity_issue` thì không thêm `missing_quantity` hay `uncertain_intent`; **chỉ R2 ra đơn** – khẳng định bằng `test_only_one_column_allows_an_order` (TC-029).

Rút gọn: 5 điều kiện cho tối đa 2 × 3 × 4 × 2 × 3 = 144 tổ hợp, nhưng C1 = F làm mọi điều kiện khác thành "—" (gộp thành R1), và các tổ hợp cho cùng hành động được gộp; 13 cột còn lại phủ mọi hành động khác nhau và mọi giá trị biên của C3.

| Cột | Test | Workbook |
|---|---|---|
| R1 | `test_apply_decision_table[R1]` | TC-023 |
| R2 | `test_apply_decision_table[R2]` | TC-024 |
| R3 | `test_apply_decision_table[R3]` | TC-025 |
| R7 | `test_apply_decision_table[R7]` | TC-026 |
| R9 | `test_apply_decision_table[R9]` | TC-027 |
| R12 | `test_apply_decision_table[R12]` | TC-028 |
| R4, R5, R6, R8, R10, R11, R13 | `test_apply_decision_table[<cột>]` | – |

Bảng quyết định thứ hai (M11.7, phía Commerce): `allowsSelfHeal(reason_codes)` – 6 tổ hợp cho phép, 13 reason chặn, 4 dạng dữ liệu lạ (`services/commerce/tests/unit/orders/self-heal-reason-codes.test.ts`, 37 ca – nguồn TECH_DEBT TD-18).

### 3.4 Hộp trắng: đồ thị luồng điều khiển (CFG) và V(G)
Chi tiết 3 hàm ở [cfg/CFG.md](../20-test-design/cfg/CFG.md); `scripts/testdocs/cfg_check.py` mã hoá cạnh và đường của cả 3 đồ thị, tính E − N + 2, số quyết định + 1, **hạng ma trận đường–cạnh** (các đường cơ sở phải độc lập tuyến tính) và gọi `radon cc -s` để đối chiếu.

**Ví dụ đầy đủ – `quantity_parser._validate_number`** (`services/ai-worker/quantity_parser.py`):

```python
number = "".join(raw.split()).replace("−", "-")      # nút 1
if not re.fullmatch(r"[+-]?\d+", number):            # nút 2 (D1)
    return QuantityResult(issue="invalid_quantity")  # nút 3
if len(number.lstrip("+-")) > 100:                   # nút 4 (D2)
    return QuantityResult(issue="invalid_quantity")  # nút 5
value = int(number)                                  # nút 6
return QuantityResult(value, "invalid_quantity" if value <= 0 else None)  # nút 7 (D3), 8, 9, 10
```

```mermaid
flowchart TD
    N1["1: chuan hoa chuoi"] --> N2{"2: khop so nguyen?"}
    N2 -- "khong" --> N3["3: return invalid_quantity"]
    N2 -- "co" --> N4{"4: dai hon 100 chu so?"}
    N4 -- "co" --> N5["5: return invalid_quantity"]
    N4 -- "khong" --> N6["6: value = int"]
    N6 --> N7{"7: value nho hon hoac bang 0?"}
    N7 -- "co" --> N8["8: issue = invalid_quantity"]
    N7 -- "khong" --> N9["9: issue = None"]
    N8 --> N10["10: return QuantityResult"]
    N9 --> N10
    N3 --> N11["11: ket thuc"]
    N5 --> N11
    N10 --> N11
```

Tính V(G) bằng 3 cách:
1. **V(G) = E − N + 2**: E = 13 cạnh (1→2, 2→3, 2→4, 4→5, 4→6, 6→7, 7→8, 7→9, 8→10, 9→10, 3→11, 5→11, 10→11), N = 11 nút → 13 − 11 + 2 = **4**.
2. **V(G) = P + 1** (P = số nút quyết định): nút 2, 4, 7 → 3 + 1 = **4**.
3. **V(G) = số miền** của đồ thị phẳng: mỗi nút quyết định 2, 4, 7 khép một miền kín (2-3-11-10-…-4-2, 4-5-11-10-…-6-4, 7-8-10-9-7) → 3 miền kín + 1 miền ngoài = **4**.

Đối chiếu công cụ: `radon cc -s` = **4** (CFG.md, lần chạy 2026-12-19).

Các đường cơ bản (4 đường độc lập) và ca test:

| Đường | Nút đi qua | Dữ liệu | Kết quả | Test | Workbook |
|---|---|---|---|---|---|
| P1 | 1-2-3-11 | `Chốt A12 1.5 cái` | `invalid_quantity` | `test_quantity_validation.py::test_uncertain_quantity_never_becomes_a_candidate_or_calls_ai[Chốt A12 1.5 cái-invalid_quantity]` | TC-030 |
| P2 | 1-2-4-5-11 | số 101 chữ số | `invalid_quantity` | `test_boundaries.py::test_quantity_boundaries[101 digits]` | TC-031 |
| P3 | 1-2-4-6-7-8-10-11 | `Chốt A12 0 cái` | `invalid_quantity` | `test_quantity_validation.py::test_uncertain_quantity_never_becomes_a_candidate_or_calls_ai[Chốt A12 0 cái-invalid_quantity]` | TC-032 |
| P4 | 1-2-4-6-7-9-10-11 | `Chốt A12 2 cái` | quantity 2 | `test_quantity_validation.py::test_explicit_quantity_is_preserved[Chốt A12 2 cái-2]` | TC-033 |

4 đường cũng trùng 4 lớp giá trị biên của số lượng (mục 3.2): hộp trắng và hộp đen cho cùng một tập ca.

**Hai hàm còn lại và vấn đề điều kiện ghép:**

| Hàm | E − N + 2 | Quyết định + 1 | `radon cc -s` | Giải thích chênh lệch |
|---|---|---|---|---|
| `quantity_parser._validate_number` | 13 − 11 + 2 = 4 | 4 | 4 | – |
| `intent_policy.apply_decision` | 28 − 21 + 2 = 9 | 9 | 15 | radon cộng thêm 6 toán tử `and`/`or` (CFG mức điều kiện); bản vẽ ở mức câu lệnh |
| `lambda_handler._failure_kind` | 13 − 10 + 2 = 5 | 5 | 5 | – |

`apply_decision` có 8 quyết định, trong đó D3, D4, D5, D6 là điều kiện ghép (D3 một `or`; D4 một `and`; D5 một `and` và hai `or`; D6 một `and`). Đếm theo câu lệnh: 8 + 1 = 9. Đếm theo điều kiện con (mỗi toán tử boolean là một nhánh ngắn mạch): 8 + 6 + 1 = 15, khớp radon. 9 đường cơ sở (B1–B9 trong CFG.md) gắn với các cột R1, R2, R3, R5, R6, R9, R10, R11, R13 của bảng quyết định; đường thật của 13 cột được kiểm bằng `sys.settrace` (đi đúng các nút đã vẽ). Phủ đủ 15 đường mức điều kiện cần thêm ca cho từng toán hạng ngắn mạch, ví dụ D5 với `True`, `0`, `101` – chính là R8, R6, R7 đang có.

### 3.5 Mục tiêu độ phủ và hộp trắng bổ sung
| Đối tượng | Tiêu chí phủ | Ngưỡng | Cách đo |
|---|---|---|---|
| AI Worker toàn code | lệnh (statement) và nhánh (branch) | > 90% mỗi chỉ số | `pytest --cov=services/ai-worker --cov-branch` (TEST_PLAN phụ lục E), bỏ `tests/` |
| `parse_intent.py`, `intent_policy.py` | nhánh | ≥ 90% hoặc nhánh còn lại có lý do | như trên (TEST_PLAN mục 6) |
| 3 hàm có CFG | mọi đường cơ sở (basis path) | 100% | ca test trong bảng mục 3.4 |
| Commerce | lệnh, nhánh, hàm, dòng | ≥ 90% mỗi chỉ số, CI chặn | `npm run test:coverage` (V8), `thresholds` trong `services/commerce/vitest.config.ts` |

Mutation testing trên `parse_intent` + `intent_policy` (mutmut, `scripts/run_mutation.py`): 764 mutant, 717 bị giết, 47 sống đã phân loại hết (chỉ đổi log, tương đương, thứ tự sort, …). Bài học D-20: số 97.1% cũ không tái lập được do timeout khi máy bận → báo cả điểm thường và điểm chặt, có bước chạy lại timeout.

---

## 4. Cài đặt năm loại test

Bảng tổng quan, sau đó là chi tiết từng loại (công cụ, lý do chọn so với công cụ trong giáo trình, phạm vi, cách chạy, kết quả, giới hạn). Lệnh chạy từ Git root trừ khi ghi khác.

| # | Loại | Công cụ | Công cụ giáo trình tương ứng | Số test | Nguồn số |
|---|---|---|---|---|---|
| 1 | Unit | pytest (worker), Vitest (Commerce) | JUnit | worker 927 + package 12; Commerce 1065 | W4; C10 |
| 2 | Integration | pytest (worker), Vitest + PostgreSQL thật (Commerce) | JUnit + DB test | worker 188; Commerce 467 | W4; C10 |
| 3 | API / Contract | Supertest + Vitest (HTTP Commerce); pytest (contract worker ↔ Commerce) | Postman / REST Assured | Commerce 192 (13 file `tests/api/**`) | C10 |
| 4 | UI / E2E | Playwright | Selenium WebDriver | 374 lượt UI (stub) + 2 ca E2E không stub | P1; E1–E3 |
| 5 | Hiệu năng | k6; script đo worker offline | JMeter | 3 kịch bản × 20 VU × 2 phút | K1; B1 |

Tổng Commerce 1065 + 467 + 192 = 1724 = số CI run `50645296882`.

### 4.1 Unit test
- **Công cụ:** pytest (`requirements.txt`: `pytest>=8.0.0`; worker, `services/ai-worker/tests/`); Vitest 2.1 + `vi.fn`/mock `pg` (Commerce, `services/commerce/tests/unit/`).
- **Lý do chọn (so với JUnit):** JUnit là framework xUnit cho Java; dự án dùng Python và TypeScript nên chọn framework xUnit của chính ngôn ngữ đó. Tương ứng khái niệm: `@Test` ↔ hàm `test_*` / `it(...)`; `@ParameterizedTest` ↔ `@pytest.mark.parametrize` / `it.each`; `@BeforeEach` ↔ fixture pytest / `beforeEach`; `assertThrows` ↔ `pytest.raises` / `expect(...).toThrow`; Mockito ↔ `unittest.mock` / `vi.fn`. Vitest chạy thẳng TypeScript ESM (code Commerce dùng `NodeNext`) mà không cần cấu hình biên dịch riêng như Jest; pytest có id tham số đọc được (mã lớp EP, mã cột DT xuất hiện trong tên test).
- **Phạm vi:** worker – mọi hàm thuần (`parse_intent`, `intent_policy`, `quantity_parser`, `product_codes`, `catalog`, `lambda_handler`, client AI với HTTP giả); package test (Lambda ZIP import được trong interpreter cô lập, phát hiện D-19). Commerce – service/job/middleware với repository giả, gồm phân loại lỗi kết quả AI (`tests/unit/orders/invalid-ai-result.test.ts`), bảng quyết định self-heal (`self-heal-reason-codes.test.ts`), riêng tư log (`tests/unit/privacy/comment-log-privacy.test.ts`).
- **Cách chạy:**
  ```sh
  python -B -m pytest services/ai-worker/tests -q -p no:cacheprovider --basetemp=<thư mục tạm ngoài repo>
  python -B -m pytest services/ai-worker/tests/test_decision_table.py -q      # một file
  cd services/commerce && npx vitest run tests/unit                           # Commerce unit
  ```
- **Kết quả:** worker 1140/1140 passed toàn bộ (unit 927, package 12) – W4; Commerce unit 1065 passed – C10, nằm trong 1724 passed của CI `50645296882`.
- **Giới hạn:** unit Commerce dùng `pg` giả nên không bắt được lỗi SQL/ràng buộc (để cho integration); test worker hermetic (`conftest.py` chặn socket, `time.sleep`, xoá key AI) nên không kiểm Gemini thật.

### 4.2 Integration test
- **Công cụ:** pytest (worker trong process: CLI + processor + SDK thật với transport HTTP trong bộ nhớ); Vitest + PostgreSQL 16 thật (Commerce, `services/commerce/tests/integration/`: 35 file `*.test.ts`, trong đó 32 file dùng Supertest trên app nối DB – đếm bằng `git ls-files` + grep `supertest`).
- **Lý do chọn (so với JUnit):** giáo trình dùng JUnit kèm DB test (ví dụ DBUnit/Testcontainers). Ở đây giữ cùng framework với unit (pytest/Vitest) để một lệnh chạy cả hai mức và chung báo cáo coverage; DB là Postgres thật (cùng bản với production) thay vì DB nhúng, vì lỗi cần bắt là khoá dòng, ràng buộc unique và giao dịch outbox – DB nhúng không mô phỏng đúng.
- **Phạm vi:** worker 188 ca (processor, CLI, golden). Commerce 467 ca: luồng đơn nháp, giữ tồn kho song song, outbox, thanh toán sandbox, consumer kết quả AI. **Liên service bằng golden file**: 8 output thật của worker (`services/ai-worker/scripts/generate_golden.py` → `services/commerce/tests/fixtures/ai-worker-golden/*.json`: `valid-order`, `several-sizes`, `several-colors`, `several-codes`, `conditional`, `no-purchase`, `quantity-zero`, `quantity-101`) đưa vào cả hai consumer Commerce với DB thật (`tests/integration/orders/ai-worker-golden.integration.test.ts`, 21 ca).
- **Cách chạy:**
  ```sh
  docker compose up -d
  cd services/commerce
  COMMERCE_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_night_test_db npm run migrate
  COMMERCE_TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_night_test_db npx vitest run tests/integration
  ```
  (CI: job "Commerce — Vitest" dựng Postgres service, chạy migration rồi `npm run test:coverage`.)
- **Kết quả:** worker integration 188 passed (W4); Commerce integration 467 passed (C10), golden 21/21 pass. Lượt M11.3 (trước khi sửa TD-18): golden 13 pass + **4 expected fail** (`it.fails`) – 4 ca worker hỏi lại mà Commerce vẫn ra đơn.
- **Giới hạn:** không có SQS/Lambda thật – message được đưa thẳng vào consumer; test phụ thuộc trạng thái DB và tải máy (D-23, mục 5.1) nên phải chạy trên DB mới tạo và không chạy việc nặng song song.

### 4.3 API test (và contract test)
API test trong repo được xác định bằng grep: 13 file `services/commerce/tests/api/**/*.api.test.ts` import `supertest` và gọi `createApp(...)` của Express với repository trong bộ nhớ (`InMemoryLivestreamRepository`, `InMemoryIvsService`…), gửi request HTTP thật vào router và kiểm status, body, header. (32 trong 35 file integration cũng dùng Supertest nhưng nối DB thật, tính ở mục 4.2.)
- **Công cụ:** Supertest 7 + Vitest (HTTP Commerce); pytest + bản sao schema zod của Commerce (`services/ai-worker/tests/test_contracts.py`, contract message SQS worker → Commerce).
- **Lý do chọn (so với công cụ giáo trình):** giáo trình minh hoạ API test bằng Postman/REST Assured (Java, chạy trên JUnit). Supertest là tương đương REST Assured cho Node: gọi app Express **trong process** (không cần mở cổng, không cần server chạy sẵn), nên chạy trong CI cùng lệnh `npm run test:coverage` và được tính coverage; Postman cần server chạy sẵn và không đóng góp coverage. Worker không có HTTP, giao tiếp qua SQS, nên "API" của nó là **hợp đồng message** – kiểm bằng contract test.
- **Phạm vi:** xác thực (`auth.api.test.ts`: đăng ký, đăng nhập, từ chối sai mật khẩu – TC-070, TC-071), livestream (tạo/sửa/xoá/liệt kê, báo cáo, chat), comment (`livestream-comments.api.test.ts`: 401 không token, 400 sai dữ liệu, 201 và đẩy `comment.created` vào SQS giả – TC-051..TC-054), sản phẩm và lỗi sản phẩm, tồn kho, presign upload. Contract: envelope `comment.analyzed` và `ai-worker.intent-result` của worker so với schema zod phía Commerce (ca `qty_over_limit`, `qty_zero`, `qty_negative`), example trong `contracts/examples/`.
- **Cách chạy:**
  ```sh
  cd services/commerce && npx vitest run tests/api
  npx vitest run tests/api/auth/auth.api.test.ts
  python -B -m pytest services/ai-worker/tests/test_contracts.py -q          # từ Git root
  ```
- **Kết quả:** Commerce API 192 passed (C10; trong 1724 của CI `50645296882`). Contract test tìm ra **D-17** (Cao – `quantity` sai vẫn gửi đi, Commerce từ chối) và **D-18** (example lệch output thật → TD-19); hiện pass trong 1140 của W4.
- **Giới hạn:** API test dùng repository trong bộ nhớ, không kiểm SQL; không có bộ Postman/Newman chạy trên server thật; contract dựa trên **bản sao** schema zod (nếu Commerce đổi schema mà không cập nhật bản sao thì test không biết). Root `tests/contracts/` (schema đề xuất) không chạy trong CI.

### 4.4 Automation UI / E2E test
- **Công cụ:** Playwright (`apps/web/playwright.config.ts`: dự án `desktop` Chrome + `mobile` Pixel 7, 2 worker, retries 1, chạy trên bản build ở cổng 3100); E2E không stub dùng config riêng `apps/web/playwright.e2e.config.ts` (1 worker, **retries 0**, trace bật).
- **Lý do chọn (so với Selenium):** Selenium WebDriver điều khiển trình duyệt qua driver riêng, cần tự viết chờ (explicit wait) và tự dựng hạ tầng song song/báo cáo. Playwright: tự chờ phần tử sẵn sàng (giảm flaky), chặn/giả lập request mạng ngay trong test (`page.route`, dùng cho fixture `stubApi()`), giả lập thiết bị di động sẵn, chạy song song và có trace viewer (xem lại từng bước, request/response). Tương ứng khái niệm: `WebDriver` ↔ `page`; `By.id/By.xpath` ↔ `getByRole`/`getByText` (locator theo vai trò truy cập); `WebDriverWait` ↔ auto-wait của `expect(locator)`; Selenium Grid ↔ `workers` + `projects`.
- **Phạm vi:** UI – 20 spec trong `apps/web/tests/*.spec.ts` (xác nhận đơn, hàng đợi duyệt, đơn hàng, thanh toán, địa chỉ, livestream…) trên bản build thật, API Commerce được stub bằng `stubApi()`. E2E không stub – `apps/web/e2e/auth-real.spec.ts` (2 ca): đăng ký → đăng nhập → refresh token thật được Commerce chấp nhận; sai mật khẩu bị API thật từ chối; `afterEach` kiểm mọi request `/api/` đều tới Commerce thật (không có `page.route`).
- **Cách chạy:**
  ```sh
  cd apps/web && npm ci && npm run build && npm test                  # UI, API stub (như CI)
  npx playwright test tests/orders.spec.ts                            # một spec
  # E2E không stub: dựng Commerce :8100 + commerce_e2e_db theo docs/30-test-execution/e2e/README.md, rồi
  NEXT_PUBLIC_COMMERCE_API_URL=http://localhost:8100 npm run build
  npx playwright test -c playwright.e2e.config.ts --reporter=list
  ```
- **Kết quả:** UI P1 – 374 lượt: 359 passed, 13 skipped (có lý do trong code: 12 `cart-drawer.spec.ts` chờ nối giỏ server, 1 `review-queue.spec.ts` trên mobile), 0 failed, 2 flaky. CI: `customer-livestream.spec.ts:647` **fail** cả 2 lượt ở run `50644459573` (D-26) và đỏ lượt đầu ở 4/6 run còn lại – mục 5.1. E2E – 2/2 passed ở 3 lượt liên tiếp E1–E3 (13.4 s, 12.1 s, 13.1 s), log `docs/30-test-execution/e2e/run1.txt`..`run3.txt`; lượt E4 (2 passed theo e2e/README; reporter JSON, file gốc ngoài repo) cấp kết quả cho ca TC-080 – workbook ghi **1/1 lượt pass**, không phải 3 lượt.
- **Giới hạn:** UI test stub API nên chỉ kiểm giao diện, không kiểm tích hợp; E2E không stub chỉ phủ luồng xác thực – luồng đặt hàng từ comment cần SQS/worker, đã phủ ở integration golden thay vì qua trình duyệt; E2E không chạy trong CI; trace E2E chứa token thật nên không commit.

### 4.5 Performance test (k6)
- **Công cụ:** k6 v2.4.0 (Docker image `grafana/k6`), script `services/commerce/perf/k6/livestream-load.js`; đo worker offline bằng `services/ai-worker/scripts/bench_offline.py`.
- **Lý do chọn (so với JMeter):** JMeter dựng kịch bản bằng GUI, lưu XML (`.jmx`) khó review trong Git và tốn tài nguyên (mỗi user một thread Java). k6 viết kịch bản bằng JavaScript (review được trong PR như code), **ngưỡng đạt/không đạt khai báo ngay trong script** (`thresholds`) nên k6 tự trả mã lỗi khi trượt ngưỡng, chạy bằng Docker không cần cài. Tương ứng: Thread Group ↔ `scenarios` (`constant-vus`); Assertion ↔ `check`; báo cáo Summary/Aggregate ↔ `--summary-export`.
- **Vì sao bắn vào Commerce, không vào worker:** worker là Lambda đọc SQS, **không có endpoint HTTP**; điểm chịu tải giờ cao điểm là API Commerce nhận comment và trả sản phẩm/bình luận. Tải worker được đo riêng bằng script offline (thông lượng xử lý một luồng).
- **Phạm vi:** 3 kịch bản chạy lần lượt, mỗi kịch bản 20 VU × 2 phút: `GET /api/livestreams/:id/products`, `GET /api/livestreams/:id/comments?limit=50`, `POST /api/livestreams/:id/comments` (Bearer token lấy trong `setup()`). `setup()` đưa phiên về `live` và kiểm lại trước khi bắn tải; nội dung comment khác nhau mỗi lượt để không rơi vào bộ chống trùng 2 s. Ngưỡng: TEST_PLAN mục 6.1, commit `c7a0719` **trước** lần chạy đầu.
- **Cách chạy:**
  ```sh
  cd services/commerce
  COMMERCE_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_perf_db PORT=8010 \
    node --require ./perf/no-aws.cjs --import tsx src/server.ts       # không gọi AWS
  docker run --rm -i -v "<repo>/services/commerce/perf/k6:/scripts" \
    -e BASE_URL=http://host.docker.internal:8010 -e LIVESTREAM_ID=<uuid> -e MERCHANT_ID=<uuid> \
    grafana/k6 run /scripts/livestream-load.js          # handleSummary ghi /scripts/out/summary.json, đã bỏ setup_data
  node scripts/testdocs/check_no_jwt_in_results.mjs     # chặn token trước khi commit kết quả (D-25)
  python -X utf8 -B services/ai-worker/scripts/bench_offline.py --count 10000 --out <file.json>
  ```
- **Kết quả:** K1 – 57 455 request, 0 lỗi, 7/7 ngưỡng đạt (bảng mục 5.3); B1 – 2157 comment/s.
- **Giới hạn:** máy dev local, một lượt duy nhất (không có khoảng dao động); SQS giả lập nên không gồm độ trễ SQS/Lambda/Gemini; k6 trong Docker gọi `host.docker.internal` (thêm một chặng mạng ảo); Commerce chạy `tsx` trên Node 20 (CI Node 22); lúc đo (trước M11.7) đường ghi còn log nội dung comment nên I/O log nằm trong số đo. Lượt K1 chạy bằng `--summary-export`, bản xuất này chép cả `setup_data` chứa JWT local – lỗi D-25 (mục 5.4), đã sửa 2026-12-21: script dùng `handleSummary` bỏ `setup_data` và từ chối ghi file nếu còn chuỗi dạng JWT; số đo K1 không đổi (chỉ xoá khối `setup_data` khỏi file kết quả).

### 4.6 Kiểm thử theo chiều ngang
- **Hồi quy:** mỗi lỗi trong DEFECTS.md có cột "test bắt lỗi" gắn tên test; toàn bộ suite chạy ở CI mỗi PR (`.github/workflows/ci.yml`: commitlint, Gitleaks, web typecheck/lint, Playwright, pytest worker, Commerce typecheck + `test:coverage`).
- **Riêng tư:** chuỗi đánh dấu trong comment, spy log mọi mức – worker `test_log_privacy.py` 29 ca (TEST_PLAN phụ lục A), Commerce `comment-log-privacy.test.ts` 8 ca (DEFECTS D-22).
- **Kiểm tra tài liệu:** `services/ai-worker/tests/test_test_plan_doc.py` (13 ca doc) khẳng định số test, bảng lỗi, số yêu cầu trong tài liệu khớp nguồn và tên test trong RTM còn tồn tại.

---

## 5. Kết quả

### 5.1 Bảng pass / fail (expected fail tách cột)
| Bộ test | Lượt / nguồn | Pass | Fail | Expected fail (`it.fails` / `xfail`) | Skip | Flaky | Ghi chú |
|---|---|---|---|---|---|---|---|
| AI Worker (pytest) | W4 | 1140 | 0 | 0 | 0 | – | 109 s; unit 927, integration 188, package 12, doc 13. CI `50645296882` và `50647760813`: 1140 passed |
| Commerce (Vitest) | CI `50645296882` (= `50647760813`) | 1724 | 0 | 0 | 0 | – | 103 file; local C10 cùng số (434 s): unit 1065, integration 467, API 192 |
| ↳ Golden liên service (trong Commerce) | C10 / CI | 21 | 0 | 0 | 0 | – | Lượt M11.3 trước khi sửa TD-18: 13 pass + **4 expected fail** |
| Web Playwright (API stub) | P1 | 359 | 0 | 0 | 13 | 2 | 374 lượt local; flaky = đỏ lần 1, xanh khi retry. 2 flaky local là test khác (`orders.spec.ts` mobile, `customer-livestream.spec.ts` "customer can add products…" desktop), không phải dòng 647 |
| Web Playwright (API stub) | CI `50644459573` (`2904aa5`, attempt 1) | 360 | **1** | 0 | 13 | 0 | **Fail:** `[desktop] customer-livestream.spec.ts:647` đỏ cả lượt đầu lẫn retry → job đỏ (**D-26**) |
| Web Playwright (API stub) | CI `50643039793`, `50646380799`, `50648320398`, `50649876980` | 360 | 0 | 0 | 13 | 1 | flaky = chính test dòng 647, đỏ lượt đầu cùng lỗi, xanh khi retry |
| Web Playwright (API stub) | CI `50645296882`, `50647760813` | 361 | 0 | 0 | 13 | 0 | test dòng 647 xanh ngay lượt đầu |
| E2E không stub | E1–E3 | 2 × 3 | 0 | 0 | 0 | 0 | retries 0; log `run1.txt`..`run3.txt`; lần thử trước E1 đỏ do locator của test (khớp thêm `__next-route-announcer__`), đã ghi lại |
| ↳ TC-080 trong workbook | E4 | 1 (1/1 lượt) | 0 | 0 | 0 | 0 | chỉ lượt E4; số theo workbook và e2e/README, file JSON gốc không có trong repo nên không dựng lại được |
| k6 | K1 | 7/7 ngưỡng | 0 | – | – | – | 57 455 request, 0 lỗi |

Expected fail trong lịch sử dự án (nay đều 0 vì lỗi đã sửa): worker `xfail(strict=True)` cho D-14, D-15 (M3.2) và 6 ca D-17 (M5.1) – gỡ khi sửa (DEFECTS.md); Commerce `it.fails` 4 ca golden TD-18 (M11.3) – gỡ ở M11.7 (`4db5de7`).

Các lượt đỏ trong đêm, giữ lại để minh bạch: C1 (11 fail – dữ liệu tồn đọng trong `commerce_test_db`), C3–C5 (1–6 fail – user id 5, outbox phụ thuộc thời gian, chạy song song), C8 (1 fail – outbox `dueInSeconds` −1.82 khi lượt có coverage chạy chậm). Đều ghi thành **D-23** (test phụ thuộc trạng thái DB/tải máy); không ngưỡng nào bị sửa, lượt kế tiếp trên DB tạo mới xanh hoàn toàn.

**Test fail trên CI – D-26 (mở, chưa sửa):** `apps/web/tests/customer-livestream.spec.ts:647` ("clarification event for same product keeps active AI hold popup visible", dự án `desktop`). Ở run `50644459573` (`2904aa5`, commit không sửa code ứng dụng) test **FAIL cả 2 lượt** (lượt đầu + retry) nên job Web Playwright đỏ – đây là fail, không phải flaky; lượt chạy lại của run bị hủy vì có push mới. Log (`gh run view 50644459573 --attempt 1 --log-failed`): cả 2 lượt dừng ở dòng 681 – `expect(getByText(/Đã giữ hàng cho bạn/i).first()).toBeVisible()`, *element(s) not found* sau 5000 ms, tức thẻ giữ hàng không hiện sau khi test phát `liveorder:order_detected` (bước 1, chưa tới bước clarification). Trên 7 run của PR #103, test đỏ lượt đầu ở 5 run, cùng dòng, cùng lỗi (bảng trên). **Nguyên nhân** (suy từ log + đọc code; không có trace vì artifact `playwright-report` của run không còn): race trong test – event được phát ngay sau `page.goto("/")`, trong khi listener ở `customer-live-chat.tsx` chỉ gắn sau hydrate và phụ thuộc `currentUser`, được nạp từ `localStorage` bằng `useEffect` + `queueMicrotask`; event đến sớm bị bỏ nên thẻ không bao giờ hiện. `retries: 1` che lỗi thành "flaky". Không sửa test/code trong đợt này; đề xuất cho chủ Web ở DEFECTS.md D-26.

Trạng thái CI của PR #103 (lịch sử): run `50643039793` (`b382701`) – job Commerce, Web Playwright, Web lint, commitlint xanh; job AI Worker đỏ 1 test tài liệu (bảng G.4 chưa có D-25, sửa ở `748c881`) và Gitleaks đỏ (D-25, xử lý ở `2904aa5`). Run `50644459573` (`2904aa5`) – AI Worker, Commerce, Gitleaks xanh; Web Playwright đỏ do D-26 nói trên. **Hiện tại:** run `50645296882` (HEAD `25fdda3`) – **cả 6 job xanh** (pytest worker 1140 passed; Commerce 1724 test / 103 file, coverage 94.14 / 90.29 / 96.58 / 94.14; Playwright 361 passed, 13 skipped, 0 flaky; Gitleaks xanh). **Commit chứa bộ nộp:** run `50647760813` (HEAD `7714b05`, commit thêm `submission/`) – 6/6 job xanh, số test và coverage giống hệt `50645296882` (đọc dòng `passed` và `All files` từ `gh run view 50647760813 --log`); run `50648320398` (HEAD `8a4ae33`) – 6/6 job xanh. **CI mới nhất của PR #103** (kiểm 2026-12-21 bằng `gh pr view 103 --json statusCheckRollup` và `gh run view --job <id> --log`): run `50649876980` (HEAD `34cabae`) – 6/6 job kết luận *success*: Commit message lint, Secret scan (Gitleaks), Web — TypeScript & ESLint, AI Worker — Pytest (1140 passed), Commerce — Vitest (103 file / 1724 passed, `All files` 94.14 / 90.29 / 96.58 / 94.14), Web — Playwright E2E (360 passed, 13 skipped, **1 flaky** – `[desktop] customer-livestream.spec.ts:647`, đỏ lượt đầu, xanh khi retry). Không job nào đỏ.

### 5.2 Báo cáo Code Coverage (> 90%)
| Thành phần | Lệnh | Nhánh | Hàm | Dòng | Nguồn |
|---|---|---|---|---|---|
| AI Worker (toàn code, bỏ `tests/`) | 1209/1267 (95.4%) | 387/424 (91.3%) | – | – | W4, đo local (CI không đo coverage worker) |
| ↳ `intent_policy.py` | 83/83 | 46/46 (100%) | – | – | W4 |
| ↳ `parse_intent.py` | 159/162 | 52/54 (96.3%) | – | – | W4 |
| **Commerce (CI, số chính thức)** | **94.14%** | **90.29%** | **96.58%** | **94.14%** | CI `50645296882` (= `50647760813` trên commit bộ nộp `7714b05`), cổng 90% |
| Commerce (local, tham khảo) | 18383/19327 (95.11%) | 4430/4915 (90.13%) | 924/961 (96.14%) | 95.11% | C10, gộp `e:`/`E:` |

- **Worker:** lệnh `python -B -m pytest services/ai-worker/tests --cov=services/ai-worker --cov-branch` (TEST_PLAN phụ lục E), đo local. Trước đêm 355/402 nhánh (88.3%, W2); M11.5 thêm 27 test (`gemini_rest` 12/20 → 20/20, `sqs_worker` 4/10 → 9/10); mẫu số tăng vì 2 script mới (`bench_offline.py`, `generate_golden.py`) được giữ lại trong phép đo, không loại file nào.
- **Commerce:** số chính thức là CI Linux (run `50645296882`, cùng số với run `50643039793`; nhánh 90.29%, dư 0.29 điểm so với cổng 90%). **Cách đo số local:** trên Windows báo cáo V8 đếm mỗi file hai lần (đường dẫn `e:\…` và `E:\…`, khác hoa/thường ký tự ổ đĩa; 135 file), một bản 0%, nên tổng gốc sai (47.55%) và lệnh thoát mã 1 vì ngưỡng. Số local C10 là sau khi gộp theo đường dẫn chữ thường bằng `istanbul-lib-coverage` (`node scripts/testdocs/merge_coverage_case.cjs <coverage-final.json>`), chạy Node 20 (CI Node 22) – chỉ để tham khảo, nhánh thấp hơn CI 0.16 điểm. Cả hai số đều sát ngưỡng – mọi thay đổi Commerce phải kèm test đủ nhánh.
- **Minh chứng – trích log CI thật** (run `50647760813`, commit `7714b05`, job "Commerce — Vitest", lấy bằng `gh run view 50647760813 --log`, đã bỏ mã màu ANSI và tiền tố thời gian; tên thư mục bị Vitest cắt bằng `...`):
  ```text
   Test Files  103 passed (103)
        Tests  1724 passed (1724)
  -------------------|---------|----------|---------|---------|
  File               | % Stmts | % Branch | % Funcs | % Lines |
  -------------------|---------|----------|---------|---------|
  All files          |   94.14 |    90.29 |   96.58 |   94.14 |
   src               |   95.89 |    88.11 |     100 |   95.89 |
   ...les/order/jobs |    88.9 |    83.39 |   89.13 |    88.9 |
   ...order/services |   98.03 |    92.91 |     100 |   98.03 |
   src/shared/queue  |     100 |    96.29 |     100 |     100 |
  ```
  Cùng run, job "AI Worker — Pytest": `1140 passed in 5.54s`; job "Web — Playwright E2E": `361 passed (3.2m)`, `13 skipped`.
- Lịch sử CI: run `50643039793` (`b382701`) cho cùng số coverage; run `50644459573` (`2904aa5`, commit chỉ sửa tài liệu, `.gitleaksignore` và 2 file summary k6, không sửa code) – số coverage không được chép (không dùng làm nguồn). Số chính thức: `50645296882` (`25fdda3`).

### 5.3 Kết quả kiểm thử tải / hiệu năng
**k6, Commerce local** (lượt K1, 2026-12-20 00:37–00:43; Node 20 trên host, Postgres Docker, DB `commerce_perf_db`, AWS bị chặn bằng `perf/no-aws.cjs`; file `docs/30-test-execution/perf/k6-load-summary.json`, `k6-load-stdout.txt`):

| Endpoint | Request | p50 | p95 | p99 | max | Ngưỡng p95 < 500 ms | Lỗi (ngưỡng < 1%) |
|---|---|---|---|---|---|---|---|
| `GET /api/livestreams/:id/products` | 18 724 | 110.85 ms | 245.52 ms | 379.20 ms | 856.85 ms | Đạt | 0.00% – Đạt |
| `GET /api/livestreams/:id/comments?limit=50` | 26 816 | 73.69 ms | 178.03 ms | 348.58 ms | 997.52 ms | Đạt | 0.00% – Đạt |
| `POST /api/livestreams/:id/comments` | 11 911 | 181.64 ms | 340.63 ms | 433.86 ms | 647.09 ms | Đạt | 0.00% – Đạt |
| Check `201` đường ghi (ngưỡng > 99%) | | | | | | 100.00% – Đạt | |
| **Tổng** | 57 455 request (gồm 4 của `setup()`) | | | | | **7/7 ngưỡng đạt** | 0 lỗi |

![Biểu đồ p50/p95/p99 theo endpoint, lượt K1](img/k6-latency.png)

*Hình: độ trễ p50/p95/p99 của 3 endpoint (lượt K1), đường đứt là ngưỡng p95 < 500 ms. Dựng bằng `python -X utf8 scripts/testdocs/plot_k6.py` từ `k6-load-summary.json` (metric `http_req_duration{endpoint:…}`, khoá `med`, `p(95)`, `p(99)`).*

Ngưỡng ghi ở TEST_PLAN 6.1 và commit `c7a0719` trước lần chạy; không sửa sau khi có kết quả. Lượt thử đầu (phiên `scheduled`, `setup()` dừng do 409 `MerchantAlreadyLiveError`) **không hợp lệ** và không dùng – k6 vẫn in ✓ khi không có mẫu nào, nên phải đọc số request.

**AI Worker offline** (lượt B1, `scripts/bench_offline.py`, `use_ai=False`, 10 000 comment, file `docs/30-test-execution/perf/worker-bench-offline.json`): p50 0.362 ms, p95 1.047 ms, p99 2.573 ms, **2157 comment/s** (1 luồng). Không đặt ngưỡng cho số này (TEST_PLAN 6.1). Giới hạn: máy local, không gồm độ trễ SQS/Lambda/AI thật.

### 5.4 Danh sách bug tìm được
Sổ lỗi đầy đủ: [DEFECTS.md](../40-defects/DEFECTS.md) (cột "vì sao test cũ không bắt được" bắt buộc); nợ kỹ thuật: [TECH_DEBT.md](../40-defects/TECH_DEBT.md).

| Mức | Tổng | Đã sửa | Mở | Chuyển TD |
|---|---|---|---|---|
| Cao | 11 | 10 | 1 | 0 |
| Trung bình | 7 | 7 | 0 | 0 |
| Thấp | 9 | 5 | 3 | 1 |

Tóm tắt 27 lỗi D-01..D-27:

| Mã | Mức | Nội dung ngắn | Phát hiện bằng | Trạng thái |
|---|---|---|---|---|
| D-01 | Cao | Lambda ZIP thiếu SDK, AI không chạy được | Rà nội dung ZIP | Đã sửa (`73ab382`) |
| D-02 | Thấp | Prompt chứa `\uXXXX` thay tiếng Việt | Review code | Đã sửa |
| D-03 | Cao | Cache AI trả kết quả phiên này cho phiên khác | Review code | Đã sửa (bỏ cache) |
| D-04 | Cao | AI lỗi tạm thời → fallback regex vẫn ra đơn | Review theo luật nghiệp vụ | Đã sửa |
| D-05 | TB | Bắt `AssertionError` che lỗi import thật | Review khi sửa D-04 | Đã sửa |
| D-06 | Thấp | Import thừa `httpx` trong test | Lint | Đã sửa |
| D-07 | TB | Kết quả OpenAI bị gắn `source: gemini` | Review; test bị `skip` che | Đã sửa |
| D-08 | Thấp | CLAUDE.md ghi sai số module ZIP | Đối chiếu tài liệu | Đã sửa (PR #92, chưa merge) |
| D-09 | Thấp | `sqs_worker` log nhầm lỗi AI thành "Invalid comment event" | Đối chiếu code | **Mở** |
| D-10 | Cao | Worker log nguyên nội dung comment | Gỡ skip | Đã sửa |
| D-11 | TB | Bản không dấu `chot a12 2` thiếu số lượng | Gỡ skip | Đã sửa |
| D-12 | Thấp | Log `session_id` không lọc | Quét log | Đã sửa |
| D-13 | Cao | Ngữ pháp mã không khớp mã thật của Commerce | Đối chiếu seed | Đã sửa (`a471c04`) |
| D-14 | Cao | Nhiều size/màu vẫn chốt đơn | **EP** | Đã sửa |
| D-15 | TB | Màu không dấu bị bỏ | **EP** | Đã sửa |
| D-16 | Cao | Số lượng 101 ra đơn, Commerce chỉ nhận ≤ 100 | **BVA** | Đã sửa (`4728727`) |
| D-17 | Cao | `quantity` sai vẫn gửi trong envelope | **Contract test** | Đã sửa |
| D-18 | Thấp | Example contract lệch output thật | Contract test | Chuyển TD-19 |
| D-19 | TB | OpenAI trong ZIP ném `ModuleNotFoundError` không phân loại | **Package test** | Đã sửa |
| D-20 | TB | Mutation score 97.1% không tái lập được | **Mutation** (chạy lại) | Đã sửa quy trình |
| D-21 | Thấp | Code chết `apply_ai_decision`, `ai_available` | **Mutation** | Đã sửa (xoá) |
| D-22 | Cao | Commerce log nội dung comment ở mọi môi trường | Đọc code đường k6 | Đã sửa (M11.7) |
| D-23 | Thấp | Test integration Commerce phụ thuộc DB/tải máy | Lượt C1–C5, C8 | **Mở** |
| D-24 | Cao | Thêm 6 dòng log nội dung comment/payload ở Commerce | Grep toàn bộ `console.*` | Đã sửa (M11.7) |
| D-25 | TB | Summary k6 đã commit chứa 2 JWT local | Rà secret trước PR | Đã sửa (2026-12-21) – `handleSummary` bỏ `setup_data`, xoá khỏi file ở HEAD, `check_no_jwt_in_results.mjs`; không viết lại lịch sử, token đã hết hạn, khoá ký staging tách riêng (Terraform `random_password` → SSM → ECS; chưa kiểm drift trên AWS) |
| D-26 | Thấp | Test UI `customer-livestream.spec.ts:647` fail cả 2 lượt ở CI `50644459573` (race event ↔ hydrate) | Đọc log CI | **Mở** |
| D-27 | Cao | `config.ts` lùi về khoá ký JWT mặc định công khai khi thiếu `SECRET_KEY`; chặn chỉ chạy khi `NODE_ENV=production` → fail-open | Đọc code khi xác nhận khoá ký (D-25) | **Mở** – chỉ ghi đề xuất, không sửa code (mục 6.3) |

Nợ kỹ thuật đáng chú ý của đợt này (không tính vào 27 lỗi):

| Mã | Mức | Nội dung | Phát hiện bằng | Trạng thái |
|---|---|---|---|---|
| TD-18 | Cao | Commerce tự biến "hỏi lại" thành đơn, bỏ qua `reason_codes` | Golden file liên service: 4 ca ra đơn sai (expected fail) | Sửa M11.7 (`4db5de7`) |
| TD-16 | – | Log nội dung comment khi giả lập SQS | ADR-04 | Sửa M11.7 |
| TD-17 | – | Kết quả AI sai schema bị giao lại mãi | Giá trị biên D-16 | Sửa M11.8 (`2ebc2a9`; consumer 2 chỉ xoá, không ghi REJECTED) |
| TD-20 | Cao (priority Thấp) | Reconciler "Zero-Drop" tạo đơn từ comment thô, không cần kết quả AI | Khi sửa TD-18 | **Không sửa** (leader 2026-12-20) – xem mục 6.3 |
| TD-21 | Thấp | Terraform state chứa khoá ký JWT staging ở dạng rõ (`random_password` → SSM) | Đọc file `.tf` khi xác nhận khoá ký (D-25); không đọc state | Mở – cần người quản lý hạ tầng |

Kỹ thuật → lỗi: review/rà ZIP (D-01..D-05, D-07), gỡ skip (D-10, D-11), EP (D-14, D-15), BVA (D-16), contract (D-17, D-18), package (D-19), mutation (D-20, D-21), golden liên service (TD-18 tái hiện), grep log (D-24), rà secret trong kết quả test (D-25), đọc code cấu hình (D-27).

---

## 6. Kết luận

### 6.1 Đánh giá chất lượng hệ thống
- **Tiêu chí ra:** 0 fail ở Worker (1140) và Commerce (1724); **Web chưa đạt ổn định** – CI `50644459573` có 1 fail (`customer-livestream.spec.ts:647`, D-26), 4 run khác chỉ xanh nhờ retry, 2 run xanh ngay (361 passed + 13 skip ở `50645296882`/`50647760813`); lượt local P1: 359 passed, 13 skip, 2 flaky; coverage worker lệnh 95.4% / nhánh 91.3% (local W4), Commerce lệnh 94.14% / nhánh 90.29% (CI `50645296882`); k6 đạt 7/7 ngưỡng định trước; E2E không stub xanh 3 lượt liên tiếp E1–E3 (log trong repo); ca TC-080 trong workbook ghi **1/1 lượt pass**, chỉ từ lượt E4 ([2026-12-19-night-runs.md](../30-test-execution/2026-12-19-night-runs.md)).
- **Điểm mạnh:** logic quyết định của worker được phủ đủ ba kỹ thuật hộp đen, CFG cho mọi đường cơ sở, nhánh 100% ở `intent_policy.py` và mutation điểm chặt 93.8% (`d6c8163`); 10/11 lỗi mức Cao đã sửa, mỗi lỗi có test hồi quy (lỗi Cao còn lại – D-27 – mới tìm 2026-12-21, chưa sửa).
- **Điểm yếu còn lại:** nhánh Commerce chỉ dư 0.29 điểm so với cổng CI; TD-20 vẫn có thể tạo đơn cho comment mà worker đã hỏi lại; test integration Commerce phụ thuộc môi trường (D-23); chưa kiểm AI thật, AWS thật, độ trễ SQS/Lambda; **D-27** – thiếu `SECRET_KEY` ngoài môi trường `production` thì Commerce chạy với khoá ký công khai (fail-open), staging hiện chỉ được che nhờ `ENV NODE_ENV=production` trong Dockerfile. Hệ thống đủ tốt cho demo và staging có giám sát, chưa đủ để coi là an toàn hoàn toàn cho production khi job reconciler bật.

### 6.2 Bài học kinh nghiệm
- **Đặt biên của bên nhận cạnh bên gửi** (D-16/D-17) và **test liên service bằng output thật** (TD-18) là hai kỹ thuật hiệu quả nhất cho lỗi mức Cao – mỗi service tự đúng, ghép lại mới sai.
- **`skip` không mã lỗi che lỗi** (D-07, D-10, D-11): lỗi đã biết nên ghi bằng `it.fails`/`xfail(strict=True)` – khi lỗi được sửa, test tự đỏ buộc gỡ nhãn.
- **Số đo phải tái lập được:** mutation 97.1% chỉ là may mắn khi máy bận (D-20); coverage Windows đếm đôi `e:\`/`E:\` cho 47.55% sai. Từ đó: số chính thức lấy từ CI, số local luôn kèm cách đo.
- **Lỗi riêng tư phải rà theo mẫu, không theo từng dòng:** sửa D-22 bằng grep toàn bộ `console.*` mới thấy thêm 6 dòng (D-24).
- **Kết quả test cũng là dữ liệu nhạy cảm (D-25):** summary k6 ghi nguyên `setup_data` gồm 2 JWT local và đã được push. Gitleaks trong CI chặn PR; đã che token ở HEAD và ở `2904aa5` thêm vào `.gitleaksignore` đúng 2 dấu vân tay của commit `526499b`, token **vẫn còn trong lịch sử Git**. Xử lý (2026-12-21, D-25 → Đã sửa): `handleSummary` của k6 bỏ `setup_data`, khối này bị xoá khỏi file kết quả ở HEAD, thêm `scripts/testdocs/check_no_jwt_in_results.mjs` chặn token; **không viết lại lịch sử**; 2 token đã hết hạn (exp 2026-12-21 00:37); khoá ký staging tách riêng khỏi khoá local (Terraform `random_password` → SSM → ECS, theo cấu hình hạ tầng trong repo; chưa kiểm drift trên AWS). Xác nhận khoá ký lại lộ ra **D-27**: thiếu `SECRET_KEY` thì Commerce lùi về khoá công khai – chặn kiểu "chỉ cấm ở production" là fail-open. Bài học: **lộ secret → xoay khoá, không xoá lịch sử**; chạy quét secret trước khi commit kết quả test, không commit trace/summary chưa lọc (trace E2E vì thế được giữ ngoài repo).
- **Không sửa ngưỡng sau khi thấy kết quả:** ngưỡng k6 commit trước (`c7a0719`); lượt Commerce đỏ vì môi trường được ghi thành lỗi (D-23) thay vì nới test.

### 6.3 Hướng mở rộng
- **TD-20 – lỗi đã biết, không sửa trước hạn nộp** (quyết định leader 2026-12-20): severity **Cao**, priority **Thấp**. Lý do là đánh đổi có chủ đích của Zero-Drop – thà tạo nhầm đơn (người bán còn huỷ được) còn hơn mất đơn của khách đã chốt. Hướng làm: ghi khoá `ai-comment-<id>` ngay khi nhận kết quả AI (trước mọi nhánh); reconciler chỉ tạo đơn cho comment chưa có kết quả AI sau ngưỡng dài hơn độ trễ worker, hoặc đẩy lại comment vào queue thay vì tự tạo đơn; thêm golden "reconciler chạy trước kết quả AI" (`several-sizes`) trên `livestream_comments` thật.
- **D-27 (Cao, mở – cần chủ Commerce):** đảo chặn thành fail-closed – thiếu `SECRET_KEY` thì không khởi động trừ khi `NODE_ENV` là `development`/`test`; từ chối giá trị bằng chuỗi mẫu `.env.example`; đặt `NODE_ENV=production` cả trong task definition ECS; thêm unit test nạp `config.ts` với env thiếu khoá. Đã kiểm (chỉ đọc): `auth-token.service.ts:64-70`, `auth.middleware.ts:36-42` so chữ ký bằng `timingSafeEqual` – không có lỗi timing.
- **TD-21:** giới hạn quyền đọc bucket Terraform state hoặc tạo khoá ký ngoài Terraform (state giữ khoá dạng rõ).
- **D-26:** test `customer-livestream.spec.ts:647` chờ trang sẵn sàng (như test đầu file) trước khi phát event, hoặc phát lại trong `expect.poll` (cần chủ Web).
- **D-23:** tạo user riêng trong `beforeAll`, TRUNCATE trước khi chạy, nới ngưỡng thời gian tuyệt đối (cần chủ Commerce).
- System test trên staging khi được duyệt (M6): SQS/Lambda thật, đo tải có độ trễ SQS; DLQ (TD-13).
- E2E không stub cho luồng comment → đơn khi có worker chạy local; đưa E2E vào CI.
- Hiệu năng: hiện chỉ có **một lượt load 20 VU** (K1). Cần thêm kịch bản stress / ramp / spike / soak (`ramping-vus`, `ramping-arrival-rate`) để tìm điểm gãy, và lặp lại nhiều lượt để lấy khoảng dao động (min–max, độ lệch) thay vì một số đơn lẻ.
- Tăng biên an toàn nhánh Commerce trên 90%; đo coverage worker trong CI.

Tài liệu vấn đáp (quyết định + câu hỏi dự kiến theo từng mốc): [HOC_VAN_DAP.md](HOC_VAN_DAP.md).
