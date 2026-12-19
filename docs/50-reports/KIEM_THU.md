# Dàn ý báo cáo: Kiểm thử phần mềm — AI Worker

Dàn ý, không phải bài viết. Mỗi mục gồm: **Trình bày** (ý cần viết), **Bằng chứng** (số liệu, commit, file), **Hình/bảng** (kèm Mermaid nếu là sơ đồ), **Vấn đáp** (câu giảng viên có thể hỏi). Phần phân tích do tác giả tự viết.

Nguồn số liệu duy nhất: [TEST_PLAN.md](../10-test-plan/TEST_PLAN.md) (phụ lục A–G), [DEFECTS.md](../40-defects/DEFECTS.md), [PROGRESS.md](../90-project/PROGRESS.md) (Nhật ký), [ARCHITECTURE.md](../00-overview/ARCHITECTURE.md), [docs/TECH_DEBT.md](../40-defects/TECH_DEBT.md). Số chốt ở phụ lục G, đo 2026-12-19; code ai-worker không đổi từ `d6c8163`.

## Số liệu chốt (dùng cho trang tóm tắt)

| Chỉ số | Giá trị | Nguồn |
|---|---|---|
| Số test | 1108 (unit 898, integration 185, package 12, doc 13); 0 skip, 0 xfail, 0 fail | TEST_PLAN phụ lục A, G.1 |
| Đầu dự án | 832 test, 33 skip (`9ed6c5b`, M2.2) | TEST_PLAN phụ lục A |
| Coverage lệnh / nhánh (toàn code) | 1209/1267 (95.4%) / 387/424 (91.3%) – đo 2026-12-20 sau M11.5 | phụ lục G.2 |
| Coverage nhánh 2 module lõi | `intent_policy` 46/46 (100%), `parse_intent` 52/54 (96.3%) | phụ lục G.2 |
| Mutation (`d6c8163`, 764 mutant) | điểm thường 94.1%, điểm chặt 93.8% (717 bị giết, 47 sống, đã phân loại hết) | phụ lục F, G.3 |
| Lỗi | 22 (Cao 9, TB 6, Thấp 7); 19 sửa, 2 mở (D-09, D-22), 1 chuyển TD-19 | DEFECTS.md, phụ lục G.4 |
| Yêu cầu truy vết | 27 yêu cầu có test; 2 yêu cầu thuộc Commerce không có test tự động | phụ lục D |

---

## Chương 1. Đối tượng kiểm thử

**Trình bày**
- AI Worker là gì: nhận `comment.created` qua SQS, phân loại ý định mua, trả kết quả cho Commerce; không DB.
- Đầu ra 3 giá trị `decision`: `no_purchase`, `needs_clarification`, `purchase_candidate` + `reason_codes`.
- Rủi ro nghiệp vụ chính: tạo đơn sai (ra `purchase_candidate` khi thiếu bằng chứng), lộ dữ liệu khách (log comment), gói Lambda không chạy.
- Pipeline 5 bước là "bản đồ" cho cả báo cáo: mỗi kỹ thuật kiểm thử nhắm vào một bước.

**Bằng chứng**
- ARCHITECTURE.md mục 2 (bảng 17 module), mục 3 (luồng xử lý).
- Hàm vào duy nhất `process_comment.process_comment_event`.

**Hình: pipeline và kỹ thuật nhắm vào từng bước**
```mermaid
flowchart LR
    E["event comment.created"] --> V["1. Validate contract<br/>process_comment.py"]
    V -->|sai| ERR["status=error + error_type"]
    V --> G["2. guard_comment<br/>intent_policy.py"]
    G -->|câu hỏi / phủ định / nhiều mã| C1["needs_clarification"]
    G --> R["3. Regex<br/>parse_intent.py"]
    R -->|confidence low + được dùng AI| AI["4. AI<br/>gemini_rest / SDK"]
    R --> D["5. apply_decision"]
    AI --> D
    D --> OUT["decision + reason_codes"]

    T1(["Contract test"]) -.-> V
    T2(["Phân vùng tương đương"]) -.-> R
    T3(["Giá trị biên"]) -.-> R
    T4(["Bảng quyết định"]) -.-> D
    T5(["Coverage + mutation"]) -.-> G
    T5 -.-> R
    T6(["Package test ZIP"]) -.-> AI
```

**Vấn đáp**
- Vì sao `status=ok` không có nghĩa là "đã tạo đơn"? (ARCHITECTURE mục 3, ghi chú 1.)
- Thành phần nào rủi ro nhất và vì sao kiểm thử tập trung vào `parse_intent` + `intent_policy`?
- Worker không có DB, vậy "đúng" được định nghĩa theo cái gì? (CLAUDE.md, contract, schema zod của Commerce.)

---

## Chương 2. Kế hoạch kiểm thử (Test plan)

**Trình bày**
- Chuẩn IEEE 829 rút gọn, 14 mục; mã TP-AIW-01.
- Phạm vi: kiểm / không kiểm (không gọi AI thật, không AWS thật, không test Commerce).
- Cách tiếp cận theo mức: unit hộp đen (M3) → hộp trắng (M4) → contract/package (M5) → system (M6, chặn) → hiệu năng (M8, cần duyệt).
- Tiêu chí đạt / không đạt: không test fail; không `skip` thiếu mã TD; `xfail` phải `strict`; nhánh ≥ 90% cho 2 module lõi; không đường nào ra `purchase_candidate` khi AI vắng mặt.
- Tiêu chí tạm dừng: quyết định nghiệp vụ chưa rõ, ĐIỂM DỪNG CỨNG (aws, deploy, infra...).
- Môi trường hermetic: `tests/conftest.py` chặn socket, `time.sleep`, xoá key AI.
- Kế hoạch chia theo mốc M0–M10, mỗi task có cột "Xong khi" kiểm chứng được.

**Bằng chứng**
- [TEST_PLAN.md](../10-test-plan/TEST_PLAN.md) mục 1–14.
- [PROGRESS.md](../90-project/PROGRESS.md) checklist M0–M10.
- [tests/conftest.py](../../services/ai-worker/tests/conftest.py).

**Hình/bảng**
- Bảng mức kiểm thử × kỹ thuật × mốc (TEST_PLAN mục 5).
- Biểu đồ cơ cấu test theo mức:
```mermaid
pie showData
    title Cơ cấu 1108 test theo mức (phụ lục A)
    "unit" : 898
    "integration" : 185
    "package" : 12
    "doc" : 13
```
- Thứ tự phụ thuộc các mốc:
```mermaid
flowchart LR
    M0["M0 Gemini REST + fallback"] --> M1["M1 Architecture"] --> M2["M2 Test plan + phân loại skip"]
    M2 --> M3["M3 Hộp đen"] --> M4["M4 Hộp trắng"] --> M5["M5 Contract + ZIP"] --> M7["M7 Số liệu báo cáo"]
    M5 -.-> M6["M6 System test<br/>(cần duyệt, bị chặn)"]
    M7 -.-> M8["M8 Hiệu năng (cần duyệt)"]
    M7 -.-> M9["M9 Chi phí AWS (cần duyệt)"]
    M3 -.-> M10["M10 ADR-04 (cần duyệt)"]
```

**Vấn đáp**
- Tiêu chí "Xong khi" khác gì tiêu chí đạt của test plan?
- Vì sao chọn chặn mạng trong test thay vì gọi Gemini thật với key test?
- Test "doc" (`test_architecture_doc.py`, `test_test_plan_doc.py`) kiểm cái gì và có đáng tính là test không?

---

## Chương 3. Kiểm thử hộp đen

### 3.1 Phân vùng tương đương

**Trình bày**
- Chia đầu vào theo 5 trường: mã, số lượng, từ mua, màu, size → 32 lớp (EC-M1..M8, EC-Q1..Q10, EC-K1..K2, EC-C1..C6, EC-S1..S5).
- Mỗi lớp đúng một đại diện, id pytest = mã lớp.
- Lớp riêng có dấu / không dấu (C.1): mỗi cặp phải ra cùng kết quả (D-11).
- Kết quả: phát hiện D-14 (Cao, nhiều size/màu vẫn chốt đơn) và D-15 (TB, màu không dấu).

**Bằng chứng**
- TEST_PLAN phụ lục C.1, C.2; [tests/test_equivalence_classes.py](../../services/ai-worker/tests/test_equivalence_classes.py) (33 test), [tests/test_accent_free.py](../../services/ai-worker/tests/test_accent_free.py).
- D-11 sửa `5e6c4b3`; D-14, D-15 sửa ở M4.0 (PR #99, `5bb6777`).
- Nhật ký 2026-12-16: "M3.2 … 32 lớp … ghi D-14 (Cao), D-15 | 950 passed, 5 xfailed".

**Hình/bảng**
- Trích bảng C.2 (chọn 8–10 lớp tiêu biểu, có cả lớp hợp lệ và không hợp lệ).
- Bảng nhỏ "lớp → lỗi phát hiện": EC-S5, EC-C6 → D-14; EC-C5 → D-15; C.1 → D-11.

**Vấn đáp**
- Tiêu chí chia lớp là gì? Vì sao "số bằng chữ" (`hai cái`) là lớp riêng mà không gộp với "không có số"?
- Một đại diện mỗi lớp có đủ không? Khi nào cần nhiều hơn?
- D-14 vì sao test cũ không bắt được? (Không có lớp "nhiều giá trị".)

### 3.2 Giá trị biên

**Trình bày**
- Nguyên tắc: biên lấy từ validation thật của Commerce, không tự đặt.
- 4 đại lượng: số lượng (-1, 0, 1, 2, 99, 100, 101, số 101 chữ số, chữ), độ dài comment (1, 999, 1000, ~10 000), độ dài mã (50, 51), ngưỡng confidence regex.
- Kết quả: D-16 (Cao) — 101 ra `purchase_candidate` nhưng Commerce chỉ nhận ≤ 100. Xem case study 5.3.

**Bằng chứng**
- TEST_PLAN phụ lục C.3; [tests/test_boundaries.py](../../services/ai-worker/tests/test_boundaries.py) (30 test), `test_product_code_rule.py::test_rule_boundaries`.
- Nguồn biên: `consume-ai-results.job.ts` (`quantity` ≤ 100), `livestream-comment.schema.ts` (1–1000 ký tự).
- D-16 sửa `4728727`.

**Hình/bảng**
- Trục số số lượng với các điểm thử (vẽ tay hoặc bảng C.3).
```mermaid
flowchart LR
    a["-1"]:::bad --- b["0"]:::bad --- c["1"]:::ok --- d["2"]:::ok --- e["99"]:::ok --- f["100"]:::ok --- g["101"]:::bad
    classDef ok fill:#d4edda,stroke:#2e7d32
    classDef bad fill:#f8d7da,stroke:#c62828
```

**Vấn đáp**
- Vì sao biên phải lấy từ phía Commerce chứ không từ code worker?
- Biên "~10 000 ký tự" kiểm lỗi gì? (Regex chạy lâu / ReDoS.)
- Có biên nào chưa thử? (Gợi ý: biên thời gian `occurred_at`, kích thước message SQS.)

### 3.3 Bảng quyết định

**Trình bày**
- `apply_decision` là cổng chung cho kết quả regex và AI → đối tượng hợp với bảng quyết định.
- 5 điều kiện (`has_intent`, mã, số lượng, `confidence`, `quantity_issue`), 13 cột R1–R13, mỗi cột một ca parametrize.
- Chỉ R2 ra đơn; test `test_only_one_column_allows_an_order` khẳng định điều này.
- Quy tắc rút ra: có `quantity_issue` thì không thêm `missing_quantity`/`uncertain_intent`; `bool` không tính là `int`; `invalid_quantity` → `quantity = null` (D-17).

**Bằng chứng**
- TEST_PLAN phụ lục C.4; [tests/test_decision_table.py](../../services/ai-worker/tests/test_decision_table.py) (14 test).

**Hình/bảng**
- Bảng C.4 nguyên bản (13 cột).
- Cây quyết định rút gọn:
```mermaid
flowchart TD
    A{"has_intent?"} -->|F| NP["no_purchase"]
    A -->|T| B{"quantity_issue?"}
    B -->|có| CQ["needs_clarification<br/>invalid/ambiguous_quantity"]
    B -->|không| C{"có mã?"}
    C -->|không| CM["needs_clarification<br/>missing_product_code"]
    C -->|có| D{"số lượng int 1..100?"}
    D -->|không| CI["needs_clarification<br/>missing/invalid_quantity"]
    D -->|có| E{"confidence = high?"}
    E -->|không| CU["needs_clarification<br/>uncertain_intent"]
    E -->|có| PC["purchase_candidate"]
```

**Vấn đáp**
- 5 điều kiện thì tối đa bao nhiêu tổ hợp? Vì sao chỉ cần 13 cột? (Gộp bằng "—", điều kiện không ảnh hưởng.)
- Cột R8 (`quantity = True`) bắt lỗi gì của Python?
- Nếu thêm điều kiện "AI vắng mặt" thì bảng thay đổi thế nào? (ADR-01.)

### 3.4 Ma trận truy vết

**Trình bày**
- 27 yêu cầu REQ-01..REQ-27 từ 4 nguồn: CLAUDE.md, contract, ADR, giới hạn Commerce.
- Mỗi yêu cầu ≥ 1 test; test tự kiểm tham chiếu còn tồn tại.
- 2 yêu cầu không có test tự động (thuộc Commerce): dedupe `event_id`; kiểm SKU/giá/tồn kho.

**Bằng chứng**
- TEST_PLAN phụ lục D; `test_test_plan_doc.py::test_traceability_references_exist`.

**Hình/bảng**
- Trích 6–8 dòng ma trận, kèm dòng "chưa có test".

**Vấn đáp**
- Ma trận này truy vết xuôi hay ngược? Có test nào không gắn với yêu cầu nào không?
- Nếu đổi tên một test thì điều gì xảy ra với ma trận?

---

## Chương 4. Kiểm thử hộp trắng

### 4.1 Coverage

**Trình bày**
- Đo branch coverage bằng `pytest-cov` (dev dependency riêng, không vào ZIP/Docker/CI).
- Mục tiêu: nhánh ≥ 90% cho `parse_intent`, `intent_policy`. Trước M4.2: 95.2% / 94.4%; sau: 100% / 96.3%.
- 2 nhánh còn thiếu của `parse_intent` có lý do: chỉ xảy ra trong subprocess ZIP (coverage không đo), và nhánh phòng thủ không tới được.
- Module thấp (`sqs_worker` 40%, `prompt_text` 57.9%, `gemini_rest` 60%) ghi nhận, ngoài phạm vi; `sqs_worker` còn D-09 mở.
- Ý quan trọng: coverage 100% không chứng minh code có ích (D-21: hàm chết vẫn được phủ 100%).

**Bằng chứng**
- TEST_PLAN phụ lục E (M4.2) và G.2 (số chốt); lệnh ở phụ lục E.
- [requirements-dev.txt](../../services/ai-worker/requirements-dev.txt) (`pytest-cov` 7.1.0, `mutmut` 3.10.0).
- `test_white_box_branches.py` (M4.2, 3 nhánh).

**Hình/bảng**
- Bảng G.2 (lệnh / nhánh / %).
- Biểu đồ cột % nhánh theo module:
```mermaid
xychart-beta
    title "Branch coverage theo module (%), phụ lục G.2"
    x-axis ["intent_policy", "parse_intent", "quantity_parser", "product_codes", "process_comment", "lambda_handler", "openai_client", "gemini_rest", "prompt_text", "sqs_worker"]
    y-axis "% nhánh" 0 --> 100
    bar [100, 96.3, 100, 100, 96.9, 95.5, 86.4, 60, 57.9, 40]
```

**Vấn đáp**
- Statement coverage và branch coverage khác nhau ở ví dụ nào trong code này?
- Vì sao không ép `sqs_worker` lên 90%?
- Coverage 100% của `intent_policy` có nghĩa là test tốt không? (Dẫn sang mutation.)

### 4.2 Mutation testing (kèm D-20)

**Trình bày**
- Công cụ `mutmut` 3.10, đích 2 module lõi, chạy trong bản sao tạm (không bẩn repo).
- Hai điểm: điểm thường (mặc định mutmut, tính timeout là phát hiện) và điểm chặt (chỉ tính bị giết, timeout sau khi chạy lại vẫn sống thì tính sống).
- Lịch sử số: 92.2% → 97.1% (M4.3, không tái lập được) → đo lại 89.5% / 88.3% → 92.9% / 91.2% (M5) → **94.1% / 93.8%** chính thức (`d6c8163`).
- Phân loại 47 mutant sống (bảng dưới, phụ lục F): không mutant nào là thiếu test cho hành vi Commerce dùng tới.
- Tái lập trên `d6c8163` (PR #102): điểm chặt giữ nguyên 93.8%, lượt chính có 9 timeout nên điểm thường thành 95.0%. Đây là thêm một bằng chứng cho D-20: điểm chặt mới là số tái lập được.
- Mutation phát hiện code chết D-21 (29 mutant không giết được bằng hành vi thật) → xoá.
- D-20 là case study ở 5.5.

**Bằng chứng**
- TEST_PLAN phụ lục F (bảng 8 lượt đo, phân loại từng nhóm), G.3.
- [scripts/run_mutation.py](../../services/ai-worker/scripts/run_mutation.py) (`330e2f6`), test giết mutant `ab390ae` (M4.3), `efb5b24` (M5), xoá code chết `d6c8163`.

**Hình/bảng**
- Bảng các lượt đo (phụ lục F) — nhấn dòng gạch bỏ 97.1%.
- 47 mutant sống theo nhóm (phụ lục F):

  | Nhóm | Số | Ví dụ |
  |---|---|---|
  | Chỉ đổi log | 17 | `logger.info("Low confidence…")` đổi chuỗi |
  | Tương đương ngữ nghĩa | 10 | `SIZE\|SZ` khi đã bật `IGNORECASE` |
  | Thứ tự sort không ảnh hưởng | 10 | `sorted(known_sizes, key=len, reverse=False)` |
  | Chỉ đổi thông điệp lỗi D-19 | 4 | thông điệp `AIParsingError` viết hoa |
  | Nhánh chết | 3 | `confidence == "HIGH"` |
  | Chỉ thêm khoá thừa Commerce không đọc | 2 | `result["QUANTITY"] = None` |
  | Chỉ tương đương trên Windows | 1 | `openai_api_key` chữ thường |
  | **Tổng** | **47** | |

- Diễn biến điểm:
```mermaid
xychart-beta
    title "Mutation score qua các lượt (điểm thường, %)"
    x-axis ["M4.3 ban đầu", "M4.3 (D-20)", "Đo lại 5bb6777", "M5 efb5b24", "M7.0 d6c8163"]
    y-axis "%" 80 --> 100
    line [92.2, 97.1, 89.5, 92.9, 94.1]
```
- Tỷ lệ chính thức:
```mermaid
pie showData
    title Mutant tại d6c8163 (764)
    "Bị giết" : 717
    "Còn sống (đã phân loại)" : 47
```

**Vấn đáp**
- Mutant tương đương là gì? Cho một ví dụ trong code (`.upper()` trước `find_colors` đã casefold).
- Vì sao báo cáo cả hai điểm thay vì một?
- Vì sao không viết test để giết mutant trong hàm chết mà lại xoá hàm?

---

## Chương 5. Quản lý lỗi

### 5.1 Sổ lỗi và quy trình

**Trình bày**
- Cột của sổ lỗi: mô tả, mức độ, phát hiện bằng cách nào, nguyên nhân gốc, **vì sao test cũ không bắt được**, test bắt lỗi, trạng thái + commit.
- Thang mức độ: Cao / Trung bình / Thấp (định nghĩa ở đầu DEFECTS.md).
- Quy tắc: test hồi quy phải chạy fail trước khi sửa (TEST_PLAN mục 5).
- Lỗi thuộc service khác không sửa từ nhánh ai-worker → chuyển thành TD (D-18 → TD-19).
- Phân tích "kỹ thuật nào tìm ra lỗi gì" (bảng dưới).

**Bằng chứng**
- [DEFECTS.md](../40-defects/DEFECTS.md) D-01..D-22; TEST_PLAN phụ lục G.4.

**Hình/bảng**
- Bảng mức độ × trạng thái (G.4).
```mermaid
pie showData
    title 22 lỗi theo mức độ
    "Cao" : 9
    "Trung bình" : 6
    "Thấp" : 7
```
- Bảng kỹ thuật phát hiện → lỗi (tổng hợp từ cột "Phát hiện bằng cách nào"):

  | Cách phát hiện | Lỗi |
  |---|---|
  | Review code / rà ZIP | D-01, D-02, D-03, D-04, D-05, D-07 |
  | Đối chiếu tài liệu với code | D-08, D-09 |
  | Gỡ skip (TD-14) | D-10, D-11 |
  | Quét log | D-12 |
  | Đối chiếu dữ liệu seed Commerce | D-13 |
  | Phân vùng tương đương | D-14, D-15 |
  | Giá trị biên | D-16 |
  | Contract test | D-17, D-18 |
  | Package test ZIP | D-19 |
  | Mutation testing | D-20, D-21 |
  | Lint | D-06 |

- Vòng đời lỗi:
```mermaid
stateDiagram-v2
    [*] --> Mo: phát hiện, ghi DEFECTS.md
    Mo --> CoTest: viết test, chạy FAIL (hoặc xfail strict)
    CoTest --> DaSua: sửa code, test PASS, commit
    DaSua --> DaMerge: PR vào dev, CI xanh
    Mo --> ChuyenTD: thuộc service khác (vd. D-18 → TD-19)
    Mo --> ChoLeader: cần quyết định nghiệp vụ
    ChoLeader --> CoTest: leader chọn phương án
    DaMerge --> [*]
```

**Vấn đáp**
- Vì sao có cột "vì sao test cũ không bắt được"? Cột này đã dẫn tới thay đổi gì trong cách viết test?
- Tiêu chí phân mức Cao: D-13 ban đầu là gì, vì sao leader nâng lên Cao?
- D-09 vẫn mở: vì sao chấp nhận phát hành khi còn lỗi mở?

### 5.2 Case study 1 — D-07: test bị skip che lỗi

**Trình bày**
- Lỗi: kết quả OpenAI bị gắn `source: "gemini"` (hard-code chuỗi).
- Test đúng đã tồn tại nhưng bị skip (TD-14, `f1d7437` skip hàng loạt với lý do "TODO for refactor").
- Cách làm: gỡ skip → chạy để thấy FAIL vì D-07 → sửa → PASS (`cf8a13f`). Leader yêu cầu làm việc này đầu tiên ở M2.
- Mở rộng: phân loại cả 33 skip (bỏ skip 21, sửa code 2, viết lại 10) → phát hiện thêm D-10, D-11. Kết thúc M2 suite không còn skip.
- Bài học: `skip` không có hạn và không có mã lỗi là lỗi bị giấu; dùng `xfail(strict=True)` để test tự báo khi đã sửa.

**Bằng chứng**
- DEFECTS.md D-07; TEST_PLAN phụ lục B (bảng 33 dòng); TD-14 trong TECH_DEBT.md.
- Commit `f1d7437` (skip), `cf8a13f` (sửa), `698ef77` (bỏ skip 20), `672cf35` (viết lại guard-first), `c021321` (D-11 thành xfail strict).
- Nhật ký: 790 passed / 34 skipped (2026-12-12) → 861 passed / 1 xfailed / 0 skipped (hết M2).

**Hình**
```mermaid
sequenceDiagram
    participant Dev as Người viết test
    participant T as test_low_confidence_goes_to_openai
    participant C as parse_intent._ai_result
    Note over T: f1d7437: pytest.skip (TD-14)
    Dev->>C: hard-code source="gemini" (D-07)
    Note over T,C: CI xanh vì test không chạy
    Dev->>T: M2.0 gỡ skip
    T->>C: chạy
    C-->>T: source="gemini" ≠ "openai" → FAIL
    Dev->>C: cf8a13f dùng tham số source
    T->>C: chạy lại
    C-->>T: PASS
```

**Vấn đáp**
- `skip` và `xfail(strict=True)` khác nhau thế nào? Khi nào dùng cái nào?
- Làm sao biết có bao nhiêu lỗi khác đang bị skip che? (Phương pháp phụ lục B.)
- Vì sao không xoá luôn 8 test AI-first mà viết lại?

### 5.3 Case study 2 — D-10: quyền riêng tư

**Trình bày**
- Lỗi: `parse_intent._try_ai` log nguyên comment khách (`f"Calling {provider} for: {content}"`), vi phạm luật "không log nội dung comment".
- Mức Cao: comment có thể chứa số điện thoại, địa chỉ.
- Phát hiện nhờ gỡ skip (test kiểm log đang bị skip).
- Sửa `a985a73`; mở rộng: `test_log_privacy.py` phủ mọi nhánh gọi AI bằng chuỗi đánh dấu; quét toàn bộ lệnh log → thêm D-12 (ID không lọc, `87b7622`).
- Liên service: Commerce có lỗi tương tự (TD-16) → không sửa hộ, ghi TD cho chủ Commerce, kèm gợi ý test.
- Ảnh hưởng quy trình: deploy Lambda bị chặn tới khi D-10 merge (PR #97).

**Bằng chứng**
- DEFECTS.md D-10, D-12; TD-16; [tests/test_log_privacy.py](../../services/ai-worker/tests/test_log_privacy.py) (29 test); REQ-18, REQ-19 ở phụ lục D.

**Hình/bảng**
- Bảng "chuỗi đánh dấu" — cách test: comment chứa marker → bắt log mức DEBUG → khẳng định marker không xuất hiện.

**Vấn đáp**
- Làm sao kiểm "không có gì bị log" một cách có hệ thống thay vì từng dòng?
- Vì sao `lambda_handler` vẫn log ID mà không bị coi là lộ dữ liệu? (Quy tắc opaque-ID.)
- Phát hiện lỗi giống ở Commerce thì xử lý thế nào, vì sao không sửa luôn?

### 5.4 Case study 3 — D-16: giá trị biên ở điểm tích hợp

**Trình bày**
- Lỗi: worker ra `purchase_candidate` cho số lượng > 100; Commerce `aiResultSchema` chỉ nhận ≤ 100 → `parse` ném lỗi, message bị giao lại mãi, khách thấy "đang xử lý" vô hạn.
- Lỗi chỉ thấy khi đặt biên của bên nhận cạnh biên của bên gửi: mỗi bên tự đúng, ghép lại sai.
- Test cũ còn khẳng định số lớn là `purchase_candidate`.
- Sửa `4728727`; phát hiện kéo theo phía Commerce TD-17 (lỗi schema bị retry mãi).
- D-17: sửa D-16 chưa hết — `decision` đúng nhưng trường `quantity` vẫn mang 101 → contract test bắt (xem chương 7). Bài học: kiểm cả envelope gửi đi theo schema bên nhận, không chỉ kiểm `decision`.

**Bằng chứng**
- DEFECTS.md D-16, D-17; TD-17; TEST_PLAN phụ lục C.3.
- `test_boundaries.py::test_quantity_boundaries`, `::test_ai_path_gate_enforces_the_same_quantity_limit`, `::test_invalid_quantity_is_not_shipped_in_intent`.

**Hình**
```mermaid
sequenceDiagram
    participant K as Khách
    participant W as AI Worker
    participant Q as SQS kết quả
    participant C as Commerce consumer
    K->>W: "Chốt A12 101 cái"
    W->>Q: purchase_candidate, quantity=101 (trước 4728727)
    loop tới maxReceiveCount
        Q->>C: giao message
        C->>C: aiResultSchema.parse → lỗi (≤ 100)
        C-->>Q: không xoá (TD-17)
    end
    Note over K: "đang xử lý" vô hạn
```

**Vấn đáp**
- Vì sao kiểm thử đơn vị từng service không bắt được lỗi này?
- Sau D-16 vì sao còn D-17? Lỗi của cách sửa hay của cách kiểm?
- Ai nên chịu trách nhiệm giới hạn 100: worker hay Commerce?

### 5.5 Case study 4 — D-20: lỗi đo lường

**Trình bày**
- Lỗi không nằm trong code mà trong con số báo cáo: mutation score 97.1% của M4.3 không tái lập được.
- Nguyên nhân: mutmut đặt timeout theo thời gian chạy test; lượt M4.3 chạy khi máy bận → mutant sống bị ghi timeout và được cộng là "phát hiện".
- Bằng chứng định lượng: cùng commit, bị giết luôn = 812, timeout + sống luôn = 111 (84+27 = 14+97 = 22+89); chạy lại 14 timeout từng cái: 3 bị giết, 11 sống.
- Sửa quy trình: script một lệnh `run_mutation.py` (5 bước, có bước chạy lại timeout), báo cáo 2 điểm + số thô, giữ 97.1% làm lịch sử.
- Bài học: con số chỉ có giá trị khi tái lập được; một lượt đo duy nhất không đủ.

**Bằng chứng**
- DEFECTS.md D-20; TEST_PLAN phụ lục F ("Vì sao thay 97.1%"); `330e2f6`, `efb5b24`.

**Hình**
```mermaid
flowchart TD
    A["mutmut run (máy bận)"] --> B{"mutant chạy quá<br/>giới hạn thời gian?"}
    B -->|có| T["ghi TIMEOUT<br/>→ cộng vào điểm thường"]
    B -->|không| K{"test fail?"}
    K -->|có| KILL["bị giết"]
    K -->|không| S["còn sống"]
    T --> R["Bước 5: chạy lại riêng timeout<br/>timeout_multiplier=60, 1 tiến trình"]
    R --> KILL
    R --> S
```
- Bảng 3 lượt trên `5bb6777` chứng minh tổng 111 không đổi.

**Vấn đáp**
- Làm sao phát hiện số đo sai khi không ai cố ý làm sai?
- Điểm chặt có thể thấp hơn thực tế không? (Có: timeout thật sự do vòng lặp vô hạn bị tính là sống.)
- Nếu không có thời gian chạy lại, nên báo cáo số nào?

---

## Chương 6. Kiểm thử hồi quy

**Trình bày**
- Mỗi lỗi có ít nhất một test hồi quy gắn tên trong cột "Test bắt lỗi" của DEFECTS.md.
- Toàn bộ suite chạy ở job CI "AI Worker — Pytest" trên mọi PR vào `dev`/`main`; ~80 s.
- `xfail(strict=True)` dùng như "lỗi đã biết, chưa sửa": khi code sửa xong, test XPASS làm CI đỏ → buộc gỡ marker (D-11, D-14, D-15, D-17).
- Characterization test: ghim hành vi đã biết là chưa lý tưởng để thay đổi không lặng lẽ (`test_unaccented_hyphenated_words_are_read_as_codes`, `test_example_fields_worker_never_sends_are_documented`).
- Test tài liệu là hồi quy cho docs: `test_architecture_doc.py`, `test_test_plan_doc.py` (tổng test, bảng lỗi khớp DEFECTS.md).
- Diễn biến số test qua các mốc; số giảm ở M7.0 do xoá 11 test của code chết (có chủ ý).

**Bằng chứng**
- PROGRESS.md Nhật ký (cột số liệu test); [.github/workflows/ci.yml](../../.github/workflows/ci.yml) job `ai-worker-test`.

**Hình**
```mermaid
xychart-beta
    title "Số test passed theo mốc (Nhật ký PROGRESS.md)"
    x-axis ["12-12 M0", "M2.2", "Hết M2", "Hết M3", "Hết M4", "Hết M5", "M7.0", "M7.1"]
    y-axis "test" 700 --> 1150
    bar [790, 799, 861, 987, 1052, 1116, 1105, 1107]
```
- Bảng phụ: skip/xfail theo mốc: 34 → 33 → 1 xfail → 5 xfail → 0 → 0.

**Vấn đáp**
- Vì sao số test giảm ở M7.0 mà vẫn coi là cải thiện?
- Chạy toàn bộ suite mỗi PR có tốn không? Khi nào cần chọn tập hồi quy?
- Characterization test có mâu thuẫn với việc "test phải khẳng định hành vi đúng" không?

---

## Chương 7. Contract test (và package test)

**Trình bày**
- Contract test: đối chiếu input/output worker với `contracts/examples/*.v1.json`, 4 fixture lỗi, và envelope của cả hai transport (`comment.analyzed`, `ai-worker.intent-result`) với **bản sao schema zod** của Commerce.
- Kết quả: D-17 (Cao) — envelope vi phạm schema bên nhận ở ca `quantity` 0/-3/101; D-18 — example output mô tả `items`/`kind` mà worker không gửi → chuyển TD-19 vì `contracts/` dùng chung.
- Giới hạn: bản sao schema có thể lệch nếu Commerce đổi; không phải consumer-driven contract thật (Pact).
- Package test: ZIP chỉ chứa `MODULES` (10 module), import được trong interpreter cô lập không site-packages, ngân sách kích thước; phát hiện D-19 (`_try_openai` thiếu client → lỗi không phân loại). Kích thước ZIP 25 100 byte nén / 67 005 byte chưa nén.
- Bài học D-05: harness phải mô phỏng đúng môi trường thật (`ModuleNotFoundError`, không phải `AssertionError`).

**Bằng chứng**
- [tests/test_contracts.py](../../services/ai-worker/tests/test_contracts.py) (43 test), [tests/test_lambda_package.py](../../services/ai-worker/tests/test_lambda_package.py) (12 test).
- [contracts/examples/](../../contracts/examples); DEFECTS.md D-17, D-18, D-19, D-05; TD-19.

**Hình**
```mermaid
flowchart LR
    EX["contracts/examples<br/>comment-created.v1.json"] --> P["process_comment_event"]
    FX["4 fixture lỗi"] --> P
    P --> L["lambda_handler<br/>ai-worker.intent-result v1"]
    P --> S["sqs_worker<br/>comment.analyzed v1"]
    L --> Z{"bản sao zod<br/>aiResultSchema"}
    S --> Z
    Z -->|vi phạm| D17["D-17"]
    EO["example comment-analyzed.v1.json"] -.so khớp.-> S
    EO -.lệch.-> D18["D-18 → TD-19"]
```

**Vấn đáp**
- Contract test khác integration test ở đâu? Vì sao không dựng Commerce thật?
- Nếu Commerce đổi schema mà không báo, bản sao trong test có bắt được không?
- Vì sao D-18 không sửa ngay mà chuyển thành TD?

---

## Chương 8. Giới hạn

**Trình bày**
- **M6 (system test staging) bị chặn**: TD-18 (Commerce tự biến "hỏi lại" thành đơn, job đang bật trên staging) và TD-17 (message sai schema bị giao lại mãi). Chạy lúc này sẽ đo hành vi Commerce chứ không phải worker.
- Chưa kiểm AI thật, AWS thật, hiệu năng (M8), chi phí (M9).
- Coverage không đo subprocess (nhánh ZIP); mutation chỉ 2 module, đo trên Windows (3 mutant chỉ tương đương trên Windows).
- Module coverage thấp: `sqs_worker` 40%, `prompt_text` 57.9%, `gemini_rest` 60%.
- Lỗi mở D-09; nợ kỹ thuật TD-10 (ZIP thiếu `catalogue.py`), TD-11 (danh mục không tới AI), TD-12 (rate limit trong một process), TD-13 (DLQ chưa xác minh), TD-19 (example lệch).
- 2 yêu cầu không có test tự động (thuộc Commerce).
- Luật mã D-13 chỉ nhìn định dạng → nhận nhầm từ có gạch nối (sai hướng an toàn), lời giải ADR-04 chưa duyệt.

**Bằng chứng**
- PROGRESS.md "Task tiếp theo", M6; TECH_DEBT.md TD-10..TD-19; TEST_PLAN mục 4, 13, phụ lục E, G.

**Hình/bảng**
- Bảng giới hạn → ảnh hưởng → hướng xử lý → mốc (M6/M8/M9/M10).
```mermaid
flowchart LR
    TD18["TD-18 self-heal<br/>(Commerce)"] --> M6["M6 system test"]
    TD17["TD-17 retry mãi<br/>(Commerce)"] --> M6
    TD13["TD-13 DLQ"] --> M9["M9 chi phí / tải"]
    TD12["TD-12 rate limit"] --> M9
    TD10["TD-10"] --> M10["M10 ADR-04"]
    TD11["TD-11"] --> M10
```

**Vấn đáp**
- Không có system test thì dựa vào đâu để nói worker chạy đúng trên môi trường thật?
- Vì sao không tự sửa TD-17/TD-18 ở Commerce để gỡ chặn M6?
- Nếu có thêm 1 tuần, ưu tiên giới hạn nào? Vì sao?

---

## Chương 9. Kết luận (gợi ý ý chính)
- Kỹ thuật nào tìm được nhiều lỗi mức Cao nhất (dùng bảng 5.1).
- Ba bài học quy trình: skip che lỗi (D-07), biên phải lấy từ bên nhận (D-16/D-17), số đo phải tái lập được (D-20).
- Số liệu chốt (bảng đầu file).
