# Việc chỉ em làm được (cập nhật 2026-12-21, sau tag `kiem-thu-nop-v1`)

Hạn: đóng băng code tối 22/12, nộp 24/12. Thứ tự = ưu tiên.

| # | Việc | Ở đâu | Phút |
|---|---|---|---|
| 1 | Điền **họ tên, MSSV, phần phụ trách, tỷ lệ đóng góp** của 3 thành viên; **lớp, GVHD, tên nhóm** (lần trước dữ kiện gửi vẫn là mẫu `<...>` nên chưa điền được) | `KIEM_THU.md` bìa + mục 1.4; `HOC_VAN_DAP.md` Q1.6; `submission/README.md` dòng đầu | 15 |
| 2 | Upload `submission/test-cases.xlsx` lên **Google Sheets**, chia sẻ quyền xem, dán link | `KIEM_THU.md` đầu mục 2 và 2.4; `submission/README.md`; `HOC_VAN_DAP.md` Q2.2 | 10 |
| 3 | Sau 1–2: `node scripts/testdocs/build_submission.mjs`, commit, push, chờ CI xanh, tạo tag **`kiem-thu-nop-v2`** trên commit đó (tag v1 không dời được vì cấm force push) và sửa link tag trong `submission/README.md` | `submission/` | 15 |
| 4 | **D-27** (Cao, mở): báo chủ Commerce – khoá ký mặc định công khai khi thiếu `SECRET_KEY`; đề xuất fail-closed ở `DEFECTS.md` D-27. Quyết định sửa trước 22/12 hay để Hướng mở rộng | `DEFECTS.md` D-27 | 10 |
| 5 | **D-26**: báo chủ Web test `customer-livestream.spec.ts:647` (vẫn flaky ở CI `50831303086`); quyết định nhờ sửa trước 22/12 hay giữ "Web chưa đạt ổn định" | `DEFECTS.md` D-26 | 10 |
| 6 | (Tuỳ chọn) Kiểm drift khoá ký staging trên AWS (SSM `SECRET_KEY` đúng là bản Terraform tạo) – báo cáo đang ghi "chưa kiểm drift" | AWS console | 10 |
| 7 | **Review PR #103** (vào `dev`) rồi tự quyết merge | GitHub PR #103 | 30 |
| 8 | Nộp lên hệ thống của môn: `KIEM_THU.pdf` + link repo/tag + Sheets/Excel + `KICH_BAN_TEST.md` | LMS | 10 |
| 9 | (Project 1, ngoài môn Kiểm thử) trang bìa `PROJECT1.md` và các đoạn `[CẦN EM DUYỆT]` | `PROJECT1.md` | 50 |
| 10 | (Tuỳ chọn) Dọn DB local `commerce_night_test_db`, `commerce_perf_db`, `commerce_e2e_db`; `C:/tmp_night/`; `%TEMP%/pdfkit`, `%TEMP%/subbuild`; TD-21 (quyền đọc bucket Terraform state) | máy local / hạ tầng | 15 |
| 11 | (Tuỳ chọn) Ôn vấn đáp `HOC_VAN_DAP.md` – mới: Q6.8 (D-27), phụ lục N (JWT, fail-open, timing attack, retry che race, xoay khoá) | – | 90 |
