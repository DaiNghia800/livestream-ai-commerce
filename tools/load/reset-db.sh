#!/usr/bin/env sh
# Làm mới database load test: xoá, tạo lại, migrate, seed.
# Tắt server load test (start-commerce.sh) trước khi chạy.
#
#   sh tools/load/reset-db.sh
#
# PG_CONTAINER: tên container Postgres local (mặc định liveorder-postgres).

set -e
cd "$(dirname "$0")/../../services/commerce"

PG_CONTAINER="${PG_CONTAINER:-liveorder-postgres}"
LOAD_DB="${LOAD_DB:-commerce_load_db}"
# Cổng Postgres lấy giống docker-compose (xem start-commerce.sh).
PG_PORT="${POSTGRES_PORT:-$(sed -n 's/^POSTGRES_PORT=//p' ../../.env 2>/dev/null | tr -d '\r')}"
LOAD_DB_URL="${LOAD_DB_URL:-postgresql://postgres:postgres@localhost:${PG_PORT:-5432}/$LOAD_DB}"

case "$LOAD_DB" in
  *load*) ;;
  *) echo "LOAD_DB phải chứa chữ 'load' để tránh xoá nhầm database dev" >&2; exit 1 ;;
esac

docker exec "$PG_CONTAINER" psql -U postgres -q -c "DROP DATABASE IF EXISTS $LOAD_DB"
docker exec "$PG_CONTAINER" psql -U postgres -q -c "CREATE DATABASE $LOAD_DB"
COMMERCE_DATABASE_URL="$LOAD_DB_URL" npm run --silent migrate > /dev/null
COMMERCE_DATABASE_URL="$LOAD_DB_URL" npm run --silent seed:load
