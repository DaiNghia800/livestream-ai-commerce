#!/usr/bin/env sh
# Chạy bộ API test Postman bằng newman, trên một server commerce RIÊNG:
#   - cổng 8200 (không đụng server dev 8000/3000);
#   - database commerce_test_db (không ghi vào commerce_db của dev);
#   - vận chuyển và thanh toán chỉ dùng mock, mọi khoá thật để trống.
#
#   npm run test:api                 # từ services/commerce, chạy cả hai bộ
#   npm run test:api -- --mine       # chỉ đơn hàng, thanh toán, vận chuyển
#   npm run test:api -- --others     # chỉ module của các thành viên khác
#   npm run serve:api                # chỉ bật server và seed, để
#                                    # tự chạy collection trong giao diện Postman
#
# KHÔNG chạy cùng lúc với `npm test`: vitest TRUNCATE commerce_test_db
# khi chạy xong, sẽ xoá dữ liệu nền giữa chừng.

set -e
cd "$(dirname "$0")/../.."

# Cổng Postgres lấy giống docker-compose: POSTGRES_PORT trong .env gốc,
# không có thì 5432. Chỉ đọc đúng dòng đó.
PG_PORT="${POSTGRES_PORT:-$(sed -n 's/^POSTGRES_PORT=//p' ../../.env 2>/dev/null | tr -d '\r')}"
TEST_DB_URL="${API_TEST_DB_URL:-postgresql://postgres:postgres@localhost:${PG_PORT:-5432}/commerce_test_db}"
case "$TEST_DB_URL" in
  *_test*) ;;
  *) echo "API_TEST_DB_URL phải trỏ vào database có chữ '_test'" >&2; exit 1 ;;
esac

export PORT="${API_TEST_PORT:-8200}"
BASE_URL="http://localhost:$PORT/api"
# Không đặt production: ở production hãng mock và cổng mock bị ẩn.
export NODE_ENV=development
export COMMERCE_DATABASE_URL="$TEST_DB_URL" DATABASE_URL="$TEST_DB_URL"
export PUBLIC_BASE_URL="http://localhost:$PORT" WEB_BASE_URL="http://localhost:3100"
export SHIPPING_CARRIER=mock SHIPPING_QUOTE_CARRIERS=mock PAYMENT_GATEWAY=mock
export MOCK_GATEWAY_SECRET=sandbox-only-secret MOCK_CARRIER_SECRET=sandbox-only-carrier-secret
export GHN_TOKEN= GHN_SHOP_ID= GOSHIP_USERNAME= GOSHIP_PASSWORD= GOSHIP_CLIENT_ID= GOSHIP_CLIENT_SECRET=
export SQS_QUEUE_URL= AI_WORKER_RESULT_QUEUE_URL= SQS_AI_RESULTS_QUEUE_URL=
export AWS_ACCESS_KEY_ID= AWS_SECRET_ACCESS_KEY= OPENAI_API_KEY= GEMINI_API_KEY=
export REALTIME_EVENTS_URL=
# Để trống REDIS_URL thì server tự dùng localhost:6379. Trên Windows,
# localhost có thể trỏ vào ::1 của WSL và treo, nên ghi rõ 127.0.0.1.
export REDIS_URL=redis://127.0.0.1:6379

# Cổng đang bận thì dừng: nếu không, server mới không lên được và newman
# sẽ âm thầm kiểm server cũ đang giữ cổng.
if curl -s -m 2 "http://localhost:$PORT/health" > /dev/null; then
  echo "Cổng $PORT đang có server chạy (có thể là cửa sổ --serve). Tắt nó bằng Ctrl+C rồi chạy lại." >&2
  exit 1
fi

RESULTS=tests/postman/results
mkdir -p "$RESULTS"

# Bật server bằng tsx (không cần build), tắt khi script kết thúc dù
# newman đỏ hay xanh.
node --import tsx src/server.ts > "$RESULTS/server.log" 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT INT TERM

i=0
until curl -s -m 2 "http://localhost:$PORT/health" > /dev/null; do
  i=$((i + 1))
  if [ $i -gt 60 ]; then
    echo "Server không lên sau 60 giây, xem $RESULTS/server.log" >&2
    exit 1
  fi
  sleep 1
done

npm run --silent seed:api-test -- "$BASE_URL"

if [ "$1" = "--serve" ]; then
  echo "Server test đang chạy ở $BASE_URL. Nhấn Ctrl+C để tắt."
  echo "Import vào Postman: tests/postman/.fixture.postman_environment.json"
  wait $SERVER_PID
  exit 0
fi

# newman cài toàn cục thì dùng luôn, không thì tải tạm qua npx.
if command -v newman > /dev/null 2>&1; then NEWMAN=newman; else NEWMAN="npx --yes newman@6"; fi

# Hai bộ tách riêng, mỗi bộ một báo cáo. Bộ đầu đỏ vẫn chạy bộ sau, và
# script chỉ trả về 0 khi mọi bộ đã chạy đều xanh.
FAILED=0
run_collection() { # tiêu đề, file collection, hậu tố tên báo cáo
  echo ""
  echo "=================== $1 ==================="
  $NEWMAN run "tests/postman/$2.postman_collection.json" \
    -e tests/postman/.fixture.postman_environment.json \
    -r cli,junit,json \
    --reporter-junit-export "$RESULTS/junit$3.xml" \
    --reporter-json-export "$RESULTS/newman$3.json" || FAILED=1
}

if [ "$1" != "--others" ]; then
  run_collection "ĐƠN HÀNG - THANH TOÁN - VẬN CHUYỂN" commerce-orders-payments-shipping ""
fi
if [ "$1" != "--mine" ]; then
  run_collection "MODULE CỦA CÁC THÀNH VIÊN KHÁC" commerce-other-members "-others"
fi
exit $FAILED
