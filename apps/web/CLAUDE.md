@AGENTS.md

# Web (Next.js App Router)

Đọc `node_modules/next/dist/docs/` trước khi viết code: phiên bản Next trong `package.json` có breaking change so với dữ liệu huấn luyện. Chạy mọi lệnh trong thư mục `apps/web`.

## Lệnh
```sh
npm ci
npm run dev                 # next dev --webpack
npm run lint                # eslint; warning không làm fail
npm run typecheck           # next typegen && tsc --noEmit
npm run build               # BẮT BUỘC trước npm test
npm test                    # Playwright chạy trên bản production build (cấu hình trong playwright.config.ts)
npx playwright test tests/orders.spec.ts
npx playwright test -g "tên test"
npx playwright install chromium   # lần đầu trên máy mới
```

## Quy ước
- Route group nằm trong `src/app/`: `(customer)`, `(auth)`, `(admin)` (trang merchant `/admin/...`), `(admin-auth)`. Xem cây thư mục để biết URL thật.
- Mỗi feature nằm trong `src/features/<feature>/` (UI, `api/`, `hooks/`). Client chung là `src/lib/api.ts`, gọi `${NEXT_PUBLIC_COMMERCE_API_URL}/api`; vài feature vẫn tự đọc biến này.
- Test Playwright ở `tests/*.spec.ts` mock toàn bộ API qua `tests/fixtures/api.ts`, không cần backend chạy.

## Cảnh báo
- Playwright test **bản build gần nhất**: sửa code mà không build lại thì đang test bản cũ. Test đỏ rồi xanh khi retry thường do tranh chấp tài nguyên, không phải bug UI.
- `npm run typecheck` có thể báo `TS2307` trỏ vào `.next/types/...` của những route đã đổi tên/xoá. Đó là type cũ còn sót lại; chạy `npm run build` (hoặc xoá `.next/`) rồi typecheck lại.
- Không sửa `AGENTS.md`: file do Next sinh ra và sẽ bị ghi lại.
