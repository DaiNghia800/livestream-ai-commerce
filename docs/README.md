# Tài liệu dự án

Tài liệu kiểm thử được xếp theo artefact của IEEE 829 / ISO/IEC/IEEE 29119-3. Số đầu thư mục là thứ tự đọc: tổng quan → kế hoạch → thiết kế → thực thi → lỗi → báo cáo. Sắp lại ngày 2026-12-19 (Mốc 0, xem [90-project/NIGHT_LOG.md](90-project/NIGHT_LOG.md)); chỉ di chuyển tài liệu, không di chuyển code.

| Thư mục | Artefact (29119-3) | Nội dung |
|---|---|---|
| [00-overview/](00-overview/) | Bối cảnh, kiến trúc | [ARCHITECTURE.md](00-overview/ARCHITECTURE.md) (AI Worker: thành phần, luồng, ADR-01..04), [adr/](00-overview/adr/) |
| [10-test-plan/](10-test-plan/) | Test Plan, RTM | [TEST_PLAN.md](10-test-plan/TEST_PLAN.md) (14 mục IEEE 829 rút gọn + phụ lục A–G; RTM ở phụ lục D) |
| [20-test-design/](20-test-design/) | Test Design / Test Case Specification | `test-cases.xlsx` (Test Case, RTM, Test Plan), `cfg/` (CFG + V(G)) |
| [30-test-execution/](30-test-execution/) | Test Log, Test Result | kết quả chạy thật: pytest, coverage, vitest, k6, E2E |
| [40-defects/](40-defects/) | Incident Report | [DEFECTS.md](40-defects/DEFECTS.md) (D-01..), [TECH_DEBT.md](40-defects/TECH_DEBT.md) (TD-01..) |
| [50-reports/](50-reports/) | Test Completion Report | [KIEM_THU.md](50-reports/KIEM_THU.md), [PROJECT1.md](50-reports/PROJECT1.md), [RUBRIC_GAP.md](50-reports/RUBRIC_GAP.md), [HOC_VAN_DAP.md](50-reports/HOC_VAN_DAP.md) |
| [90-project/](90-project/) | Quản lý dự án | [PROGRESS.md](90-project/PROGRESS.md), [NIGHT_LOG.md](90-project/NIGHT_LOG.md) |

## Đường dẫn cũ → mới

| Đường dẫn cũ | Đường dẫn mới |
|---|---|
| `services/ai-worker/docs/ARCHITECTURE.md` | `docs/00-overview/ARCHITECTURE.md` |
| `docs/ai-worker-intent-decisions.md` | `docs/00-overview/adr/ai-worker-intent-decisions.md` |
| `services/ai-worker/docs/TEST_PLAN.md` | `docs/10-test-plan/TEST_PLAN.md` |
| `services/ai-worker/docs/DEFECTS.md` | `docs/40-defects/DEFECTS.md` |
| `docs/TECH_DEBT.md` | `docs/40-defects/TECH_DEBT.md` |
| `services/ai-worker/docs/report/KIEM_THU.md` | `docs/50-reports/KIEM_THU.md` |
| `services/ai-worker/docs/report/PROJECT1.md` | `docs/50-reports/PROJECT1.md` |
| `services/ai-worker/docs/report/RUBRIC_GAP.md` | `docs/50-reports/RUBRIC_GAP.md` |
| `docs/ai-worker-testing-review.md` | `docs/50-reports/ai-worker-testing-review.md` |
| `services/ai-worker/docs/PROGRESS.md` | `docs/90-project/PROGRESS.md` |

Đã sửa theo: mọi link Markdown tương đối (script kiểm link không có link hỏng mới), `services/ai-worker/tests/test_test_plan_doc.py` và `test_architecture_doc.py` (đọc tài liệu ở chỗ mới), `.claude/commands/next.md`, `.claude/commands/wrap.md`, ghi chú đường dẫn trong `services/ai-worker/README.md` và `gemini_rest.py`.

## Điều chỉnh so với cấu trúc đề xuất

- **Không tách `adr/` khỏi ARCHITECTURE.md.** ADR-01..04 nằm trong ARCHITECTURE.md và được `test_architecture_doc.py` kiểm; tách ra phải sửa test và nội dung. `adr/` chỉ chứa bản ghi quyết định đã là file riêng.
- **RTM vẫn là phụ lục D của TEST_PLAN.md.** `test_test_plan_doc.py` đọc RTM từ đó để kiểm mọi `file::test` còn tồn tại. Bản bảng tính (thêm REQ Commerce/Web) ở sheet RTM của `20-test-design/test-cases.xlsx`.
- **Tài liệu Commerce/Web giữ nguyên chỗ** (`ERD/`, `design/`, `detailed_use_case/`, `audit-orders-payments-shipping-2026-10-19.md`, `commerce-result-sqs-setup.md`, `setup-thanh-toan.md`, `user-management.md`). Đây không phải artefact kiểm thử, do nhóm Commerce viết, và `CLAUDE.md` gốc trỏ tới `docs/design/draft-order-reservation/`; di chuyển sẽ làm hỏng tham chiếu của người khác mà không thêm giá trị cho báo cáo kiểm thử.
- `services/ai-worker/README.md` ở lại cạnh code (README của service).
