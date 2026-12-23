"""Test case and RTM definitions for docs/20-test-design/test-cases.xlsx (M11.1).

Each case points to one automated test (``link``) or says why it has none.
``build_test_cases_xlsx.py`` fills "Kết quả thực tế" / "Trạng thái" only from
real result files (pytest JUnit XML, Vitest JSON, Playwright JSON); a case with
no matching result is written as "Chưa chạy", never guessed.

Link format:
  pytest      services/ai-worker/tests/<file>::<func>[<param-id prefix>*]
  vitest      services/commerce/tests/<path>::<exact it() title | title prefix*>
  playwright  apps/web/tests/<file>::<exact test() title>
  none        "" (``manual`` explains why)
"""

W = "services/ai-worker/tests/"
C = "services/commerce/tests/"
UI = "apps/web/tests/"

# (REQ, name, source, test types) — worker REQ-01..27 mirror TEST_PLAN appendix D.
REQUIREMENTS = [
    ("REQ-01", "Input phải là `comment.created`", "CLAUDE, contract", "Unit"),
    ("REQ-02", "Chỉ nhận `schema_version` 1 (số nguyên thật)", "CLAUDE, contract", "Unit"),
    ("REQ-03", "ID bắt buộc là chuỗi, đủ trường", "CLAUDE, contract", "Unit"),
    ("REQ-04", "`occurred_at` ISO-8601 có múi giờ", "CLAUDE, contract", "Unit"),
    ("REQ-05", "Chuẩn hoá NFC / casefold trước khi xét", "CLAUDE", "Unit"),
    ("REQ-06", "Guard chặn phủ định, câu hỏi, điều kiện, nhiều mã; không gọi AI", "CLAUDE, ADR-03", "Unit"),
    ("REQ-07", "AI chỉ được gọi khi regex confidence low và được phép dùng AI", "CLAUDE", "Unit, Integration"),
    ("REQ-08", "decision ∈ {no_purchase, needs_clarification, purchase_candidate} + reason_codes; chỉ đủ mã + số lượng + confidence cao mới ra đơn", "CLAUDE", "Unit"),
    ("REQ-09", "Kết quả AI qua cùng cổng quyết định, không thêm dữ liệu không có bằng chứng", "CLAUDE", "Unit"),
    ("REQ-10", "Lỗi AI (SDK) giữ status=error + error_type, không hạ thành hỏi lại", "CLAUDE", "Unit"),
    ("REQ-11", "gemini_rest lỗi tạm thời → fallback regex, không bao giờ purchase_candidate", "ADR-01", "Unit"),
    ("REQ-12", "GEMINI_MAX_RETRIES chỉ nhận 0/1/2", "CLAUDE", "Unit"),
    ("REQ-13", "Ngân sách thời gian Gemini hữu hạn", "CLAUDE", "Unit"),
    ("REQ-14", "Lambda mặc định use_ai=False, bật bằng AI_WORKER_USE_AI", "CLAUDE", "Unit"),
    ("REQ-15", "batchItemFailures theo messageId thật; lỗi 1 record không hỏng cả batch", "CLAUDE", "Unit"),
    ("REQ-16", "Publish ai-worker.intent-result v1 khi có COMMERCE_RESULT_QUEUE_URL", "CLAUDE", "Unit, Contract"),
    ("REQ-17", "comment.analyzed v1 giữ nguyên ID; xoá input chỉ sau khi gửi kết quả", "Contract", "Unit"),
    ("REQ-18", "Không bao giờ log nội dung comment (worker)", "CLAUDE, D-10", "Unit"),
    ("REQ-19", "ID trong log bị ẩn nếu không khớp bộ ký tự ID mờ", "CLAUDE, D-12", "Unit"),
    ("REQ-20", "Lambda ZIP chỉ gồm MODULES, chạy không cần site-packages", "CLAUDE, ADR-01", "Package"),
    ("REQ-21", "CLI demo và smoke mặc định offline", "CLAUDE", "Integration"),
    ("REQ-22", "Luật mã sản phẩm 1–50 ký tự; mã thật của Commerce nhận ra được", "D-13, ADR-03", "Unit"),
    ("REQ-23", "Số lượng trong 1..100 theo schema Commerce", "Commerce schema, D-16", "Unit"),
    ("REQ-24", "Comment không dấu xử lý như bản có dấu", "D-11", "Unit"),
    ("REQ-25", "Nhiều size/màu thì hỏi lại, không tự chọn", "ADR-01, D-14", "Unit"),
    ("REQ-26", "Màu không dấu nhận ra được; dạng dễ nhầm chỉ nhận sau màu/mau", "D-15", "Unit"),
    ("REQ-27", "Docker image chỉ chạy offline, từ chối --allow-ai", "CLAUDE", "Unit, thủ công"),
    # Commerce / Web (phạm vi toàn hệ thống, leader 2026-12-19)
    ("REQ-C01", "API comment: chỉ nhận khi đăng nhập, phiên live, nội dung hợp lệ; đẩy comment.created", "Commerce livestream-comment", "API"),
    ("REQ-C02", "Lọc comment trước SQS (vai trò, độ dài, chat xã giao, trùng lặp 2 s)", "Commerce comment-prefilter", "Unit"),
    ("REQ-C03", "Consumer kết quả AI: chỉ purchase_candidate thành đề nghị; decision khác → REJECTED; SKU không rõ → SKU_NOT_FOUND", "Commerce ConsumeAiResultsJob", "Unit, Integration"),
    ("REQ-C04", "Kết quả needs_clarification không bị tự biến thành đơn (TD-18)", "TECH_DEBT TD-18", "Unit, Integration"),
    ("REQ-C05", "Kết quả AI sai schema không bị giao lại mãi (TD-17)", "TECH_DEBT TD-17", "Unit, Integration"),
    ("REQ-C06", "Đơn nháp idempotent theo Idempotency-Key; số lượng 1..100", "CLAUDE (Orders)", "Integration, API"),
    ("REQ-C07", "Không bán vượt kho: giữ tồn nguyên tử, release/commit idempotent", "CLAUDE (Orders)", "Integration"),
    ("REQ-C08", "Ngưỡng confidence: ≥ 0.85 chốt, 0.5–0.85 hàng chờ, < 0.5 chỉ ghi nhận", "Commerce purchase-request", "Integration"),
    ("REQ-C09", "Số lượng vượt ngưỡng / trần giữ trong phiên → đẩy review", "CLAUDE (REVIEW_QTY_THRESHOLD)", "Integration"),
    ("REQ-C10", "Xác thực: đăng ký, đăng nhập, phân quyền", "Commerce auth", "API"),
    ("REQ-C11", "Phạm vi shop qua X-Merchant-Id / X-Shop-Id", "CLAUDE (API conventions)", "Unit, API"),
    ("REQ-C12", "Thanh toán chỉ cho đơn đã xác nhận; COD bị chặn khi rủi ro", "Commerce payment", "Integration"),
    ("REQ-C13", "Commerce không log nội dung comment (D-22, TD-16)", "DEFECTS D-22", "Unit"),
    ("REQ-C14", "Hiệu năng API: http_req_failed < 1%, p(95) < 500 ms", "TEST_PLAN mục 6 (M11.2)", "Perf"),
    ("REQ-W01", "Khách xác nhận đơn và thanh toán thử trên UI", "apps/web", "UI"),
    ("REQ-W02", "Hàng chờ duyệt hiển thị comment gốc và lý do", "apps/web", "UI"),
    ("REQ-W03", "Đăng nhập theo vai trò trên UI", "apps/web", "UI"),
    ("REQ-W04", "Danh sách / chi tiết đơn của shop", "apps/web", "UI"),
    ("REQ-W05", "E2E thật: UI → Commerce → Postgres, không stub", "RUBRIC_GAP mục 10 (M11.6)", "E2E"),
]

# Fields: id, req, type, technique, pre, steps, data, expected, link, manual
_F = ("id", "req", "type", "technique", "pre", "steps", "data", "expected", "link", "manual")
_PRE_W = "pytest, use_ai=False, socket bị chặn"
_STEP_P = "Gọi parse_purchase_intent(content, use_ai=False)"


def _c(*values):
    assert len(values) == len(_F), values[0]
    return dict(zip(_F, values))


CASES = [
    # ---- AI Worker: phân vùng tương đương (TEST_PLAN C.2) ----
    _c("TC-001", "REQ-22", "Unit", "EP", _PRE_W, _STEP_P, "Chốt A12 2 cái (EC-M1)", "purchase_candidate, mã A12", W + "test_equivalence_classes.py::test_code_quantity_and_keyword_classes[EC-M1*]", ""),
    _c("TC-002", "REQ-22", "Unit", "EP", _PRE_W, _STEP_P, "Chốt AO-SM-LUA 2 cái (EC-M3, mã không số)", "purchase_candidate", W + "test_equivalence_classes.py::test_code_quantity_and_keyword_classes[EC-M3*]", ""),
    _c("TC-003", "REQ-08", "Unit", "EP", _PRE_W, _STEP_P, "Chốt 2 cái (EC-M6, không mã)", "needs_clarification + missing_product_code", W + "test_equivalence_classes.py::test_code_quantity_and_keyword_classes[EC-M6*]", ""),
    _c("TC-004", "REQ-06", "Unit", "EP", _PRE_W, _STEP_P, "Chốt A12 B05 (EC-M7, nhiều mã)", "needs_clarification + multiple_products", W + "test_equivalence_classes.py::test_code_quantity_and_keyword_classes[EC-M7*]", ""),
    _c("TC-005", "REQ-08", "Unit", "EP", _PRE_W, _STEP_P, "Chốt A12 (EC-Q4, không số lượng)", "needs_clarification + missing_quantity", W + "test_equivalence_classes.py::test_code_quantity_and_keyword_classes[EC-Q4*]", ""),
    _c("TC-006", "REQ-23", "Unit", "EP", _PRE_W, _STEP_P, "Chốt A12 1.5 cái (EC-Q7, thập phân)", "invalid_quantity", W + "test_equivalence_classes.py::test_code_quantity_and_keyword_classes[EC-Q7*]", ""),
    _c("TC-007", "REQ-08", "Unit", "EP", _PRE_W, _STEP_P, "Chốt A12 2 cái 3 cái (EC-Q8)", "ambiguous_quantity", W + "test_equivalence_classes.py::test_code_quantity_and_keyword_classes[EC-Q8*]", ""),
    _c("TC-008", "REQ-08", "Unit", "EP", _PRE_W, _STEP_P, "A12 2 cái (EC-K1, không từ mua)", "no_purchase", W + "test_equivalence_classes.py::test_code_quantity_and_keyword_classes[EC-K1*]", ""),
    _c("TC-009", "REQ-07", "Unit", "EP", _PRE_W, _STEP_P, "lấy A12 2 cái (EC-K2, từ yếu)", "needs_clarification + uncertain_intent", W + "test_equivalence_classes.py::test_code_quantity_and_keyword_classes[EC-K2*]", ""),
    _c("TC-010", "REQ-25", "Unit", "EP", _PRE_W, _STEP_P, "Chốt A12 size M hay XL 1 cái (EC-S5)", "needs_clarification + missing_size", W + "test_equivalence_classes.py::test_several_attribute_values_must_not_pick_one[EC-S5 hai size n*]", ""),
    _c("TC-011", "REQ-26", "Unit", "EP", _PRE_W, _STEP_P, "màu không dấu: mau den (EC-C5)", "color = đen", W + "test_equivalence_classes.py::test_unaccented_color_class[EC-C5*]", ""),
    _c("TC-012", "REQ-24", "Unit", "EP", _PRE_W, "So kết quả cặp có dấu / không dấu", "chot a12 2 ↔ chốt a12 2", "Cùng decision, cùng reason_codes", W + "test_accent_free.py::test_compact_form_decision_matches_accented_twin", ""),
    # ---- AI Worker: giá trị biên (TEST_PLAN C.3) ----
    _c("TC-013", "REQ-23", "Unit", "BVA", _PRE_W, _STEP_P, "số lượng 0 (min-1)", "invalid_quantity", W + "test_boundaries.py::test_quantity_boundaries[min-1*]", ""),
    _c("TC-014", "REQ-23", "Unit", "BVA", _PRE_W, _STEP_P, "số lượng 1 (min)", "purchase_candidate, quantity 1", W + "test_boundaries.py::test_quantity_boundaries[min: 1*]", ""),
    _c("TC-015", "REQ-23", "Unit", "BVA", _PRE_W, _STEP_P, "số lượng 100 (max)", "purchase_candidate, quantity 100", W + "test_boundaries.py::test_quantity_boundaries[max: 100*]", ""),
    _c("TC-016", "REQ-23", "Unit", "BVA", _PRE_W, _STEP_P, "số lượng 101 (max+1, D-16)", "invalid_quantity", W + "test_boundaries.py::test_quantity_boundaries[max+1*]", ""),
    _c("TC-017", "REQ-23", "Unit", "BVA", _PRE_W, _STEP_P, "số 101 chữ số", "invalid_quantity, không treo", W + "test_boundaries.py::test_quantity_boundaries[101 digits*]", ""),
    _c("TC-018", "REQ-03", "Unit", "BVA", _PRE_W, _STEP_P, "comment dài 1 / 999 / 1000 ký tự (biên Commerce)", "Xử lý bình thường", W + "test_boundaries.py::test_comment_length_up_to_commerce_limit", ""),
    _c("TC-019", "REQ-13", "Unit", "BVA", _PRE_W, _STEP_P, "comment ~10 000 ký tự", "Xong dưới 2 s, không treo regex", W + "test_boundaries.py::test_comment_ten_times_commerce_limit_stays_fast", ""),
    _c("TC-020", "REQ-22", "Unit", "BVA", _PRE_W, "Gọi is_supported_product_code", "mã dài 50 / 51 ký tự", "50 hợp lệ; 51 ngoài luật", W + "test_product_code_rule.py::test_rule_boundaries", ""),
    _c("TC-021", "REQ-23", "Unit", "BVA", _PRE_W, "Gọi apply_decision với intent đã có quantity", "quantity 0, -1, 101, True, 1, 100", "Ngoài 1..100 → quantity=null (D-17)", W + "test_boundaries.py::test_invalid_quantity_is_not_shipped_in_intent", ""),
    _c("TC-022", "REQ-07", "Unit", "BVA", _PRE_W, _STEP_P, "từ mạnh + mã (thiếu trường thứ hai)", "confidence low (ngay dưới ngưỡng high)", W + "test_boundaries.py::test_regex_confidence_threshold", ""),
    # ---- AI Worker: bảng quyết định apply_decision (TEST_PLAN C.4) ----
    _c("TC-023", "REQ-08", "Unit", "DT", _PRE_W, "apply_decision(intent, quantity_issue)", "R1: has_intent=F", "no_purchase + no_purchase_intent", W + "test_decision_table.py::test_apply_decision_table[R1]", ""),
    _c("TC-024", "REQ-08", "Unit", "DT", _PRE_W, "apply_decision(intent, quantity_issue)", "R2: mã có, qty 2, high", "purchase_candidate, reason_codes rỗng", W + "test_decision_table.py::test_apply_decision_table[R2]", ""),
    _c("TC-025", "REQ-08", "Unit", "DT", _PRE_W, "apply_decision(intent, quantity_issue)", "R3: mã None, qty 2, high", "needs_clarification + missing_product_code", W + "test_decision_table.py::test_apply_decision_table[R3]", ""),
    _c("TC-026", "REQ-23", "Unit", "DT", _PRE_W, "apply_decision(intent, quantity_issue)", "R7: qty 101, high", "needs_clarification + invalid_quantity", W + "test_decision_table.py::test_apply_decision_table[R7]", ""),
    _c("TC-027", "REQ-08", "Unit", "DT", _PRE_W, "apply_decision(intent, quantity_issue)", "R9: đủ mã + qty, confidence low", "needs_clarification + uncertain_intent", W + "test_decision_table.py::test_apply_decision_table[R9]", ""),
    _c("TC-028", "REQ-08", "Unit", "DT", _PRE_W, "apply_decision(intent, quantity_issue)", "R12: mã None, quantity_issue=ambiguous", "ambiguous_quantity + missing_product_code (không thêm uncertain_intent)", W + "test_decision_table.py::test_apply_decision_table[R12]", ""),
    _c("TC-029", "REQ-08", "Unit", "DT", _PRE_W, "Chạy cả 13 cột", "R1..R13", "Chỉ R2 ra purchase_candidate", W + "test_decision_table.py::test_only_one_column_allows_an_order", ""),
    # ---- AI Worker: CFG đường cơ sở (docs/20-test-design/cfg, M11.4) ----
    _c("TC-030", "REQ-23", "Unit", "CFG", _PRE_W, "_validate_number đường P1 (fullmatch thất bại)", "Chốt A12 1.5 cái", "invalid_quantity", W + "test_quantity_validation.py::test_uncertain_quantity_never_becomes_a_candidate_or_calls_ai[Ch\\u1ed1t A12 1.5 c\\xe1i*]", ""),
    _c("TC-031", "REQ-23", "Unit", "CFG", _PRE_W, "_validate_number đường P2 (> 100 chữ số)", "số 101 chữ số", "invalid_quantity", W + "test_boundaries.py::test_quantity_boundaries[101 digits*]", ""),
    _c("TC-032", "REQ-23", "Unit", "CFG", _PRE_W, "_validate_number đường P3 (value <= 0)", "Chốt A12 0 cái", "invalid_quantity", W + "test_quantity_validation.py::test_uncertain_quantity_never_becomes_a_candidate_or_calls_ai[Ch\\u1ed1t A12 0 c\\xe1i*]", ""),
    _c("TC-033", "REQ-23", "Unit", "CFG", _PRE_W, "_validate_number đường P4 (số dương hợp lệ)", "Chốt A12 2 cái", "quantity 2", W + "test_quantity_validation.py::test_explicit_quantity_is_preserved[Ch\\u1ed1t A12 2 c\\xe1i-2]", ""),
    _c("TC-034", "REQ-15", "Unit", "CFG", "pytest, Lambda handler với processor giả", "_failure_kind: error_type thuộc nhóm input / tạm thời / kỹ thuật", "invalid_type, ai_timeout, ai_configuration…", "invalid_input / transient / technical (đường None, unexpected: xem cfg/)", W + "test_lambda_handler.py::test_classified_errors_keep_existing_codes", ""),
    # ---- AI Worker: contract, transport, privacy, package ----
    _c("TC-035", "REQ-01", "Unit", "EP", _PRE_W, "process_comment_event(event)", "event_type sai", "status=error, error_type=invalid_event", W + "test_process_comment.py::test_wrong_event_type_returns_error", ""),
    _c("TC-036", "REQ-02", "Unit", "EP", _PRE_W, "process_comment_event(event)", "schema_version = true", "status=error (bool không phải int)", W + "test_process_comment.py::test_bool_true_fails_schema_version", ""),
    _c("TC-037", "REQ-04", "Unit", "EP", _PRE_W, "process_comment_event(event)", "occurred_at không múi giờ", "status=error", W + "test_process_comment.py::test_missing_timezone_returns_error", ""),
    _c("TC-038", "REQ-06", "Unit", "EP", "pytest, AI giả lập đếm lượt gọi", "Gửi comment phủ định / câu hỏi / điều kiện", "không lấy A12; A12 còn không?; nếu rẻ thì chốt", "Không gọi AI, không ra đơn", W + "test_intent_decision.py::test_guarded_language_never_calls_ai", ""),
    _c("TC-039", "REQ-11", "Unit", "EP", "pytest, gemini_rest ném AIRestFallbackError", "process_comment_event(use_ai=True)", "Chốt A12 2 cái + AI lỗi tạm thời", "Không bao giờ purchase_candidate", W + "test_ai_unavailable.py::test_fallback_error_is_never_purchase_candidate", ""),
    _c("TC-040", "REQ-15", "Unit", "EP", "pytest, batch SQS 3 record", "lambda_handler.handler(batch)", "1 record hỏng giữa 2 record tốt", "batchItemFailures chỉ chứa messageId hỏng", W + "test_lambda_handler.py::test_mixed_batch_reports_only_failures_and_continues", ""),
    _c("TC-041", "REQ-16", "Unit", "EP", "pytest, SQS client giả", "handler với COMMERCE_RESULT_QUEUE_URL", "event hợp lệ", "Gửi ai-worker.intent-result v1 đúng nội dung", W + "test_lambda_handler.py::test_configured_result_queue_receives_versioned_result_with_exact_content", ""),
    _c("TC-042", "REQ-16", "Unit", "BVA", "pytest, bản sao schema zod Commerce", "Kiểm envelope với schema bên nhận", "qty 101 / 0 / -3", "Envelope hợp lệ theo schema Commerce (quantity=null)", W + "test_contracts.py::test_lambda_intent_result_satisfies_commerce_schema", ""),
    _c("TC-043", "REQ-18", "Unit", "EP", "pytest, caplog", "Chạy mọi nhánh gọi AI", "comment chứa chuỗi đánh dấu", "Log không chứa nội dung comment", W + "test_log_privacy.py::test_processor_ai_paths_never_log_comment", ""),
    _c("TC-044", "REQ-20", "Package", "EP", "Dựng ZIP vào thư mục tạm", "Import ZIP trong interpreter cô lập, không site-packages", "lambda.zip", "Chạy được, không mạng", W + "test_lambda_package.py::test_zip_import_and_execution_without_site_packages_or_network", ""),
    _c("TC-045", "REQ-21", "Integration", "EP", "Có GEMINI_API_KEY giả", "read_example.py --offline", "fixture contract", "Không gọi AI", W + "test_local_cli.py::test_offline_mode_never_calls_ai_with_key_present", ""),
    _c("TC-046", "REQ-14", "Unit", "EP", "AI_WORKER_USE_AI=true", "handler(batch)", "event hợp lệ", "processor nhận use_ai=True", W + "test_lambda_handler.py::test_handler_passes_use_ai_true_when_configured", ""),
    _c("TC-047", "REQ-12", "Unit", "EP", "GEMINI_MAX_RETRIES=3", "Gọi Gemini client", "giá trị ngoài 0/1/2", "ai_configuration trước khi gọi HTTP", W + "test_gemini_retry_config.py::test_invalid_retry_configuration_fails_before_http", ""),
    _c("TC-048", "REQ-17", "Unit", "EP", "SQS giả", "sqs_worker xử lý 1 message", "event hợp lệ", "Chỉ xoá input sau khi gửi kết quả", W + "test_sqs_worker.py::test_input_is_deleted_only_after_result_send", ""),
    _c("TC-049", "REQ-27", "Unit", "EP", "Đọc Dockerfile + entrypoint", "Chạy entrypoint với --allow-ai", "--allow-ai", "Bị từ chối trước khi xử lý", W + "test_docker_offline.py::test_user_allow_ai_is_rejected_before_processing", ""),
    _c("TC-050", "REQ-14", "Perf", "—", "Máy local, use_ai=False", "Đo process_comment_event trên ~10 000 comment fixture (scripts/bench_offline.py)", "fixture worker", "Báo p50/p95/p99, comment/giây (không có ngưỡng HTTP)", "docs/30-test-execution/perf/worker-bench-offline.json", "p50 0.362 ms, p95 1.047 ms, p99 2.573 ms, 2157 comment/s (đo 2026-12-20, máy local)"),
    # ---- Commerce ----
    _c("TC-051", "REQ-C01", "API", "EP", "Supertest, phiên tồn tại", "POST /api/livestreams/:id/comments không Bearer", "không token", "401", C + "api/livestreams/livestream-comments.api.test.ts::trả về 401 Unauthorized nếu chưa đăng nhập (thiếu Bearer token)", ""),
    _c("TC-052", "REQ-C01", "API", "EP", "Phiên status=scheduled", "POST comment", "nội dung hợp lệ", "400", C + "api/livestreams/livestream-comments.api.test.ts::trả về 400 nếu gửi bình luận vào phiên chưa bắt đầu (status: scheduled)", ""),
    _c("TC-053", "REQ-C01", "API", "EP", "Phiên status=ended", "POST comment", "nội dung hợp lệ", "400", C + "api/livestreams/livestream-comments.api.test.ts::trả về 400 nếu gửi bình luận vào phiên đã kết thúc (status: ended)", ""),
    _c("TC-054", "REQ-C01", "API", "EP", "Phiên status=live, đã đăng nhập", "POST comment", "Chốt A12 2 cái", "201, comment.created được đẩy vào SQS (giả)", C + "api/livestreams/livestream-comments.api.test.ts::cho phép gửi bình luận và đẩy sự kiện comment.created vào SQS khi phiên đang phát sóng (status: live)", ""),
    _c("TC-055", "REQ-C02", "Unit", "BVA", "—", "evaluateCommentForSqs", "comment 1 ký tự / rỗng", "Bị lọc (too_short)", C + "unit/livestreams/comment-prefilter.util.test.ts::từ chối comment chỉ có 1 ký tự hoặc rỗng", ""),
    _c("TC-056", "REQ-C02", "Unit", "BVA", "—", "evaluateCommentForSqs", "comment 2 ký tự mang mã (c1, m2)", "Được gửi", C + "unit/livestreams/comment-prefilter.util.test.ts::chấp nhận comment ngắn 2 ký tự mang mã hàng (c1, m2)", ""),
    _c("TC-057", "REQ-C02", "Unit", "BVA", "Đồng hồ giả", "Gửi 2 comment giống nhau", "cùng user, cách nhau < 2 s", "Comment thứ hai bị chặn (duplicate_flood)", C + "unit/livestreams/comment-prefilter.util.test.ts::chặn bình luận trùng lặp từ cùng 1 user trong 2 giây", ""),
    _c("TC-058", "REQ-C03", "Unit", "EP", "pg giả", "AiResultProcessor.process", "decision no_purchase / needs_clarification", "REJECTED kèm lý do, không tạo đơn", C + "unit/orders/consume-ai-results.test.ts::non-purchase decisions are recorded as rejected with a reason, never as an order", ""),
    _c("TC-059", "REQ-C03", "Unit", "EP", "pg giả", "AiResultProcessor.process", "mã không có trong phiên", "SKU_NOT_FOUND, không giao lại", C + "unit/orders/consume-ai-results.test.ts::an unknown or ambiguous SKU is recorded as SKU_NOT_FOUND instead of retrying forever", ""),
    _c("TC-060", "REQ-C03", "Integration", "EP", "commerce_test_db đã migrate", "AiResultProcessor.process với DB thật", "purchase_candidate, SKU còn hàng", "1 đơn nháp, không giữ tồn; giữ khi khách xác nhận", C + "integration/orders/consume-ai-results.integration.test.ts::resolves a livestream SKU, creates one draft without holding stock, then holds on confirmation", ""),
    _c("TC-061", "REQ-C04", "Integration", "DT", "DB test đã migrate; golden file từ worker", "AiResultsConsumerJob.processSingleMessage với output thật của worker (golden), DB thật", "Chốt A12 size M hay XL 1 cái → needs_clarification + missing_size; A12 có biến thể Size M, Size XL", "Không tạo đơn, không đi đường self-heal (TD-18 đã sửa ở M11.7)", C + "integration/orders/ai-worker-golden.integration.test.ts::several-sizes: creates no order", ""),
    _c("TC-062", "REQ-C05", "Unit", "EP", "pg giả", "AiResultProcessor.process", "body sai schema (quantity 101) có ID hợp lệ", "REJECTED INVALID_AI_RESULT, không ném lỗi, log không chứa nội dung", C + "unit/orders/invalid-ai-result.test.ts::sai schema nhưng đọc được ID: ghi REJECTED INVALID_AI_RESULT, không ném lỗi, log không chứa nội dung", ""),
    _c("TC-063", "REQ-C06", "Integration", "EP", "commerce_test_db", "POST draft order 2 lần cùng Idempotency-Key", "cùng key", "Không tạo đơn mới, không cộng dồn", C + "integration/orders/create-draft-order.integration.test.ts::gửi lại cùng Idempotency-Key không tạo đơn mới, không cộng dồn", ""),
    _c("TC-064", "REQ-C06", "Integration", "BVA", "commerce_test_db", "POST draft order", "quantity 0 / -1 / 101", "Bị chặn ở schema", C + "integration/orders/create-draft-order.integration.test.ts::số lượng vô lý (*", ""),
    _c("TC-065", "REQ-C06", "Integration", "EP", "commerce_test_db", "POST draft order", "thiếu Idempotency-Key", "400", C + "integration/orders/create-draft-order.integration.test.ts::thiếu header Idempotency-Key trả 400", ""),
    _c("TC-066", "REQ-C07", "Integration", "BVA", "Tồn = 1", "20 request giữ tồn song song", "20 × qty 1", "Đúng 1 thành công", C + "integration/orders/inventory-hold.integration.test.ts::KHÔNG BÁN VƯỢT KHO: tồn 1, 20 request song song, đúng 1 thắng", ""),
    _c("TC-067", "REQ-C08", "Integration", "BVA", "commerce_test_db", "submit purchase request", "confidence = 0.5", "Vào hàng đợi, không bị loại", C + "integration/orders/purchase-request.integration.test.ts::đúng 0.5 thì vào hàng đợi chứ không bị loại", ""),
    _c("TC-068", "REQ-C08", "Integration", "BVA", "commerce_test_db", "submit purchase request", "confidence = 0.85", "Chốt đơn (ngưỡng là >=)", C + "integration/orders/purchase-request.integration.test.ts::ngưỡng là >= chứ không phải >", ""),
    _c("TC-069", "REQ-C09", "Integration", "BVA", "REVIEW_QTY_THRESHOLD mặc định", "submit với qty đúng ngưỡng", "qty = ngưỡng", "Vẫn tự chốt", C + "integration/orders/order-guards.integration.test.ts::đúng ngưỡng thì vẫn tự chốt", ""),
    _c("TC-070", "REQ-C10", "API", "EP", "Supertest", "POST /api/auth/register rồi login", "email, mật khẩu hợp lệ", "Đăng ký + đăng nhập thành công", C + "api/auth/auth.api.test.ts::AUTH-001 - registers and logs in through the existing API contract", ""),
    _c("TC-071", "REQ-C10", "API", "EP", "Supertest", "POST /api/auth/login", "sai mật khẩu / input sai", "Bị từ chối", C + "api/auth/auth.api.test.ts::AUTH-002 - rejects invalid input and incorrect credentials", ""),
    _c("TC-072", "REQ-C11", "Unit", "EP", "Request giả", "merchant middleware", "không auth, không header", "400", C + "unit/middleware/merchant.middleware.test.ts::rejects with 400 when neither auth nor header provides a valid merchantId", ""),
    _c("TC-073", "REQ-C12", "Integration", "EP", "Đơn ở trạng thái nháp", "Tạo khoản thu", "đơn NHÁP", "Bị từ chối", C + "integration/payments/payment.integration.test.ts::đơn NHÁP chưa thu được tiền", ""),
    _c("TC-074", "REQ-C13", "Unit", "EP", "Spy mọi console.*", "Gửi comment bị lọc (no_purchase_signal)", "comment chứa chuỗi đánh dấu", "Log không chứa nội dung comment, chỉ có commentId", C + "unit/privacy/comment-log-privacy.test.ts::chat thường bị lọc (no_purchase_signal): dòng [CommentFilter] chỉ có id", ""),
    _c("TC-075", "REQ-C14", "Perf", "—", "Commerce + Postgres local, phiên live", "k6 load 20 VU × 2 phút mỗi kịch bản", "GET products, GET/POST comments", "http_req_failed < 1%, p(95) < 500 ms", "docs/30-test-execution/perf/k6-load-summary.json", "57 455 request, 0 lỗi; p95: products 245.52 ms, GET comments 178.03 ms, POST comments 340.63 ms; 7/7 ngưỡng đạt"),
    # ---- Web (Playwright, API được stub) ----
    _c("TC-076", "REQ-W01", "UI", "EP", "Build production, API stub", "Mở /confirm/<token>, xác nhận, chọn chuyển khoản", "đơn hợp lệ", "Đơn xác nhận, bắt đầu chuyển khoản thử", UI + "customer-confirmation.spec.ts::customer confirms an order and starts a test bank transfer", ""),
    _c("TC-077", "REQ-W02", "UI", "EP", "API stub", "Mở hàng chờ duyệt", "1 đề nghị bị giữ", "Thấy comment gốc và lý do", UI + "review-queue.spec.ts::review queue shows the original comment and why it was held back", ""),
    _c("TC-078", "REQ-W03", "UI", "EP", "API stub", "Đăng nhập chủ shop", "tài khoản shop", "Mở dashboard người bán", UI + "auth.spec.ts::shop owner login opens the merchant dashboard", ""),
    _c("TC-079", "REQ-W04", "UI", "EP", "API stub", "Mở danh sách đơn, lọc theo trạng thái", "nhiều đơn", "Lọc đúng, bố cục không tràn", UI + "orders.spec.ts::order list filters by status and keeps the layout inside the viewport", ""),
    _c("TC-080", "REQ-W05", "E2E", "EP", "Commerce :8100 + Postgres local, không stub", "Đăng ký qua UI → đăng nhập qua UI → refresh token với API thật", "email mới mỗi lượt", "201/200, role customer, refresh được backend chấp nhận; 3 lượt liên tiếp pass", "apps/web/e2e/auth-real.spec.ts::customer registers, logs in and receives tokens the real API accepts", ""),
]
