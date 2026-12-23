# Load test luồng đặt hàng và thanh toán (k6)

Script `order-flow.js` mô phỏng người mua đi trọn luồng mua hàng:

| Bước | Request |
|---|---|
| `comment` | `POST /api/livestreams/:id/comments` (có JWT người mua) |
| `draft` | `POST /api/orders/draft` (có `Idempotency-Key`) |
| `open` | `GET /api/orders/confirm/:token` |
| `quote` | `POST /api/orders/confirm/:token/shipping-options` |
| `confirm` | `POST /api/orders/confirm/:token` (địa chỉ + gói ship vừa báo giá) |
| `checkout` | `POST /api/payments/customer/confirm/:token/checkout` (`gateway: mock`) |
| `ipn` | `POST /api/payments/mock/ipn` (ký HMAC như cổng mock) |

Mỗi vòng lặp của một VU là một khách mới (customerId mới) và nghỉ `THINK` giây
giữa hai bước. Tồn kho được seed rất lớn nên không đơn nào hết hàng: bài này
đo tốc độ, không đo luật nghiệp vụ.

Kết quả đo được ghi ở [RESULTS.md](RESULTS.md).

## An toàn

- Chạy trên database riêng `commerce_load_db`. `reset-db.sh` và
  `seed:load` từ chối mọi database có tên không chứa `load`, nên không xoá nhầm
  `commerce_db` hay `commerce_test_db`.
- `start-commerce.sh` đặt sẵn biến môi trường, và các biến này thắng `.env`
  (dotenv không ghi đè biến đã có):
  - vận chuyển và thanh toán chỉ dùng `mock`;
  - khoá GHN, GoShip, AWS, OpenAI và Gemini để trống;
  - không SQS, không Redis, không realtime.

  Vì vậy bài test không gọi sandbox thật, không đẩy gì lên AWS và không tốn
  quota AI.
- Server load test chạy ở cổng 8100, không đụng server dev ở 8000 và 3000.

## Cần có

- Docker Desktop đang chạy, đã `docker compose up -d` (container
  `liveorder-postgres`).
- [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) (đã chạy với
  v2.3.0).
- Node 22+, đã `npm ci` trong `services/commerce`.

Cổng Postgres được lấy giống `docker-compose.yml`: đọc `POSTGRES_PORT` trong
`.env` ở thư mục gốc, nếu không có thì dùng 5432. Muốn trỏ sang chỗ khác thì đặt
`LOAD_DB_URL`.

## Chạy

Chạy từ thư mục gốc repo, trong Git Bash hoặc shell POSIX.

```sh
# 1. Build commerce một lần (server load test chạy bản build, không chạy tsx watch)
(cd services/commerce && npm run build)

# 2. Tạo mới database load test: xoá, tạo, migrate, seed -> ghi tools/load/.seed.json
sh tools/load/reset-db.sh

# 3. Bật server load test ở cổng 8100 (để terminal này chạy)
sh tools/load/start-commerce.sh

# 4. Ở terminal khác, chạy k6 từ trong tools/load
cd tools/load
k6 run -e VUS=50 order-flow.js
```

Mỗi mức tải nên chạy trên database sạch: tắt server (Ctrl+C), chạy lại bước 2,
bật lại bước 3, rồi mới chạy k6 với `VUS` mới. Nếu không, số đo của mức sau sẽ
bị ảnh hưởng bởi dữ liệu và backlog outbox của mức trước.

Các mức đã đo:

```sh
k6 run -e VUS=50  order-flow.js
k6 run -e VUS=200 order-flow.js
k6 run -e VUS=500 order-flow.js
```

Muốn chạy thử nhanh xem luồng có thông không:

```sh
k6 run -e VUS=1 -e HOLD=5s -e THINK=0 -e RESULT_NAME=smoke order-flow.js
```

### Biến của k6

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `BASE_URL` | `http://localhost:8100` | Gốc của commerce |
| `VUS` | `50` | Số VU lúc đỉnh |
| `HOLD` | `60s` | Thời gian giữ ở đỉnh (trước đó tăng dần 30s, sau đó giảm 10s) |
| `THINK` | `1` | Số giây nghỉ giữa hai bước của một người |
| `MOCK_SECRET` | `sandbox-only-secret` | Khoá ký IPN, phải trùng `MOCK_GATEWAY_SECRET` của server |
| `RESULT_NAME` | `vus-<VUS>` | Tên file trong `results/` |

## Đọc kết quả

Cuối mỗi lần chạy, k6 in một bảng gọn gồm: tổng request và req/s, tỉ lệ lỗi
HTTP, p95/p99 toàn bộ, số hành trình xong và hỏng, và p50/p95/p99/max của từng
bước. Bản đầy đủ được ghi vào `results/<RESULT_NAME>.json`.

`results/` và `.seed.json` không được commit (xem `.gitignore`).

Muốn đối chiếu với database sau khi chạy:

```sh
docker exec liveorder-postgres psql -U postgres -d commerce_load_db -c \
  "SELECT status, count(*) FROM orders GROUP BY status"
```

Số đơn `CONFIRMED` phải bằng số hành trình xong mà k6 in ra.
