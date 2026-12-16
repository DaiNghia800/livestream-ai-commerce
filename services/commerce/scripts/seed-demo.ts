/**
 * Dựng dữ liệu demo phủ MỌI trạng thái mà giao diện có thể hiển thị.
 *
 *   npm run dev          # cửa sổ 1
 *   npm run seed:demo    # cửa sổ 2
 *
 * Vì sao cần: phần lớn nghiệp vụ không bấm được từ giao diện. Đơn
 * sinh ra từ bình luận AI, tiền về từ webhook ngân hàng. Không có
 * script này thì muốn xem màn "khách chuyển thiếu tiền" phải tự gọi
 * curl.
 *
 * Mọi thứ đi qua HTTP thật, không chèn thẳng vào bảng — trừ ba việc
 * không có API: đặt tồn kho, dựng lịch sử rủi ro khách, và nới hạn
 * của đề nghị chờ duyệt để dữ liệu demo sống đủ lâu.
 *
 * Chạy lại được nhiều lần, mỗi lần thêm một lô mới.
 */

import crypto from "crypto";
import { config } from "../src/config.js";
import { pool } from "../src/shared/database/database.js";
import { MockGateway } from "../src/modules/payment/gateways/mock.gateway.js";

const BASE = `http://localhost:${config.port}/api`;

/**
 * Phải khớp NEXT_PUBLIC_DEFAULT_MERCHANT_ID của web, nếu không màn
 * hàng đợi duyệt sẽ lọc theo một shop khác và hiện trống trơn.
 */
const MERCHANT = "a0000000-0000-0000-0000-000000000001";

const gateway = new MockGateway({
  baseUrl: config.publicBaseUrl,
  secret: config.mockGatewaySecret,
});

const formatMoney = (n: number) => n.toLocaleString("vi-VN") + "đ";

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`${init?.method ?? "GET"} ${path} → ${res.status} ${JSON.stringify(body)}`);
  }
  return body as never;
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  call(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

// ── Dựng danh mục ───────────────────────────────────────────────────

const PRODUCT_NAMES = [
  ["Áo sơ mi lụa", "Be", "L", 399000],
  ["Váy hai dây", "Đen", "M", 459000],
  ["Quần ống rộng", "Kem", "S", 329000],
  ["Áo khoác dạ", "Nâu", "L", 899000],
  ["Set đồ bộ mặc nhà", "Xanh", "M", 259000],
] as const;

let sequence = 0;

async function createSku(stock: number): Promise<{ id: string; name: string; price: number }> {
  const [name, color, size, price] = PRODUCT_NAMES[sequence % PRODUCT_NAMES.length];
  sequence += 1;
  const suffix = `${Date.now().toString(36)}${sequence}`;

  const sp = await pool.query<{ id: string }>(
    `INSERT INTO products (shop_id, code, name) VALUES (1, $1, $2) RETURNING id`,
    [`DEMO-${suffix}`, name],
  );
  const sku = await pool.query<{ id: string }>(
    `INSERT INTO product_skus (product_id, sku_code, variant_name, price)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [sp.rows[0].id, `DEMO-${suffix}`, `${color} · ${size}`, price],
  );
  // Phải tự thêm dòng inventory: bảng của module kho không có trigger
  // sinh sẵn khi thêm SKU.
  await pool.query(
    `INSERT INTO inventory (sku_id, on_hand_quantity) VALUES ($1, $2)
     ON CONFLICT (sku_id) DO UPDATE
        SET on_hand_quantity = EXCLUDED.on_hand_quantity`,
    [sku.rows[0].id, stock],
  );
  return { id: sku.rows[0].id, name, price };
}

async function createSession(title: string): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO livestreams (merchant_id, title, status, started_at)
     VALUES ($1, $2, 'live', NOW()) RETURNING id`,
    [MERCHANT, title],
  );
  return r.rows[0].id;
}

/** Chốt đơn như khách bấm nút mua trong phiên. */
async function placeOrder(opts: {
  skuId: string;
  quantity: number;
  customer?: string;
  session?: string | null;
}) {
  return post(
    "/orders/draft",
    {
      customerId: opts.customer ?? crypto.randomUUID(),
      merchantId: MERCHANT,
      livestreamId: opts.session ?? null,
      source: "BUTTON",
      lines: [{ skuId: opts.skuId, quantity: opts.quantity }],
    },
    { "Idempotency-Key": crypto.randomUUID() },
  );
}

const ADDRESS = [
  ["Nguyễn Thuỳ Trang", "0984122899", "18 Duy Tân, phường Dịch Vọng Hậu, Cầu Giấy, Hà Nội"],
  ["Trần Minh Khoa", "0903551708", "88 Trần Phú, phường Lộc Thọ, Nha Trang"],
  ["Lê Thị Mai", "0912345678", "22 Lê Lợi, phường Vĩnh Ninh, Huế"],
  ["Phạm Quốc Huy", "0909123456", "5 Nguyễn Trãi, phường Bến Thành, Quận 1"],
  ["Đỗ Mỹ Linh", "0977001122", "120 Nguyễn Văn Cừ, phường An Hòa, Cần Thơ"],
] as const;

let personIndex = 0;

async function customerConfirms(order: { confirmToken: string }) {
  const [name, phone, address] = ADDRESS[personIndex % ADDRESS.length];
  personIndex += 1;
  return post(`/orders/confirm/${order.confirmToken}`, {
    recipientName: name,
    recipientPhone: phone,
    shippingAddress: address,
  });
}

/** Ngân hàng báo có tiền về với số tiền tuỳ ý. */
async function bankReports(txnRef: string, amount: string) {
  return post("/payments/bank-webhook", {
    txnRef,
    provider: "vcb",
    providerTxnId: `FT${crypto.randomUUID().slice(0, 12)}`,
    amount,
  });
}

/** Cổng điện tử báo thanh toán thành công. */
async function gatewayReportsSuccess(txnRef: string, amount: string) {
  const payload = {
    txnRef,
    amount,
    providerTxnId: `MOCK-${crypto.randomUUID().slice(0, 8)}`,
    resultCode: "00",
  };
  return post("/payments/mock/ipn", { ...payload, signature: gateway.sign(payload) });
}

const result: Array<[string, string]> = [];
const record = (screen: string, description: string) => result.push([screen, description]);

// ── Các kịch bản ────────────────────────────────────────────────────

/**
 * Nới hạn của đề nghị chờ duyệt cho dữ liệu demo sống đủ lâu để test
 * tay. TTL thật là 5 phút, job nền chạy mỗi 30 giây; để nguyên thì mở
 * trình duyệt ra là hàng đợi duyệt đã trống trơn.
 *
 * Đơn nháp thì không cần: chúng không giữ tồn và không có hạn.
 *
 * CHỈ dùng cho dữ liệu demo. Không đụng tới logic TTL thật.
 */
async function holdRequestLong(minutes = 120) {
  await pool.query(
    `UPDATE purchase_requests SET held_until = NOW() + make_interval(mins => $1)
      WHERE status = 'PENDING' AND merchant_id = $2`,
    [minutes, MERCHANT],
  );
}

/**
 * Xoá sạch dữ liệu nghiệp vụ trước khi dựng lô mới.
 *
 * Chạy seed nhiều lần sẽ chồng dữ liệu các lần trước — tiện khi muốn
 * thêm, phiền khi quay video demo vì màn hình đầy thẻ cũ.
 *
 * KHÔNG đụng bảng livestreams: đó là dữ liệu của đồng đội.
 */
async function cleanOrder() {
  await pool.query(`TRUNCATE
      outbox_events, payment_transactions, payments,
      order_status_history, reservations, order_items,
      order_idempotency_keys, purchase_requests, orders,
      customer_risk, inventory, product_skus, products
    RESTART IDENTITY CASCADE`);
  console.log("Đã dọn sạch dữ liệu đơn hàng, thanh toán và danh mục.");

}

async function main() {
  console.log(`Dựng dữ liệu demo qua ${BASE}`);
  console.log(`Shop: ${MERCHANT}\n`);

  if (process.argv.includes("--reset")) {
    await cleanOrder();
  }

  const session = await createSession("Phiên demo tối nay");

  // 1. Đơn nháp — không giữ tồn, không có hạn, để bao lâu cũng được.
  const sku1 = await createSku(20);
  const d1 = await placeOrder({ skuId: sku1.id, quantity: 2, session });
  record("Đơn hàng", `${d1.orderCode} · NHÁP, chưa giữ tồn, chờ khách xác nhận`);

  // 2. Khách đã mở link xác nhận nhưng chưa điền địa chỉ.
  const sku2 = await createSku(20);
  const d2 = await placeOrder({ skuId: sku2.id, quantity: 1, session });
  await call(`/orders/confirm/${d2.confirmToken}`);
  record("Đơn hàng", `${d2.orderCode} · CHỜ XÁC NHẬN, khách đã mở link`);

  // 3. Đã xác nhận, chưa tạo khoản thu — màn chi tiết mời chọn hình thức.
  const sku3 = await createSku(20);
  const d3 = await placeOrder({ skuId: sku3.id, quantity: 3, session });
  await customerConfirms(d3);
  record("Đơn hàng", `${d3.orderCode} · ĐÃ XÁC NHẬN, chưa có khoản thu`);

  // 4. COD, đang đóng gói.
  const sku4 = await createSku(20);
  const d4 = await placeOrder({ skuId: sku4.id, quantity: 2, session });
  await customerConfirms(d4);
  await post(`/payments/orders/${d4.id}`, { method: "COD" });
  await post(`/orders/${d4.id}/processing`, {});
  record("Đơn hàng", `${d4.orderCode} · ĐANG XỬ LÝ, thu hộ khi giao`);

  // 5. COD đã giao xong — tiền vào đúng lúc hàng rời kho.
  const sku5 = await createSku(20);
  const d5 = await placeOrder({ skuId: sku5.id, quantity: 1, session });
  await customerConfirms(d5);
  await post(`/payments/orders/${d5.id}`, { method: "COD" });
  await post(`/orders/${d5.id}/processing`, {});
  await post(`/orders/${d5.id}/complete`, {});
  record("Đơn hàng", `${d5.orderCode} · HOÀN THÀNH, COD đã thu`);

  // 6. Khách chuyển THIẾU tiền.
  const sku6 = await createSku(20);
  const d6 = await placeOrder({ skuId: sku6.id, quantity: 2, session });
  await customerConfirms(d6);
  const t6 = await post(`/payments/orders/${d6.id}`, { method: "ONLINE" });
  await bankReports(t6.txnRef, (Number(t6.amount) - 100000).toFixed(2));
  record("Thanh toán", `${t6.txnRef} · CHUYỂN THIẾU ${formatMoney(100000)}`);

  // 7. Khách chuyển THỪA tiền.
  const sku7 = await createSku(20);
  const d7 = await placeOrder({ skuId: sku7.id, quantity: 1, session });
  await customerConfirms(d7);
  const t7 = await post(`/payments/orders/${d7.id}`, { method: "ONLINE" });
  await bankReports(t7.txnRef, (Number(t7.amount) + 50000).toFixed(2));
  record("Thanh toán", `${t7.txnRef} · CHUYỂN THỪA ${formatMoney(50000)}`);

  // 8. Chuyển hai lần mới đủ — chứng minh mô hình tách từng lần tiền về.
  const sku8 = await createSku(20);
  const d8 = await placeOrder({ skuId: sku8.id, quantity: 2, session });
  await customerConfirms(d8);
  const t8 = await post(`/payments/orders/${d8.id}`, { method: "ONLINE" });
  await bankReports(t8.txnRef, "200000.00");
  await bankReports(t8.txnRef, (Number(t8.amount) - 200000).toFixed(2));
  record("Thanh toán", `${t8.txnRef} · ĐỦ sau HAI lần chuyển`);

  // 9. Thanh toán qua cổng điện tử.
  const sku9 = await createSku(20);
  const d9 = await placeOrder({ skuId: sku9.id, quantity: 1, session });
  await customerConfirms(d9);
  const t9 = await post(`/payments/orders/${d9.id}`, { method: "ONLINE" });
  await post(`/payments/orders/${d9.id}/checkout`, { gateway: "mock" });
  await gatewayReportsSuccess(t9.txnRef, t9.amount);
  record("Thanh toán", `${t9.txnRef} · ĐÃ THU qua cổng điện tử`);

  // 10. Đã hoàn tiền.
  const sku10 = await createSku(20);
  const d10 = await placeOrder({ skuId: sku10.id, quantity: 1, session });
  await customerConfirms(d10);
  const t10 = await post(`/payments/orders/${d10.id}`, { method: "ONLINE" });
  await bankReports(t10.txnRef, t10.amount);
  await post(`/payments/orders/${d10.id}/refund`, {
    amount: t10.amount,
    reason: "OUT_OF_STOCK",
  });
  record("Thanh toán", `${t10.txnRef} · ĐÃ HOÀN TIỀN`);

  // 11. Khách bỏ không chuyển.
  const sku11 = await createSku(20);
  const d11 = await placeOrder({ skuId: sku11.id, quantity: 1, session });
  await customerConfirms(d11);
  const t11 = await post(`/payments/orders/${d11.id}`, { method: "ONLINE" });
  await post(`/payments/orders/${d11.id}/fail`, { reason: "CUSTOMER_ABANDONED" });
  record("Thanh toán", `${t11.txnRef} · THẤT BẠI, khách bỏ không chuyển`);

  // 12. Đơn bị shop huỷ — tồn trả ngay về kho.
  const sku12 = await createSku(20);
  const d12 = await placeOrder({ skuId: sku12.id, quantity: 4, session });
  await post(`/orders/${d12.id}/cancel`, { reason: "WRONG_ADDRESS" });
  record("Đơn hàng", `${d12.orderCode} · ĐÃ HUỶ, đã trả 4 sản phẩm về kho`);

  // 13. Hết hàng ĐÚNG LÚC xác nhận: hai khách cùng chốt món cuối, người
  // bấm sau nhận 409 OutOfStock và đơn vẫn là nháp.
  const sku13 = await createSku(1);
  const d13a = await placeOrder({ skuId: sku13.id, quantity: 1, session });
  const d13b = await placeOrder({ skuId: sku13.id, quantity: 1, session });
  await customerConfirms(d13a);
  record("Đơn hàng", `${d13a.orderCode} · ĐÃ XÁC NHẬN, giữ được món cuối`);
  record("Đơn hàng", `${d13b.orderCode} · NHÁP, mở link xác nhận sẽ thấy "hết hàng" (409)`);

  // 14. Lúc chốt chỉ còn một phần — BẪY-06.
  const sku14 = await createSku(3);
  const d14 = await placeOrder({ skuId: sku14.id, quantity: 5, session });
  await customerConfirms(d14);
  record("Đơn hàng", `${d14.orderCode} · lúc chốt chỉ còn 3/5, dòng hàng có cờ thiếu`);

  // 15. Khách có lịch sử bom hàng — BẪY-08, không cho COD.
  const riskyCustomer = crypto.randomUUID();
  await pool.query(
    `INSERT INTO customer_risk (customer_id, fraud_count) VALUES ($1, 1)
     ON CONFLICT (customer_id) DO UPDATE SET fraud_count = 1`,
    [riskyCustomer],
  );
  const sku15 = await createSku(20);
  const d15 = await placeOrder({ skuId: sku15.id, quantity: 1, customer: riskyCustomer, session });
  await customerConfirms(d15);
  record("Đơn hàng", `${d15.orderCode} · KHÁCH RỦI RO, chặn COD và giữ hàng ngắn hơn`);

  // 16. GỘP ĐƠN — một khách, hai lần chốt, một đơn.
  const mergingCustomer = crypto.randomUUID();
  const skuA = await createSku(20);
  const skuB = await createSku(20);
  const gop1 = await placeOrder({ skuId: skuA.id, quantity: 2, customer: mergingCustomer, session });
  const gop2 = await placeOrder({ skuId: skuB.id, quantity: 1, customer: mergingCustomer, session });
  record(
    "Đơn hàng",
    `${gop2.orderCode} · GỘP ĐƠN: hai lần chốt ra ${gop1.orderCode === gop2.orderCode ? "MỘT" : "HAI"} đơn, ${gop2.items.length} dòng hàng`,
  );

  // ── Hàng đợi duyệt: mỗi lý do một đề nghị ──────────────────────────

  // 17. Điểm tin cậy lưng chừng.
  const sku17 = await createSku(20);
  const dn1 = await post("/purchase-requests", {
    customerId: crypto.randomUUID(),
    merchantId: MERCHANT,
    livestreamId: session,
    commentId: `fb_${crypto.randomUUID().slice(0, 12)}`,
    source: "COMMENT_AI",
    confidence: 0.62,
    aiResult: { text: "cho e 2 cái màu be size L nhé shop" },
    lines: [{ skuId: sku17.id, quantity: 2 }],
  });
  record("Hàng đợi duyệt", `AI chắc 62% · ${dn1.decision}`);

  // 18. Số lượng bất thường — BẪY-05, VẪN giữ tồn.
  //
  // Lấy từ cấu hình chứ không ghi số cứng: phải nằm giữa ngưỡng review
  // và trần phiên thì mới ra đúng một lý do. Ghi số cứng thì đổi ngưỡng
  // một cái là kịch bản demo sai mà không ai biết.
  const bulkQuantity = config.reviewQtyThreshold + 5;
  const sku18 = await createSku(100);
  const dn2 = await post("/purchase-requests", {
    customerId: crypto.randomUUID(),
    merchantId: MERCHANT,
    livestreamId: session,
    commentId: `fb_${crypto.randomUUID().slice(0, 12)}`,
    source: "COMMENT_AI",
    confidence: 0.97,
    aiResult: { text: `cho chị lấy ${bulkQuantity} cái về bán lại nhé` },
    lines: [{ skuId: sku18.id, quantity: bulkQuantity }],
  });
  record(
    "Hàng đợi duyệt",
    `AI chắc 97% nhưng xin ${bulkQuantity} cái · ${dn2.decision} (${dn2.purchaseRequest.guardReasons}) — VẪN giữ tồn`,
  );

  // 19. Khách gom quá nhiều trong phiên — BẪY-01, KHÔNG giữ tồn.
  //
  // Gom bằng nhiều lần chốt nhỏ để từng lần đều tự thành đơn; một lần
  // chốt lớn bằng cả trần sẽ vướng BẪY-05 và rơi vào hàng đợi trước.
  const holdingCustomer = crypto.randomUUID();
  const sku19 = await createSku(200);
  let held = 0;
  while (held < config.maxHeldPerCustomerPerSession) {
    const extra = Math.min(
      config.reviewQtyThreshold,
      config.maxHeldPerCustomerPerSession - held,
    );
    await placeOrder({ skuId: sku19.id, quantity: extra, customer: holdingCustomer, session });
    held += extra;
  }
  const dn3 = await post("/purchase-requests", {
    customerId: holdingCustomer,
    merchantId: MERCHANT,
    livestreamId: session,
    commentId: `fb_${crypto.randomUUID().slice(0, 12)}`,
    source: "COMMENT_AI",
    confidence: 0.95,
    aiResult: { text: "lấy thêm 3 cái nữa" },
    lines: [{ skuId: sku19.id, quantity: 3 }],
  });
  record(
    "Hàng đợi duyệt",
    `Khách đã gom ${held} món · ${dn3.decision} (${dn3.purchaseRequest.guardReasons}) — KHÔNG giữ thêm tồn`,
  );

  // 20. Khách rủi ro đi qua đường bình luận — BẪY-08.
  await pool.query(
    `INSERT INTO customer_risk (customer_id, expired_count) VALUES ($1, 3)
     ON CONFLICT (customer_id) DO UPDATE SET expired_count = 3`,
    [riskyCustomer],
  );
  const sku20 = await createSku(20);
  const dn4 = await post("/purchase-requests", {
    customerId: riskyCustomer,
    merchantId: MERCHANT,
    livestreamId: session,
    commentId: `fb_${crypto.randomUUID().slice(0, 12)}`,
    source: "COMMENT_AI",
    confidence: 0.99,
    aiResult: { text: "chốt cho em 1 cái ạ" },
    lines: [{ skuId: sku20.id, quantity: 1 }],
  });
  record(
    "Hàng đợi duyệt",
    `Khách có lịch sử bỏ đơn · ${dn4.decision} (${dn4.purchaseRequest.guardReasons})`,
  );

  // ── Tổng kết ───────────────────────────────────────────────────────

  // Hàng đợi duyệt cũng có TTL 5 phút. Nới sau cùng, khi đã tạo
  // xong hết các đề nghị.
  await holdRequestLong();

  console.log("Đã dựng:\n");
  let previousScreen = "";
  for (const [screen, description] of result) {
    if (screen !== previousScreen) {
      console.log(`  ── ${screen} ──`);
      previousScreen = screen;
    }
    console.log(`     ${description}`);
  }

  const lech = await pool.query(
    `SELECT i.sku_id FROM inventory i
       JOIN (SELECT DISTINCT sku_id FROM reservations) d ON d.sku_id = i.sku_id
       LEFT JOIN (SELECT sku_id, SUM(quantity) g FROM reservations
                   WHERE status = 'HOLDING' GROUP BY sku_id) r ON r.sku_id = i.sku_id
      WHERE i.held_quantity <> COALESCE(r.g, 0)`,
  );
  console.log(
    `\nĐối soát tồn kho: ${lech.rowCount === 0 ? "khớp" : `LỆCH ${lech.rowCount} mã`}`,
  );

  console.log("\nMở trình duyệt:");
  console.log("  http://localhost:3000/shop/orders");
  console.log("  http://localhost:3000/shop/payments");
  console.log("  http://localhost:3000/shop/review-queue");

  await pool.end();
}

main().catch(async (err) => {
  console.error("\nHỎNG:", err instanceof Error ? err.message : err);
  await pool.end();
  process.exit(1);
});
