# E2E thật (M11.6) – Playwright không stub, Commerce + Postgres local

Spec: `apps/web/e2e/auth-real.spec.ts`, config riêng `apps/web/playwright.e2e.config.ts` (testDir `./e2e`, 1 worker, **retries 0**, trace `on`). `npm test` / CI dùng `playwright.config.ts` (testDir `./tests`) nên **không** chạy spec này: `npx playwright test --list` liệt kê 0 ca `auth-real`.

## Ca kiểm thử

| Ca | Luồng | Kiểm tra |
|---|---|---|
| `customer registers, logs in and receives tokens the real API accepts` | Đăng ký qua UI → `/login?registered=1` → đăng nhập qua UI → `/` | `POST /api/auth/register` 201, `POST /api/auth/login` 200, `user_role=customer`, không có `admin_access_token`; refresh token trong `localStorage` được chính Commerce chấp nhận (`POST /api/auth/refresh` 200) |
| `wrong password is rejected by the real API and nothing is stored` | Tạo user qua API → đăng nhập sai mật khẩu qua UI | `login` 401, banner "Email hoặc mật khẩu không đúng", ở lại `/login`, không lưu `access_token` |

Cả hai ca: `afterEach` kiểm mọi request `/api/` của trình duyệt đều tới `http://localhost:8100/api/` (không có `page.route`, không stub). `beforeAll` kiểm `/health` để lỗi môi trường không bị nhầm thành lỗi giao diện.

## Dựng môi trường (đã chạy 2026-12-20)

```sh
docker compose up -d                                   # Postgres 5432 + Redis local
docker exec liveorder-postgres psql -U postgres -c "CREATE DATABASE commerce_e2e_db"
cd services/commerce
COMMERCE_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_e2e_db \
  node --require ./perf/no-aws.cjs --import tsx scripts/migrate.ts
PORT=8100 COMMERCE_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_e2e_db \
  node --require ./perf/no-aws.cjs --import tsx src/server.ts     # SQS: SIMULATION, không AWS
cd ../../apps/web
NEXT_PUBLIC_COMMERCE_API_URL=http://localhost:8100 npm run build  # biến NEXT_PUBLIC_* nhúng lúc build
npx playwright test -c playwright.e2e.config.ts --reporter=list
```

`perf/no-aws.cjs` đặt rỗng URL queue/S3/khoá AWS trước khi `dotenv` chạy (xem `docs/30-test-execution/perf/README.md`).

## Kết quả

| Lượt | Kết quả | Thời gian | Log |
|---|---|---|---|
| Lần thử đầu (3 lượt) | 1 pass, **1 fail** mỗi lượt | – | không lưu: lỗi ở test – `getByRole("alert")` khớp 2 phần tử (banner lỗi + `__next-route-announcer__` rỗng của Next.js). Banner đúng nội dung đã hiện. Sửa: lọc theo nội dung banner; ý kiểm tra giữ nguyên |
| run 1 | **2 passed** | 13.4 s | [run1.txt](run1.txt) |
| run 2 | **2 passed** | 12.1 s | [run2.txt](run2.txt) |
| run 3 | **2 passed** | 13.1 s | [run3.txt](run3.txt) |
| run 4 (reporter JSON cho workbook) | 2 passed (expected 2, unexpected 0, flaky 0) | 14.2 s | `C:/tmp_night/runs/e2e-playwright.json` |

## Trace

Trace (`trace.zip`, có cả request/response) **không commit vào Git**: chúng chứa access/refresh token thật do Commerce cấp (ký bằng `SECRET_KEY` của môi trường local) và địa chỉ email thử. Bản lưu ngoài repo ở `C:/tmp_night/e2e-traces/`; xem bằng `npx playwright show-trace <file>`.

| File | SHA-256 | Byte |
|---|---|---|
| run1-auth-real-customer-registe-bc8.zip | `d124f18637460c6e25400a836556269fa4d7b246310f3edf3da21d230e30adb5` | 1485891 |
| run1-auth-real-wrong-password-i-ba0.zip | `1f3c879cabf934cda86b55966b1b6c7c23d6067513562523308e009952a7d934` | 812004 |
| run2-auth-real-customer-registe-bc8.zip | `31380b0b47f94eb297ebba219e378832007a97c5d7d44e8bea78ce5c36fd1d85` | 1552577 |
| run2-auth-real-wrong-password-i-ba0.zip | `1263802603c8d4a1980847bc646deeeee188019f0e61c785d86d2e7ea98670fe` | 750574 |
| run3-auth-real-customer-registe-bc8.zip | `6e9a8904c0ba74351553427fa5214bb78a19ec99e67fbafa313aa81bfc8e856f` | 1548953 |
| run3-auth-real-wrong-password-i-ba0.zip | `c04979a6b87427699816ec01b08a85abe6fadcfb7694009a87ed27376cbde95f` | 751059 |

## Giới hạn

- Phạm vi chỉ luồng xác thực khách; luồng đặt hàng từ comment cần SQS/worker nên đã được phủ bằng test integration golden (M11.3), không qua trình duyệt.
- Sau khi chạy, `apps/web/.next` đang trỏ tới `:8100`; build lại với URL thường trước khi dùng dev/demo.
