# Nhật ký chạy đêm 2026-12-19 → 2026-12-20

Chạy tự động, không có người duyệt. Nhánh `chore/ai-worker-report-outline`. Quy tắc: không AWS, không deploy, không merge; mỗi mốc test xanh mới commit; kẹt > 30 phút thì ghi lại và chuyển mốc.
Quyết định ghi theo dạng: **Quyết định** – lý do (phương án an toàn hơn).

## Mốc 0 – Chuẩn hoá docs/ (bắt đầu 23:04)
- **Đặt cấu trúc ở `docs/` gốc, không ở `services/ai-worker/docs/`** – TECH_DEBT.md (40-defects) vốn ở `docs/` gốc; gom một chỗ để báo cáo trỏ được mọi artefact.
- **Không di chuyển tài liệu Commerce/Web** (`ERD/`, `design/`, `detailed_use_case/`, audit, setup) – không phải artefact kiểm thử, do người khác viết, `CLAUDE.md` gốc trỏ tới `docs/design/`. Phương án an toàn: ít tham chiếu hỏng nhất.
- **Không tách ADR ra file riêng, RTM vẫn ở TEST_PLAN phụ lục D** – test tài liệu (`test_architecture_doc.py`, `test_test_plan_doc.py`) đọc các mục này; tách ra phải sửa test lẫn nội dung, rủi ro không cần thiết.
- **Làm trên nhánh hiện tại, không tạo nhánh mới theo `/next`** – yêu cầu đêm nay ghi rõ nhánh `chore/ai-worker-report-outline`, ưu tiên hơn quy ước trong `/next`.
- **Số ca test M11.1: 80** – PROGRESS ghi 80–120, yêu cầu đêm nay ghi 40–80; 80 thoả cả hai.
- Kết quả: 10 file `git mv`, 0 link hỏng mới (10 link hỏng có từ trước, thuộc docs Commerce), pytest ai-worker 1108 passed (197 s).
