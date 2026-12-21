# Việc chỉ em làm được (cập nhật 2026-12-21)

Hạn: đóng băng code tối 22/12, nộp 24/12. Thứ tự = ưu tiên. Phút là ước lượng.

| # | Việc | Ở đâu | Phút |
|---|---|---|---|
| 1 | Điền **phân công thành viên** (bảng 3 thành viên × 4 cột) | `docs/50-reports/KIEM_THU.md` mục 1.4, `HOC_VAN_DAP.md` Q1.6 | 15 |
| 2 | Upload `submission/test-cases.xlsx` lên **Google Sheets**, chia sẻ quyền xem, dán link | KIEM_THU đầu mục 2 và 2.4; `submission/README.md`; `HOC_VAN_DAP.md` Q2.2 | 10 |
| 3 | Điền **trang bìa PROJECT1**: họ tên, MSSV, lớp, GVHD, nhóm, ngày nộp/bảo vệ; lý do gốc chọn Lambda (ch.2.1); "Điều học được" (ch.7) | `docs/50-reports/PROJECT1.md` (tìm `[EM ĐIỀN]`) | 15 |
| 4 | Duyệt **các đoạn `[CẦN EM DUYỆT]`** (vai leader, quyết định, bài học) – sửa cho đúng trải nghiệm thật, rồi xoá nhãn | `PROJECT1.md` ch.2, 6, 7, 8, 9, 10; `submission/README.md` | 40 |
| 5 | **D-25 – xác nhận khoá ký**: kiểm khoá ký JWT local (`SECRET_KEY` của `commerce_perf_db`) **không** dùng chung với staging hay môi trường nào khác. Đúng thì xoá 5 nhãn `[EM XÁC NHẬN]`; nếu dùng chung thì **xoay khoá** ở môi trường đó và sửa câu. Đã chốt: không viết lại lịch sử, 2 token đã hết hạn (2026-12-21 00:37) | `DEFECTS.md` D-25, `KIEM_THU.md` 5.4 + 6.2, `PROJECT1.md` ch.7, `HOC_VAN_DAP.md` Q6.4 | 10 |
| 6 | **D-26 (mới)**: báo chủ Web là test `apps/web/tests/customer-livestream.spec.ts:647` **FAIL** cả 2 lượt ở CI run `50644459573` và đỏ lượt đầu ở 5/7 run của PR #103 (race: phát event ngay sau `page.goto`, trước khi listener gắn). Quyết định: nhờ sửa test trước khi đóng băng 22/12, hay nộp với tiêu chí ra "Web chưa đạt ổn định" như báo cáo đang ghi | `DEFECTS.md` D-26, `KIEM_THU.md` 2.3, 5.1, 6.1 | 15 |
| 7 | Dựng lại PDF **sau khi** làm xong 1–6: `node scripts/testdocs/build_submission.mjs` (công cụ ở `%TEMP%/pdfkit`; nếu Temp bị dọn thì cài lại theo `submission/README.md`), xem lại 2 PDF, commit. Lưu ý: `submission/*.pdf` hiện **cũ hơn** KIEM_THU/PROJECT1 (đã sửa 2026-12-21: D-26, TC-080, D-25, CI mới nhất) | `submission/` | 15 |
| 8 | **Review PR #103** (draft, vào `dev`) – đặc biệt thay đổi nghiệp vụ ở `4db5de7`/`2ebc2a9` (self-heal chỉ cho `uncertain_intent`/`missing_action_keyword`; 4 test đổi kỳ vọng) – rồi tự quyết merge. CI mới nhất: run `50649876980` (`34cabae`) 6/6 job xanh, Playwright có 1 flaky (chính D-26); sẽ có run mới cho các commit 2026-12-21 | GitHub PR #103 | 30 |
| 9 | Nộp bài lên hệ thống của môn (PDF + link repo + Excel/Sheets + kịch bản test) | LMS | 10 |
| 10 | (Tuỳ chọn) Dọn: DB local `commerce_night_test_db`, `commerce_perf_db`, `commerce_e2e_db`; `C:/tmp_night/` (có trace chứa token – trace và JSON lượt E4 là bằng chứng gốc, chỉ xoá khi không cần nữa); `%TEMP%/pdfkit`, `%TEMP%/subbuild` | máy local | 10 |
| 11 | (Tuỳ chọn) Ôn vấn đáp theo `docs/50-reports/HOC_VAN_DAP.md` (51 câu; Q5.6 và Q6.4 vừa đổi nội dung) | – | 90 |

Tổng việc bắt buộc (1–9): ~160 phút.

Ghi chú không cần em làm nhưng nên biết:
- Workbook TC-080 ghi "1/1 lượt pass" (chỉ lượt E4, file JSON gốc ở `C:/tmp_night`, không trong repo). Báo cáo đã sửa cho khớp: 3 lượt liên tiếp E1–E3 dẫn bằng log `docs/30-test-execution/e2e/run1..3.txt`, không gán cho workbook.
- Sheet TestPlan của workbook có thêm dòng "CI Web (ngoài 80 ca)" ghi D-26; 80 ca không đổi trạng thái.
- `.claude/settings.local.json` đang untracked, không commit.
