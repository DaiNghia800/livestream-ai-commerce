# Realtime service

Express + TypeScript, lưu trạng thái trong Redis (người xem đang online, lượt thích của từng livestream). Không có DB SQL. Chạy mọi lệnh trong thư mục `services/realtime`.

## Lệnh
```sh
npm ci
npm run dev            # tsx watch src/server.ts
npm run typecheck
npm run build
npm test               # vitest run; unit test mock repository nên không cần Redis
npm run test:coverage  # ngưỡng độ phủ khai trong vitest.config.ts
```
CI hiện **không** chạy test của service này, nên phải tự chạy trước khi mở PR.

## Quy ước
- Package là ESM thật (`"type":"module"`): import nội bộ cần đuôi `.js`.
- `src/modules/<feature>/` gồm `routes`, `controller`, `service`, `repository`, `types`. Tên file theo dạng `<feature>.<layer>.ts`.
- `src/app.ts` có `createApp(...)` nhận repository/middleware tuỳ chọn để test inject fake.
- Cổng, Redis URL, CORS, TTL: `src/config.ts`. Danh sách route: `src/modules/*/*.routes.ts`.

## Cảnh báo
- Service này chưa có endpoint nhận sự kiện outbox từ Commerce. Đừng giả định `REALTIME_EVENTS_URL` trỏ về đây là chạy được (xem `docs/TECH_DEBT.md`).
- Thay đổi route/payload thì phải sửa cả hook phía web (`apps/web/src/features/livestream/hooks/`).
