Đọc docs/90-project/PROGRESS.md và CLAUDE.md. Làm LIÊN TỤC các task chưa xong theo thứ tự, không hỏi lại, cho tới khi: hết mốc hiện tại, gặp ĐIỂM DỪNG CỨNG (aws, terraform, deploy, merge PR kích hoạt deploy, workflows, infra, migration, force push, secret), hoặc gặp quyết định nghiệp vụ chưa rõ.
Nhánh: khi bắt đầu một mốc mới, `git fetch origin` rồi tạo nhánh `feat/ai-worker-m<N>-<tên-ngắn>` từ `origin/dev` mới nhất. Nếu mốc đang làm dở thì tiếp tục trên nhánh đã có của mốc đó.
Với mỗi task: test trước → code → chạy toàn bộ pytest ai-worker → tự review diff → commit (Conventional Commits) → tick PROGRESS.md → ghi lỗi mới vào docs/40-defects/DEFECTS.md.
Không bao giờ báo test pass nếu chưa chạy. Chỉ push khi xong cả mốc: push nhánh của mốc rồi tạo PR vào `dev` bằng `gh pr create --base dev`. KHÔNG merge PR.
Cuối cùng báo cáo NGẮN: task đã xong (commit hash), số liệu test thật, lỗi mới, link PR (nếu có), lý do dừng, việc cần anh quyết định.
