# Việc chỉ em làm được (sau đêm 2026-12-20)

Hạn: đóng băng code tối 22/12, nộp 24/12. Thứ tự = ưu tiên. Phút là ước lượng.

| # | Việc | Ở đâu | Phút |
|---|---|---|---|
| 1 | Điền **phân công thành viên** (bảng 3 thành viên × 4 cột) | `docs/50-reports/KIEM_THU.md` mục 1.4, `HOC_VAN_DAP.md` Q1.6 | 15 |
| 2 | Upload `submission/test-cases.xlsx` lên **Google Sheets**, chia sẻ quyền xem, dán link | KIEM_THU đầu mục 2 và 2.4; `submission/README.md`; `HOC_VAN_DAP.md` Q2.2 | 10 |
| 3 | Điền **trang bìa PROJECT1**: họ tên, MSSV, lớp, GVHD, nhóm, ngày nộp/bảo vệ; lý do gốc chọn Lambda (ch.2.1); "Điều học được" (ch.7) | `docs/50-reports/PROJECT1.md` (tìm `[EM ĐIỀN]`) | 15 |
| 4 | Duyệt **12 đoạn `[CẦN EM DUYỆT]`** (vai leader, quyết định, bài học) – sửa cho đúng trải nghiệm thật, rồi xoá nhãn | `PROJECT1.md` ch.2, 6, 7, 8, 9, 10 | 40 |
| 5 | Dựng lại PDF sau khi điền: `node scripts/testdocs/build_submission.mjs` (công cụ ở `%TEMP%/pdfkit`; nếu Temp bị dọn thì cài lại theo `submission/README.md`), xem lại 2 PDF, commit | `submission/` | 15 |
| 6 | **Review PR #103** (draft, vào `dev`) – đặc biệt thay đổi nghiệp vụ ở `4db5de7`/`2ebc2a9` (self-heal chỉ cho `uncertain_intent`/`missing_action_keyword`; 4 test đổi kỳ vọng) – rồi tự quyết merge | GitHub PR #103 | 30 |
| 7 | **D-25 (repo public)**: JWT local vẫn còn trong lịch sử commit `526499b` (hết hạn 2026-12-21 00:37). Quyết định có viết lại lịch sử (force push) hay chấp nhận; xác nhận khoá ký JWT của `commerce_perf_db` **không** dùng chung ở môi trường nào khác – nếu có thì xoay khoá | Git / cấu hình JWT local | 10 |
| 8 | Nộp bài lên hệ thống của môn (PDF + link repo + Excel/Sheets + kịch bản test) | LMS | 10 |
| 9 | (Tuỳ chọn) Báo chủ Web về test flaky `apps/web/tests/customer-livestream.spec.ts:647` (fail cả 2 lượt ở run 50644459573) | nhóm Web | 5 |
| 10 | (Tuỳ chọn) Dọn: DB local `commerce_night_test_db`, `commerce_perf_db`, `commerce_e2e_db`; `C:/tmp_night/` (có trace chứa token); `%TEMP%/pdfkit`, `%TEMP%/subbuild` | máy local | 10 |
| 11 | (Tuỳ chọn) Ôn vấn đáp theo `docs/50-reports/HOC_VAN_DAP.md` (51 câu) | – | 90 |

Tổng việc bắt buộc (1–8): ~145 phút.

Ghi chú không cần em làm nhưng nên biết:
- Workbook TC-080 ghi "1/1 lượt pass" (lượt E4); báo cáo nói 3 lượt liên tiếp (E1–E3). Không sửa được workbook vì script sinh cần file kết quả gốc; chú thích đã nằm trong KIEM_THU.
- `CLAUDE.md` gốc ghi `services/realtime` chỉ có `.gitkeep` – thực tế đã có code và 7 file test (ngoài phạm vi báo cáo).
- `.claude/settings.local.json` đang untracked, không commit.
