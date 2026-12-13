# Sổ lỗi AI Worker

Mức độ: **Cao** (sai nghiệp vụ / không chạy được trên môi trường thật), **Trung bình** (sai hành vi có giới hạn), **Thấp** (chất lượng code/tài liệu).
Lỗi M0 điền từ git log nhánh `feat/ai-worker-gemini-urllib` (2026-12-11).

| ID | Mô tả | Mức độ | Phát hiện bằng cách nào | Nguyên nhân gốc | Vì sao test cũ không bắt được | Test bắt lỗi | Trạng thái |
|---|---|---|---|---|---|---|---|
| D-01 | Trên Lambda, AI không chạy được: `gemini_client` cần SDK `google-genai` không có trong ZIP | Cao | Rà soát nội dung ZIP so với import thật | Client AI phụ thuộc thư viện ngoài, trong khi ZIP chỉ đóng source trong `MODULES` | Test chạy trong venv local có đủ thư viện; chưa có test import ZIP cô lập với AI bật | `test_lambda_package.py::test_isolated_zip_with_ai_enabled_routes_to_gemini_rest` | Đã sửa (`73ab382`) |
| D-02 | Prompt và comment chứa chuỗi `\uXXXX` thay vì tiếng Việt thật, khó đọc và dễ sai khi sửa prompt | Thấp | Review code | Text được sinh/dán ở dạng escape | Không có test kiểm tra dạng chữ của prompt | `test_prompt_text.py::test_system_prompt_has_real_vietnamese`, `::test_system_prompt_has_no_unicode_escapes` | Đã sửa (`cf7a17e`) |
| D-03 | Cache kết quả trong `gemini_rest` có thể trả kết quả của phiên live này cho phiên khác (khác danh mục sản phẩm) | Cao | Review code | Cache được thiết kế theo `(session_id, content)` nhưng caller không truyền `session_id` xuống | Test cũ (`test_cache_hit_avoids_second_network_call`) chỉ kiểm tra cache có hit, không kiểm tra hai phiên khác nhau | `test_gemini_rest.py::test_two_sessions_same_comment_do_not_share_result` | Đã sửa (`941c89f`, bỏ cache) |
| D-04 | Khi AI lỗi tạm thời, fallback regex vẫn có thể trả `purchase_candidate` dù regex đã không chắc chắn | Cao | Review code theo business rule "AI không tự cho phép tạo đơn" | Fallback gọi thẳng `apply_decision(regex_result)` mà không hạ mức | Không có test cho nhánh `AIRestFallbackError` với kết quả regex là purchase | `test_ai_unavailable.py::test_fallback_error_is_never_purchase_candidate`, `::test_helper_downgrades_purchase_candidate` | Đã sửa (`5d73e77`) |
| D-05 | `_try_gemini` bắt cả `AssertionError` khi import `gemini_client`, che lỗi thật | Trung bình | Review code khi sửa D-04 | Code được viết để vượt qua cơ chế chặn import trong test (chặn bằng `AssertionError`) thay vì mô phỏng đúng Lambda (`ModuleNotFoundError`) | Test harness ném `AssertionError` nên code "cho qua" được; test khớp với code chứ không khớp môi trường thật | `test_lambda_package.py` (harness mô phỏng `ModuleNotFoundError` cho `gemini_client`) | Đã sửa (`5d73e77`) |
| D-06 | `test_ai_first.py` import `httpx` không dùng (còn sót sau khi chuyển sang urllib) | Thấp | Lint / review | Đổi transport HTTP nhưng chưa dọn test | Import thừa không làm test fail | (lint) | Đã sửa (`64391ab`) |

## Lỗi mới
Thêm dòng D-07 trở đi khi phát hiện. Lỗi trùng với nợ kỹ thuật thì ghi mã TD tương ứng trong cột "Nguyên nhân gốc".
