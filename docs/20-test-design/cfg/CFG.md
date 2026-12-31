# CFG và độ phức tạp chu trình V(G) (M11.4)

Ba hàm chọn theo [RUBRIC_GAP.md](../../50-reports/RUBRIC_GAP.md) mục 5. Code đo ở commit `5564549` (nhánh `chore/ai-worker-report-outline`, 2026-12-19).

Cách tính V(G), dùng 3 cách và đối chiếu:
1. **V(G) = E − N + 2** trên đồ thị dưới đây (E cạnh, N nút, một thành phần liên thông).
2. **V(G) = số nút quyết định + 1** (mỗi `if` / `elif` / biểu thức `a if c else b` tính 1, bất kể bên trong có `and`/`or`).
3. **`radon cc -s`** (radon 6.0.1), công cụ đo tự động.

Kiểm tự động: `python scripts/testdocs/cfg_check.py` (từ Git root) mã hoá cạnh và đường của cả 3 đồ thị, tính E − N + 2, số quyết định + 1, **hạng ma trận đường–cạnh** (các đường cơ sở phải độc lập tuyến tính, hạng = V(G)) và gọi radon. Kết quả lần chạy 2026-12-19:

```
quantity_parser._validate_number: E=13 N=11 E-N+2=4 decisions+1=4 paths=4 rank=4 radon=4 OK
intent_policy.apply_decision: E=28 N=21 E-N+2=9 decisions+1=9 paths=9 rank=9 radon=15 OK
lambda_handler._failure_kind: E=13 N=10 E-N+2=5 decisions+1=5 paths=5 rank=5 radon=5 OK
```

| Hàm | E − N + 2 | Quyết định + 1 | radon | Số đường cơ sở |
|---|---|---|---|---|
| `quantity_parser._validate_number` | 4 | 4 | 4 | 4 |
| `intent_policy.apply_decision` | 9 | 9 | **15** | 9 |
| `lambda_handler._failure_kind` | 5 | 5 | 5 | 5 |

---

## 1. `quantity_parser._validate_number` (`services/ai-worker/quantity_parser.py:33`)

```python
number = "".join(raw.split()).replace("−", "-")      # S
if not re.fullmatch(r"[+-]?\d+", number):            # D1
    return QuantityResult(issue="invalid_quantity")  # R1
if len(number.lstrip("+-")) > 100:                   # D2
    return QuantityResult(issue="invalid_quantity")  # R2
value = int(number)                                  # V
return QuantityResult(value, "invalid_quantity" if value <= 0 else None)  # D3 → Q0 / QN → R
```

```mermaid
flowchart TD
    S[S: chuẩn hoá chuỗi] --> D1{D1: khớp số nguyên?}
    D1 -- không --> R1[R1: return invalid_quantity]
    D1 -- có --> D2{D2: dài > 100 chữ số?}
    D2 -- có --> R2[R2: return invalid_quantity]
    D2 -- không --> V[V: value = int]
    V --> D3{D3: value <= 0?}
    D3 -- có --> Q0[Q0: issue = invalid_quantity]
    D3 -- không --> QN[QN: issue = None]
    Q0 --> R[R: return QuantityResult]
    QN --> R
    R1 --> X((X))
    R2 --> X
    R --> X
```

E = 13, N = 11 → V(G) = 13 − 11 + 2 = **4**. Quyết định: D1, D2, D3 → 3 + 1 = **4**. radon = **4**.

| Đường | Nút đi qua | Dữ liệu | Kết quả | Test |
|---|---|---|---|---|
| P1 | S D1 R1 X | `Chốt A12 1.5 cái` | `invalid_quantity` | `test_quantity_validation.py::test_uncertain_quantity_never_becomes_a_candidate_or_calls_ai[Chốt A12 1.5 cái-invalid_quantity]` (TC-030) |
| P2 | S D1 D2 R2 X | số 101 chữ số | `invalid_quantity` | `test_boundaries.py::test_quantity_boundaries[101 digits]` (TC-031) |
| P3 | S D1 D2 V D3 Q0 R X | `Chốt A12 0 cái` | `invalid_quantity` | `test_quantity_validation.py::test_uncertain_quantity_never_becomes_a_candidate_or_calls_ai[Chốt A12 0 cái-invalid_quantity]` (TC-032) |
| P4 | S D1 D2 V D3 QN R X | `Chốt A12 2 cái` | `quantity = 2` | `test_quantity_validation.py::test_explicit_quantity_is_preserved[Chốt A12 2 cái-2]` (TC-033) |

4 đường cũng là 4 lớp giá trị biên của số lượng (phụ lục C.3 TEST_PLAN): hộp trắng và hộp đen cho cùng một tập ca.

---

## 2. `intent_policy.apply_decision` (`services/ai-worker/intent_policy.py:148`)

```python
result = dict(intent); reasons = []                                  # S
if not result["has_intent"]:                                         # D1
    decision = "no_purchase"; reasons.append("no_purchase_intent")   # A
else:
    if quantity_issue:                                               # D2
        reasons.append(quantity_issue)                               # B
    product_code = result.get("product_code")                        # C
    if not isinstance(product_code, str) or not product_code.strip():  # D3
        reasons.append("missing_product_code")                       # E
    quantity = result.get("quantity")                                # F
    if quantity is None and quantity_issue is None:                  # D4
        reasons.append("missing_quantity")                           # G
    elif quantity_issue is None and (type(quantity) is not int
            or quantity <= 0 or quantity > MAX_ORDER_QUANTITY):      # D5
        reasons.append("invalid_quantity")                           # H
    if result.get("confidence") != "high" and quantity_issue is None:  # D6
        reasons.append("uncertain_intent")                           # I
    decision = "needs_clarification" if reasons else "purchase_candidate"  # D7 → J / K
    if "invalid_quantity" in reasons:                                # D8
        result["quantity"] = None                                    # L
result["decision"] = decision; result["reason_codes"] = reasons      # M (return)
```

```mermaid
flowchart TD
    S[S: result, reasons] --> D1{D1: not has_intent?}
    D1 -- có --> A[A: no_purchase]
    D1 -- không --> D2{D2: quantity_issue?}
    D2 -- có --> B[B: + quantity_issue]
    D2 -- không --> C[C: đọc product_code]
    B --> C
    C --> D3{D3: mã rỗng / không phải chuỗi?}
    D3 -- có --> E[E: + missing_product_code]
    D3 -- không --> F[F: đọc quantity]
    E --> F
    F --> D4{D4: quantity None và không issue?}
    D4 -- có --> G[G: + missing_quantity]
    D4 -- không --> D5{D5: không issue và qty sai kiểu / ngoài 1..100?}
    D5 -- có --> H[H: + invalid_quantity]
    D5 -- không --> D6
    G --> D6{D6: confidence != high và không issue?}
    H --> D6
    D6 -- có --> I[I: + uncertain_intent]
    D6 -- không --> D7{D7: reasons khác rỗng?}
    I --> D7
    D7 -- có --> J[J: needs_clarification]
    D7 -- không --> K[K: purchase_candidate]
    J --> D8{D8: invalid_quantity trong reasons?}
    K --> D8
    D8 -- có --> L[L: quantity = None]
    D8 -- không --> M[M: gán decision, reason_codes, return]
    L --> M
    A --> M
```

E = 28, N = 21 → V(G) = 28 − 21 + 2 = **9**. Quyết định: D1..D8 → 8 + 1 = **9**.

Đường cơ sở chọn theo phương pháp đường gốc (baseline) của McCabe: đường gốc B1 là ca ra đơn (mọi quyết định "không"), mỗi đường sau lật một quyết định. Không lật riêng được D7 và D8: D7 = "có" khi và chỉ khi một trong D2..D6 đã thêm lý do; D8 = "có" khi và chỉ khi D2 mang `invalid_quantity` hoặc D5 = "có". Vì thế B9 (lật cùng lúc D3, D4, D6) được thêm để tách cạnh D7→J khỏi các cạnh khác; `cfg_check.py` xác nhận 9 đường độc lập tuyến tính (hạng 9).

| Đường | Quyết định lật so với B1 | Nút đi qua | Cột bảng quyết định | Test |
|---|---|---|---|---|
| B1 | — | S D1 D2 C D3 F D4 D5 D6 D7 K D8 M | R2 → `purchase_candidate` | `test_decision_table.py::test_apply_decision_table[R2]` (TC-024) |
| B2 | D1 | S D1 A M | R1 → `no_purchase` | `test_decision_table.py::test_apply_decision_table[R1]` (TC-023) |
| B3 | D2 (D7) | S D1 D2 B C D3 F D4 D5 D6 D7 J D8 M | R10 → `ambiguous_quantity` | `test_decision_table.py::test_apply_decision_table[R10]` |
| B4 | D3 (D7) | S D1 D2 C D3 E F D4 D5 D6 D7 J D8 M | R3 → `missing_product_code` | `test_decision_table.py::test_apply_decision_table[R3]` (TC-025) |
| B5 | D4 (D7) | S D1 D2 C D3 F D4 G D6 D7 J D8 M | R5 → `missing_quantity` | `test_decision_table.py::test_apply_decision_table[R5]` |
| B6 | D5 (D7, D8) | S D1 D2 C D3 F D4 D5 H D6 D7 J D8 L M | R6 → `invalid_quantity`, `quantity = null` | `test_decision_table.py::test_apply_decision_table[R6]` |
| B7 | D6 (D7) | S D1 D2 C D3 F D4 D5 D6 I D7 J D8 M | R9 → `uncertain_intent` | `test_decision_table.py::test_apply_decision_table[R9]` (TC-027) |
| B8 | D2 với `invalid_quantity` (D7, D8) | S D1 D2 B C D3 F D4 D5 D6 D7 J D8 L M | R11 → `invalid_quantity` | `test_decision_table.py::test_apply_decision_table[R11]` |
| B9 | D3, D4, D6 (D7) | S D1 D2 C D3 E F D4 G D6 I D7 J D8 M | R13 → 3 lý do | `test_decision_table.py::test_apply_decision_table[R13]` |

Kiểm đường thật bằng `sys.settrace` (2026-12-19): chạy `apply_decision` với input của 13 cột, ghi các nút thân lệnh đã đi qua: R1 `A`, R2 không nút nào, R3 `E`, R5 `G`, R6 `H L`, R9 `I`, R10 `B`, R11 `B L`, R13 `E G I`, đúng như cột "Nút đi qua". R4, R7, R8, R12 đi lại đường của B4, B6, B6, B3+B4 (không thêm đường mới): **bảng quyết định có 13 cột nhưng chỉ cần 9 đường để phủ cơ sở**; 4 cột còn lại là ca giá trị biên của cùng đường (mã chỉ có khoảng trắng; 101 và `True` cho D5).

### Vì sao radon ra 15, không phải 9

radon tính độ phức tạp theo **điều kiện con**: mỗi toán tử `and`/`or` trong điều kiện cộng thêm 1 (mỗi toán hạng thêm là một nhánh ngắn mạch).

| Quyết định | Toán tử boolean | radon cộng |
|---|---|---|
| D3 `not isinstance(...) or not ....strip()` | 1 `or` | 1 + 1 |
| D4 `quantity is None and quantity_issue is None` | 1 `and` | 1 + 1 |
| D5 `quantity_issue is None and (A or B or C)` | 1 `and`, 2 `or` | 1 + 3 |
| D6 `confidence != "high" and quantity_issue is None` | 1 `and` | 1 + 1 |
| D1, D2, D7 (`a if c else b`), D8 | không | 1 mỗi cái |

Tổng: 8 quyết định + 6 toán tử + 1 = **15**. Đây là V(G) của CFG **mức điều kiện** (mỗi điều kiện con là một nút), khớp với con số "15" ghi ở RUBRIC_GAP. Báo cáo dùng **9** (CFG mức câu lệnh, vẽ được tay); muốn phủ cả 15 đường mức điều kiện cần thêm ca cho từng toán hạng ngắn mạch, ví dụ D5 với `True` (sai kiểu), `0`, `101`: chính là R8, R6, R7 đang có. Coverage nhánh của `intent_policy.py` là 46/46 (100%) ở lần đo 2026-12-19.

---

## 3. `lambda_handler._failure_kind` (`services/ai-worker/lambda_handler.py:54`)

```python
if error_type in _INFORMATIONAL_ERRORS: return None       # D1 → N
if error_type in _INPUT_ERRORS: return "invalid_input"    # D2 → I
if error_type in _TRANSIENT_ERRORS: return "transient"    # D3 → T
if error_type in _TECHNICAL_ERRORS: return "technical"    # D4 → K
return "unexpected"                                       # U
```

```mermaid
flowchart TD
    D1{D1: ai_unavailable?} -- có --> N[N: None]
    D1 -- không --> D2{D2: lỗi input?}
    D2 -- có --> I[I: invalid_input]
    D2 -- không --> D3{D3: lỗi tạm thời?}
    D3 -- có --> T[T: transient]
    D3 -- không --> D4{D4: lỗi kỹ thuật?}
    D4 -- có --> K[K: technical]
    D4 -- không --> U[U: unexpected]
    N --> X((X))
    I --> X
    T --> X
    K --> X
    U --> X
```

E = 13, N = 10 → V(G) = 13 − 10 + 2 = **5**. Quyết định: D1..D4 → 4 + 1 = **5**. radon = **5**.

| Đường | Dữ liệu (`error_type`) | Kết quả | Test |
|---|---|---|---|
| P1 | `ai_unavailable` (AI lỗi, fallback regex) | `None` (không phải lỗi) | `test_lambda_handler.py::test_ai_fallback_with_successful_publish` |
| P2 | `invalid_type` | `invalid_input` | `test_lambda_handler.py::test_classified_errors_keep_existing_codes[invalid_type-invalid_input]` (TC-034) |
| P3 | `ai_timeout` | `transient` | `test_lambda_handler.py::test_classified_errors_keep_existing_codes[ai_timeout-transient]` |
| P4 | `ai_configuration` | `technical` | `test_lambda_handler.py::test_classified_errors_keep_existing_codes[ai_configuration-technical]` |
| P5 | `PRIVATE-UNKNOWN-ERROR` | `unexpected` | `test_lambda_handler.py::test_unknown_error_labels_are_not_logged_as_public_codes` |

Liên hệ rủi ro: hàm chỉ phân loại để ghi log; mọi `status=error` đều vào `batchItemFailures` nên SQS giao lại cả lỗi input (P2) vốn không bao giờ tự hết. Cùng kiểu rủi ro với TD-17 phía Commerce (message sai schema bị giao lại mãi) và TD-13 (DLQ chưa kiểm chứng).

---

## Không chọn

`guard_comment` (radon 28) và `process_comment_event` (radon 21, có vòng lặp và `try`) quá lớn để vẽ tay (RUBRIC_GAP ước V(G) ≈ 18 và > 15 theo số quyết định; radon cao hơn vì cộng cả `and`/`or`); được phủ bằng coverage nhánh và mutation testing (TEST_PLAN phụ lục E, F).
