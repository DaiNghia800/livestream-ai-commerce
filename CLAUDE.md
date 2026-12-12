# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Quy tắc làm việc nằm ở [AGENTS.md](AGENTS.md): giải thích bằng tiếng Việt, trình kế hoạch và chờ duyệt trước khi sửa lớn, không đổi business rule/schema/infra khi chưa được duyệt. Chi tiết từng phần: [commerce](services/commerce/CLAUDE.md) · [ai-worker](services/ai-worker/CLAUDE.md) · [realtime](services/realtime/CLAUDE.md) · [web](apps/web/CLAUDE.md). Nợ kỹ thuật đã biết: [docs/TECH_DEBT.md](docs/TECH_DEBT.md).

## Mục đích
Bán hàng qua livestream: khách comment kiểu "chốt A12 đen M 2 cái", AI Worker phân loại ý định mua, Commerce dựng đơn nháp hoặc đề nghị chờ duyệt, rồi khách xác nhận, thanh toán và giao vận (thanh toán và vận chuyển đều chỉ dùng sandbox). Commerce là nguồn sự thật về sản phẩm, tồn kho và đơn; kết quả của AI không bao giờ tự cho phép tạo đơn; khi AI không khả dụng, AI Worker hạ kết quả xuống `needs_clarification` chứ không trả `purchase_candidate` (ngoại lệ đã duyệt cho `gemini_rest`, xem [ai-worker](services/ai-worker/CLAUDE.md)).

## Luồng dữ liệu
```
apps/web ──REST /api──▶ services/commerce ──▶ PostgreSQL (commerce_db)
                           │ SQS: comment.created
                           ▼
                 services/ai-worker (Lambda, không có DB) ──SQS: kết quả intent──▶ job consumer trong commerce
                 commerce: outbox_events ──▶ REALTIME_EVENTS_URL (để trống thì chỉ ghi log)
apps/web ──REST──▶ services/realtime (Redis: người xem, lượt thích)
```
Payload chuẩn nằm ở `contracts/examples/*.v1.json`. `contracts/proposed/**` là đề xuất, CHƯA implement.

## Hạ tầng local
`docker compose up -d` chỉ khởi động hạ tầng (xem service/cổng trong `docker-compose.yml`); các service chạy trên host. `infra/postgres/init.sql` chỉ chạy khi volume còn trống. `docker compose down -v` xoá toàn bộ dữ liệu, phải hỏi trước khi chạy.

## CI và nhánh
- `.github/workflows/ci.yml` chạy trên PR/push vào `dev`/`main`: commitlint (luật trong `commitlint.config.js`), Gitleaks, và các job lint/test của web, ai-worker, commerce. Lệnh chạy local cho từng phần nằm trong CLAUDE.md của phần đó.
- `deploy.yml` tự deploy staging mỗi khi push lên `dev`. Không kích hoạt nó.
- Nhánh: `feat/*` | `feature/*` | `chore/*` → PR vào `dev` → PR vào `main`.

## KHÔNG được đụng (hỏi trước)
- Secrets: `.env`, `.env.*` (trừ `.env.example`), `*.tfvars`, `*.tfstate`. Không đọc, không in giá trị ra, không commit.
- Migration đã áp dụng trong `services/commerce/migrations/`. Chỉ được thêm file mới.
- File generate: `dist/`, `.next/`, `coverage/`, `playwright-report/`, `test-results/`, `apps/web/AGENTS.md`. Lockfile chỉ được đổi qua npm.
- Phải được duyệt trước: `services/commerce/app/` (FastAPI cũ), `database/*.sql`, `contracts/proposed/**`, `infra/**`, `.github/workflows/**`, `docker-compose.yml`.
- `agents/` và `workflows/` ở root là ghi chú chỉ để local (bị gitignore), không phải code runtime.
