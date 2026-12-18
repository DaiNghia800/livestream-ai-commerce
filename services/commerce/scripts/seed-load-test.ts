/**
 * Dữ liệu cho bài load test k6 (tools/load).
 *
 * Tạo một mã hàng tồn rất lớn để hàng trăm người mua cùng lúc không
 * bao giờ hết hàng (đo tốc độ, không đo luật hết hàng), và một phiên
 * live đang LIVE để nhận bình luận. Ghi id ra tools/load/.seed.json
 * cho script k6 đọc.
 *
 * Chỉ chạy trên database dành riêng cho load test, không chạy trên
 * commerce_db đang dùng để dev:
 *
 *   COMMERCE_DATABASE_URL=postgresql://postgres:postgres@localhost:5434/commerce_load_db \
 *     npm run seed:load
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { pool } from "../src/shared/database/database.js";

const STOCK = 10_000_000;
const PRICE = 199000;

// npm chạy script từ services/commerce.
const OUT = path.resolve(process.cwd(), "../../tools/load/.seed.json");

async function main() {
  const db = (await pool.query<{ db: string }>("SELECT current_database() AS db")).rows[0].db;
  // Chặn chạy nhầm lên database dev: dữ liệu rác và tồn 10 triệu sẽ
  // lẫn vào màn hình quản lý.
  if (!db.includes("load")) {
    throw new Error(`Database "${db}" không phải database load test (tên phải chứa "load").`);
  }

  const suffix = crypto.randomBytes(4).toString("hex");
  const merchantId = crypto.randomUUID();

  const product = await pool.query<{ id: string }>(
    `INSERT INTO products (shop_id, code, name)
     VALUES (1, $1, 'Áo thun load test') RETURNING id`,
    [`LOAD-${suffix}`]
  );
  const sku = await pool.query<{ id: string }>(
    `INSERT INTO product_skus (product_id, sku_code, variant_name, price)
     VALUES ($1, $2, 'M', $3) RETURNING id`,
    [product.rows[0].id, `LOAD-${suffix}-M`, PRICE]
  );
  await pool.query(
    `INSERT INTO inventory (sku_id, on_hand_quantity) VALUES ($1, $2)
     ON CONFLICT (sku_id) DO UPDATE SET on_hand_quantity = EXCLUDED.on_hand_quantity`,
    [sku.rows[0].id, STOCK]
  );

  const live = await pool.query<{ id: string }>(
    `INSERT INTO livestreams (merchant_id, title, status, started_at)
     VALUES ($1, $2, 'live', NOW()) RETURNING id`,
    [merchantId, `Load test ${suffix}`]
  );

  const seed = {
    database: db,
    merchantId,
    skuId: sku.rows[0].id,
    livestreamId: live.rows[0].id,
    price: PRICE,
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(OUT, JSON.stringify(seed, null, 2) + "\n");
  console.log(`Đã seed vào ${db}, ghi ${OUT}`);
  console.log(seed);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
