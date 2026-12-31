# Kế hoạch kiểm thử AI Worker (IEEE 829 rút gọn)

Trạng thái: **đã hoàn thiện phần kế hoạch ở M2.1**. Các phụ lục được điền dần theo mốc trong [PROGRESS.md](../90-project/PROGRESS.md).

## 1. Định danh
- Mã: TP-AIW-01. Phiên bản 0.3 (2026-12-20): mở rộng phạm vi sang toàn hệ thống (Commerce, Web, hiệu năng – M11), trùng phiên bản ở sheet TestPlan của workbook (commit `ded036b`). Bản 0.2 (2026-12-16) chỉ AI Worker; bản 0.1 (2026-12-12) chỉ có khung.
- Đối tượng: `services/ai-worker` (Python, không DB, không gọi Commerce trực tiếp trừ `catalogue.py`).
- Nhánh: kế hoạch áp dụng cho code trên `dev` từ PR #94 trở đi; mỗi mốc làm trên nhánh `feat/ai-worker-m<N>-*`.

## 2. Giới thiệu và tham chiếu
Mục tiêu: chứng minh AI Worker phân loại comment livestream đúng luật nghiệp vụ, không bao giờ tạo `purchase_candidate` khi thiếu bằng chứng hoặc khi AI không khả dụng, và gói Lambda chạy được không cần site-packages.

Tham chiếu:
- [ARCHITECTURE.md](../00-overview/ARCHITECTURE.md): thành phần, luồng xử lý, bảng `error_type` → hành vi, ADR.
- [DEFECTS.md](../40-defects/DEFECTS.md): sổ lỗi. [docs/40-defects/TECH_DEBT.md](../40-defects/TECH_DEBT.md): nợ kỹ thuật (TD-12, TD-13, TD-14).
- Contract: `contracts/examples/comment-created.v1.json` (input), `contracts/examples/comment-analyzed.v1.json` (output liên quan).
- `CLAUDE.md` gốc, mục "AI Worker": luật nghiệp vụ dùng cho ma trận truy vết (M3.5).

## 3. Hạng mục được kiểm thử
| Module | Nội dung |
|---|---|
| `parse_intent.py` | regex, chọn provider, gọi AI, fallback, `_ground_ai_result` |
| `intent_policy.py` | `guard_comment`, `apply_decision` |
| `product_codes.py`, `quantity_parser.py`, `catalog.py` | nhận diện mã, số lượng, màu/size |
| `gemini_client.py`, `gemini_rest.py`, `openai_client.py`, `ai_errors.py` | client AI, retry, rate limit, phân loại lỗi |
| `prompt_text.py`, `ai_prompt.py` | nội dung prompt |
| `catalogue.py` | lấy danh sách sản phẩm từ Commerce (mock HTTP) |
| `process_comment.py` | validate contract `comment.created`, điều phối |
| `lambda_handler.py`, `sqs_worker.py` | SQS batch, `batchItemFailures`, publish kết quả |
| `read_example.py`, `smoke_gemini.py` | CLI demo offline, smoke opt-in |
| Lambda ZIP | `scripts/build_lambda_zip.py`, hằng `MODULES` |

## 4. Tính năng kiểm thử / không kiểm thử
Kiểm thử:
- Phân loại `no_purchase` / `needs_clarification` / `purchase_candidate` và `reason_codes`.
- Fallback khi AI lỗi: lỗi cấu hình/xác thực thì ném lỗi; lỗi tạm thời qua `gemini_rest` thì về regex nhưng không bao giờ ra `purchase_candidate` (ADR-01).
- Contract input `comment.created` v1 và kết quả intent; `batchItemFailures` theo `messageId`.
- Không log nội dung comment; ID chỉ log khi khớp bộ ký tự ID mờ.
- Gói ZIP: đủ module trong `MODULES`, import được trong interpreter cô lập.

Không kiểm thử trong pytest:
- Gọi Gemini/OpenAI thật (`--allow-ai`) và hạ tầng AWS thật (SQS, Lambda, IAM): thuộc M6/M8, cần leader duyệt.
- Commerce service: chỉ mock HTTP ở `catalogue.py`; hành vi Commerce do test của `services/commerce` lo.
- Lược đồ `contracts/proposed/**`: chưa triển khai.

## 5. Cách tiếp cận
| Mức | Kỹ thuật | Mốc |
|---|---|---|
| Unit hộp đen | phân vùng tương đương, giá trị biên, bảng quyết định (`apply_decision`) | M3 |
| Unit hộp trắng | branch coverage, mutation testing (`parse_intent`, `intent_policy`) | M4 |
| Integration | SDK thật + transport HTTP trong bộ nhớ, CLI + processor | đã có, kiểm kê ở M2.2 |
| Contract / package | đối chiếu `contracts/examples/*.v1.json`, import ZIP không site-packages | M5 |
| System | staging end-to-end | M6 [cần duyệt] |
| Hiệu năng | k6 trên Commerce local + đo worker offline (mục 6.1, kết quả `docs/30-test-execution/perf/`); bản staging là Hướng mở rộng | M11.2 (thay M8) |

Ràng buộc: `tests/conftest.py` chặn socket, `time.sleep`, dotenv và xoá biến AI; mọi I/O phải mock. Test hồi quy cho mỗi lỗi trong DEFECTS.md phải được viết và chạy fail trước khi sửa code.

## 6. Tiêu chí đạt / không đạt
Đạt khi đồng thời:
- `python -B -m pytest services/ai-worker/tests` không có test fail hoặc error.
- Mọi test bị bỏ qua đều có mã TD trong lý do (đích M3.1); `xfail` phải là `strict=True`.
- Branch coverage `parse_intent.py` và `intent_policy.py` ≥ 90% hoặc nhánh còn lại có lý do ghi rõ (M4.2).
- Tiêu chí "Xong khi" của từng task trong PROGRESS.md được kiểm chứng bằng lệnh hoặc commit.

Không đạt khi có bất kỳ điều sau:
- Một test fail.
- Có đường đi trả `purchase_candidate` khi AI không khả dụng hoặc khi thiếu mã sản phẩm/số lượng.
- Log chứa nội dung comment.
- Gói ZIP import module ngoài `MODULES` hoặc cần site-packages.

### 6.1 Ngưỡng hiệu năng (M11.2, ghi và commit **trước** lần chạy k6 đầu tiên)
Áp cho Commerce chạy local (`perf/no-aws.cjs`, Postgres Docker), k6 `services/commerce/perf/k6/livestream-load.js`, mỗi endpoint 20 VU trong 2 phút, chạy lần lượt:

| Endpoint | `http_req_failed` | `http_req_duration` p(95) |
|---|---|---|
| `GET /api/livestreams/:id/products` | < 1% | < 500 ms |
| `GET /api/livestreams/:id/comments` | < 1% | < 500 ms |
| `POST /api/livestreams/:id/comments` (Bearer token từ `POST /api/auth/login`) | < 1% | < 500 ms |

Thêm cho đường ghi: tỷ lệ check `201` > 99% (để không tính nhầm phản hồi lỗi nhanh là đạt).

Điều kiện hợp lệ của lần chạy: `setup()` đưa phiên về `live` và kiểm lại trước khi bắn tải (comment vào phiên `scheduled`/`ended` bị từ chối); nội dung comment khác nhau mỗi lượt (`__VU`/`__ITER`) để không rơi vào bộ chống trùng 2 s. Mỗi ngưỡng được báo cáo đạt / không đạt; **không sửa ngưỡng sau khi thấy kết quả** – nếu không đạt thì ghi nhận và phân tích.

Giới hạn: Commerce local giả lập SQS (không gửi AWS) nên số đo không gồm độ trễ SQS/Lambda/Gemini; k6 chạy trong Docker gọi `host.docker.internal`.

Worker (không có HTTP): đo `process_comment_event(use_ai=False)` offline bằng `services/ai-worker/scripts/bench_offline.py` (10 000 comment), báo p50/p95/p99 và comment/giây. Không đặt ngưỡng đạt/không đạt cho số này (chỉ để tham chiếu năng lực xử lý).

## 7. Tiêu chí tạm dừng / tiếp tục
- Tạm dừng khi: gặp quyết định nghiệp vụ chưa rõ (ví dụ một test skip mà hành vi mong muốn không suy ra được từ code, contract hay CLAUDE.md); gặp ĐIỂM DỪNG CỨNG (aws, terraform, deploy, workflows, infra, migration, force push, secret); CI đỏ vì lý do ngoài ai-worker.
- Tiếp tục khi leader trả lời và câu trả lời được ghi vào Nhật ký PROGRESS.md.

## 8. Sản phẩm bàn giao
- TEST_PLAN.md (tài liệu này) kèm phụ lục kiểm kê, phân loại skip, lớp tương đương, giá trị biên, bảng quyết định.
- [DEFECTS.md](../40-defects/DEFECTS.md), ma trận truy vết (M3.5), số liệu coverage/mutation (M4), tổng hợp số liệu (M7).

## 9. Nhiệm vụ kiểm thử
Danh sách task và tiêu chí xong nằm ở PROGRESS.md, mốc M2–M9. Thứ tự phụ thuộc: M2.3 (phân loại skip) → M3.1 (áp dụng) → M3.2–M3.5 → M4 → M5 → M7. M6, M8, M9 chỉ bắt đầu sau khi leader duyệt.

## 10. Môi trường
- Local: Python 3.11+ (CI dùng 3.13), `pip install -r services/ai-worker/requirements.txt`, chạy từ Git root: `python -B -m pytest services/ai-worker/tests -q --tb=short -p no:cacheprovider --basetemp=<thư mục mới ngoài repo>`.
- CI: job `ai-worker-test` trong `.github/workflows/ci.yml` (`pytest -v --tb=short`).
- Không cần mạng, AWS hay API key.
- Công cụ đo (chỉ dev, M4): `pip install -r services/ai-worker/requirements-dev.txt` (`pytest-cov`, `mutmut`). CI, Lambda ZIP và Docker không dùng file này.
- Docker image: CI không dựng image. Logic offline có unit test (`test_docker_offline.py`); kiểm tra thủ công khi đổi `Dockerfile`: `docker build -f services/ai-worker/Dockerfile -t aiw-demo .`, `docker run --rm aiw-demo` (exit 0), `docker run --rm aiw-demo --allow-ai` (exit 2).

## 11. Trách nhiệm
- Người phát triển AI Worker: viết test, chạy pytest, ghi DEFECTS.md và PROGRESS.md, mở PR vào `dev`.
- Leader: duyệt PR, quyết định nghiệp vụ khi bị hỏi, duyệt các mốc có **[cần duyệt]**.

## 12. Lịch
Mỗi task ≤ 1 buổi; mỗi mốc một nhánh và một PR vào `dev`. Ngày thực tế ghi ở Nhật ký PROGRESS.md.

## 13. Rủi ro và giảm thiểu
| Rủi ro | Giảm thiểu |
|---|---|
| Test bị skip che lỗi thật (TD-14 che D-10, D-11) | Đã xử lý hết ở M2 (phụ lục B); không dùng `skip` không có mã TD/D |
| Ngữ pháp mã không khớp mã thật của Commerce (D-13) | Đã sửa bằng luật định dạng (`a471c04`, phương án 1 của leader); lời giải triệt để ADR-04 (M10, Hướng mở rộng) |
| Rate limit chỉ trong một process (TD-12) | Đề xuất ở M9 [cần duyệt] |
| DLQ chưa xác minh (TD-13) | Đề xuất ở M9 [cần duyệt] |
| Test khớp code thay vì khớp môi trường thật (bài học D-05) | Mô phỏng đúng lỗi của môi trường (`ModuleNotFoundError`), test ZIP trong interpreter cô lập |

## 14. Phê duyệt
Kế hoạch có hiệu lực khi PR của mốc M2 được leader merge vào `dev`.

## Phụ lục

### A. Kiểm kê test theo file và mức (M2.2)
M7.1 (cập nhật PR #102: +1 test tài liệu; M11.2: +2 test `test_bench_offline.py`; M11.3: +3 test `test_golden_files.py`; M11.5: +20 test `test_gemini_rest.py`, +7 test `test_sqs_worker.py`; M13.2–M13.3: +12 test, trong đó 4 ở `test_eval_intent.py`; M13 retry qua SQS: +10 test `test_lambda_handler.py`) Lệnh `python -B -m pytest services/ai-worker/tests --collect-only -q` → **1162 tests collected**. Cột "Thu thập" đếm cả từng tham số của `parametrize`; cột "Skip / xfail" đếm số marker trong file. Lần kiểm kê đầu (M2.2, `9ed6c5b`): 832 test, 33 skip.

Cách xếp mức:
- **unit**: một hoặc vài module, phụ thuộc ngoài (AI, HTTP, SQS, subprocess) bị mock.
- **integration**: chạy SDK thật qua transport HTTP trong bộ nhớ, hoặc CLI + processor thật, vẫn không có mạng.
- **package**: dựng Lambda ZIP và import trong interpreter cô lập.
- **doc**: chỉ đọc tài liệu và code để giữ tài liệu khớp code.

| File | Mức | Thu thập | Skip / xfail |
|---|---|---|---|
| `test_accent_free.py` | unit | 44 | 0 |
| `test_ai_evidence.py` | unit | 53 | 0 |
| `test_ai_first.py` | unit | 14 | 0 |
| `test_ai_provider.py` | unit | 8 | 0 |
| `test_ai_unavailable.py` | unit | 10 | 0 |
| `test_architecture_doc.py` | doc | 6 | 0 |
| `test_bench_offline.py` | unit | 2 | 0 |
| `test_boundaries.py` | unit | 30 | 0 |
| `test_catalog.py` | unit | 12 | 0 |
| `test_contracts.py` | integration | 43 | 0 |
| `test_decision_table.py` | unit | 14 | 0 |
| `test_docker_offline.py` | unit | 5 | 0 |
| `test_equivalence_classes.py` | unit | 33 | 0 |
| `test_eval_intent.py` | unit | 4 | 0 |
| `test_gemini_budget.py` | integration | 29 | 0 |
| `test_gemini_client.py` | unit | 25 | 0 |
| `test_gemini_rest.py` | unit | 29 | 0 |
| `test_gemini_retry_config.py` | integration | 19 | 0 |
| `test_gemini_smoke.py` | unit | 29 | 0 |
| `test_golden_files.py` | integration | 3 | 0 |
| `test_intent_decision.py` | unit | 58 | 0 |
| `test_lambda_handler.py` | unit | 89 | 0 |
| `test_lambda_package.py` | package | 12 | 0 |
| `test_local_cli.py` | integration | 46 | 0 |
| `test_log_privacy.py` | unit | 29 | 0 |
| `test_openai_client.py` | unit | 13 | 0 |
| `test_parse_intent.py` | unit | 71 | 0 |
| `test_process_comment.py` | unit | 50 | 0 |
| `test_processing_integration.py` | integration | 49 | 0 |
| `test_product_code_rule.py` | unit | 45 | 0 |
| `test_product_identifiers.py` | unit | 74 | 0 |
| `test_prompt_text.py` | unit | 2 | 0 |
| `test_quantity_validation.py` | unit | 78 | 0 |
| `test_regex_confidence.py` | unit | 4 | 0 |
| `test_sqs_worker.py` | unit | 10 | 0 |
| `test_test_plan_doc.py` | doc | 7 | 0 |
| `test_variant_choice.py` | unit | 37 | 0 |
| `test_variant_identifiers.py` | unit | 52 | 0 |
| `test_white_box_branches.py` | unit | 24 | 0 |

Tổng theo mức:

| Mức | Thu thập | Skip / xfail |
|---|---|---|
| unit | 938 | 0 |
| integration | 189 | 0 |
| package | 12 | 0 |
| doc | 13 | 0 |
| **Tổng** | **1162** | **0** |

`tests/test_test_plan_doc.py` kiểm bảng trên liệt kê đúng mọi file `tests/test_*.py`; số đếm từng file phải cập nhật khi thêm test.

### B. Phân loại test skip (M2.3)
Cách làm (2026-12-16): tạm gỡ toàn bộ skip có lý do cũ "guard_comment design refactor", chạy 6 file liên quan, ghi kết quả, rồi hoàn tác (không commit thay đổi test). Kết quả: 21 pass, 11 fail, 1 không có thân test (thân gốc lấy lại từ git: fail).

Quyết định:
- **Bỏ skip**: test pass ngay trên code hiện tại và khớp luật trong `CLAUDE.md` (guard chạy trước AI).
- **Sửa code**: test fail vì lỗi thật; sửa code, giữ test.
- **Viết lại (Q1/Q2)**: test mô tả luồng "AI-first" (AI quyết cả những comment mà `guard_comment` đang chặn, và nhận danh mục sản phẩm). Luồng hiện tại và `CLAUDE.md` là "guard-first". Leader đã chọn guard-first (xem bên dưới).

| # | Test | Khi gỡ skip | Quyết định | Lý do |
|---|---|---|---|---|
| 1 | `test_accent_free.py::test_unaccented_compact_form_counts` | thân gốc (`assert extract_quantity("chot a12 2", "A12").value == 2`) bị thay bằng `pytest.skip` ở `f1d7437`; chạy lại thân gốc: fail, trả `missing_quantity` | `xfail(strict=True)` (`c021321`), sửa code ở M3.1 (D-11) | Bản có dấu `"chốt a12 2"` trả 2; luật của file là không dấu phải giống có dấu. Khôi phục thân gốc |
| 2 | `test_ai_first.py::TestRouting::test_clear_order_never_pays_for_ai` | pass | Bỏ skip | Đường nhanh regex, khớp luật hiện tại |
| 3 | `test_ai_first.py::TestRouting::test_pure_chatter_is_dropped_without_ai` | pass | Bỏ skip | Câu không có ý mua không gọi AI |
| 4 | `test_ai_first.py::…catalogue[shop co ve … SHIPDEMO-mve51bb3-M va 100 cai A12-DEN-M]` | fail: AI không được gọi (guard → `needs_clarification`) | Viết lại (Q1) | Thành ca "nhiều mã" của `test_guarded_comments_never_reach_the_ai` |
| 5 | `test_ai_first.py::…catalogue[Chốt A12 2 cái và B05 3 cái]` | fail: guard `multiple_products` | Viết lại (Q1) | Ca "nhiều mã", như #4 |
| 6 | `test_ai_first.py::…catalogue[mua A12 2 cái được không?]` | fail: guard `ambiguous_question` | Viết lại (Q1) | Ca "câu hỏi" |
| 7 | `test_ai_first.py::…catalogue[Không lấy A12, lấy B05 2 cái]` | fail: guard `ambiguous_negation` | Viết lại (Q1) | Ca "câu phủ định" |
| 8 | `test_ai_first.py::…catalogue[SHIPDEMO-mve51bb3-M 5 cái nữa]` | fail: regex `no_purchase_intent`, không gọi AI | Viết lại (Q1) | Ca "mã lạ / không có từ mua" |
| 9 | `test_ai_first.py::…catalogue[a nham 10 cai]` | fail: `no_purchase_intent` | Viết lại (Q1) | Như #8 |
| 10 | `test_ai_first.py::…catalogue[ok the cho 5 cai ao thun demo de]` | pass | Bỏ skip (tách thành `test_low_confidence_goes_to_the_ai_with_the_catalogue`) | Có từ mua yếu + số lượng → đã gọi AI kèm danh mục theo luồng hiện tại |
| 11 | `test_ai_first.py::TestRouting::test_without_session_the_ai_gets_an_empty_catalogue` | fail: `IndexError`, `_try_ai` được gọi 1 tham số | Viết lại (Q1) | Thành `test_without_session_the_catalogue_is_not_fetched`: không có phiên thì không gọi Commerce, AI chỉ nhận comment. Không thể viết thành "AI không được gọi" vì câu này đúng là phải hỏi AI |
| 12 | `test_gemini_budget.py::test_processor_timeout_preserves_context_without_sensitive_logs` | fail: log chứa nội dung comment | Sửa code (D-10, `a985a73`) | Vi phạm luật không log comment; test đúng |
| 13 | `test_processing_integration.py::…[Chốt SP-POLO-012 2 cái-purchase_candidate-SP-POLO-012-None]` | pass | Bỏ skip | Mã nhiều đoạn được giữ nguyên |
| 14 | `test_processing_integration.py::…[Chốt AT99-DEN-HE2023 2 cái-purchase_candidate-AT99-DEN-HE2023-None]` | pass | Bỏ skip | Như #13 |
| 15 | `test_processing_integration.py::…[Chốt SP-POLO-012 XX-POLO-012 2 cái-needs_clarification-None-multiple_products]` | pass | Bỏ skip | Guard nhiều mã |
| 16 | `test_processing_integration.py::…[Cho SP-POLO-012 XX-POLO-012 2 cái-needs_clarification-None-multiple_products]` | pass | Bỏ skip | Như #15 |
| 17 | `test_processing_integration.py::…[Chốt AO01TFORMRONG 2 cái-needs_clarification-None-missing_product_code]` | pass | Bỏ skip | Mã không hỗ trợ → hỏi lại, không gọi AI |
| 18 | `test_processing_integration.py::…[Chốt AO-SM-LUA 2 cái-needs_clarification-None-missing_product_code]` | fail: AI được gọi (kết quả cuối vẫn `needs_clarification`) | Viết lại (Q2) | `AO-SM-LUA` là mã thật → bỏ khỏi danh sách "không gọi AI", chuyển sang `test_real_codes_without_digits_are_not_blocked_before_the_ai` |
| 19 | `test_product_identifiers.py::…[A12_B05]` | pass | Bỏ skip | Mã không hỗ trợ không bị cắt/sửa |
| 20 | `test_product_identifiers.py::…[A12--B05]` | pass | Bỏ skip | Như #19 |
| 21 | `test_product_identifiers.py::…[A12/RED]` | pass | Bỏ skip | Như #19 |
| 22 | `test_product_identifiers.py::…[A12.RED]` | pass | Bỏ skip | Như #19 |
| 23 | `test_product_identifiers.py::…[đA12]` | pass | Bỏ skip | Như #19 |
| 24 | `test_product_identifiers.py::…[A12đ]` | pass | Bỏ skip | Như #19 |
| 25 | `test_product_identifiers.py::…[AO01TFORMRONG]` | pass | Bỏ skip | Như #19 |
| 26 | `test_product_identifiers.py::…[AO-SM-LUA]` | fail: AI được gọi | Viết lại (Q2) | Như #18 |
| 27 | `test_product_identifiers.py::…[AAAA…A123]` (48 chữ A) | pass | Bỏ skip | Như #19 |
| 28 | `test_product_identifiers.py::…[SP-POLO-012XYZ]` | pass | Bỏ skip | Như #19 |
| 29 | `test_product_identifiers.py::…[SP-LINEN-001/RED]` | pass | Bỏ skip | Như #19 |
| 30 | `test_product_identifiers.py::…[SP-LINEN-001_OLD]` | pass | Bỏ skip | Như #19 |
| 31 | `test_product_identifiers.py::…[_A12_]` | pass | Bỏ skip | Như #19 |
| 32 | `test_product_identifiers.py::…[A12+RED]` | pass | Bỏ skip | Như #19 |
| 33 | `test_regex_confidence.py::test_long_sku_code_is_handed_to_the_ai` | fail: guard `missing_product_code`, không gọi AI | Viết lại (Q1) | Thành `test_unsupported_long_sku_code_is_not_handed_to_the_ai` (ca "mã lạ") |

Tổng: Bỏ skip 21, Sửa code 2 (D-10 đã sửa; D-11 để M3.1, đang `xfail` strict), Viết lại 10 (Q1: 8, Q2: 2). Áp dụng xong ngày 2026-12-16: suite không còn `skip`.

Leader trả lời (2026-12-16):
- **Q1. Guard-first hay AI-first?** Giữ guard-first (ADR-03 trong [ARCHITECTURE.md](../00-overview/ARCHITECTURE.md)). Không xoá 8 test AI-first mà viết lại thành test khẳng định AI không được gọi cho từng loại.
- **Q2. `AO-SM-LUA`**: kiểm tra seed/schema/migration Commerce (chỉ đọc). `AO-SM-LUA` là mã sản phẩm thật trong `services/commerce/scripts/seed-livestream-data.ts`, nên không chặn trước AI. Kiểm tra cũng cho thấy ngữ pháp mã MVP loại nhiều mã thật khác (D-13, chờ leader); TD-11 đã được cập nhật.

### C. Lớp tương đương, giá trị biên, bảng quyết định (M3.1–M3.4)

#### C.1 Có dấu / không dấu (M3.1, D-11)
Lớp chuẩn: comment có dấu. Lớp tương đương: cùng comment bỏ dấu. Luật: mỗi cặp phải cho cùng số lượng, cùng `decision`, cùng `reason_codes`.

| Lớp | Đại diện (có dấu → không dấu) | Test |
|---|---|---|
| Từ mua mạnh | `chốt` → `chot`, `đặt` → `dat` | `test_accent_free.py::test_compact_form_*_matches_accented_twin` |
| Từ mua yếu | `lấy` → `lay` | như trên |
| Từ mua không dấu sẵn | `mua` → `mua` (lớp đối chứng) | như trên |
| Người nhận | `cho mình/tôi/chị/anh/em` → `cho minh/toi/chi/anh/em` | như trên |
| Mã dạng `mã <số>` | `mã 5` → `ma 5` | như trên |
| Đơn vị, nhãn số lượng | `cái` → `cai`, `số lượng` → `so luong`… | `test_unaccented_units_and_labels_count` (có từ trước) |

#### C.2 Lớp tương đương của `parse_purchase_intent` (M3.2)
Đường regex (`use_ai=False`, AI bị cấm trong test). Mỗi lớp có đúng một đại diện trong `tests/test_equivalence_classes.py` (id pytest = mã lớp). Lớp có dấu / không dấu ở C.1.

| Mã | Trường | Lớp | Đại diện | Kết quả mong đợi |
|---|---|---|---|---|
| EC-M1 | Mã | chữ + số | `Chốt A12 2 cái` | `purchase_candidate`, mã `A12` |
| EC-M2 | Mã | nhiều đoạn có số | `SP-POLO-012` | `purchase_candidate` |
| EC-M3 | Mã | chữ nối gạch, không số (luật D-13) | `AO-SM-LUA` | `purchase_candidate` |
| EC-M4 | Mã | dạng `mã <số>` | `mã 5` | `purchase_candidate`, mã `MÃ 5` |
| EC-M5 | Mã | token ngoài luật | `A12/RED` | `needs_clarification` + `missing_product_code` |
| EC-M6 | Mã | không có mã | `Chốt 2 cái` | `needs_clarification` + `missing_product_code` |
| EC-M7 | Mã | nhiều mã | `A12 B05` | `needs_clarification` + `multiple_products` |
| EC-M8 | Mã | dài hơn 50 ký tự | `A…A1` (51) | `needs_clarification` + `missing_product_code` |
| EC-Q1 | Số lượng | số + đơn vị | `3 cái` | 3 |
| EC-Q2 | Số lượng | nhãn | `sl: 3` | 3 |
| EC-Q3 | Số lượng | dạng gọn `<mua> <mã> <số>` | `Chốt A12 3` | 3 |
| EC-Q4 | Số lượng | không có số | `Chốt A12` | `missing_quantity` |
| EC-Q5 | Số lượng | 0 | `0 cái` | `invalid_quantity` |
| EC-Q6 | Số lượng | âm | `-2 cái` | `invalid_quantity` |
| EC-Q7 | Số lượng | thập phân | `1.5 cái` | `invalid_quantity` |
| EC-Q8 | Số lượng | hai số lượng | `2 cái 3 cái` | `ambiguous_quantity` |
| EC-Q9 | Số lượng | số là giá (bỏ qua) | `giá 200k 2 cái` | 2 |
| EC-Q10 | Số lượng | số bằng chữ | `hai cái` | `missing_quantity` |
| EC-K1 | Từ mua | không có | `A12 2 cái` | `no_purchase` |
| EC-K2 | Từ mua | chỉ từ yếu (`lấy`) | `lấy A12 2 cái` | `needs_clarification` + `uncertain_intent` (cần AI) |
| EC-C1 | Màu | một màu có dấu | `màu đen` | `đen` |
| EC-C2 | Màu | màu nhiều chữ | `xanh dương` | `xanh dương` |
| EC-C3 | Màu | không có màu | — | `None` |
| EC-C4 | Màu | hai màu nối `hoặc/hay` | `đỏ hoặc đen` | `ambiguous_color` |
| EC-C5 | Màu | màu không dấu | `mau den`, `xanh duong`; dạng dễ nhầm (`do`, `be`, `den`…) chỉ nhận sau `màu`/`mau` | màu viết có dấu theo catalogue (D-15 đã sửa); `do` đứng một mình → không có màu |
| EC-C6 | Màu | hai màu liệt kê | `đỏ đen`, `mau do hay den` | `needs_clarification` + `ambiguous_color` (D-14 đã sửa) |
| EC-S1 | Size | có nhãn `size` | `size M` | `M` |
| EC-S2 | Size | size trần | `A12 M` | `M` |
| EC-S3 | Size | nhiều chữ | `size XXL` | `XXL` |
| EC-S4 | Size | không có size | — | `None` |
| EC-S5 | Size | hai size (`hay`, `,`, `/`, `và`) | `size M hay XL`, `size M, L` | `needs_clarification` + `missing_size` (D-14 đã sửa) |

#### C.3 Giá trị biên (M3.3)
Biên lấy từ validation thật của Commerce, không tự đặt. Test: `tests/test_boundaries.py`, `tests/test_product_code_rule.py::test_rule_boundaries`.

| Đại lượng | Nguồn biên | Giá trị thử | Kết quả mong đợi |
|---|---|---|---|
| Số lượng | Commerce `intentSchema.quantity`: int, dương, ≤ 100 (`consume-ai-results.job.ts`) | -1, 0 | `invalid_quantity` |
| | | 1, 2, 99, 100 | `purchase_candidate` |
| | | 101 | `invalid_quantity` (trước `4728727` là `purchase_candidate` → Commerce giao lại mãi, D-16) |
| | `quantity_parser` giới hạn 100 chữ số | số 101 chữ số | `invalid_quantity` |
| | | `hai` (chữ) | `missing_quantity` |
| Độ dài comment | Commerce `livestream-comment.schema.ts`: 1–1000 ký tự | 1, 999, 1000 | xử lý bình thường |
| | | ~10 000 ký tự (vượt biên ×10) | xong dưới 2 s, không treo regex |
| Độ dài mã | Luật D-13: 1–50 ký tự | 50 | hợp lệ |
| | | 51 | ngoài luật → `missing_product_code` |
| Ngưỡng confidence regex | `_regex_parse`: `high` khi có từ mua mạnh + mã + ít nhất 1 trường nữa | mạnh + mã | `low` |
| | | mạnh + mã + số lượng; mạnh + mã + size | `high` |
| | | chỉ từ yếu + mã + số lượng | `low` |
| | | mạnh, không mã, 3 trường khác | `low` |
| | | không từ mua | `None` |

#### C.4 Bảng quyết định `apply_decision` (M3.4)
`apply_decision` là cổng chung cho kết quả regex và AI. Mỗi cột có đúng một ca trong `tests/test_decision_table.py::test_apply_decision_table` (id = mã cột). "—" là không ảnh hưởng. Số lượng "hợp lệ" là `int` trong 1..100 (D-16); `bool` không tính là `int`. Khi có `invalid_quantity`, `quantity` trả về là `null` (D-17): Commerce kiểm trường này ở mọi `decision`; ca trực tiếp ở `test_boundaries.py::test_invalid_quantity_is_not_shipped_in_intent`.

| Điều kiện / Kết quả | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | R9 | R10 | R11 | R12 | R13 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `has_intent` | F | T | T | T | T | T | T | T | T | T | T | T | T |
| Mã | — | có | `None` | rỗng | có | có | có | có | có | có | có | `None` | `None` |
| Số lượng | — | 2 | 2 | 2 | `None` | 0 | 101 | `True` | 2 | `None` | `None` | `None` | `None` |
| `confidence` | — | high | high | high | high | high | high | high | low | high | low | high | low |
| `quantity_issue` | — | — | — | — | — | — | — | — | — | ambiguous | invalid | ambiguous | — |
| **decision** | no_purchase | **purchase_candidate** | clarify | clarify | clarify | clarify | clarify | clarify | clarify | clarify | clarify | clarify | clarify |
| **reason_codes** | `no_purchase_intent` | — | `missing_product_code` | `missing_product_code` | `missing_quantity` | `invalid_quantity` | `invalid_quantity` | `invalid_quantity` | `uncertain_intent` | `ambiguous_quantity` | `invalid_quantity` | `ambiguous_quantity`, `missing_product_code` | `missing_product_code`, `missing_quantity`, `uncertain_intent` |

(clarify = `needs_clarification`.) Quy tắc rút ra: có `quantity_issue` thì không thêm `missing_quantity` hay `uncertain_intent`; chỉ R2 ra đơn (`test_only_one_column_allows_an_order`).

### D. Ma trận truy vết yêu cầu ↔ test (M3.5)
Nguồn yêu cầu: mục "AI Worker" trong `CLAUDE.md` gốc (CLAUDE), contract `contracts/examples/*.v1.json` (CT), ADR trong [ARCHITECTURE.md](../00-overview/ARCHITECTURE.md), và giới hạn đối chiếu với Commerce (CM). Mỗi ô test có dạng `file::test`; `tests/test_test_plan_doc.py::test_traceability_references_exist` kiểm các tham chiếu này còn tồn tại; `test_requirement_count_matches_progress_and_report` kiểm số dòng REQ và số yêu cầu chưa có test khớp `PROGRESS.md` (M3.5) và `report/KIEM_THU.md`. Lúc đóng M3.5 (`513720e`) ma trận có 25 yêu cầu và 3 chưa có test; M4.0 (`a875c84`) thêm REQ-26 và chuyển yêu cầu Docker thành REQ-27.

| Mã | Yêu cầu | Nguồn | Test |
|---|---|---|---|
| REQ-01 | Input phải là `comment.created` | CLAUDE, CT | `test_process_comment.py::test_wrong_event_type_returns_error`, `test_process_comment.py::test_missing_event_type_returns_error` |
| REQ-02 | Chỉ nhận `schema_version` 1 (số nguyên thật) | CLAUDE, CT | `test_process_comment.py::test_unsupported_schema_version`, `test_process_comment.py::test_bool_true_fails_schema_version` |
| REQ-03 | ID bắt buộc là chuỗi, đủ trường | CLAUDE, CT | `test_process_comment.py::test_missing_required_field_returns_error`, `test_process_comment.py::test_valid_event_passes_through_ids` |
| REQ-04 | `occurred_at` ISO-8601 có múi giờ | CLAUDE, CT | `test_process_comment.py::test_missing_timezone_returns_error`, `test_process_comment.py::test_z_timezone_passes` |
| REQ-05 | Chuẩn hoá NFC / casefold trước khi xét | CLAUDE | `test_intent_decision.py::test_decomposed_unicode_negation_is_recognized`, `test_parse_intent.py::test_decomposed_unicode_purchase_keyword_is_detected` |
| REQ-06 | Guard chặn phủ định, câu hỏi, điều kiện, nhiều mã, không gọi AI | CLAUDE, ADR-03 | `test_intent_decision.py::test_guarded_language_never_calls_ai`, `test_ai_first.py::test_guarded_comments_never_reach_the_ai` |
| REQ-07 | AI chỉ được gọi khi regex confidence `low` và được phép dùng AI | CLAUDE | `test_intent_decision.py::test_offline_low_confidence_is_not_a_purchase_candidate`, `test_ai_first.py::test_low_confidence_goes_to_the_ai_with_the_catalogue`, `test_ai_first.py::test_clear_order_never_pays_for_ai` |
| REQ-08 | `decision` ∈ {`no_purchase`, `needs_clarification`, `purchase_candidate`} kèm `reason_codes`; chỉ đủ mã + số lượng + confidence cao mới ra đơn | CLAUDE | `test_decision_table.py::test_apply_decision_table`, `test_decision_table.py::test_only_one_column_allows_an_order` |
| REQ-09 | Kết quả AI qua cùng cổng quyết định, không thêm dữ liệu không có bằng chứng | CLAUDE | `test_intent_decision.py::test_gemini_result_uses_same_decision_policy`, `test_ai_evidence.py::test_conflicting_ai_fields_cannot_replace_comment_evidence` |
| REQ-10 | Lỗi AI (SDK) giữ `status=error` + `error_type`, không hạ thành hỏi lại | CLAUDE | `test_gemini_budget.py::test_processor_timeout_preserves_context_without_sensitive_logs`, `test_ai_unavailable.py::test_configuration_errors_still_raise` |
| REQ-11 | `gemini_rest` lỗi tạm thời → fallback regex, không bao giờ `purchase_candidate` | ADR-01 | `test_ai_unavailable.py::test_fallback_error_is_never_purchase_candidate` |
| REQ-12 | `GEMINI_MAX_RETRIES` chỉ nhận 0/1/2, sai thì `ai_configuration` trước khi gọi HTTP | CLAUDE | `test_gemini_retry_config.py::test_invalid_retry_configuration_fails_before_http`, `test_gemini_retry_config.py::test_retry_environment_controls_http_attempts` |
| REQ-13 | Ngân sách thời gian Gemini: timeout HTTP hữu hạn, backoff không vượt ngân sách | CLAUDE | `test_gemini_budget.py::test_sdk_timeout_is_finite_milliseconds_and_retries_disabled`, `test_gemini_budget.py::test_backoff_cannot_consume_or_exceed_remaining_budget` |
| REQ-14 | Lambda mặc định `use_ai=False`, bật bằng `AI_WORKER_USE_AI` | CLAUDE | `test_lambda_handler.py::test_handler_passes_use_ai_true_when_configured`, `test_lambda_handler.py::test_use_ai_enabled_invalid_fails_safely` |
| REQ-15 | `batchItemFailures` theo `messageId` thật, lỗi một record không làm hỏng cả batch | CLAUDE | `test_lambda_handler.py::test_mixed_batch_reports_only_failures_and_continues`, `test_lambda_handler.py::test_missing_body_is_failed_without_fabricating_an_id` |
| REQ-16 | Publish `ai-worker.intent-result` v1 khi có `COMMERCE_RESULT_QUEUE_URL`; lỗi publish → record lỗi | CLAUDE | `test_lambda_handler.py::test_configured_result_queue_receives_versioned_result_with_exact_content`, `test_lambda_handler.py::test_result_publish_failure_fails_only_that_record` |
| REQ-17 | Kết quả `comment.analyzed` v1 giữ nguyên ID; xoá input chỉ sau khi gửi kết quả | CT | `test_sqs_worker.py::test_build_result_preserves_ids_and_intent`, `test_sqs_worker.py::test_input_is_deleted_only_after_result_send` |
| REQ-18 | Không bao giờ log nội dung comment | CLAUDE, D-10 | `test_log_privacy.py::test_parser_ai_paths_never_log_comment`, `test_log_privacy.py::test_processor_ai_paths_never_log_comment` |
| REQ-19 | ID trong log bị ẩn nếu không khớp bộ ký tự ID mờ | CLAUDE, D-12 | `test_lambda_handler.py::test_unsafe_log_identifiers_are_redacted`, `test_log_privacy.py::test_catalogue_failure_logs_only_opaque_session_ids` |
| REQ-20 | Lambda ZIP chỉ gồm `MODULES`, chạy không cần site-packages; AI bật thì đi `gemini_rest` | CLAUDE, ADR-01 | `test_lambda_package.py::test_zip_contains_only_required_source_with_linux_read_permissions`, `test_lambda_package.py::test_zip_import_and_execution_without_site_packages_or_network`, `test_lambda_package.py::test_isolated_zip_with_ai_enabled_routes_to_gemini_rest` |
| REQ-21 | CLI demo và smoke mặc định offline; chỉ `--allow-ai` mới gọi AI | CLAUDE | `test_local_cli.py::test_offline_mode_never_calls_ai_with_key_present`, `test_gemini_smoke.py::test_default_and_dry_run_never_enable_ai` |
| REQ-22 | Luật mã sản phẩm: 1–50 ký tự `[A-Za-z0-9-]`, có số hoặc `-`; mã thật của Commerce nhận ra được | D-13, ADR-03 | `test_product_code_rule.py::test_real_seed_codes_are_recognized_without_ai`, `test_product_code_rule.py::test_rule_boundaries` |
| REQ-23 | Số lượng trong 1..100 theo schema Commerce | CM, D-16 | `test_boundaries.py::test_quantity_boundaries`, `test_boundaries.py::test_ai_path_gate_enforces_the_same_quantity_limit` |
| REQ-24 | Comment không dấu xử lý như bản có dấu | D-11 | `test_accent_free.py::test_compact_form_decision_matches_accented_twin`, `test_accent_free.py::test_unaccented_clear_orders_take_the_regex_path` |
| REQ-25 | Không tự chọn một giá trị khi khách nêu nhiều size/màu; hỏi lại bằng reason có sẵn (`missing_size`, `ambiguous_color`) | ADR-01 (không tạo đơn sai), D-14 | `test_equivalence_classes.py::test_several_attribute_values_must_not_pick_one`, `test_variant_choice.py::test_several_sizes_ask_again_with_missing_size`, `test_variant_choice.py::test_several_colors_ask_again_with_ambiguous_color` |
| REQ-26 | Màu không dấu nhận ra được; dạng dễ nhầm (`do`, `be`, `den`…) chỉ nhận sau `màu`/`mau` | D-15 | `test_variant_choice.py::test_unaccented_color_is_recognized`, `test_variant_choice.py::test_confusable_form_alone_is_not_a_color` |
| REQ-27 | Docker image chỉ chạy offline, từ chối `--allow-ai` (unit test logic + kiểm tra thủ công image) | CLAUDE | `test_docker_offline.py::test_entrypoint_is_exec_form_offline_and_isolated`, `test_docker_offline.py::test_user_allow_ai_is_rejected_before_processing`, `test_docker_offline.py::test_image_layout_runs_offline_and_rejects_allow_ai` |

Yêu cầu chưa có test tự động:
- **Commerce khử trùng theo `event_id`** (CLAUDE): thuộc phía Commerce, ngoài phạm vi pytest ai-worker.
- **Candidate còn phải qua SKU, giá, tồn kho ở Commerce** (CLAUDE): phía Commerce; worker chỉ có test mã bịa đúng dạng đi tiếp (`test_product_code_rule.py::test_invented_codes_in_the_right_format_go_on_to_commerce`).

### E. Branch coverage (M4.1–M4.2)
Lệnh (từ Git root, công cụ trong `requirements-dev.txt`):
`python -B -m pytest services/ai-worker/tests -q -p no:cacheprovider --basetemp=<tmp> --cov=services/ai-worker --cov-branch --cov-report=term-missing`
(đặt `COVERAGE_FILE` ra ngoài repo để không để lại file `.coverage`).

Số liệu 2026-12-16, nhánh `feat/ai-worker-m4-whitebox`, sau M4.2 (1037 test):

| Module | Lệnh | Nhánh | % nhánh |
|---|---|---|---|
| `intent_policy.py` | 115/115 | 60/60 | 100.0% |
| `parse_intent.py` | 157/160 | 52/54 | 96.3% |
| `catalog.py` | 57/57 | 14/14 | 100.0% |
| `product_codes.py` | 42/42 | 14/14 | 100.0% |
| `quantity_parser.py` | 63/63 | 32/32 | 100.0% |
| `process_comment.py` | 59/59 | 31/32 | 96.9% |
| `lambda_handler.py` | 99/103 | 42/44 | 95.5% |
| `gemini_client.py` | 90/92 | 31/32 | 96.9% |
| `openai_client.py` | 68/71 | 19/22 | 86.4% |
| `smoke_gemini.py` | 99/108 | 29/36 | 80.6% |
| `scripts/build_lambda_zip.py` | 20/31 | 3/4 | 75.0% |
| `gemini_rest.py` | 81/97 | 12/20 | 60.0% |
| `prompt_text.py` | 49/70 | 22/38 | 57.9% |
| `sqs_worker.py` | 26/40 | 4/10 | 40.0% |
| `ai_errors.py`, `ai_prompt.py`, `catalogue.py`, `read_example.py` | đủ | đủ | 100.0% |

Trước M4.2: `intent_policy.py` 59/62 (95.2%), `parse_intent.py` 51/54 (94.4%). M4.2 thêm `test_white_box_branches.py` (3 nhánh) và bỏ một kiểm tra thừa trong `_has_several_sizes` (nơi gọi đã kiểm `known_sizes`).

Nhánh còn thiếu trong 2 module đích, không thể phủ trong cùng process:
- `parse_intent.py:30-31` (`except ImportError` khi thiếu `catalogue.py`): chỉ xảy ra trong Lambda ZIP. Đã chạy thật trong subprocess của `test_lambda_package.py`, nhưng coverage không đo subprocess.
- `parse_intent.py:106` (`confidence != "low"` sau khi đã loại `high`): `_regex_parse` chỉ trả `has_intent=True` với `high` hoặc `low`, nên nhánh này là code phòng thủ không tới được.
- `parse_intent.py:382->384` (`raw_size` không có trong `size_map`): pattern dựng từ chính `known_sizes` và so khớp không phân biệt hoa thường, nên chuỗi khớp viết hoa luôn có trong `size_map`.

Các module ngoài đích có số thấp (`sqs_worker.py`, `prompt_text.py`, `gemini_rest.py`): ghi nhận, chưa thuộc phạm vi M4.2.

### F. Mutation testing (M4.3, đo lại ở M5 — D-20)
Công cụ: `mutmut` 3.10.0 (`requirements-dev.txt`), đích `parse_intent.py`, `intent_policy.py`. Chạy ngày 2026-12-16 → 17, trên Windows (`process_isolation=spawn`), trong bản sao repo ở thư mục tạm, không chạy trong repo (mutmut tạo `mutants/` ở thư mục chạy).

Cách chạy lại: một lệnh, từ thư mục gốc Git (cần `pip install -r services/ai-worker/requirements-dev.txt`):

```sh
python -X utf8 services/ai-worker/scripts/run_mutation.py              # HEAD; --rev <commit>, --keep giữ bản sao tạm
```

Script `scripts/run_mutation.py` làm 5 bước dưới đây trên code đã commit (`--rev`, mặc định `HEAD`; thay đổi chưa commit không được tính), xoá thư mục tạm khi xong (trừ khi `--keep`) và in số liệu thô của cả hai lượt, hai điểm, danh sách mutant không bị giết. Sửa danh sách file test ở bước 2 thì sửa hằng `TEST_FILES` trong script. Chạy khi máy rảnh: lượt chính khoảng 50 phút.

1. `git archive <rev> services/ai-worker contracts`, giải nén ra thư mục tạm; chép `contracts/` thành `services/contracts/` và `services/ai-worker/` thành `services/services/ai-worker/`. Test đọc file qua `Path(__file__).parents[3]`, mà trong `mutants/tests/` mốc này lệch một cấp.
2. Chỉ giữ trong `tests/` 20 file test liên quan tới 2 module đích: `test_accent_free`, `test_ai_first`, `test_boundaries`, `test_catalog`, `test_decision_table`, `test_equivalence_classes`, `test_intent_decision`, `test_parse_intent`, `test_product_code_rule`, `test_product_identifiers`, `test_quantity_validation`, `test_regex_confidence`, `test_variant_choice`, `test_white_box_branches`, `test_process_comment`, `test_ai_unavailable`, `test_ai_evidence`, `test_variant_identifiers`, `test_processing_integration`, `test_log_privacy`; từ **cấu hình đo v2** (M7.0) thêm `test_ai_provider` (21 file), vì đây là test duy nhất chạy trong process nhánh D-19 của `_try_openai` (9 mutant). Lý do bỏ các file khác: lượt chạy đầu của mutmut dùng cả thư mục `tests/`, mà các test tài liệu cần `docs/`, không có trong `mutants/`.
3. `setup.cfg` của bản sao: `[mutmut]` `source_paths` là 2 module đích; `also_copy` gồm các module `.py` còn lại và `examples`; `tests_dir=tests/`; `process_isolation=spawn`; `pytest_add_cli_args` gồm `-p no:cacheprovider` và `--basetemp=<tmp>`.
4. `mutmut run --max-children 4`, rồi `mutmut results --all true`. Phải gọi lệnh `mutmut`: `python -m mutmut` hỏng khi dùng spawn.
5. (D-20) Chạy lại riêng mutant timeout: thêm `timeout_multiplier=60`, `timeout_constant=10` vào `setup.cfg` rồi `mutmut run --max-children 1`. mutmut 3.10 thấy cấu hình timeout đổi thì chỉ xoá kết quả timeout (`_apply_config_change_invalidation`), nên chỉ những mutant đó chạy lại, từng cái một. `--no-recheck` để bỏ bước này.

Hai điểm (từ M5, D-20):
- **Điểm thường:** công thức mặc định của mutmut, tính trên lượt chính: (bị giết + timeout) / (tổng − skipped). Phụ thuộc độ bận của máy, vì timeout đo bằng thời gian.
- **Điểm chặt:** bị giết / tổng sau bước 5; timeout vẫn chưa xác minh được tính là SỐNG.

| Lượt | Commit | Tổng | Bị giết | Timeout | Còn sống | Điểm thường | Điểm chặt |
|---|---|---|---|---|---|---|---|
| Ban đầu (trước M4.3), **chưa kiểm chứng** | trước `ab390ae` | 923 | 767 | 84 | 72 | 92.2% | — |
| Sau test M4.3, **không tái lập được (D-20)** | `ab390ae` | 923 | 812 | 84 | 27 | 97.1% | — |
| Đo lại M5, lượt chính | `5bb6777` | 923 | 812 | 14 | 97 | 89.5% | — |
| Đo lại M5, sau chạy lại 14 timeout | `5bb6777` | 923 | 815 | 0 | 108 | — | **88.3%** |
| Thêm một lượt chính (máy bận hơn) | `5bb6777` | 923 | 812 | 22 | 89 | 90.4% | — |
| M5, lượt chính (thay bởi dòng M7.0) | `efb5b24` | 938 | 854 | 17 | 67 | **92.9%** | — |
| M5, sau chạy lại 17 timeout (thay bởi dòng M7.0) | `efb5b24` | 938 | 855 | 0 | 83 | — | 91.2% |
| **M7.0, cấu hình đo v2, lượt chính — SỐ CHÍNH THỨC** | `d6c8163` | 764 | 717 | 2 | 45 | **94.1%** | — |
| **M7.0, cấu hình đo v2, sau chạy lại 2 timeout — SỐ CHÍNH THỨC** | `d6c8163` | 764 | 717 | 0 | 47 | — | **93.8%** |
| Tái lập M7.0, lượt chính (PR #102, 2026-12-19) | `d6c8163` | 764 | 717 | 9 | 38 | 95.0% | — |
| Tái lập M7.0, sau chạy lại 9 timeout | `d6c8163` | 764 | 717 | 0 | 47 | — | **93.8%** |

**Vì sao thay 97.1% (D-20, 2026-12-17).** Lượt M4.3 chạy song song với việc khác trên cùng máy. mutmut tính giới hạn thời gian từ thời gian chạy test đo được, nên khi máy bận, mutant không bị giết vẫn chạy quá giới hạn và bị ghi là timeout, rồi được cộng vào điểm như "đã phát hiện". Bằng chứng: trên cùng commit, số bị giết đúng bằng 812 ở mọi lượt, còn timeout + sống luôn là 111 (84 + 27 = 14 + 97 = 22 + 89); chạy lại 14 timeout từng cái với giới hạn dài hơn thì 3 bị giết, 11 sống. 27 mutant sống ghi ở M4.3 đều có trong 108 mutant sống của lượt đo lại; 81 mutant còn lại trước đó nằm trong nhóm "timeout". Hai dòng đầu giữ làm lịch sử, không dùng làm số báo cáo. Dòng "ban đầu" chưa đo lại vì commit trước test M4.3 không còn là mốc cần báo cáo.

45 mutant sống bị giết bằng `test_white_box_branches.py`:
- `_has_several_sizes`:
  - `previous_end` khởi tạo sai làm crash khi gặp chữ "m" đứng một mình.
  - Size chữ thường 2 ký tự không có nhãn.
  - Nhãn `SIZE` viết hoa.
- `guard_comment`:
  - Một reason đã có bị ghi đè thành `ambiguous_color`.
  - Nhiều size chỉ kèm "cho".
  - Trường `confidence`/`source` trong kết quả guard.
- `parse_intent`:
  - `ai_provider` mặc định trả `gemini`.
  - `_try_ai` chuyển đúng `content` và `catalogue` cho từng provider.
  - AI trả `quantity` 0.
  - `source`/`raw` của kết quả "không có ý định mua".

27 mutant còn sống, đều tương đương hoặc không đổi hành vi (9 + 3 + 10 + 5 = 27; bản trước ghi nhóm log là 13 trong khi chỉ liệt kê 9 mutant, tổng thành 31; kiểm lại bằng `mutmut show` trên `d6c8163` ở PR #102: nhóm log đúng 9, ba nhóm còn lại đúng như ghi):
- **Chỉ đổi nội dung log (9):** `parse_purchase_intent` 45–48 và 67–71 (`logger.info`/`logger.warning`). Log chỉ cần không chứa comment, và điều đó đã được `test_log_privacy.py` kiểm.
- **Nhánh chết (3):** `parse_purchase_intent` 34, 35, 42 (`confidence == "high"` đổi chuỗi; `apply_decision(None)` ở dòng 106). `_regex_parse` chỉ trả `high` hoặc `low`, nên khi lệch `high` vẫn rơi vào nhánh `!= "low"` và cho cùng kết quả; dòng 106 không bao giờ tới được (phụ lục E).
- **Thứ tự sort không ảnh hưởng (10):** `_extract_size` 4, 5, 7, 8, 9 và `_has_several_sizes` 6, 7, 9, 10, 11. Pattern có lookaround nguyên token (`(?<![\w-])…(?![\w-])`, `(?!\w)`), nên thứ tự các lựa chọn không đổi kết quả khớp.
- **Tương đương theo ngữ nghĩa (5):**
  - `_has_several_sizes` 41: `SIZE|SZ` khi đã bật `IGNORECASE`.
  - `_has_several_sizes` 49: `upper` đổi thành `lower` khi chỉ đếm số giá trị khác nhau.
  - `_regex_parse` 46: `.upper()` trước `find_colors`, mà hàm này đã casefold.
  - `_regex_parse` 34, 81: bỏ đối số `source="regex"`, trùng giá trị mặc định.

81 mutant sống ở `5bb6777` mà M4.3 ghi là timeout (đo lại M5, D-20), phân loại bằng `mutmut show`:
- **Kill bằng test (37), `test_white_box_branches.py` phần "M5 (D-20)":**
  - `_try_openai` 2–9, 11, 12, 16, 17 và `_try_gemini` 6–13, 16: chuyển đúng comment/danh mục cho client và gắn `source` (enum Commerce kiểm). Không test nào trong 20 file chạy `_try_*` với client giả; test provider (`test_ai_provider.py`) mock cả hàm `_try_*`.
  - `_ai_result` 16–25, 31, 32: màu/size AI đọc đúng phải còn sau bước đối chiếu, không thêm khoá lạ.
  - `_no_intent` 12–15: kết quả `no_purchase` giữ đủ khoá `color`/`size`.
- **Code không được gọi (29):** `intent_policy.apply_ai_decision` (28 mutant) và `parse_intent.ai_available` 14 chỉ có test gọi, code chạy thật không gọi. Không viết thêm test để ép điểm; đề xuất xoá hai hàm này ở một task riêng.
- **Chỉ tương đương trên Windows (3):** `ai_provider` 10, `ai_available` 8, 15 đổi tên biến môi trường sang chữ thường. `os.environ` trên Windows không phân biệt hoa thường nên đọc được cùng biến; trên Linux/Lambda, test hiện có (`test_try_ai_forwards_content_and_catalogue` với `OPENAI_API_KEY`) giết được.
- **Chỉ đổi log (8):** `_try_ai` 3–7 (`logger.info`); `AIRestFallbackError.__init__` 1, 2 và `_try_gemini` 27: `error_type` của lỗi này chỉ được dùng trong `logger.warning`, kết quả trả về luôn ghi `ai_unavailable`.
- **Tương đương theo ngữ nghĩa (4, chưa kể nhóm trên):** `_try_gemini` 3 (`is_client = None` thay `False`, cùng falsy); `_no_intent` 1, 2 (giá trị mặc định của `source`, cả hai nơi gọi đều truyền `source="regex"`); `_ground_ai_result` 15 (mã không phải chuỗi thành `"XXXX"`, không đúng ngữ pháp mã nên vẫn thành `None`).

Tổng: 37 + 29 + 3 + 8 + 4 = 81. `_try_openai` 12 và `_try_gemini` 16 (`raw` = `None`) bị giết ở mức hàm `_try_*`; trong cả pipeline chúng tương đương vì bước đối chiếu ghi đè `raw`.

Kiểm chứng ở `efb5b24` (code M5 + test mới; 938 mutant, thêm 15 do code D-17/D-19): cả 37 mutant nhắm tới đều bị giết; 83 = 108 − 37 + 12 mutant sống mới, mỗi mutant đã xem bằng `mutmut show`:
- **`_try_openai` 1–9 (code D-19):** đổi `error_type`/thông điệp của `AIParsingError("ai_configuration", …)` khi thiếu `openai_client`. Test bắt D-19 (`test_ai_provider.py::test_missing_openai_client_is_configuration_error`, `test_lambda_package.py::test_isolated_zip_with_openai_key_reports_configuration_error`) nằm ngoài 20 file ở bước 2, nên mutmut không chạy chúng. Vẫn tính là sống trong điểm chặt; đề xuất thêm `test_ai_provider` vào `TEST_FILES` ở lượt đo M7.
- **`_ground_ai_result` 48–50:** nhánh AI đọc số khác số trong comment. Sau D-17, `apply_decision` tự đặt `quantity = null` khi có `invalid_quantity`, nên phép gán ở nhánh này thừa: 48 (`""` thay `None`) tương đương; 49, 50 chỉ để lại một khoá lạ trong intent (Commerce `passthrough`, không đọc). Không viết test.
- Code D-17 trong `apply_decision`: không có mutant sống.

**Số chính thức cho báo cáo (M7.0, `d6c8163`, 2026-12-17):** điểm thường 94.1% (717 + 2 timeout / 764), điểm chặt 93.8% (717/764, 47 sống, 2 timeout chạy lại đều sống). Khác `efb5b24`:
- **Code chết đã xoá (D-21):** `apply_ai_decision`, `ai_available` không còn, tổng mutant giảm 938 → 764 (174 mutant của 2 hàm này, trong đó 31 sống: 28 + 3).
- **Cấu hình đo v2:** thêm `test_ai_provider` (21 file test) nên `_try_openai` 1, 3, 4, 5, 6 (đổi/thiếu `error_type` của D-19) bị giết.
- Đối chiếu: 83 − 28 − 3 − 5 = 47.

47 mutant sống ở `d6c8163`, đều đã phân loại ở trên: 27 của M4.3; `_try_ai` 3–7, `AIRestFallbackError` 1–2, `_try_gemini` 27 (log); `_try_gemini` 3, `_no_intent` 1–2, `_ground_ai_result` 15, 48–50 (tương đương); `ai_provider` 10 (chỉ trên Windows); `_try_openai` 2, 7, 8, 9: chỉ đổi thông điệp của lỗi D-19, thông điệp chỉ nằm trong trường `message` cho người đọc, Lambda không publish kết quả lỗi và không nhánh nào đọc trường này.

**Tái lập (PR #102, 2026-12-19).** `run_mutation.py --rev d6c8163`: điểm chặt giống hệt (717 bị giết, đúng 47 mutant sống như danh sách trên); lượt chính có 9 timeout thay vì 2 nên điểm thường thành 95.0%, cả 9 chạy lại đều sống. Điểm thường tiếp tục dao động theo tải máy (D-20); số báo cáo vẫn là dòng chính thức, điểm chặt là số tái lập được.

47 mutant sống ở `d6c8163` theo nhóm (mỗi mutant đã xem bằng `mutmut show`):

| Nhóm | Số | Mutant |
|---|---|---|
| Chỉ đổi log | 17 | `parse_purchase_intent` 45–48, 67–71; `_try_ai` 3–7; `AIRestFallbackError.__init__` 1, 2; `_try_gemini` 27 |
| Tương đương ngữ nghĩa | 10 | `_has_several_sizes` 41, 49; `_regex_parse` 34, 46, 81; `_try_gemini` 3; `_no_intent` 1, 2; `_ground_ai_result` 15, 48 |
| Thứ tự sort không ảnh hưởng | 10 | `_extract_size` 4, 5, 7, 8, 9; `_has_several_sizes` 6, 7, 9, 10, 11 |
| Chỉ đổi thông điệp lỗi D-19 | 4 | `_try_openai` 2, 7, 8, 9 |
| Nhánh chết | 3 | `parse_purchase_intent` 34, 35, 42 |
| Chỉ thêm khoá thừa Commerce không đọc | 2 | `_ground_ai_result` 49, 50 |
| Chỉ tương đương trên Windows | 1 | `ai_provider` 10 |
| **Tổng** | **47** | |

### G. Số liệu tổng hợp cho báo cáo (M7.1)
Đo ngày 2026-12-19 trên nhánh `feat/ai-worker-m7-report`. Code ai-worker không đổi kể từ `d6c8163` (từ đó chỉ sửa tài liệu và test tài liệu), nên số mutation chính thức đo trên `d6c8163` áp dụng cho code hiện tại. Mỗi số dưới đây có lệnh hoặc commit làm nguồn; `tests/test_test_plan_doc.py` kiểm tổng số test khớp phụ lục A và bảng lỗi khớp `DEFECTS.md`.

**G.1 Số test.** Lệnh `python -B -m pytest services/ai-worker/tests -q -p no:cacheprovider --basetemp=<tmp>` (từ Git root): **1162 test** thu thập (đo 2026-12-31: 1162 passed, chạy chia 4 phần, 0 skip, 0 xfail; 1152 test đo 2026-12-24 sau M13.2: chạy chia 3 phần, 0 skip, 0 xfail; đo lại 2026-12-20 sau M11.5: 1140 passed, 0 skip, 0 xfail, 0 failed, 111 s; sau M11.3: 1113 passed, 0 skip, 0 xfail, 0 failed, 105 s, Python 3.13.3; lượt M7.1 2026-12-19: 1108 passed, 79–87 s). Theo mức (phụ lục A): unit 927 (898 + 2 test `test_bench_offline.py` của M11.2 + 27 test nhánh lỗi `gemini_rest`/`sqs_worker` của M11.5), integration 188 (185 + 3 test `test_golden_files.py` của M11.3), package 12, doc 13 (doc 12 lúc đóng M7.1; PR #102 thêm test đếm REQ). Đầu dự án (M2.2, `9ed6c5b`): 832 test, 33 skip.

**G.2 Coverage.** Lệnh ở phụ lục E (`--cov=services/ai-worker --cov-branch`), chỉ tính code (bỏ `tests/`). `scripts/run_mutation.py` không có trong bảng vì không test nào import nó.

| Module | Lệnh | Nhánh | % nhánh |
|---|---|---|---|
| `intent_policy.py` | 83/83 | 46/46 | 100.0% |
| `parse_intent.py` | 159/162 | 52/54 | 96.3% |
| `catalog.py` | 57/57 | 14/14 | 100.0% |
| `catalogue.py` | 36/36 | 2/2 | 100.0% |
| `product_codes.py` | 42/42 | 14/14 | 100.0% |
| `quantity_parser.py` | 63/63 | 32/32 | 100.0% |
| `process_comment.py` | 59/59 | 31/32 | 96.9% |
| `lambda_handler.py` | 99/103 | 42/44 | 95.5% |
| `gemini_client.py` | 90/92 | 31/32 | 96.9% |
| `gemini_rest.py` | 95/97 | 20/20 | 100.0% |
| `sqs_worker.py` | 39/40 | 9/10 | 90.0% |
| `openai_client.py` | 68/71 | 19/22 | 86.4% |
| `scripts/bench_offline.py` | 56/57 | 10/12 | 83.3% |
| `scripts/generate_golden.py` | 44/45 | 9/10 | 90.0% |
| `smoke_gemini.py` | 99/108 | 29/36 | 80.6% |
| `scripts/build_lambda_zip.py` | 20/31 | 3/4 | 75.0% |
| `prompt_text.py` | 49/70 | 22/38 | 57.9% |
| `ai_errors.py`, `ai_prompt.py`, `read_example.py` | 51/51 | 2/2 | 100.0% |
| **Tổng code** | **1209/1267 (95.4%)** | **387/424 (91.3%)** | gộp lệnh + nhánh 94.4% |

Đo lại 2026-12-20 sau M11.5 (lượt W3 trong `docs/30-test-execution/2026-12-19-night-runs.md`). Số lúc đóng M7.1: lệnh 1082/1165 (92.9%), nhánh 355/402 (88.3%). Mẫu số tăng 102 lệnh / 22 nhánh vì có thêm `scripts/bench_offline.py` (M11.2) và `scripts/generate_golden.py` (M11.3); không loại file nào khỏi phép đo. M11.5 chỉ thêm test: `gemini_rest.py` 12/20 → 20/20 (bảng HTTP status → `error_type`, thân lỗi đọc không được, URLError không phải timeout, phản hồi thiếu `candidates`/`text`), `sqs_worker.py` 4/10 → 9/10 (kết quả `status=error`, cấu hình queue thiếu/trùng trong `main()`; nhánh còn lại là `if __name__ == "__main__"`).

So với phụ lục E (M4.2): `intent_policy.py` giảm 115 → 83 lệnh, 60 → 46 nhánh và `parse_intent.py` 160 → 162 lệnh do xoá code chết D-21 và sửa D-17/D-19; các module khác giữ nguyên số. Hai nhánh còn thiếu của `parse_intent.py` không thể phủ trong cùng process (phụ lục E). Module thấp nhất còn lại là `prompt_text.py` (các nhánh định dạng catalogue chỉ chạy khi gọi AI thật); `sqs_worker.py` vẫn còn lỗi mở D-09 (coverage cao không có nghĩa là hết lỗi).

**G.3 Mutation score.** Nguồn: phụ lục F, dòng "SỐ CHÍNH THỨC", commit `d6c8163`, `scripts/run_mutation.py` với cấu hình đo v2 (21 file test), đích `parse_intent.py` và `intent_policy.py`: 764 mutant, 717 bị giết, 47 sống. **Điểm thường 94.1%**, **điểm chặt 93.8%**. Cả 47 mutant sống đã được phân loại (chỉ đổi log, tương đương, nhánh chết, chỉ tương đương trên Windows); không còn mutant sống nào chưa phân tích. Số 97.1% của M4.3 không dùng (D-20).

**G.4 Lỗi theo mức độ.** Nguồn: `docs/40-defects/DEFECTS.md`, D-01 đến D-27. "Đã sửa" gồm D-08 (sửa ở PR #92, PR vẫn mở chưa merge); "Chuyển sang TD" là D-18, chuyển thành TD-19 (sửa `contracts/` cần chủ Commerce đồng ý).

| Mức độ | Tổng | Đã sửa | Mở | Chuyển sang TD |
|---|---|---|---|---|
| Cao | 11 | 10 | 1 | 0 |
| Trung bình | 7 | 7 | 0 | 0 |
| Thấp | 9 | 5 | 3 | 1 |

Tổng 27 lỗi: 22 đã sửa (D-22 và D-24 – Commerce log nội dung comment – sửa ở M11.7, 2026-12-20; D-25 – summary k6 chứa JWT local – sửa 2026-12-21: `handleSummary` bỏ `setup_data`, HEAD sạch, `check_no_jwt_in_results.mjs`), 4 mở (D-09, Thấp: `sqs_worker` log nhầm lỗi AI thành "Invalid comment event"; D-23, Thấp: test integration Commerce phụ thuộc trạng thái DB/tải máy, thêm 2026-12-20; D-26, Thấp: test UI Web `customer-livestream.spec.ts:647` fail cả 2 lượt ở CI `50644459573` do race giữa event và hydrate, thêm 2026-12-21; D-27, Cao: `config.ts` lùi về khoá ký JWT mặc định công khai khi thiếu `SECRET_KEY`, chặn chỉ chạy khi `NODE_ENV=production` (fail-open), thêm 2026-12-21, chưa sửa – cần chủ Commerce), 1 chuyển sang TD-19. Cách phát hiện các lỗi mức Cao: rà soát ZIP và review code (D-01, D-03, D-04), gỡ skip (D-10), đối chiếu seed Commerce (D-13), phân vùng tương đương (D-14), giá trị biên (D-16), contract test (D-17), đọc code Commerce (D-22), grep toàn bộ log khi sửa (D-24); lỗi Cao còn mở D-27 tìm bằng đọc code cấu hình khi xác nhận khoá ký cho D-25.

Nợ kỹ thuật phía Commerce: TD-18 đã sửa ở M11.7, TD-17 ở M11.8; TD-20 (reconciler tạo đơn từ comment thô) là lỗi đã biết, leader chốt 2026-12-20 **không sửa** trước hạn nộp (severity Cao, priority Thấp – đánh đổi Zero-Drop: thà tạo nhầm đơn còn hơn mất đơn), đưa vào Hướng mở rộng cùng M6 (`docs/40-defects/TECH_DEBT.md`).
