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
