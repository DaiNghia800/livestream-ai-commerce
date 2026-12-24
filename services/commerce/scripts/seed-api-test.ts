/**
 * Dữ liệu nền cho bộ API test Postman/newman (tests/postman).
 *
 * API test là hộp đen: chỉ gọi HTTP vào server đang chạy. Nhưng tạo
 * sản phẩm, SKU và tồn kho là việc của module sản phẩm/kho, không
 * thuộc phạm vi đơn hàng · thanh toán · vận chuyển đang kiểm. Nên phần
 * "chuẩn bị dữ liệu" này ghi thẳng vào database, rồi xuất ra một file
 * environment cho Postman đọc.
 *
 * Tạo:
 *   - SKU còn hàng (1000 cái) cho luồng mua bình thường;
 *   - SKU hết hàng (0 cái) cho ca kiểm thử hết hàng;
 *   - một phiên live đang LIVE của một shop ngẫu nhiên.
 *
 * Chỉ chạy trên database test (tên chứa "_test"), không bao giờ trên
 * commerce_db đang dùng để dev:
 *
 *   COMMERCE_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_test_db \
 *     npm run seed:api-test -- http://localhost:8200/api
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { pool } from "../src/shared/database/database.js";
import { config } from "../src/config.js";

const PRICE = 199000;

// npm chạy script từ services/commerce.
const OUT = path.resolve(
  process.cwd(),
  "tests/postman/.fixture.postman_environment.json"
);

async function createSku(suffix: string, variant: string, stock: number) {
  const product = await pool.query<{ id: string }>(
    `INSERT INTO products (shop_id, code, name)
     VALUES (1, $1, $2) RETURNING id`,
    [`API-${suffix}-${variant}`, `Áo thun API test ${variant}`]
  );
  const sku = await pool.query<{ id: string }>(
    `INSERT INTO product_skus (product_id, sku_code, variant_name, price)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [product.rows[0].id, `API-${suffix}-${variant}`, variant, PRICE]
  );
  // Bảng kho không có trigger: phải tự thêm dòng tồn.
  await pool.query(
    `INSERT INTO inventory (sku_id, on_hand_quantity) VALUES ($1, $2)
     ON CONFLICT (sku_id) DO UPDATE SET on_hand_quantity = EXCLUDED.on_hand_quantity`,
    [sku.rows[0].id, stock]
  );
  return String(sku.rows[0].id);
}

async function main() {
  const baseUrl = process.argv[2] ?? "http://localhost:8200/api";

  const db = (await pool.query<{ db: string }>("SELECT current_database() AS db"))
    .rows[0].db;
  // Chặn chạy nhầm lên database dev: đơn test sẽ lẫn vào màn hình shop.
  if (!db.includes("_test")) {
    throw new Error(`Database "${db}" không phải database test (tên phải chứa "_test").`);
  }

  const suffix = crypto.randomBytes(4).toString("hex");
  const merchantId = crypto.randomUUID();
  const skuId = await createSku(suffix, "M", 1000);
  const soldOutSkuId = await createSku(suffix, "L", 0);

  const live = await pool.query<{ id: string }>(
    `INSERT INTO livestreams (merchant_id, title, status, started_at)
     VALUES ($1, $2, 'live', NOW()) RETURNING id`,
    [merchantId, `API test ${suffix}`]
  );

  // Định dạng environment của Postman: newman đọc thẳng bằng `-e`.
  const values: Record<string, string> = {
    baseUrl,
    merchantId,
    livestreamId: live.rows[0].id,
    skuId,
    soldOutSkuId,
    price: String(PRICE),
    // Khoá ký của cổng thanh toán mock và hãng ship mock, lấy đúng như
    // server đang dùng. Chỉ là khoá sandbox, không phải bí mật thật.
    mockGatewaySecret: config.mockGatewaySecret,
    mockCarrierSecret: config.mockCarrierSecret,
  };
  const environment = {
    id: crypto.randomUUID(),
    name: `api-test fixture (${db})`,
    values: Object.entries(values).map(([key, value]) => ({
      key,
      value,
      type: "default",
      enabled: true,
    })),
    _postman_variable_scope: "environment",
  };

  fs.writeFileSync(OUT, JSON.stringify(environment, null, 2) + "\n");
  console.log(`Đã seed vào ${db}, ghi ${path.relative(process.cwd(), OUT)}`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
