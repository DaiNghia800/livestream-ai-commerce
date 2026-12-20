# Báo cáo kiểm thử phần mềm – Hệ thống bán hàng livestream có AI

Đối tượng: AI Worker (Python, kiểm thử sâu nhất), Commerce (Express + PostgreSQL), Web (Next.js). Tài liệu theo bộ artefact IEEE 829 / ISO/IEC/IEEE 29119-3, chỉ mục ở [docs/README.md](../README.md).

**Quy tắc số liệu.** Mọi số ở mục 5 lấy từ các lượt chạy thật đêm 2026-12-19 → 20 trên máy local (Windows 10, Python 3.13.3, Node 20.12.2, PostgreSQL 16 trong Docker); mỗi số ghi mã lượt chạy (W*, C*, P*, E*, K*) tra được ở [2026-12-19-night-runs.md](../30-test-execution/2026-12-19-night-runs.md). Số không đo trong đêm (mutation) được đánh dấu rõ kèm nguồn. `it.fails` / `xfail` được báo là **expected fail**, không gộp vào pass. **Commerce (số test + coverage) lấy từ CI Linux** – run `50643039793` (PR #103, commit `b382701`, job Commerce — Vitest xanh); số local C10 chỉ ghi kèm chú thích vì trên Windows V8 đếm đôi đường dẫn `e:\` và `E:\`. Bảng đối chiếu toàn bộ số và nguồn: [SO_LIEU_DOI_CHIEU.md](SO_LIEU_DOI_CHIEU.md).

## Số liệu chốt

| Chỉ số | Giá trị | Nguồn |
|---|---|---|
| AI Worker | 1140 passed, 0 fail, 0 skip, 0 expected fail (unit 927, integration 188, package 12, doc 13) | lượt W4; TEST_PLAN phụ lục A, G.1 |
| Coverage Worker (chỉ code, bỏ `tests/`) | lệnh 1209/1267 (95.4%), nhánh 387/424 (91.3%) | W4; TEST_PLAN G.2 |
| Commerce | **1724 passed / 103 file**, 0 fail, 0 expected fail | CI run `50643039793` (`b382701`); local C10 cùng số (unit 1065, integration 467, API 192) |
| Coverage Commerce (CI) | **lệnh 94.14%, nhánh 90.29%, hàm 96.58%, dòng 94.14%** (cổng CI 90%) | CI run `50643039793`, dòng `All files` của `npm run test:coverage` |
| Coverage Commerce (local, chỉ tham khảo) | lệnh 18383/19327 (95.11%), nhánh 4430/4915 (90.13%), hàm 924/961 (96.14%) – Windows đếm đôi `e:\`/`E:\`, đã gộp bằng `scripts/testdocs/merge_coverage_case.cjs` | lượt C10 |
| Web (Playwright, API stub) | 374 lượt: 359 passed, 13 skipped, 0 failed, 2 flaky (đỏ rồi xanh khi retry). CI run `50643039793` (`b382701`): 360 passed, 1 flaky, 13 skipped | lượt P1; CI |
| E2E không stub | 2/2 passed × 3 lượt liên tiếp (retries 0) | E1–E3, [e2e/README.md](../30-test-execution/e2e/README.md) |
| k6 (Commerce local) | 57 455 request, 0 lỗi, 7/7 ngưỡng đạt | K1, [perf/README.md](../30-test-execution/perf/README.md) |
| Mutation (2 module lõi) | điểm thường 94.1%, điểm chặt 93.8% – **đo trước đêm** (`d6c8163`); 2 module đích không đổi từ commit đó (`git log d6c8163..HEAD` rỗng) | TEST_PLAN phụ lục F, G.3 |
| Lỗi | 25 (Cao 10, TB 7, Thấp 8): 21 đã sửa, 3 mở (D-09, D-23, D-25), 1 chuyển TD-19 | DEFECTS.md D-01..D-25, TEST_PLAN G.4 |
| Yêu cầu truy vết | 27 yêu cầu có test; 2 yêu cầu thuộc Commerce không có test tự động trong bộ worker (đã có ca Commerce trong workbook) | TEST_PLAN phụ lục D; workbook sheet RTM |
| Workbook test case | 80 ca: Pass 78, Pass (chạy tay – k6, đo worker) 2, Expected fail 0, Fail 0, Chưa có test 0; 4 yêu cầu worker (REQ-05, 09, 10, 19) không có ca trong sheet, test tự động ở TEST_PLAN phụ lục D | [test-cases.xlsx](../20-test-design/test-cases.xlsx) |

---

## 1. Giới thiệu

### 1.1 Hệ thống được kiểm thử
Khách xem livestream và bình luận "Chốt A12 size M 2 cái". Commerce lưu bình luận, lọc sơ bộ rồi đẩy sự kiện `comment.created` qua SQS. AI Worker (Lambda) phân loại ý định và trả `decision` ∈ {`no_purchase`, `needs_clarification`, `purchase_candidate`} kèm `reason_codes`. Commerce đọc kết quả, tra SKU/tồn kho, tạo đơn nháp hoặc hỏi lại khách. Kiến trúc chi tiết: [ARCHITECTURE.md](../00-overview/ARCHITECTURE.md).

```mermaid
flowchart LR
    K["Khách (Web)"] -->|POST comment| C1["Commerce<br/>lọc + lưu"]
    C1 -->|comment.created| Q1[("SQS")]
    Q1 --> W["AI Worker<br/>guard → regex → (AI) → apply_decision"]
    W -->|intent-result v1| Q2[("SQS kết quả")]
    Q2 --> C2["Commerce consumer<br/>SKU, tồn kho, đơn nháp"]
    C2 --> DB[("PostgreSQL")]
    C2 -->|realtime / IVS chat| K
```

### 1.2 Rủi ro chính (định hướng kiểm thử)
| Rủi ro | Hậu quả | Kỹ thuật chính |
|---|---|---|
| Ra đơn khi khách chưa chốt rõ (nhiều size, câu điều kiện, số lượng vô lý) | Giữ hàng sai, mất niềm tin | EP, BVA, bảng quyết định, golden file liên service |
| Lộ nội dung bình luận (số điện thoại, địa chỉ) qua log | Vi phạm riêng tư | Test chuỗi đánh dấu (worker và Commerce) |
| Message sai định dạng bị giao lại mãi | Khách thấy "đang xử lý" vô hạn, kẹt queue | Contract test, unit + golden TD-17 |
| Bán vượt tồn khi nhiều người chốt cùng lúc | Thiếu hàng | Integration song song trên DB thật |
| Chậm khi tải cao | Mất bình luận giờ cao điểm | k6, đo worker offline |

### 1.3 Phạm vi
- **Có kiểm:** toàn bộ logic worker (hộp đen + hộp trắng), các consumer và luồng đơn/tồn kho/thanh toán sandbox của Commerce trên Postgres thật, UI Web (API stub) và một luồng E2E không stub.
- **Không kiểm:** AI thật (Gemini/OpenAI), AWS thật (SQS, Lambda, IVS, S3), staging, cổng thanh toán thật. Lý do: quy tắc dự án không dùng AWS/secret trong kiểm thử; mọi test hermetic (`services/ai-worker/tests/conftest.py` chặn socket, `sleep`, xoá key AI; Commerce chạy với `perf/no-aws.cjs`).

### 1.4 Phân công thành viên
| Thành viên | MSSV | Phần phụ trách | Tỷ lệ đóng góp |
|---|---|---|---|
| _(điền)_ | _(điền)_ | _(điền)_ | _(điền)_ |
| _(điền)_ | _(điền)_ | _(điền)_ | _(điền)_ |
| _(điền)_ | _(điền)_ | _(điền)_ | _(điền)_ |

---

## 2. Test Plan và RTM

### 2.1 Test plan
Kế hoạch đầy đủ (IEEE 829 rút gọn, 14 mục): [TEST_PLAN.md](../10-test-plan/TEST_PLAN.md); bản tóm tắt một trang ở sheet **TestPlan** của workbook.

| Mục | Nội dung |
|---|---|
| Mức kiểm thử | Unit → Integration (DB thật, golden file liên service) → API → UI/E2E → Hiệu năng |
| Công cụ | pytest + pytest-cov + mutmut (worker); Vitest + Supertest + V8 coverage (Commerce); Playwright (Web); k6 (tải) |
| Tiêu chí vào | Code ở nhánh kiểm thử; DB test đã migrate; không cần AWS |
| Tiêu chí ra | 0 test fail; worker lệnh và nhánh > 90%; Commerce ≥ 90% cả 4 chỉ số (CI chặn); mỗi yêu cầu có ≥ 1 ca hoặc lý do; k6 đạt ngưỡng mục 6.1 |
| Ngưỡng hiệu năng | `http_req_failed` < 1%, p(95) < 500 ms cho từng endpoint, check ghi comment > 99% – **ghi vào TEST_PLAN mục 6.1 và commit (`c7a0719`) trước lần chạy k6 đầu tiên**, không sửa sau khi thấy kết quả |
| Tạm dừng | Cần AWS/deploy/secret; quyết định nghiệp vụ chưa rõ |
| Môi trường | Windows 10 local; Postgres 16 Docker; DB riêng cho từng việc (`commerce_night_test_db`, `commerce_perf_db`, `commerce_e2e_db`), không dùng DB dev |

### 2.2 Ma trận truy vết (RTM)
- 27 yêu cầu REQ-01..REQ-27 của AI Worker (nguồn: CLAUDE.md, contract, ADR, giới hạn Commerce) – mỗi yêu cầu có test tự động, test `test_test_plan_doc.py::test_traceability_references_exist` khẳng định tên test còn tồn tại (TEST_PLAN phụ lục D).
- Workbook bổ sung REQ-C01..C14 (Commerce) và REQ-W01..W05 (Web): tổng 46 yêu cầu, sheet **RTM** liên kết yêu cầu → ca → trạng thái lần chạy.
- 2 yêu cầu worker không có test trong bộ pytest vì thuộc Commerce (khử trùng `event_id`; SKU/giá/tồn kho) – nay có ca Commerce tương ứng trong workbook (TC-058..TC-061, TC-066).

| Yêu cầu | Mô tả ngắn | Ca đại diện | Trạng thái |
|---|---|---|---|
| REQ-C04 | Consumer không tự tạo đơn khi worker hỏi lại | TC-061 (golden, DB thật) | Pass (M11.3 là expected fail – TD-18, sửa ở M11.7) |
| REQ-C05 | Kết quả AI sai schema không bị giao lại mãi | TC-062 | Pass (TD-17 sửa ở M11.8) |
| REQ-C13 | Commerce không log nội dung comment | TC-074 | Pass (D-22 sửa ở M11.7) |
| REQ-C14 | Hiệu năng API comment/sản phẩm | TC-075 (k6) | Pass (chạy tay) |
| REQ-W05 | Luồng thật UI ↔ API ↔ DB | TC-080 (E2E) | Pass |

---

## 3. Thiết kế test case

Workbook [test-cases.xlsx](../20-test-design/test-cases.xlsx) (sheet TestCases): 80 ca đại diện, cột ID, yêu cầu, loại test, kỹ thuật (EP/BVA/DT/CFG), tiền điều kiện, bước, dữ liệu, mong đợi, thực tế, trạng thái, link test. Cột "thực tế" và "trạng thái" do `scripts/testdocs/build_test_cases_xlsx.py` điền từ file kết quả của lượt chạy (không gõ tay); ca có `it.fails`/`xfail` hiện "Expected fail".

### 3.1 Phân vùng tương đương (EP)
5 trường đầu vào (mã, số lượng, từ chốt, màu, size) → 32 lớp EC-M1..M8, EC-Q1..Q10, EC-K1..K2, EC-C1..C6, EC-S1..S5, mỗi lớp một đại diện (`tests/test_equivalence_classes.py`). Cặp có dấu/không dấu phải cho cùng kết quả (D-11). Phát hiện: **D-14** (Cao – nhiều size/màu vẫn chốt đơn), D-15. Nguồn: TEST_PLAN C.1, C.2.

### 3.2 Giá trị biên (BVA)
Biên lấy từ validation thật phía nhận (Commerce), không tự đặt: số lượng −1, 0, 1, 2, 99, 100, 101; độ dài comment 1, 999, 1000, ~10 000 (chống regex chạy lâu); độ dài mã 50/51; ngưỡng confidence 0.5/0.85 của Commerce. Phát hiện **D-16** (Cao): 101 ra `purchase_candidate` trong khi Commerce chỉ nhận ≤ 100.

```mermaid
flowchart LR
    a["-1"]:::bad --- b["0"]:::bad --- c["1"]:::ok --- d["2"]:::ok --- e["99"]:::ok --- f["100"]:::ok --- g["101"]:::bad
    classDef ok fill:#d4edda,stroke:#2e7d32
    classDef bad fill:#f8d7da,stroke:#c62828
```

### 3.3 Bảng quyết định (DT)
`apply_decision` – cổng chung cho regex và AI: 5 điều kiện, 13 cột R1–R13, chỉ R2 ra đơn (`test_decision_table.py`, `test_only_one_column_allows_an_order`). Bảng quyết định thứ hai mới ở M11.7: `allowsSelfHeal(reason_codes)` của Commerce – 6 tổ hợp cho phép, 13 reason chặn, 4 dạng dữ liệu lạ (`self-heal-reason-codes.test.ts`, 37 ca).

### 3.4 Đồ thị luồng điều khiển (CFG) và độ phức tạp
[cfg/CFG.md](../20-test-design/cfg/CFG.md): 3 hàm có sơ đồ Mermaid, bảng đường cơ sở và tên test cho từng đường; `scripts/testdocs/cfg_check.py` kiểm E − N + 2 = số quyết định + 1 = hạng ma trận đường.

| Hàm | V(G) (E−N+2 = quyết định+1) | `radon cc -s` | Giải thích chênh lệch |
|---|---|---|---|
| `_validate_number` | 4 | 4 | – |
| `apply_decision` | 9 | 15 | radon cộng thêm 6 toán tử `and`/`or` (CFG mức điều kiện); bản vẽ ở mức câu lệnh |
| `_failure_kind` | 5 | 5 | – |

Đường thật của 13 cột bảng quyết định được kiểm bằng `sys.settrace` (đi đúng nút đã vẽ).

### 3.5 Hộp trắng bổ sung
- Coverage nhánh là tiêu chí ra (mục 5.2).
- Mutation testing trên `parse_intent` + `intent_policy` (764 mutant; 47 mutant sống đã phân loại hết: 17 chỉ đổi log, 10 tương đương, 10 thứ tự sort, …). Bài học D-20: số 97.1% cũ không tái lập được do timeout khi máy bận → báo cả điểm thường và điểm chặt, có bước chạy lại timeout (`scripts/run_mutation.py`).

---

## 4. Năm loại test

| # | Loại | Đối tượng | Cách làm | Ví dụ tiêu biểu |
|---|---|---|---|---|
| 1 | **Unit** | Hàm thuần của worker; service/job Commerce với pg giả | pytest 927 ca; Vitest 1065 ca | `test_decision_table.py`; `invalid-ai-result.test.ts` (phân loại lỗi do message và lỗi hạ tầng) |
| 2 | **Integration** | Worker trong process; Commerce + PostgreSQL thật; **liên service** worker → Commerce | pytest 188; Vitest 467 trên `commerce_night_test_db` | Golden file: 8 output thật của worker (`generate_golden.py`) đưa vào cả hai consumer Commerce với DB thật (21 ca) |
| 3 | **API / Contract** | HTTP Commerce; hợp đồng message worker ↔ Commerce | Supertest 192 ca; contract test đối chiếu envelope với bản sao schema zod | `auth.api.test.ts`; `test_contracts.py` bắt D-17 |
| 4 | **UI / E2E** | Web Next.js | Playwright trên bản build với API stub (CI): 374 lượt = desktop + mobile; 1 spec **không stub** gọi Commerce + Postgres local | `review-queue.spec.ts`; `e2e/auth-real.spec.ts` đăng ký → đăng nhập → refresh token thật |
| 5 | **Hiệu năng** | API Commerce; xử lý worker | k6 3 kịch bản × 20 VU × 2 phút; script đo worker offline 10 000 comment | Mục 5.3 |

Thêm theo chiều ngang: **hồi quy** (mỗi lỗi có test gắn tên trong DEFECTS.md; toàn bộ suite chạy ở CI mỗi PR), **package test** (Lambda ZIP import được trong interpreter cô lập, phát hiện D-19), **riêng tư** (chuỗi đánh dấu trong comment, spy log mọi mức – worker 29 ca, Commerce 8 ca).

---

## 5. Kết quả

### 5.1 Pass / fail / expected fail
| Bộ test | Lượt | Pass | Fail | Expected fail | Skip | Ghi chú |
|---|---|---|---|---|---|---|
| AI Worker | W4 | 1140 | 0 | 0 | 0 | 109 s |
| Commerce | CI `50643039793` | 1724 | 0 | 0 | 0 | 103 file; local C10 cùng số (434 s) |
| Golden liên service (trong C10) | C10 | 21 | 0 | 0 | 0 | Lượt M11.3 trước khi sửa TD-18: 13 pass + **4 expected fail** |
| Web Playwright (API stub) | P1 | 359 | 0 | 0 | 13 | 2 flaky (đỏ lần 1, xanh khi retry) – tranh chấp tài nguyên, không phải lỗi UI |
| E2E không stub | E1–E3 | 2 × 3 | 0 | 0 | 0 | Lần thử trước E1 đỏ do locator của test (khớp thêm `__next-route-announcer__`), đã ghi lại |

Các lượt đỏ trong đêm, giữ lại để minh bạch: C1 (11 fail – dữ liệu tồn đọng trong `commerce_test_db`), C3–C5 (1–6 fail – user id 5, outbox phụ thuộc thời gian, chạy song song), C8 (1 fail – outbox `dueInSeconds` −1.82 khi lượt có coverage chạy chậm). Đều ghi thành **D-23** (test phụ thuộc trạng thái DB/tải máy); không ngưỡng nào bị sửa, lượt kế tiếp trên DB tạo mới xanh hoàn toàn.

### 5.2 Coverage lệnh và nhánh
| Thành phần | Lệnh | Nhánh | Hàm | Lượt |
|---|---|---|---|---|
| AI Worker (toàn code) | 1209/1267 (95.4%) | 387/424 (91.3%) | – | W4 |
| `intent_policy.py` / `parse_intent.py` | 83/83 / 159/162 | 46/46 / 52/54 | – | W4 |
| Commerce (CI, số chính thức) | 94.14% | 90.29% | 96.58% | CI `50643039793` |
| Commerce (local, tham khảo) | 18383/19327 (95.11%) | 4430/4915 (90.13%) | 924/961 (96.14%) | C10, gộp `e:`/`E:` |

- Worker: trước đêm 355/402 nhánh (88.3%). M11.5 chỉ thêm 27 test (`gemini_rest` 12/20 → 20/20, `sqs_worker` 4/10 → 9/10); mẫu số tăng vì 2 script mới được giữ lại trong phép đo.
- Commerce: số chính thức là CI Linux (run `50643039793`, nhánh 90.29%, dư 0.29 điểm so với cổng 90%). Trên Windows báo cáo V8 đếm mỗi file hai lần (`e:\` và `E:\`), cho số sai 47.55%; số local C10 là sau khi gộp theo đường dẫn chữ thường bằng `istanbul-lib-coverage`, chỉ để tham khảo (Node 20, khác CI Node 22). Cả hai số đều sát ngưỡng – mọi thay đổi Commerce phải kèm test đủ nhánh.

### 5.3 Hiệu năng
**k6, Commerce local** (lượt K1, Node 20 trên host, Postgres Docker, DB `commerce_perf_db`, AWS bị chặn bằng `perf/no-aws.cjs`):

| Endpoint | p(95) | Ngưỡng | Lỗi |
|---|---|---|---|
| GET sản phẩm phiên | 245.52 ms | < 500 ms | 0% |
| GET bình luận | 178.03 ms | < 500 ms | 0% |
| POST bình luận | 340.63 ms | < 500 ms | 0% |
| **Tổng** | 57 455 request | 7/7 ngưỡng đạt | 0 lỗi |

**AI Worker offline** (`scripts/bench_offline.py`, `use_ai=False`, 10 000 comment): p50 0.362 ms, p95 1.047 ms, p99 2.573 ms, 2157 comment/s. Giới hạn: máy local, không gồm độ trễ SQS/Lambda/AI thật.

### 5.4 Danh sách lỗi
Sổ lỗi [DEFECTS.md](../40-defects/DEFECTS.md) (cột "vì sao test cũ không bắt được" bắt buộc) và nợ kỹ thuật [TECH_DEBT.md](../40-defects/TECH_DEBT.md).

| Mức | Tổng | Đã sửa | Mở | Chuyển TD |
|---|---|---|---|---|
| Cao | 10 | 10 | 0 | 0 |
| Trung bình | 7 | 6 | 1 | 0 |
| Thấp | 8 | 5 | 2 | 1 |

Lỗi/nợ đáng chú ý của đợt này:
| Mã | Mức | Nội dung | Phát hiện bằng | Trạng thái |
|---|---|---|---|---|
| TD-18 | Cao | Commerce tự biến "hỏi lại" thành đơn, bỏ qua `reason_codes` | Golden file liên service: 4 ca ra đơn sai (expected fail) | Sửa M11.7 |
| D-22, D-24 | Cao | Commerce log nguyên nội dung comment (9 dòng) | Đọc code; grep toàn bộ `console.*` khi sửa | Sửa M11.7 |
| TD-16 | – | Log nội dung comment khi giả lập SQS | ADR-04 | Sửa M11.7 |
| TD-17 | – | Kết quả AI sai schema bị giao lại mãi | Giá trị biên D-16 | Sửa M11.8 (consumer 2 chỉ xoá, không ghi REJECTED) |
| D-23 | Thấp | Test integration Commerce phụ thuộc DB/tải máy | Các lượt C1–C5, C8 | Mở |
| TD-20 | Cao (priority Thấp) | Reconciler "Zero-Drop" tạo đơn từ comment thô, không cần kết quả AI | Khi sửa TD-18 | **Không sửa** (leader 2026-12-20): lỗi đã biết, đánh đổi Zero-Drop – thà tạo nhầm đơn còn hơn mất đơn; đưa vào Hướng mở rộng |
| D-25 | TB | Summary k6 đã commit chứa 2 JWT access token local (đã push); Gitleaks CI đỏ | Rà secret trước PR | Mở – chờ quyết định |
| D-09 | Thấp | `sqs_worker` log nhầm lỗi AI thành "Invalid comment event" | Đối chiếu tài liệu | Mở |

Kỹ thuật → lỗi: review/rà ZIP (D-01..D-05, D-07), gỡ skip (D-10, D-11), EP (D-14, D-15), BVA (D-16), contract (D-17, D-18), package (D-19), mutation (D-20, D-21), golden liên service (TD-18 tái hiện), grep log (D-24).

---

## 6. Kết luận

- **Đạt tiêu chí ra:** 0 fail ở cả ba bộ (Worker 1140, Commerce 1724, Web 359 + 13 skip); coverage worker lệnh 95.4% / nhánh 91.3% (local W4), Commerce lệnh 94.14% / nhánh 90.29% (CI `50643039793`); k6 đạt 7/7 ngưỡng định trước; E2E thật xanh 3 lượt liên tiếp.
- **Kỹ thuật hiệu quả nhất cho lỗi mức Cao:** đặt biên của bên nhận cạnh bên gửi (D-16/D-17) và test liên service bằng output thật (TD-18) – mỗi service tự đúng, ghép lại mới sai.
- **Bài học quy trình:** `skip` không mã lỗi che lỗi (D-07); số đo phải tái lập được (D-20 mutation, coverage đếm đôi trên Windows); lỗi riêng tư phải rà theo mẫu, không theo từng dòng (D-24).
- **Còn mở:** D-25 (token trong summary k6, Gitleaks đỏ), D-23 (test phụ thuộc môi trường), D-09; TD-20 là lỗi đã biết, chốt không sửa (severity Cao, priority Thấp); chưa kiểm AI thật, AWS thật, độ trễ SQS/Lambda; Commerce nhánh chỉ dư 0.29 điểm so với ngưỡng CI.
- **Hướng tiếp theo:** TD-20 (Hướng mở rộng, đã chốt không sửa trước hạn nộp): ghi khoá `ai-comment-<id>` ngay khi nhận kết quả AI, rồi thêm golden "reconciler chạy trước kết quả AI"; system test trên staging khi được duyệt (M6); đo tải có SQS thật.

Tài liệu vấn đáp (quyết định + câu hỏi dự kiến theo từng mốc): [HOC_VAN_DAP.md](HOC_VAN_DAP.md).
