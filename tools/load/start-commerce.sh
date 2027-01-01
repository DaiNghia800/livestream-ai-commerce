#!/usr/bin/env sh
# Chạy commerce cho load test: port 8100, database riêng, mọi dịch vụ
# ngoài về mock. Biến đặt sẵn ở đây thắng .env (dotenv không ghi đè
# biến đã có), nên khoá thật trong .env không bao giờ được dùng.
#
#   sh tools/load/start-commerce.sh          # từ thư mục gốc repo
#
# Cần build trước: (cd services/commerce && npm run build)

set -e
cd "$(dirname "$0")/../../services/commerce"

# Cổng Postgres lấy giống docker-compose: POSTGRES_PORT trong .env gốc,
# không có thì 5432. Chỉ đọc đúng dòng đó, không nạp cả file .env.
PG_PORT="${POSTGRES_PORT:-$(sed -n 's/^POSTGRES_PORT=//p' ../../.env 2>/dev/null | tr -d '\r')}"
LOAD_DB_URL="${LOAD_DB_URL:-postgresql://postgres:postgres@localhost:${PG_PORT:-5432}/commerce_load_db}"

export PORT="${PORT:-8100}"
# Không đặt production: ở production hãng mock và cổng mock bị ẩn để
# không lọt lên môi trường thật, mà bài này cần đúng hai thứ đó.
export NODE_ENV=development
export COMMERCE_DATABASE_URL="$LOAD_DB_URL"
export DATABASE_URL="$LOAD_DB_URL"
export PUBLIC_BASE_URL="http://localhost:$PORT"
export WEB_BASE_URL="http://localhost:3100"

# Vận chuyển và thanh toán: chỉ mock, không gọi sandbox thật.
export SHIPPING_CARRIER=mock
export SHIPPING_QUOTE_CARRIERS=mock
export PAYMENT_GATEWAY=mock
export GHN_TOKEN= GHN_SHOP_ID= GOSHIP_USERNAME= GOSHIP_PASSWORD= GOSHIP_CLIENT_ID= GOSHIP_CLIENT_SECRET=

# Không đẩy gì lên AWS, không gọi AI, không Redis, không realtime.
export SQS_QUEUE_URL= AI_WORKER_RESULT_QUEUE_URL= SQS_AI_RESULTS_QUEUE_URL=
export AWS_ACCESS_KEY_ID= AWS_SECRET_ACCESS_KEY=
export OPENAI_API_KEY= GEMINI_API_KEY=
export REDIS_URL= REALTIME_EVENTS_URL=

exec node dist/server.js
