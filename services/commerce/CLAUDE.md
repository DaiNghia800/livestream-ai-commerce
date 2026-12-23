# Commerce service

Express 4 + TypeScript, sở hữu `commerce_db`. Chạy mọi lệnh trong thư mục `services/commerce`. Phiên bản Node lấy theo `.nvmrc` ở root.

## Lệnh
```sh
npm ci
npm run dev                 # tsx watch; khi khởi động, server tự chạy migration rồi mới bật các job nền
npm run typecheck
npm run build               # tsc → dist/
npm run migrate             # áp migrations/*.sql vào DB đang trỏ tới
npm test                    # vitest run
npm run test:coverage       # đúng lệnh CI chạy; ngưỡng độ phủ khai trong vitest.config.ts
npx vitest run tests/unit/orders/consume-ai-results.test.ts
npx vitest run -t "tên test"
```
Các script khác (`smoke`, `seed:*`, `shipping:*`, `bootstrap:admin`, ...) xem trong `package.json`. Chúng cần service đang chạy hoặc DB dev; đây không phải test.

## DB cho test
Test **không tự tạo schema**. Cách chọn URL DB test nằm trong `vitest.config.ts`: local đọc `COMMERCE_TEST_DATABASE_URL` (từ env hoặc `.env` ở root), nếu không có thì dùng giá trị mặc định khai trong file đó; trên CI (khi có biến `CI`) thì dùng `DATABASE_URL`. Lần đầu cần tạo DB rồi migrate:
```sh
docker exec liveorder-postgres psql -U postgres -c "CREATE DATABASE commerce_test_db"
COMMERCE_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_test_db npm run migrate
```
`tests/global-setup.ts` chỉ truncate DB khi có biến `CI` hoặc tên DB chứa `_test`; đặt `KEEP_TEST_DATA=1` để giữ lại dữ liệu. `tests/unit` mock pg; `tests/integration` và `tests/api` dùng DB thật.

## Cấu trúc và quy ước
- `src/modules/<feature>/` chia lớp `routes → controllers → services → repositories`, kèm `schemas` (zod), `types` và `index.ts` re-export. Tên file theo dạng `<name>.<layer>.ts`. Phần dùng chung nằm ở `src/shared/`.
- `src/app.ts` có `createApp(...)` nhận dependency qua tham số tuỳ chọn để test inject fake. `src/server.ts` lần lượt chạy migration, bật các job nền rồi listen; khi nhận SIGTERM/SIGINT thì dừng job trước, đóng pool sau.
- Build ra CommonJS (package không có `"type":"module"`), nhưng tsconfig dùng `NodeNext` nên **import nội bộ bắt buộc có đuôi `.js`**.
- Lỗi: tầng service ném subclass của `DomainError` (`src/shared/errors/domain.errors.ts`). Từng controller tự map lỗi sang HTTP với body `{ error, message, ... }`; lỗi zod trả 400 kèm `details`. Không có middleware lỗi chung.
- Header: route của merchant cần `X-Merchant-Id` (`src/shared/middleware/merchant.middleware.ts`); tạo đơn nháp cần `Idempotency-Key`. Role/JWT dùng `src/shared/auth/auth.middleware.ts`.
- Outbox: ghi `outbox_events` **trong cùng transaction** với thay đổi domain. Payload mang trạng thái hiện tại, consumer phải chịu được việc nhận trùng.
- Toàn bộ biến cấu hình và giá trị mặc định: `src/config.ts` (và chú thích trong `.env.example` ở root). Các job nền được khởi tạo trong `src/server.ts`.

## Cảnh báo để không làm hỏng
- Migration được nhận diện bằng **tên file** (bảng `schema_migrations`) và chạy theo thứ tự sắp xếp tên. Sửa file đã áp thì sẽ không bao giờ chạy lại; đổi tên thì file chạy lần nữa. Đã có những số bị trùng, nên đặt tên file mới phải xem thứ tự sắp xếp.
- Thanh toán và vận chuyển chỉ dùng sandbox: `assertSandbox()` chặn host thật. Không bao giờ trỏ sang URL production.
- `vitest.config.ts` cố ý chỉ đọc `COMMERCE_TEST_DATABASE_URL` từ `.env` chứ không gọi `dotenv.config()`. Nếu "sửa" chỗ này, `DATABASE_URL` của bản dev sẽ lọt vào test và có thể ghi vào DB dev.
- Các ngưỡng nghiệp vụ (review/giữ tồn/rủi ro) phụ thuộc lẫn nhau. Đọc chú thích trong `.env.example` và `docs/design/draft-order-reservation/` trước khi đổi.
- Server dừng ngay khi khởi động nếu queue kết quả AI trùng với queue comment (kiểm tra trong `src/server.ts`).
