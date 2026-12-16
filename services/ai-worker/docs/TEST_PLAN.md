# Kế hoạch kiểm thử AI Worker (IEEE 829 rút gọn)

Trạng thái: **đã hoàn thiện phần kế hoạch ở M2.1**. Các phụ lục được điền dần theo mốc trong [PROGRESS.md](PROGRESS.md).

## 1. Định danh
- Mã: TP-AIW-01. Phiên bản 0.2 (2026-12-16). Bản 0.1 (2026-12-12) chỉ có khung.
- Đối tượng: `services/ai-worker` (Python, không DB, không gọi Commerce trực tiếp trừ `catalogue.py`).
- Nhánh: kế hoạch áp dụng cho code trên `dev` từ PR #94 trở đi; mỗi mốc làm trên nhánh `feat/ai-worker-m<N>-*`.

## 2. Giới thiệu và tham chiếu
Mục tiêu: chứng minh AI Worker phân loại comment livestream đúng luật nghiệp vụ, không bao giờ tạo `purchase_candidate` khi thiếu bằng chứng hoặc khi AI không khả dụng, và gói Lambda chạy được không cần site-packages.

Tham chiếu:
- [ARCHITECTURE.md](ARCHITECTURE.md): thành phần, luồng xử lý, bảng `error_type` → hành vi, ADR.
- [DEFECTS.md](DEFECTS.md): sổ lỗi. [docs/TECH_DEBT.md](../../../docs/TECH_DEBT.md): nợ kỹ thuật (TD-12, TD-13, TD-14).
- Contract: `contracts/examples/comment-created.v1.json` (input), `contracts/examples/comment-analyzed.v1.json` (output liên quan).
- `CLAUDE.md` gốc, mục "AI Worker": luật nghiệp vụ dùng cho ma trận truy vết (M3.5).

## 3. Hạng mục được kiểm thử
| Module | Nội dung |
|---|---|
| `parse_intent.py` | regex, chọn provider, gọi AI, fallback, `_ground_ai_result` |
| `intent_policy.py` | `guard_comment`, `apply_decision`, `apply_ai_decision` |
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
| Hiệu năng | k6/Locust trên staging | M8 [cần duyệt] |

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

## 7. Tiêu chí tạm dừng / tiếp tục
- Tạm dừng khi: gặp quyết định nghiệp vụ chưa rõ (ví dụ một test skip mà hành vi mong muốn không suy ra được từ code, contract hay CLAUDE.md); gặp ĐIỂM DỪNG CỨNG (aws, terraform, deploy, workflows, infra, migration, force push, secret); CI đỏ vì lý do ngoài ai-worker.
- Tiếp tục khi leader trả lời và câu trả lời được ghi vào Nhật ký PROGRESS.md.

## 8. Sản phẩm bàn giao
- TEST_PLAN.md (tài liệu này) kèm phụ lục kiểm kê, phân loại skip, lớp tương đương, giá trị biên, bảng quyết định.
- [DEFECTS.md](DEFECTS.md), ma trận truy vết (M3.5), số liệu coverage/mutation (M4), tổng hợp số liệu (M7).

## 9. Nhiệm vụ kiểm thử
Danh sách task và tiêu chí xong nằm ở PROGRESS.md, mốc M2–M9. Thứ tự phụ thuộc: M2.3 (phân loại skip) → M3.1 (áp dụng) → M3.2–M3.5 → M4 → M5 → M7. M6, M8, M9 chỉ bắt đầu sau khi leader duyệt.

## 10. Môi trường
- Local: Python 3.11+ (CI dùng 3.13), `pip install -r services/ai-worker/requirements.txt`, chạy từ Git root: `python -B -m pytest services/ai-worker/tests -q --tb=short -p no:cacheprovider --basetemp=<thư mục mới ngoài repo>`.
- CI: job `ai-worker-test` trong `.github/workflows/ci.yml` (`pytest -v --tb=short`).
- Không cần mạng, AWS hay API key.

## 11. Trách nhiệm
- Người phát triển AI Worker: viết test, chạy pytest, ghi DEFECTS.md và PROGRESS.md, mở PR vào `dev`.
- Leader: duyệt PR, quyết định nghiệp vụ khi bị hỏi, duyệt các mốc có **[cần duyệt]**.

## 12. Lịch
Mỗi task ≤ 1 buổi; mỗi mốc một nhánh và một PR vào `dev`. Ngày thực tế ghi ở Nhật ký PROGRESS.md.

## 13. Rủi ro và giảm thiểu
| Rủi ro | Giảm thiểu |
|---|---|
| 33 test bị skip (TD-14) làm số liệu pass bị thổi phồng | Phân loại ở M2.3, áp dụng ở M3.1 |
| Rate limit chỉ trong một process (TD-12) | Đề xuất ở M9 [cần duyệt] |
| DLQ chưa xác minh (TD-13) | Đề xuất ở M9 [cần duyệt] |
| Test khớp code thay vì khớp môi trường thật (bài học D-05) | Mô phỏng đúng lỗi của môi trường (`ModuleNotFoundError`), test ZIP trong interpreter cô lập |

## 14. Phê duyệt
Kế hoạch có hiệu lực khi PR của mốc M2 được leader merge vào `dev`.

## Phụ lục

### A. Kiểm kê test theo file và mức (M2.2)
Số liệu 2026-12-16, nhánh `feat/ai-worker-m2-test-plan`, lệnh `python -B -m pytest services/ai-worker/tests --collect-only -q` → **832 tests collected**; lần chạy đầy đủ cùng ngày: 799 passed, 33 skipped. Cột "Thu thập" đếm cả từng tham số của `parametrize`.

Cách xếp mức:
- **unit**: một hoặc vài module, phụ thuộc ngoài (AI, HTTP, SQS, subprocess) bị mock.
- **integration**: chạy SDK thật qua transport HTTP trong bộ nhớ, hoặc CLI + processor thật, vẫn không có mạng.
- **package**: dựng Lambda ZIP và import trong interpreter cô lập.
- **doc**: chỉ đọc tài liệu và code để giữ tài liệu khớp code.

| File | Mức | Thu thập | Skip |
|---|---|---|---|
| `test_accent_free.py` | unit | 24 | 1 |
| `test_ai_evidence.py` | unit | 53 | 0 |
| `test_ai_first.py` | unit | 23 | 10 |
| `test_ai_provider.py` | unit | 7 | 0 |
| `test_ai_unavailable.py` | unit | 10 | 0 |
| `test_architecture_doc.py` | doc | 6 | 0 |
| `test_catalog.py` | unit | 12 | 0 |
| `test_gemini_budget.py` | integration | 29 | 1 |
| `test_gemini_client.py` | unit | 25 | 0 |
| `test_gemini_rest.py` | unit | 9 | 0 |
| `test_gemini_retry_config.py` | integration | 19 | 0 |
| `test_gemini_smoke.py` | unit | 27 | 0 |
| `test_intent_decision.py` | unit | 58 | 0 |
| `test_lambda_handler.py` | unit | 74 | 0 |
| `test_lambda_package.py` | package | 8 | 0 |
| `test_local_cli.py` | integration | 45 | 0 |
| `test_openai_client.py` | unit | 13 | 0 |
| `test_parse_intent.py` | unit | 71 | 0 |
| `test_process_comment.py` | unit | 50 | 0 |
| `test_processing_integration.py` | integration | 49 | 6 |
| `test_product_identifiers.py` | unit | 78 | 14 |
| `test_prompt_text.py` | unit | 2 | 0 |
| `test_quantity_validation.py` | unit | 78 | 0 |
| `test_regex_confidence.py` | unit | 5 | 1 |
| `test_sqs_worker.py` | unit | 3 | 0 |
| `test_test_plan_doc.py` | doc | 2 | 0 |
| `test_variant_identifiers.py` | unit | 52 | 0 |

Tổng theo mức:

| Mức | Thu thập | Skip |
|---|---|---|
| unit | 674 | 26 |
| integration | 142 | 7 |
| package | 8 | 0 |
| doc | 8 | 0 |
| **Tổng** | **832** | **33** |

`tests/test_test_plan_doc.py` kiểm bảng trên liệt kê đúng mọi file `tests/test_*.py`; số đếm từng file phải cập nhật tay khi thêm test.

### B. Phân loại test skip (M2.3)
Điền ở M2.3.

### C. Lớp tương đương, giá trị biên, bảng quyết định (M3.2–M3.4)
Điền ở M3.
