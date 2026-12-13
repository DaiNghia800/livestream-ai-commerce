Đọc services/ai-worker/docs/PROGRESS.md và CLAUDE.md. Làm LIÊN TỤC các task chưa xong theo thứ tự, không hỏi lại, cho tới khi: hết mốc hiện tại, gặp ĐIỂM DỪNG CỨNG (aws, terraform, deploy, merge PR kích hoạt deploy, workflows, infra, migration, force push, secret), hoặc gặp quyết định nghiệp vụ chưa rõ.
Với mỗi task: test trước → code → chạy toàn bộ pytest ai-worker → tự review diff → commit (Conventional Commits) → tick PROGRESS.md → ghi lỗi mới vào DEFECTS.md.
Không bao giờ báo test pass nếu chưa chạy. Không push.
Cuối cùng báo cáo NGẮN: task đã xong (commit hash), số liệu test thật, lỗi mới, lý do dừng, việc cần anh quyết định.
