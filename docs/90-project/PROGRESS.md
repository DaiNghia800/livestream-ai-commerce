# Tiến độ AI Worker

Đầu phiên: đọc file này. Cuối mỗi task: tick checklist, cập nhật "Trạng thái hiện tại", "Task tiếp theo" và thêm 1 dòng vào "Nhật ký".
Quy ước: mỗi task làm xong trong ≤ 1 buổi; cột "Xong khi" phải kiểm chứng được (lệnh, file, số liệu). Mốc có **[cần duyệt]** thì không tự làm, phải có leader duyệt ghi vào Nhật ký trước.

## Trạng thái hiện tại
- Mốc vừa xong: **M11** (môn Kiểm thử), nhánh `chore/ai-worker-report-outline`, PR #103 vào `dev` đang mở. Lịch sử các mốc trước nằm ở Nhật ký.
- Đang làm: **Project 1, M12–M16** (leader duyệt 2026-12-24, hạn 2026-12-31). Phạm vi sửa trực tiếp: AI Worker, Terraform, CI/CD. Việc Commerce/Web giao bằng issue.
- Test: số chuẩn của báo cáo Kiểm thử ở [SO_LIEU_DOI_CHIEU.md](../50-reports/SO_LIEU_DOI_CHIEU.md).

## Task tiếp theo
- Leader: merge PR #103, rồi #104; thêm `Commerce — Vitest` và `AI Worker — Pytest` vào required checks của `dev`; lấy cấu hình Lambda (M13.1).
- Agent: M13.2, M13.3. Lệnh `aws` và `terraform` chỉ leader chạy.
- M6, M8, M9 được thay bằng M13–M15. M10 vẫn là Hướng phát triển.

## Checklist

### M0. Gemini REST cho Lambda + fallback an toàn (xong)
- [x] M0.1 Client Gemini chỉ dùng stdlib (`gemini_rest.py`) để chạy được trong ZIP. Xong khi: `test_isolated_zip_with_ai_enabled_routes_to_gemini_rest` pass. Commit `73ab382`.
- [x] M0.2 Prompt dùng tiếng Việt thật, không còn chuỗi `\u`. Xong khi: `tests/test_prompt_text.py` pass. Commit `cf7a17e`.
- [x] M0.3 Bỏ cache kết quả dùng chung giữa các phiên. Xong khi: `test_two_sessions_same_comment_do_not_share_result` pass. Commit `941c89f`.
- [x] M0.4 AI không khả dụng thì không bao giờ trả `purchase_candidate`. Xong khi: `tests/test_ai_unavailable.py` pass. Commit `5d73e77`.
- [x] M0.5 Dọn import thừa, tài liệu rate limit, sổ nợ kỹ thuật. Commit `64391ab`, `33ed673`, `eb9fec0`, `ca61891`.
- [x] M0.6 Leader duyệt ngoại lệ fallback. Commit `5815c3e` (nhánh `chore/claude-md-split`).

### M1. ARCHITECTURE (xong)
- [x] M1.1 Thành phần + luồng xử lý (validate → guard → regex → AI → apply_decision). Xong khi: mỗi module `.py` ở gốc `services/ai-worker/` được nhắc ít nhất 1 lần trong ARCHITECTURE.md (kiểm bằng script/grep). Test: `tests/test_architecture_doc.py`.
- [x] M1.2 Sơ đồ transport Lambda/SQS và `sqs_worker` local, chỗ publish kết quả, `batchItemFailures`. Xong khi: có sơ đồ và đối chiếu được với `lambda_handler.py`. Test: `tests/test_architecture_doc.py::test_transport_*`.
- [x] M1.3 Bảng phân loại lỗi (`ai_errors.py`) → hành vi (raise / fallback / decision). Xong khi: mọi `error_type` trong `ai_errors.py` có trong bảng. Test: `test_error_table_covers_every_error_type`.
- [x] M1.4 Ghi các quyết định đã duyệt (ADR ngắn): fallback `gemini_rest`, bỏ cache. Xong khi: mỗi ADR dẫn tới commit/PR. Test: `test_every_adr_links_to_a_commit_or_pr`.

### M2. TEST_PLAN
- [x] M2.0 (D-07, leader yêu cầu làm đầu tiên) Hồi sinh `test_ai_provider.py::test_low_confidence_goes_to_openai_when_key_is_set` (đang skip, TD-14) → chạy để chứng minh nó fail vì D-07 → sửa `parse_intent._ai_result` dùng đúng tham số `source`. Xong khi: test đó chạy (không skip) và pass, D-07 chuyển "Đã sửa" kèm commit, số skip giảm 1. Commit `cf8a13f`.
- [x] M2.1 Hoàn thiện [TEST_PLAN.md](../10-test-plan/TEST_PLAN.md): phạm vi, hạng mục test, tiêu chí đạt/dừng. Xong khi: mọi mục IEEE 829 rút gọn có nội dung, không còn "TODO". Commit: xem Nhật ký 2026-12-16.
- [x] M2.2 Kiểm kê test hiện có theo file và theo mức (unit/integration/package). Xong khi: tổng trong bảng khớp `pytest --collect-only -q`.
- [x] M2.3 (TD-14) Phân loại 33 test skip (ban đầu 34, M2.0 gỡ 1): xoá / sửa cho chạy / `xfail(strict=True, reason="TD-14: ...")`. Xong khi: có bảng 33 dòng trong TEST_PLAN.md, mỗi dòng có quyết định + lý do. Quyết định nghiệp vụ chưa rõ thì dừng hỏi. Xong 2026-12-16 sau khi leader trả lời Q1/Q2; đã áp dụng luôn (suite không còn skip), nên M3.1 chỉ còn sửa D-11.

### M3. Kiểm thử hộp đen
- [x] M3.0 (D-13, leader 2026-12-16) Bước a, chỉ đọc: Commerce validate mã sản phẩm ở đâu (zod, ràng buộc DB, seed) và có đối chiếu mã trong kết quả AI với danh mục thật không. Bước b, nếu có đối chiếu: sửa luật nhận dạng mã ở worker theo đúng định dạng Commerce cho phép; test dùng mã thật trong seed (`AO-SM-LUA`, `VAY-MAXI-HOA`, `AO01TFORMRONG`, `SHIPDEMO-…-M` phải nhận ra được), mã bịa vẫn ra `needs_clarification`; định nghĩa lại "mã lạ" trong guard theo luật mới, cập nhật ADR-03 và TD-11. Bước c, nếu không đối chiếu: DỪNG, báo leader. Xong: Commerce có đối chiếu; leader chọn phương án 1 (luật định dạng, chấp nhận nhận nhầm từ có gạch nối). Commit `a471c04`.
- [x] M3.1 (TD-14, D-11) Áp dụng phân loại ở M2.3 (phần lớn đã làm ở M2 theo quyết định leader 2026-12-16; còn sửa D-11 theo phân vùng có dấu / không dấu). Commit `5e6c4b3`; `grep -rn "mark.skip" tests/` rỗng. Xong khi: `pytest` báo 0 test `skip` không có mã TD (`grep -rn "mark.skip" tests/` rỗng hoặc chỉ có mã TD).
- [x] M3.2 Phân vùng tương đương cho `parse_intent` (mã SP, màu, size, số lượng, có/không dấu). Xong khi: bảng lớp tương đương trong TEST_PLAN.md và mỗi lớp có ít nhất 1 test.
- [x] M3.3 Giá trị biên: số lượng (0, 1, max, âm, chữ), độ dài comment, ngưỡng confidence. Xong khi: test biên pass, giá trị biên ghi trong TEST_PLAN.md.
- [x] M3.4 Bảng quyết định cho `intent_policy.apply_decision`. Xong khi: mỗi cột của bảng có đúng 1 test parametrize, tất cả pass.
- [x] M3.5 Ma trận truy vết yêu cầu ↔ test. Xong khi: mọi yêu cầu (business rule trong CLAUDE.md, contract) có ít nhất 1 test; yêu cầu thiếu test được ghi rõ. Hiện tại: 27 yêu cầu (REQ-01..REQ-27), 2 chưa có test tự động (phụ lục D). Lúc đóng M3.5 (`513720e`, dòng Nhật ký 2026-12-16) là 25 yêu cầu và 3 chưa có test; M4.0 (`a875c84`) thêm REQ-26 (màu không dấu, D-15) và chuyển yêu cầu Docker offline từ "chưa có test" thành REQ-27 khi có `test_docker_offline.py`. Dòng Nhật ký giữ số lúc đó.

### M4. Kiểm thử hộp trắng
- [x] M4.0 (leader 2026-12-16, task đầu M4) Sửa D-14 (nhiều size/màu → hỏi lại, dùng reason có sẵn `missing_size`/`ambiguous_color`, không tách đơn) và D-15 (màu không dấu; dạng dễ nhầm chỉ nhận sau `màu`/`mau`); Docker `--allow-ai`: unit test logic, không sửa workflow. Xong khi: gỡ hết `xfail` D-14/D-15, `test_variant_choice.py` và `test_docker_offline.py` pass.
- [x] M4.1 Đo branch coverage (`pytest --cov --cov-branch`). Xong khi: số liệu thật cho từng module ghi vào Nhật ký. Thêm dependency dev phải qua npm/pip đúng quy trình, không sửa lockfile tay.
- [x] M4.2 Bổ sung test cho nhánh chưa phủ trong `parse_intent.py`, `intent_policy.py`. Xong khi: branch coverage 2 module này ≥ 90% (hoặc ghi lý do nhánh không thể phủ).
- [x] M4.3 Mutation testing (vd. mutmut) cho `parse_intent.py`, `intent_policy.py`. Xong khi: có mutation score; mutant sống được phân tích (thêm test hoặc ghi là tương đương). Số 97.1% không tái lập được, đã đo lại ở M5 (D-20, TEST_PLAN phụ lục F).

### M5. Contract test + test ZIP
- [x] M5.1 Test đối chiếu input/output với `contracts/examples/*.v1.json`. Xong khi: mọi example liên quan ai-worker được test load và validate. `tests/test_contracts.py`: example input/output, 4 fixture lỗi, envelope của `sqs_worker` và `lambda_handler` so với bản sao schema zod Commerce. Phát hiện D-17 (Cao, `xfail` strict), D-18.
- [x] M5.2 Test ZIP: đủ module trong `MODULES`, import không cần site-packages, kích thước. Xong khi: test pass và ghi kích thước ZIP vào Nhật ký. `test_lambda_package.py`: `MODULES` khớp danh sách, mọi import của code trong ZIP là stdlib / module đã đóng gói / import tuỳ chọn có lý do, ngân sách kích thước; phát hiện và sửa D-19.

### M6. System test trên staging **[cần duyệt]** (bị chặn bởi TD-17, TD-18) — Hướng mở rộng (leader 2026-12-19)
- [ ] M6.1 Kịch bản end-to-end comment → intent → Commerce trên staging. Xong khi: leader duyệt kịch bản, có log/bằng chứng cho từng ca. Không tự chạy lệnh `aws`/deploy.

### M7. Số liệu cho báo cáo
- [x] M7.0 (leader 2026-12-17) Xoá code chết `apply_ai_decision`, `ai_available` (D-21) và 11 test chỉ phục vụ chúng; thêm `test_ai_provider` vào tập test mutation (cấu hình đo v2); chạy lượt mutation cuối làm số chính thức. Xong khi: grep không còn lời gọi, pytest pass, phụ lục F có dòng số chính thức.
- [x] M7.1 Tổng hợp: số test, coverage, mutation score, số lỗi theo mức độ từ DEFECTS.md. Xong khi: mọi số có nguồn (lệnh hoặc commit) và khớp lần chạy gần nhất. TEST_PLAN phụ lục G; `test_test_plan_doc.py` kiểm tổng test và bảng lỗi. Commit `2611462`.

### M8. Kiểm thử hiệu năng **[cần duyệt]** — bản staging là Hướng mở rộng; thay bằng M11.2 (leader 2026-12-19)
- [ ] M8.1 Kịch bản k6/Locust đẩy comment vào staging, đo độ trễ p50/p95 và tỷ lệ `ai_unavailable`. Xong khi: leader duyệt, có kết quả chạy thật.

### M9. Tối ưu chi phí và tải AWS **[cần duyệt]** — Hướng mở rộng (leader 2026-12-19)
- [ ] M9.1 Đề xuất reserved concurrency / rate limit chung (TD-12), DLQ + alarm (TD-13). Xong khi: có đề xuất kèm ước tính chi phí; thay đổi `infra/**` chỉ làm sau khi được duyệt.

### M10. Danh sách mã của phiên đi kèm `comment.created` v2 (ADR-04) **[cần duyệt]** — Hướng mở rộng (leader 2026-12-19)
- [ ] M10.1 Chủ service Commerce duyệt ADR-04 (contract v2, trường `catalog_codes`, trần số mã). Xong khi: có ghi duyệt trong Nhật ký. Không tự sửa code Commerce hay `contracts/` trước khi duyệt.
- [ ] M10.2 Worker: `process_comment` nhận cả v1 và v2; khi có `catalog_codes` thì nhận dạng mã bằng đối chiếu danh sách. Xong khi: test v1/v2 pass; mã bịa đúng dạng ra `needs_clarification` ở v2; TD-10, TD-11 đóng.

### M11. Bổ sung theo đề môn Kiểm thử (leader duyệt 2026-12-19, làm đúng thứ tự)
Nguồn: [RUBRIC_GAP.md](../50-reports/RUBRIC_GAP.md). Phạm vi toàn hệ thống: ai-worker sâu, Commerce/Web có dòng trong RTM.
- [x] M11.1 Test Case Excel + RTM Sheets (kèm tab Test Plan, đề bắt buộc). Test Case: khoảng 80–120 ca đại diện (EP, BVA, bảng quyết định, CFG, Unit, Integration, API, UI, Perf), cột ID / REQ / loại / kỹ thuật / tiền điều kiện / bước / dữ liệu vào / mong đợi / thực tế / trạng thái / test tự động. RTM: 27 REQ worker + REQ Commerce/Web (TD-17, TD-18, API comment, UI xác nhận đơn, hiệu năng), cột loại test. Xong khi: mỗi REQ có ≥ 1 ca hoặc ghi lý do; mỗi ca trỏ được tới test tự động hoặc ghi "thủ công". **Xong (2026-12-20):** `docs/20-test-design/test-cases.xlsx` (80 ca, sheet TestCases/RTM/TestPlan) sinh bằng `scripts/testdocs/build_test_cases_xlsx.py` từ kết quả chạy thật: Pass 74, Chưa có test 6 (TD-17, TD-18, D-22, k6, E2E, đo worker), Fail 0. RTM 46 REQ (27 worker + 14 Commerce + 5 Web). Số ca chọn 80 vì yêu cầu đêm 2026-12-19 giới hạn 40–80. Dựng lại ở Mốc 9 (sau M11.2–M11.8): Pass 78, Pass (chạy tay) 2, Chưa có test 0, Fail 0.
- [x] M11.2 k6 local (thay M8 bản staging). **Bước đầu, trước khi chạy:** ghi ngưỡng vào TEST_PLAN mục 6 (`http_req_failed < 1%`, `p(95) < 500 ms` cho từng endpoint) và commit, để ngưỡng không bị chỉnh theo kết quả. Đích: `GET /api/livestreams/:id/products`, `GET /api/livestreams/:id/comments`, `POST /api/livestreams/:id/comments` (token từ `POST /api/auth/login`). `setup()` phải đưa phiên về trạng thái `live` (comment vào phiên `scheduled`/`ended` bị từ chối, k6 sẽ chỉ đo đường lỗi) và kiểm lại trạng thái trước khi bắn tải. Nội dung comment mỗi lượt khác nhau (vd. ghép `__VU`/`__ITER`), để không rơi vào bộ chống gửi trùng 2 s (`duplicate_flood`). Ở local Commerce giả lập SQS nên số đo không gồm độ trễ AWS; ghi giới hạn này. Thêm script đo `process_comment_event(use_ai=False)` offline (p50/p95/p99, comment/giây). Xong khi: ngưỡng đã có trong TEST_PLAN từ commit trước lần chạy; có kết quả chạy thật (JSON/ảnh); mỗi ngưỡng ghi đạt/không đạt. **Xong (2026-12-20):** ngưỡng commit ở `c7a0719` trước lần chạy; k6 20 VU × 2 phút/endpoint trên Commerce local (`perf/no-aws.cjs`, `commerce_perf_db`): products p95 245.5 ms, comments GET p95 178.0 ms, comments POST p95 340.6 ms, lỗi 0.00%, check 201 100% → 7/7 ngưỡng đạt. Worker offline 10 000 comment: p50 0.36 / p95 1.05 / p99 2.57 ms, 2 157 comment/s. Kết quả: `docs/30-test-execution/perf/`.
- [x] M11.3 Golden file liên service: script ở ai-worker chạy `process_comment_event(use_ai=False)` cho các ca đại diện (mua hợp lệ, hỏi lại nhiều size D-14, số lượng 0/101 D-17, câu điều kiện, nhiều mã, không mua) và lưu **output thật** dạng envelope `ai-worker.intent-result` v1 thành file JSON; test integration Commerce (DB thật `commerce_test_db`) đọc các file này vào **cả** `ConsumeAiResultsJob` (`AiResultProcessor.process`) và `AiResultsConsumerJob` (`processSingleMessage`). Kết quả mong đợi đúng nghiệp vụ: chỉ ca mua hợp lệ ra đơn/đề nghị, mọi ca hỏi lại không tạo đơn. Ca đang sai vì TD-18 (self-heal) ghi bằng `it.fails` kèm mã TD, gỡ ở M11.7; ca sai schema dành cho M11.8. Có test kiểm file golden khớp output hiện tại của worker, để đổi worker mà quên sinh lại file thì test đỏ. Xong khi: `npx vitest run` file integration mới pass; số ca `it.fails` khớp danh sách TD-18. **Xong (2026-12-20):** 8 golden file (`services/commerce/tests/fixtures/ai-worker-golden/`, sinh bằng `services/ai-worker/scripts/generate_golden.py`); `npx vitest run tests/integration/orders/ai-worker-golden.integration.test.ts` (DB thật): 17 test = 13 pass + **4 expected fail** `it.fails` TD-18 (conditional, several-codes, several-colors, several-sizes), khớp danh sách self-heal ra đơn. Guard `services/ai-worker/tests/test_golden_files.py` (3 test). Ca sai schema để M11.8.
- [x] M11.4 CFG + V(G) cho `_validate_number` (4), `apply_decision` (9), `_failure_kind` (5). Xong khi: có sơ đồ, V(G) tính bằng 2 cách khớp nhau, mỗi đường cơ sở có tên test. **Xong (2026-12-20):** `docs/20-test-design/cfg/CFG.md` (3 sơ đồ Mermaid, bảng đường cơ sở ↔ test). `python scripts/testdocs/cfg_check.py`: E−N+2 = quyết định+1 = hạng ma trận đường = 4 / 9 / 5. `radon cc -s`: 4 / **15** / 5 – lệch ở `apply_decision` vì radon cộng 6 toán tử `and`/`or` (CFG mức điều kiện); giải thích trong CFG.md. Đường thật của 13 cột bảng quyết định kiểm bằng `sys.settrace`.
- [x] M11.5 Coverage worker > 90% cả lệnh và nhánh: thêm ≥ 7 nhánh (từ 355/402 lên ≥ 362/402), ứng viên `sqs_worker` 4/10, `gemini_rest` 12/20. Chỉ thêm test, không loại file khỏi phép đo. Xong khi: `pytest --cov --cov-branch` báo lệnh và nhánh đều > 90%, số ghi vào Nhật ký. **Xong (2026-12-20):** lệnh 1209/1267 (95.4%), nhánh 387/424 (91.3%), 1140 passed. Mẫu số tăng từ 402 lên 424 nhánh do 2 script mới của M11.2/M11.3, nên cần +13 nhánh thay vì +7: `gemini_rest` 20/20, `sqs_worker` 9/10.
- [x] M11.6 E2E thật: 1 spec Playwright không stub, gọi Commerce + Postgres local, **chạy tay** ngoài CI. Xong khi: spec pass 3 lần liên tiếp, lưu trace làm bằng chứng. **Xong (2026-12-20):** `apps/web/e2e/auth-real.spec.ts` + `playwright.e2e.config.ts` (retries 0), Commerce :8100 + `commerce_e2e_db`; 3 lượt liên tiếp 2/2 pass; trace lưu ngoài repo (chứa token), có SHA-256 ở `docs/30-test-execution/e2e/README.md`.
- [x] M11.7 TD-18 (Commerce, `ai-results-consumer.job.ts`): chỉ self-heal khi `reason_codes` rỗng hoặc chỉ gồm `uncertain_intent` / `missing_action_keyword`; log không được in nội dung comment; sửa luôn D-22 (`[CommentFilter] Skipped SQS`) và TD-16 cùng luật. Gỡ các `it.fails` TD-18 của M11.3. Xong khi: test cho từng reason chặn self-heal, 1 ca vẫn self-heal, test log không chứa comment cho dòng self-heal, D-22 và TD-16; `npm run test:coverage` xanh. **Xong (2026-12-20):** `allowsSelfHeal` + 37 test (`self-heal-reason-codes.test.ts`), 8 test log (`tests/unit/privacy/comment-log-privacy.test.ts`); 9 dòng log in comment đã bỏ (D-22, TD-16, D-24 mới); golden 17/17 không còn `it.fails`. Commerce C9: 1698/1698, nhánh gộp 90.06%. Phát hiện TD-20 (reconciler tạo đơn từ comment thô) – leader chốt 2026-12-20: không sửa, severity Cao, priority Thấp (đánh đổi Zero-Drop), đưa vào Hướng mở rộng.
- [x] M11.8 TD-17 (Commerce, **cả hai** consumer `consume-ai-results.job.ts` và `ai-results-consumer.job.ts`): lỗi JSON / `ZodError` → ghi `REJECTED` lý do `INVALID_AI_RESULT` nếu đọc được `comment_id`, rồi xoá message; lỗi DB/mạng vẫn để SQS giao lại. Xong khi: test unit cho từng nhánh + ca sai schema trong bộ golden file M11.3 (DB thật); `npm run test:coverage` xanh. **Xong (2026-12-20):** `AiResultProcessor` ghi `REJECTED INVALID_AI_RESULT` rồi xoá; `AiResultsConsumerJob` xoá message không phải JSON object (không ghi REJECTED được – không có kênh `purchase_requests`, ghi ở TD-17). 22 test unit + 4 ca golden DB thật. C10: 1724/1724, nhánh gộp 90.13%.

### M12. Chốt nền Project 1 (leader duyệt 2026-12-24)
- [ ] M12.1 Merge PR #103 và #104. Xong khi: Deploy trên `dev` xanh, `/health` trả 200.
- [ ] M12.2 PR #109 không còn JWT. Xong khi: job Gitleaks của PR xanh.
- [ ] M12.3 `Commerce — Vitest` và `AI Worker — Pytest` là required check của `dev`. Xong khi: `gh api repos/{owner}/{repo}/branches/dev/protection` liệt kê cả hai.
- [x] M12.4 Issue C1 (#110), C2 (#111), C3 (#112), W1 (#113) đã tạo, chờ leader phân người; TD-20 cập nhật. W2 bỏ: đo lại trang chủ staging còn 0,1–0,2 giây.

### M13. Bật Gemini trên staging
- [x] M13.1 Lấy cấu hình Lambda đang chạy (chỉ đọc, chỉ tên biến môi trường), lưu ZIP quay lui. Xong khi: biết timeout, batch size, DLQ, visibility timeout.
- [x] M13.2 Model mặc định `gemini-3.5-flash-lite`; đọc API key từ SSM; smoke gọi được `gemini_rest`. Xong khi: pytest pass.
- [ ] M13.3 Bộ đánh giá có nhãn, so regex với regex + Gemini. Xong khi: có số đo thật ở `docs/30-test-execution/ai-eval/`, leader đã soát nhãn.
- [ ] M13.4 Terraform `modules/ai-worker`: import Lambda, DLQ, alarm. Xong khi: `plan` lần hai không có thay đổi.
- [ ] M13.5 Bật `AI_WORKER_USE_AI=true` trên staging. Chờ issue C1. Xong khi: 4 comment đầu-cuối ra đúng kết quả.

### M14. CI/CD hoàn chỉnh
- [ ] M14.1 Workflow deploy Lambda. Xong khi: `CodeSha256` trên AWS khớp ZIP của workflow.
- [ ] M14.2 CI chạy test realtime, `terraform fmt -check` và `validate`; Deploy gọi `/health`. Xong khi: run trên `dev` xanh.

### M15. Đo tải trên staging
- [ ] M15.1 Commit ngưỡng trước khi đo. Xong khi: commit ngưỡng có trước commit kết quả.
- [ ] M15.2 Bài A (AI tắt, dưới trần API Gateway), bài B (tăng trần, tìm điểm nghẽn), bài C (AI bật). Xong khi: mỗi ngưỡng ghi đạt hoặc không đạt.

### M16. Dọn thư mục, báo cáo, phát hành
- [ ] M16.1 Dọn file thừa ở gốc và `docs/`, sửa README và CLAUDE.md. Xong khi: không còn link hỏng.
- [ ] M16.2 `PROJECT1.md` có kết quả AI, staging, đo tải. Xong khi: không còn `[EM ĐIỀN]`, `[CẦN EM DUYỆT]`.
- [ ] M16.3 Merge `dev` vào `main`, tag `v1.0-project1`, video demo.

## Nhật ký
| Ngày | Task | Số liệu test |
|---|---|---|
| 2026-12-11 | M0.1–M0.5 (nhánh `feat/ai-worker-gemini-urllib`) | xem CI của PR |
| 2026-12-12 | M0.6 leader duyệt ngoại lệ fallback; tạo PROGRESS/TEST_PLAN/DEFECTS/ARCHITECTURE | 790 passed, 34 skipped |
| 2026-12-14 | M1.1 thành phần + luồng xử lý; ghi D-07, D-08 | 792 passed, 34 skipped |
| 2026-12-14 | M1.2 sơ đồ transport Lambda + `sqs_worker`; ghi D-09 | 794 passed, 34 skipped |
| 2026-12-14 | M1.3 bảng `error_type` → hành vi | 795 passed, 34 skipped |
| 2026-12-14 | M1.4 ADR-01, ADR-02; M1 xong | 796 passed, 34 skipped |
| 2026-12-14 | Leader: merge PR #94; thêm M2.0 (D-07) làm task đầu M2 | 796 passed, 34 skipped (CI PR #94 xanh) |
| 2026-12-16 | M2.0 sửa D-07, gỡ skip `test_low_confidence_goes_to_openai_when_key_is_set` | 797 passed, 33 skipped |
| 2026-12-16 | M2.1 TEST_PLAN.md đủ 14 mục IEEE 829 rút gọn | 797 passed, 33 skipped |
| 2026-12-16 | M2.2 kiểm kê 27 file, 832 test (unit 674, integration 142, package 8, doc 8); thêm `test_test_plan_doc.py` | 799 passed, 33 skipped |
| 2026-12-16 | M2.3 (chưa xong) phân loại 33 skip: bỏ skip 21, sửa code 2, chờ leader 10 (Q1, Q2); ghi D-10, D-11 | 799 passed, 33 skipped |
| 2026-12-16 | Leader trả lời: sửa D-10 ngay; Q1 giữ guard-first (ADR-03); Q2 kiểm mã thật; D-11 sang M3.1; bỏ skip 21 test | — |
| 2026-12-16 | Sửa D-10 (`a985a73`) + D-12 (`87b7622`); bỏ skip 20 test (`698ef77`); viết lại 8 test guard-first (`672cf35`); D-11 thành xfail strict (`c021321`); ADR-03; ghi D-13; M2 xong | 861 passed, 1 xfailed, 0 skipped |
| 2026-12-16 | Leader: merge PR #97 (`a52a48d`), gỡ chặn deploy; D-13 lên mức Cao, làm M3.0 | CI PR #97 xanh |
| 2026-12-16 | M3.0 bước a (chỉ đọc): Commerce đối chiếu mã AI với `products.code` / `product_skus.sku_code` / `ai_code` của phiên, khớp chính xác không phân biệt hoa thường, phải ra đúng 1 SKU, không thì `SKU_NOT_FOUND`; validate mã chỉ là chuỗi trim 1–50 (zod `product.schema.ts`, `VARCHAR(50)`), không có regex. Dừng ở bước b: không có ngữ pháp ký tự để "lấy từ validation thật", chờ leader | 861 passed, 1 xfailed |
| 2026-12-16 | Leader chọn phương án 3 cho D-13. M3.0 bước 1 (chỉ đọc): `SKU_NOT_FOUND` → Commerce ghi purchase request `REJECTED`, trang khách hiện "Không nhận ra mã sản phẩm…" → có đường hỏi lại. Ghi ADR-04 (ĐỀ XUẤT), thêm mốc M10 | — |
| 2026-12-16 | M3.1 sửa D-11 (`5e6c4b3`), thêm 20 test phân vùng có dấu / không dấu; thử luật mã mới (không commit): 48 test đổi kết quả, trong đó 3 ca từ thường có gạch nối bị nhận thành mã → dừng hỏi leader | 882 passed |
| 2026-12-16 | M3.0 xong: luật mã D-13 (`a471c04`), sửa lỗi che `4XL`, che mã trước khi đọc số lượng; ADR-03 thêm bảng đánh đổi; ghi TD-16 (Commerce log comment) | 922 passed |
| 2026-12-16 | M3.2 phân vùng tương đương: 32 lớp (mã, số lượng, từ mua, màu, size), `test_equivalence_classes.py`; ghi D-14 (Cao), D-15 | 950 passed, 5 xfailed |
| 2026-12-16 | M3.3 giá trị biên (số lượng theo schema Commerce, độ dài comment, độ dài mã, ngưỡng confidence); sửa D-16 (`4728727`); ghi TD-17 | 971 passed, 5 xfailed |
| 2026-12-16 | M3.4 bảng quyết định `apply_decision`: 13 cột, mỗi cột một ca parametrize | 985 passed, 5 xfailed |
| 2026-12-16 | M3.5 ma trận truy vết 25 yêu cầu (CLAUDE, contract, ADR, Commerce), 3 yêu cầu chưa có test tự động; thêm test kiểm tham chiếu ma trận. M3 xong | 987 passed, 5 xfailed |
| 2026-12-16 | Leader: merge PR #98 (`484bad3`, CI xanh, diff không đụng commerce/realtime/workflows). M4.0: sửa D-14, D-15; test Docker offline; ghi TD-18 (Commerce self-heal) | 1034 passed, 0 xfail, 0 skip |
| 2026-12-16 | M4.1 thêm `requirements-dev.txt` (`pytest-cov` 7.1.0, `mutmut` 3.10.0; không sửa `requirements.txt`/Dockerfile/workflow; ZIP vẫn 10 module, 67 096 byte chưa nén). Branch coverage: `intent_policy` 59/62 (95.2%), `parse_intent` 51/54 (94.4%), `catalog` 14/14, `product_codes` 14/14, `quantity_parser` 32/32, `process_comment` 31/32, `lambda_handler` 42/44, `gemini_client` 31/32, `openai_client` 19/22, `smoke_gemini` 29/36, `build_lambda_zip` 3/4, `gemini_rest` 12/20, `prompt_text` 22/38, `sqs_worker` 4/10 | 1034 passed |
| 2026-12-16 | M4.2 `test_white_box_branches.py` (3 nhánh), bỏ kiểm tra thừa trong `_has_several_sizes`; `intent_policy` 60/60 (100%), `parse_intent` 52/54 (96.3%), 2 nhánh không tới được ghi ở TEST_PLAN phụ lục E | 1037 passed |
| 2026-12-17 | M4.3 mutmut 3.10 (Windows, spawn, bản sao ở thư mục tạm): 923 mutant; ban đầu 767 bị giết, 84 timeout, 72 còn sống (92.2%); thêm test giết 45 mutant → 812 / 84 / 27 (97.1%), 27 mutant còn sống đều tương đương hoặc chỉ đổi log (TEST_PLAN phụ lục F). M4 xong | 1052 passed |
| 2026-12-17 | Leader: merge PR #99 (`5bb6777`); TD-18 kiểm cấu hình: job bật trên staging → Cao. M5.1 contract test (`test_contracts.py`, 43 test); ghi D-17 (Cao), D-18 | 1089 passed, 6 xfailed |
| 2026-12-17 | M5.2 test ZIP: closure import, ngân sách kích thước; ZIP 10 module, 25 100 byte nén / 67 005 byte chưa nén (sau khi sửa D-19); sửa D-19 (`_try_openai` thiếu client → `ai_configuration`). M5 xong | 1094 passed, 6 xfailed |
| 2026-12-17 | Leader: D-17 phương án (a), D-18 → TD-19, M6 chặn bởi TD-17/TD-18, tiếp theo M7. Sửa D-17 (`apply_decision` bỏ `quantity` sai), gỡ 6 xfail | 1109 passed, 0 xfail, 0 skip |
| 2026-12-17 | Leader: đo lại mutation. `scripts/run_mutation.py` (5 bước, `--rev`, chạy lại timeout); 97.1% của M4.3 không tái lập được (D-20): `5bb6777` điểm thường 89.5%, điểm chặt 88.3% (815/923, 108 sống); thêm 7 test giết 37 mutant (`efb5b24`); số báo cáo M5 `efb5b24`: điểm thường 92.9%, điểm chặt 91.2% (855/938, 83 sống, đã phân loại ở TEST_PLAN phụ lục F) | 1116 passed |
| 2026-12-17 | Leader: merge PR #100 (`359afe4`). M7.0: xoá code chết (D-21, `d6c8163`), cấu hình đo mutation v2 (+`test_ai_provider`); lượt mutation chính thức `d6c8163`: 764 mutant, 717 bị giết, 47 sống, điểm thường 94.1%, điểm chặt 93.8% | 1105 passed |
| 2026-12-19 | M7.1 TEST_PLAN phụ lục G (`2611462`): 1107 test; coverage code lệnh 1082/1165 (92.9%), nhánh 355/402 (88.3%); mutation chính thức `d6c8163` 94.1% / chặt 93.8%; lỗi D-01..D-21: Cao 8, TB 6, Thấp 7 (19 đã sửa, 1 mở D-09, 1 chuyển TD-19). M7 xong | 1107 passed, 0 skip, 0 xfail |
| 2026-12-19 | PR #102 sửa số liệu: phụ lục D 27 REQ (M3.5 lúc đóng là 25, M4.0 thêm REQ-26/27), thêm test đếm REQ; phụ lục F nhóm log 9 (không phải 13), phân loại 47 mutant sống; tái lập `d6c8163`: chặt 93.8% (giống), thường 95.0% (9 timeout) | 1108 passed, 0 skip, 0 xfail |
| 2026-12-19 | RUBRIC_GAP.md (`163947c`). Leader: phạm vi toàn hệ thống; worker > 90% lệnh + nhánh; sửa Commerce phải kèm test; TD-18 thu hẹp điều kiện, log không in comment; E2E thật chạy tay + trace. Thêm M11 (thứ tự 11.1 → 11.8; golden file liên service tách thành M11.3 ngay sau k6); M6, M8 staging, M9, M10 → Hướng mở rộng | — (không đổi code) |
| 2026-12-19 | Ghi D-22 (Cao, Commerce log nội dung comment ở `[CommentFilter] Skipped SQS`, mọi môi trường; cùng gốc TD-16); TEST_PLAN G.4 lên 22 lỗi (Cao 9: 8 sửa, 1 mở). M11.2 thêm điều kiện: ngưỡng ghi vào TEST_PLAN trước khi chạy, `setup()` đưa phiên về `live`, nội dung comment khác nhau mỗi lượt | — (không đổi code) |
| 2026-12-20 | M11.1 test-cases.xlsx (80 ca, RTM 46 REQ); D-23 (test integration Commerce phụ thuộc trạng thái DB) | pytest 1108 passed; vitest C6 1636/1636 (DB mới `commerce_night_test_db`; C1/C3/C4/C5 fail 11/6/1/4 do môi trường, D-23); Playwright 359 pass, 13 skip, 2 flaky, 0 fail |
| 2026-12-20 | M11.2 k6 local + đo worker offline (ngưỡng `c7a0719` trước khi chạy) | k6 57 455 request, 0 lỗi, 7/7 ngưỡng đạt; worker 2 157 comment/s; pytest 1110 passed; coverage Commerce local gộp e:/E: 94.96% lệnh, 89.95% nhánh (CI 90.09%) |
| 2026-12-20 | M11.3 golden file liên service, 2 consumer, DB thật | vitest golden 13 pass + 4 expected fail (TD-18); pytest 1113 passed |
| 2026-12-20 | M11.4 CFG + V(G) 3 hàm | cfg_check OK (4/9/5, hạng khớp); radon 4/15/5; 196 test chứa đường cơ sở pass |
| 2026-12-20 | M11.5 coverage worker | +27 test (`test_gemini_rest.py` +20, `test_sqs_worker.py` +7); lệnh 95.4%, nhánh 387/424 = 91.3% | 1140 passed, 0 skip, 0 xfail |
| 2026-12-20 | M11.6 E2E thật (auth) | 2 ca không stub, run1–3 đều 2 passed, run4 JSON 2 passed; lần thử đầu đỏ do locator của test | typecheck + lint web xanh; CI không nhặt `e2e/` |
| 2026-12-20 | M11.7 TD-18 + D-22 + TD-16 (+ D-24) | self-heal theo reason_codes; bỏ nội dung comment khỏi 9 dòng log; ghi TD-20 | Commerce C8 1 fail thời gian (D-23) → C9 1698/1698; nhánh gộp 4399/4884 = 90.06% |
| 2026-12-20 | M11.8 TD-17 cả hai consumer | JSON hỏng/ZodError → REJECTED INVALID_AI_RESULT (consumer 1) hoặc xoá (consumer 2); lỗi DB vẫn giao lại | C10 1724/1724; nhánh gộp 4430/4915 = 90.13% |
| 2026-12-20 | Mốc 9: KIEM_THU.md viết lại theo cấu trúc đề (6 mục), workbook dựng lại từ W4/C10/P1/E4 | 80 ca: Pass 78, Pass (chạy tay) 2, Expected fail 0, Fail 0 | Worker W4 1140 passed; doc test 13/13 |
| 2026-12-24 | Leader duyệt kế hoạch Project 1, thêm M12–M16; cập nhật TD-20 (cột `response_payload` không tồn tại) | — |
| 2026-12-24 | M13.2 model mặc định, key từ SSM, `--rest`; M13.3 bộ 38 comment có nhãn (nhãn chờ leader soát), mới đo regex: đúng 18/38, tạo nhầm 3 đơn, sót 12 đơn | 1152 passed |
| 2026-12-24 | M12.4 tạo issue #110–#113 | — |
| 2026-12-31 | Leader duyệt kế hoạch tới 5/1: giữ ECS + Lambda, thêm Route 53, công tắc cho #110, thử lại rate limit qua SQS. Xong phần code: `AI_ORDER_RECOVERY_ENABLED` (Commerce) và retry `ai_rate_limit` (worker). Chưa deploy | worker 1162 passed; Commerce xem CI của PR |
| 2026-12-31 | M13.1 cấu hình thật: Lambda python3.14, timeout 10 s, batch 1, `ReportBatchItemFailures` bật, visibility 60 s, `maxReceiveCount` 5, cả hai queue đã có DLQ, AI chưa bật. M13.4/M14.1 viết xong module `ai-worker`, import và `deploy-worker.yml`; chưa `validate`, `plan` hay apply | — |
| 2027-01-01 | M13.4 leader đã apply: 6 import, 4 thêm, 7 đổi, 1 thay thế (task definition Commerce, để nhận `AI_ORDER_RECOVERY_ENABLED=false`). AI vẫn tắt. Còn lại: `plan` lần hai không có thay đổi | worker 1162 passed |
