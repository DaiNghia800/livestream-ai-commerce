# Dàn ý báo cáo: Project 1 — AI Worker trong hệ thống Livestream AI Commerce

Dàn ý, không phải bài viết. Mỗi mục gồm: **Trình bày** (ý cần viết), **Bằng chứng** (số liệu, commit, file), **Hình/bảng** (kèm Mermaid nếu là sơ đồ), **Vấn đáp** (câu giảng viên có thể hỏi). Phần phân tích do tác giả tự viết. Phần kiểm thử chi tiết nằm ở [KIEM_THU.md](KIEM_THU.md); ở đây chỉ dẫn số chốt.

Nguồn: [ARCHITECTURE.md](../00-overview/ARCHITECTURE.md), [PROGRESS.md](../90-project/PROGRESS.md), [DEFECTS.md](../40-defects/DEFECTS.md), [TEST_PLAN.md](../10-test-plan/TEST_PLAN.md), [docs/TECH_DEBT.md](../40-defects/TECH_DEBT.md), [CLAUDE.md](../../CLAUDE.md), [AGENTS.md](../../AGENTS.md), [.github/workflows/ci.yml](../../.github/workflows/ci.yml).

---

## Chương 1. Bài toán

**Trình bày**
- Bối cảnh: bán hàng qua livestream, khách chốt đơn bằng comment tự do tiếng Việt (có dấu / không dấu, viết tắt: "chốt A12 2 cái size M").
- Vấn đề: người bán không đọc kịp; đọc sai thì tạo đơn sai, giữ hàng sai.
- Mục tiêu AI Worker: phân loại mỗi comment thành `no_purchase` / `needs_clarification` / `purchase_candidate` kèm `reason_codes`, đủ chắc để Commerce tạo đơn nháp, còn lại thì hỏi lại khách.
- Ràng buộc nghiệp vụ cốt lõi: AI không tự cho phép tạo đơn; thiếu bằng chứng thì hỏi lại; không log nội dung comment; Commerce vẫn kiểm SKU, giá, tồn kho.
- Phạm vi cá nhân: service `services/ai-worker` (Python, Lambda) + phối hợp hợp đồng với Commerce.

**Bằng chứng**
- CLAUDE.md gốc, mục "AI Worker"; ARCHITECTURE.md mục 1.
- Ví dụ đầu vào: [contracts/examples/comment-created.v1.json](../../contracts/examples/comment-created.v1.json); [examples/](../../services/ai-worker/examples) (ca demo, ca smoke).

**Hình/bảng**
- Bảng 5–6 comment mẫu → decision → reason (lấy từ TEST_PLAN phụ lục C.2).

**Vấn đáp**
- Vì sao không để AI quyết toàn bộ mà còn regex + guard?
- `needs_clarification` có làm mất đơn không? Đánh đổi giữa bỏ sót và tạo đơn sai?
- Vì sao kết quả `purchase_candidate` vẫn chưa phải là đơn?

---

## Chương 2. Kiến trúc

### 2.1 Kiến trúc tổng thể hệ thống

**Trình bày**
- Monorepo: `apps/web` (Next.js), `services/commerce` (Express, sở hữu `commerce_db`), `services/ai-worker` (Python Lambda, không DB), `services/realtime` (chưa triển khai), `contracts/`.
- Ranh giới service: worker chỉ nói chuyện với Commerce qua SQS; không truy cập DB chung.
- Commerce dùng transactional outbox; realtime chưa có nên outbox chỉ log.

**Bằng chứng**
- CLAUDE.md gốc, bảng Layout và mục Architecture.

**Hình**
```mermaid
flowchart LR
    U["Khách / Người bán<br/>(trình duyệt)"] --> WEB["apps/web<br/>Next.js 16"]
    WEB -->|REST /api| COM["services/commerce<br/>Express + PostgreSQL"]
    COM --> DB[("commerce_db")]
    COM -->|comment.created v1| Q1[["SQS comments"]]
    Q1 --> AIW["services/ai-worker<br/>AWS Lambda (Python)"]
    AIW -->|ai-worker.intent-result v1| Q2[["SQS kết quả"]]
    Q2 --> COM
    AIW -.chỉ khi cho phép.-> GEM["Gemini API"]
    COM -.outbox, chưa có nơi nhận.-> RT["services/realtime<br/>(chưa triển khai)"]
```

**Vấn đáp**
- Vì sao worker không gọi thẳng API Commerce mà đi qua SQS?
- Worker không có DB thì dedupe khi SQS giao lại ở đâu? (Commerce, theo `event_id`.)
- Vì sao chọn Lambda thay vì container chạy liên tục?

### 2.2 Kiến trúc bên trong AI Worker

**Trình bày**
- Lõi domain thuần `process_comment_event` không biết transport; hai transport: `lambda_handler` (production) và `sqs_worker` (local).
- Pipeline: validate → `guard_comment` → regex → AI (chỉ khi confidence thấp và được phép) → `apply_decision`.
- Lambda ZIP chỉ stdlib, 10 module trong `MODULES`; client AI trong ZIP là `gemini_rest` (urllib).
- Bảng `error_type` → hành vi (input lỗi, lỗi AI tạm thời, cấu hình/xác thực, `ai_unavailable`).

**Bằng chứng**
- ARCHITECTURE.md mục 2 (bảng module, cột ZIP), mục 3, mục 5; [scripts/build_lambda_zip.py](../../services/ai-worker/scripts/build_lambda_zip.py).
- ZIP 25 100 byte nén / 67 005 byte chưa nén (Nhật ký M5.2).
- `test_architecture_doc.py` giữ tài liệu khớp code.

**Hình**
```mermaid
flowchart TB
    subgraph Transport
        LH["lambda_handler.py"]
        SW["sqs_worker.py (local)"]
        CLI["read_example.py / smoke_gemini.py"]
    end
    subgraph Core["Lõi (trong ZIP)"]
        PC["process_comment.py"] --> PI["parse_intent.py"]
        PI --> IP["intent_policy.py"]
        PI --> QP["quantity_parser.py"]
        PI --> PCD["product_codes.py"]
        PI --> CAT["catalog.py"]
        IP --> PCD
    end
    subgraph AI["Client AI"]
        GR["gemini_rest.py (ZIP)"]
        GC["gemini_client.py (SDK, local)"]
        OC["openai_client.py (local)"]
    end
    LH --> PC
    SW --> PC
    CLI --> PC
    PI -.lười.-> GR
    PI -.lười.-> GC
    PI -.lười.-> OC
```

**Vấn đáp**
- Vì sao tách lõi domain khỏi transport? Lợi ích cụ thể cho kiểm thử?
- Vì sao ZIP không được có thư viện bên thứ ba? Hệ quả với client Gemini (D-01)?
- Local và Lambda xử lý cùng một lỗi AI khác nhau thế nào (ARCHITECTURE mục 5)?

---

## Chương 3. Luồng dữ liệu

**Trình bày**
- Luồng chính: khách comment → Commerce lưu, phát `comment.created` → SQS → Lambda (batch) → kết quả `ai-worker.intent-result` → SQS → Commerce consumer → purchase request / đơn nháp + giữ hàng → hiển thị cho khách.
- At-least-once: publish trước, xác nhận sau; Commerce dedupe theo `event_id`.
- Xử lý lỗi theo record: `batchItemFailures` theo `messageId`, lỗi một record không làm hỏng batch; lỗi cấp batch thì cả batch giao lại.
- Envelope không mang `error_type` → Commerce không phân biệt fallback `ai_unavailable`.
- Hai consumer song song ở Commerce (TD-07) và rủi ro TD-18.

**Bằng chứng**
- ARCHITECTURE.md mục 4.1, 4.2; [lambda_handler.py](../../services/ai-worker/lambda_handler.py); TD-07, TD-18.
- Test: `test_lambda_handler.py::test_mixed_batch_reports_only_failures_and_continues`, `test_sqs_worker.py::test_input_is_deleted_only_after_result_send`.

**Hình**
```mermaid
sequenceDiagram
    autonumber
    participant K as Khách
    participant C as Commerce
    participant QI as SQS comments
    participant L as Lambda AI Worker
    participant G as Gemini (tuỳ chọn)
    participant QO as SQS kết quả
    K->>C: POST comment "Chốt A12 2 cái"
    C->>QI: comment.created v1 (event_id)
    QI->>L: batch Records[]
    L->>L: validate → guard → regex
    opt confidence low và AI_WORKER_USE_AI=true
        L->>G: gemini_rest (1 request)
        G-->>L: intent JSON hoặc lỗi → fallback regex
    end
    L->>L: apply_decision
    L->>QO: ai-worker.intent-result v1
    L-->>QI: batchItemFailures (chỉ record lỗi)
    QO->>C: consumer đọc kết quả
    C->>C: dedupe event_id, resolve SKU, giá, tồn kho
    C-->>K: đơn nháp hoặc câu hỏi lại
```

**Vấn đáp**
- Nếu Lambda chết sau khi publish nhưng trước khi xác nhận thì sao?
- Message hỏng (JSON sai) có bị giao lại mãi không? Vai trò DLQ (TD-13)?
- Vì sao payload mang trạng thái hiện tại thay vì delta?

---

## Chương 4. Quyết định kiến trúc (ADR-01..04) và đánh đổi

**Trình bày** (mỗi ADR: bối cảnh → quyết định → được gì → mất gì → trạng thái)
- **ADR-01** `gemini_rest` lỗi tạm thời → fallback regex, không bao giờ ra `purchase_candidate`. Được: trả lời nhanh, không tạo đơn sai khi AI vắng (D-04). Mất: khách bị hỏi lại; local/Lambda khác hành vi. Duyệt 2026-12-12, `73ab382`, `5d73e77`, PR #90.
- **ADR-02** Bỏ cache kết quả Gemini. Được: không lẫn kết quả giữa hai phiên (D-03). Mất: nhiều request hơn, dễ chạm rate limit (TD-12). `941c89f`, PR #90.
- **ADR-03** Guard-first: guard + regex quyết trước, AI chỉ nhận phần còn lại. Được: rẻ, dễ đoán, khớp CLAUDE.md. Mất: câu hợp lệ nhưng diễn đạt lạ bị hỏi lại. Kèm bảng đánh đổi luật mã D-13 (bỏ sót mã thật — Cao vs nhận nhầm từ thường — Thấp). Duyệt 2026-12-16, `672cf35`, `a471c04`.
- **ADR-04** (ĐỀ XUẤT, chưa duyệt) Commerce đẩy danh sách mã của phiên trong `comment.created` v2 (push) thay vì Lambda gọi API (pull). So sánh hạ tầng, độ trễ, kích thước payload (~36 KB cho 200 SKU × 3 mã), nhất quán. Chờ chủ Commerce → mốc M10.

**Bằng chứng**
- ARCHITECTURE.md mục 6 (ADR đủ 3 phần + link commit; test `test_every_adr_links_to_a_commit_or_pr`).

**Hình/bảng**
- Bảng tổng hợp:

  | ADR | Vấn đề | Chọn | Được | Mất | Trạng thái |
  |---|---|---|---|---|---|
  | 01 | AI lỗi tạm thời trên Lambda | fallback regex + hạ mức | không tạo đơn sai, nhanh | hỏi lại nhiều hơn | đã duyệt |
  | 02 | cache lẫn phiên | bỏ cache | đúng dữ liệu | chi phí, rate limit | đã merge |
  | 03 | AI-first vs guard-first | guard-first | rẻ, dễ đoán | kém linh hoạt | đã duyệt |
  | 04 | worker không biết mã thật | push mã trong v2 | không cần mạng tới Commerce | đổi contract, payload lớn hơn | đề xuất |

- Bảng pull vs push của ADR-04 (ARCHITECTURE mục 6, nguyên bản).
- Sơ đồ ADR-01:
```mermaid
flowchart TD
    A["gemini_rest gọi 1 lần"] --> B{"Lỗi?"}
    B -->|không| OK["kết quả AI → đối chiếu bằng chứng → apply_decision"]
    B -->|"timeout / network / 429 / 5xx / JSON sai"| F["AIRestFallbackError"]
    B -->|"401/403, cấu hình"| E["ném lên: status=error"]
    F --> R["kết quả regex"]
    R --> H{"purchase_candidate?"}
    H -->|có| D["hạ xuống needs_clarification<br/>+ uncertain_intent, error_type=ai_unavailable"]
    H -->|không| K["giữ nguyên + ai_unavailable"]
```

**Vấn đáp**
- ADR-01: tại sao không retry như client SDK? (Chi phí, độ trễ, DLQ chưa xác minh.)
- ADR-03: khi nào nên chuyển sang AI-first? Cần thay đổi gì?
- ADR-04: nếu Commerce từ chối, phương án dự phòng là gì? Push có rủi ro nhất quán nào?

---

## Chương 5. Quy trình làm việc

**Trình bày**
- Kế hoạch theo mốc M0–M10 trong PROGRESS.md; mỗi task ≤ 1 buổi, có "Xong khi" kiểm chứng được; mốc **[cần duyệt]** không tự làm.
- Nhánh theo mốc: `feat/ai-worker-m<N>-<tên>` tạo từ `origin/dev` mới nhất → PR vào `dev` → leader review → merge → `dev` vào `main`.
- Conventional Commits (commitlint trong CI, giới hạn type).
- CI 6 job chạy trên mọi PR/push vào `dev`/`main`; chỉ merge khi đủ 6 job xanh.
- Merge bằng **merge commit** (không squash): giữ từng commit để dẫn chứng hash trong DEFECTS/ADR (hash sửa lỗi vẫn tồn tại sau merge).
- Ghi chép: PROGRESS.md (trạng thái + Nhật ký có số liệu test), DEFECTS.md, TECH_DEBT.md, ADR.

**Bằng chứng**
- PR đã merge của ai-worker:

  | PR | Mốc | Merge commit |
  |---|---|---|
  | #90 | M0 Gemini REST + fallback | `1fdc03d` |
  | #91 | Tạo PROGRESS/TEST_PLAN/DEFECTS + slash command | `a35c681` |
  | #93 | `/next`: nhánh theo mốc, PR vào dev | `246eb4a` |
  | #94 | M1 Architecture | `5c89ff8` |
  | #97 | M2 Test plan, D-10, ADR-03 | `a52a48d` |
  | #98 | M3 Hộp đen | `484bad3` |
  | #99 | M4 Hộp trắng | `5bb6777` |
  | #100 | M5 Contract + ZIP, D-20 | `359afe4` |
  | #101 | M7 Số liệu báo cáo | `185d8b2` |

- PR #92 (tách CLAUDE.md, sửa D-08) vẫn mở.
- [.github/workflows/ci.yml](../../.github/workflows/ci.yml); commitlint config ở gốc repo.
- Lệnh kiểm: `git log --merges --oneline --first-parent dev`.

**Hình**
- Nhánh theo mốc:
```mermaid
gitGraph
    commit id: "main"
    branch dev
    commit id: "dev"
    branch feat/ai-worker-gemini-urllib
    commit id: "M0"
    checkout dev
    merge feat/ai-worker-gemini-urllib id: "#90 1fdc03d"
    branch feat/ai-worker-m1-architecture
    commit id: "M1"
    checkout dev
    merge feat/ai-worker-m1-architecture id: "#94 5c89ff8"
    branch feat/ai-worker-m2-test-plan
    commit id: "M2"
    checkout dev
    merge feat/ai-worker-m2-test-plan id: "#97 a52a48d"
    branch feat/ai-worker-m3-blackbox
    commit id: "M3"
    checkout dev
    merge feat/ai-worker-m3-blackbox id: "#98 484bad3"
    branch feat/ai-worker-m4-whitebox
    commit id: "M4"
    checkout dev
    merge feat/ai-worker-m4-whitebox id: "#99 5bb6777"
    branch feat/ai-worker-m5-contract
    commit id: "M5"
    checkout dev
    merge feat/ai-worker-m5-contract id: "#100 359afe4"
    branch feat/ai-worker-m7-report
    commit id: "M7"
    checkout dev
    merge feat/ai-worker-m7-report id: "#101 185d8b2"
```
  (Sơ đồ minh hoạ, rút gọn mỗi mốc còn một commit.)
- CI 6 job:
```mermaid
flowchart LR
    PR["PR / push vào dev, main"] --> J1["Commit message lint"]
    PR --> J2["Secret scan (Gitleaks)"]
    PR --> J3["Web — TypeScript & ESLint"]
    PR --> J4["Web — Playwright E2E"]
    PR --> J5["AI Worker — Pytest"]
    PR --> J6["Commerce — Vitest + coverage 90%"]
    J1 & J2 & J3 & J4 & J5 & J6 --> M{"6/6 xanh?"}
    M -->|có| MG["leader merge (merge commit)"]
    M -->|không| FIX["sửa trên nhánh mốc"]
```

**Vấn đáp**
- Vì sao merge commit thay vì squash? Nhược điểm (lịch sử rối hơn)?
- PR của ai-worker sao phải chờ cả job Web và Commerce xanh?
- CI không có gì (contract test gốc, Docker, deploy Lambda)? Rủi ro?

---

## Chương 6. Vai trò leader và phối hợp liên service

**Trình bày**
- Phân vai: người phát triển (viết test, ghi lỗi, mở PR) và leader (duyệt PR, quyết nghiệp vụ, duyệt mốc **[cần duyệt]**) — TEST_PLAN mục 11.
- Các quyết định leader đã ghi trong Nhật ký (mỗi quyết định có ngày):
  - Q1 guard-first (ADR-03), Q2 kiểm mã thật trong seed Commerce (2026-12-16).
  - D-13: phương án 1 (luật định dạng, chấp nhận nhận nhầm từ có gạch nối).
  - D-14: hỏi lại, không tách đơn; dùng reason có sẵn, không đổi contract.
  - D-17: phương án (a) `quantity = null`; D-18 → TD-19; M6 bị chặn; tiếp theo M7.
  - Đo lại mutation (D-20); xoá code chết (D-21).
- Nguyên tắc liên service: phát hiện lỗi ở service khác → đọc code (chỉ đọc), ghi TD có file/dòng, rủi ro, đề xuất, người phụ trách; **không sửa từ nhánh ai-worker**.
  - TD-16: Commerce log nội dung comment khi giả lập SQS (cùng loại D-10); kèm gợi ý test.
  - TD-17: Commerce giao lại mãi message sai schema (phát hiện khi làm D-16); worker chặn phía mình.
  - TD-18: Commerce self-heal biến "hỏi lại" thành đơn, job bật trên staging → nâng Cao 2026-12-17 sau khi đọc Terraform (chỉ đọc).
  - TD-19 / ADR-04: thay đổi `contracts/` dùng chung cần chủ Commerce đồng ý.
- Thay đổi worker được thiết kế để không đổi contract khi có thể (D-14 dùng lại reason có sẵn mà Commerce đã map).

**Bằng chứng**
- PROGRESS.md Nhật ký (các dòng "Leader: …"); TECH_DEBT.md TD-16..TD-19; ARCHITECTURE ADR-04.
- PROGRESS.md "Task tiếp theo": danh sách chờ chủ Commerce.

**Hình**
```mermaid
flowchart LR
    subgraph W["AI Worker (mình)"]
        D10["D-10 log comment"]
        D16["D-16 qty > 100"]
        D14["D-14 nhiều size/màu"]
        D18["D-18 example lệch"]
        D13["D-13 mã thật"]
    end
    subgraph C["Commerce (chủ service khác)"]
        TD16["TD-16 log comment"]
        TD17["TD-17 retry mãi"]
        TD18["TD-18 self-heal thành đơn"]
        TD19["TD-19 example contract"]
        A04["ADR-04 catalog_codes v2"]
    end
    D10 -.cùng loại.-> TD16
    D16 -.phát hiện.-> TD17
    D14 -.phát hiện.-> TD18
    D18 -.chuyển.-> TD19
    D13 -.giải triệt để.-> A04
    TD17 & TD18 --> M6["chặn M6"]
```

**Vấn đáp**
- Khi phát hiện lỗi nghiêm trọng ở service người khác, sao không sửa luôn cho nhanh?
- Mức Cao của TD-18 dựa trên bằng chứng gì? Phần nào chưa kiểm được (cần quyền AWS)?
- Làm sao đảm bảo quyết định của leader không bị "quên" ở mốc sau?

---

## Chương 7. Làm việc với AI agent

**Trình bày**
- Công cụ: Claude Code làm agent phát triển; con người giữ vai leader (duyệt, quyết, merge).
- Cơ chế kiểm soát:
  - Lệnh `/next`: làm liên tục task chưa xong; dừng ở **ĐIỂM DỪNG CỨNG** (aws, terraform, deploy, workflows, infra, migration, force push, secret) hoặc quyết định nghiệp vụ chưa rõ; không merge PR.
  - Lệnh `/wrap`: cập nhật PROGRESS.md + Nhật ký có số liệu test.
  - Luật "không báo test pass nếu chưa chạy"; mỗi task: test trước → code → chạy toàn bộ pytest → tự review diff → commit.
  - Tiêu chí "Xong khi" kiểm chứng bằng lệnh/commit, không bằng lời agent.
  - Mốc **[cần duyệt]** chặn agent tự mở rộng phạm vi.
- Lúc agent dừng đúng chỗ: M3.0 bước b (không có ngữ pháp ký tự từ Commerce → dừng hỏi), M3.1 (48 test đổi kết quả → dừng hỏi), M2.3 (Q1/Q2).
- Rủi ro đã gặp và bài học:
  - D-20: số 97.1% do agent đo không tái lập được → yêu cầu script một lệnh, báo số thô, đo lặp.
  - D-05: test viết để khớp code chứ không khớp môi trường thật.
  - TD-14: skip hàng loạt "TODO for refactor" (`f1d7437`) che lỗi D-07, D-10, D-11.
  - Tài liệu do agent viết có thể trôi khỏi code → test tài liệu (`test_architecture_doc.py`, `test_test_plan_doc.py`).
- Truy vết đóng góp: trailer `Co-Authored-By` trong commit.

**Bằng chứng**
- [.claude/commands/next.md](../../.claude/commands/next.md), [.claude/commands/wrap.md](../../.claude/commands/wrap.md); [AGENTS.md](../../AGENTS.md) (giải thích tiếng Việt, lập kế hoạch trước, một task nhỏ mỗi lần).
- PROGRESS.md đầu file (quy ước) và Nhật ký các lần dừng.
- Lệnh đếm commit có trailer: `git log --format=%B 1fdc03d..185d8b2 | grep -c "Co-Authored-By: Claude"` → 51 commit có trailer; 49 commit không phải merge chạm `services/ai-worker` trong cùng dải (đo 2026-12-19).

**Hình**
```mermaid
sequenceDiagram
    participant L as Leader (người)
    participant A as AI agent
    participant R as Repo / CI
    L->>A: /next (mốc hiện tại)
    loop từng task
        A->>R: viết test → chạy FAIL
        A->>R: sửa code → chạy toàn bộ pytest
        A->>R: commit + tick PROGRESS.md
    end
    alt quyết định nghiệp vụ / điểm dừng cứng
        A-->>L: dừng, hỏi kèm phương án
        L->>A: quyết định (ghi Nhật ký)
    end
    A->>R: push, tạo PR vào dev
    R-->>L: CI 6 job
    L->>R: review, merge khi xanh
```

**Vấn đáp**
- Làm sao biết agent không "bịa" số liệu? (Lệnh tái lập, test tài liệu, D-20.)
- Phần nào bạn tự làm, phần nào agent làm? Bạn học được gì nếu agent viết code?
- Có quyết định nào agent đề xuất mà bạn bác bỏ? (Gợi ý: AI-first → guard-first; phương án D-13.)

---

## Chương 8. Kết quả (tóm tắt, chi tiết ở KIEM_THU.md)

**Trình bày**
- Số chốt (2026-12-20, nguồn ở [SO_LIEU_DOI_CHIEU.md](SO_LIEU_DOI_CHIEU.md)): worker 1140 test (0 skip, 0 xfail; lượt W4); coverage worker lệnh 95.4%, nhánh 91.3% (W4); 2 module lõi 100% / 96.3% nhánh; mutation 94.1% / 93.8% chặt (`d6c8163`); Commerce 1724 test, nhánh 90.29% (CI `50643039793`); 25 lỗi (Cao 10 đều đã sửa; 3 mở: D-09, D-23, D-25).
- Những gì chạy được thật: Lambda ZIP chỉ stdlib, AI bật qua `gemini_rest`, fallback an toàn.
- Những gì chưa: system test trên staging, hiệu năng có SQS/Lambda/Gemini thật (đã có k6 trên Commerce local, 7/7 ngưỡng – lượt K1).

**Bằng chứng**
- TEST_PLAN phụ lục G; KIEM_THU.md bảng "Số liệu chốt".

**Vấn đáp**
- Con số nào bạn tin nhất, con số nào ít tin nhất? Vì sao?

---

## Chương 9. Hướng phát triển

**Trình bày**
- **M6** System test end-to-end trên staging — TD-17, TD-18 đã sửa ở M11.7/M11.8; còn TD-20 (đã chốt không sửa trước hạn nộp: severity Cao, priority Thấp, đánh đổi Zero-Drop); cần duyệt; không tự chạy `aws`/deploy.
- **M8** Hiệu năng: k6/Locust đẩy comment vào staging, đo p50/p95 độ trễ và tỷ lệ `ai_unavailable`.
- **M9** Chi phí và tải AWS: reserved concurrency / rate limit chung (TD-12), DLQ + alarm (TD-13); thay đổi `infra/**` chỉ sau khi duyệt.
- **M10** ADR-04: `comment.created` v2 có `catalog_codes`; worker nhận v1 và v2; đóng TD-10, TD-11; mã bịa đúng dạng ra `needs_clarification`.
- Ngoài mốc: sửa D-09; nâng coverage `sqs_worker`/`gemini_rest`/`prompt_text`; chọn một consumer kết quả ở Commerce (TD-07); đưa `ai_unavailable` vào envelope.

**Bằng chứng**
- PROGRESS.md M6, M8, M9, M10 và "Task tiếp theo"; TECH_DEBT.md.

**Hình**
```mermaid
flowchart LR
    NOW["Hiện tại: M0–M5, M7, M11 xong"] --> C1{"Duyệt staging<br/>(TD-17, TD-18 đã sửa)?"}
    C1 -->|có| M6["M6 System test staging"]
    M6 --> M8["M8 Hiệu năng"]
    M8 --> M9["M9 Chi phí / DLQ / rate limit"]
    NOW --> C2{"Chủ Commerce<br/>duyệt ADR-04?"}
    C2 -->|có| M10["M10 contract v2 catalog_codes"]
    C2 -->|không| KEEP["giữ luật định dạng D-13"]
```

**Vấn đáp**
- Thứ tự ưu tiên các mốc còn lại và lý do?
- Nếu lượng comment tăng 10 lần, điểm nghẽn đầu tiên ở đâu? (Rate limit Gemini, TD-12.)
- M10 có rủi ro tương thích ngược thế nào trong thời gian chuyển đổi?

---

## Chương 10. Kết luận (gợi ý ý chính)
- Bài toán đã giải tới đâu, ranh giới trách nhiệm với Commerce.
- Ba quyết định quan trọng nhất (ADR-01, ADR-03, nguyên tắc không sửa service khác).
- Bài học quy trình: mốc nhỏ + "Xong khi" kiểm chứng được + leader duyệt + CI 6 job; làm việc với AI agent cần cơ chế kiểm chứng độc lập.
