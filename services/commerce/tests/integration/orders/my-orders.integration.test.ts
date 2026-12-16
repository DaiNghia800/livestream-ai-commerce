/**
 * Màn "Đơn mua": đơn của đúng tài khoản, gom qua mọi mã khách của họ.
 */

import crypto from "crypto";
import pg from "pg";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../../src/app.js";
import { config } from "../../../src/config.js";
import { createSkuWithStock } from "../../helpers/catalog.helper.js";

const pool = new pg.Pool({ connectionString: config.databaseUrl });
const app = createApp();

afterAll(async () => {
  await pool.end();
});

async function register(): Promise<string> {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ full_name: "Lê Trần Tiến", email: `k-${crypto.randomUUID()}@example.com`, password: "mat-khau-123" });
  return res.body.access_token as string;
}

async function linkCustomer(token: string, customerId: string) {
  expect(
    (await request(app).post("/api/me/customer-ids").set("Authorization", `Bearer ${token}`).send({ customerId })).status
  ).toBe(204);
}

async function createDraft(customerId: string) {
  const sku = await createSkuWithStock(pool, 10);
  const res = await request(app)
    .post("/api/orders/draft")
    .set("Idempotency-Key", crypto.randomUUID())
    .send({ customerId, merchantId: crypto.randomUUID(), source: "COMMENT_AI", lines: [{ skuId: sku, quantity: 2 }] });
  expect(res.status).toBe(201);
  return res.body as { id: string; orderCode: string; confirmToken: string };
}

describe("GET /api/me/orders", () => {
  it("không đăng nhập thì 401", async () => {
    expect((await request(app).get("/api/me/orders")).status).toBe(401);
  });

  it("chỉ thấy đơn của mình, gom qua MỌI mã khách, mới nhất lên trước", async () => {
    const me = await register();
    const otherUser = await register();
    const deviceOne = crypto.randomUUID();
    const deviceTwo = crypto.randomUUID();
    const otherCustomer = crypto.randomUUID();
    await linkCustomer(me, deviceOne);
    await linkCustomer(me, deviceTwo);
    await linkCustomer(otherUser, otherCustomer);

    const d1 = await createDraft(deviceOne);
    const d2 = await createDraft(deviceTwo);
    await createDraft(otherCustomer);
    await createDraft(crypto.randomUUID()); // khách vãng lai, không thuộc ai

    const res = await request(app).get("/api/me/orders").set("Authorization", `Bearer ${me}`);
    expect(res.status).toBe(200);
    const codes = res.body.items.map((o: { orderCode: string }) => o.orderCode);
    expect(codes).toEqual([d2.orderCode, d1.orderCode]);

    // Chủ đơn được thấy token để bấm "Xác nhận đơn" ngay từ danh sách.
    expect(res.body.items[0].confirmToken).toBe(d2.confirmToken);
    expect(res.body.items[0].items).toEqual([
      expect.objectContaining({ quantity: 2, productName: "Sản phẩm test" }),
    ]);
    expect(res.body.items[0].payment).toBeNull();
    expect(res.body.items[0].shipment).toBeNull();
  });

  it("lọc theo nhóm trạng thái của tab", async () => {
    const me = await register();
    const customerId = crypto.randomUUID();
    await linkCustomer(me, customerId);
    const input = await createDraft(customerId);
    const checkout = await createDraft(customerId);
    const confirm = await request(app).post(`/api/orders/confirm/${checkout.confirmToken}`)
      .set("Authorization", `Bearer ${me}`)
      .send({ recipientName: "Lê Trần Tiến", recipientPhone: "0989541246",
        shippingAddress: "88 Trần Phú, Nha Trang, Khánh Hoà", paymentMethod: "COD" });
    expect(confirm.status).toBe(200);

    const pending = await request(app).get("/api/me/orders?group=AWAITING_CONFIRMATION").set("Authorization", `Bearer ${me}`);
    expect(pending.body.items.map((o: { id: string }) => o.id)).toEqual([input.id]);

    const processing = await request(app).get("/api/me/orders?group=PROCESSING").set("Authorization", `Bearer ${me}`);
    expect(processing.body.items.map((o: { id: string }) => o.id)).toEqual([checkout.id]);
    expect(processing.body.items[0].payment).toEqual({ method: "COD", status: "PENDING" });

    expect((await request(app).get("/api/me/orders?group=LINH_TINH").set("Authorization", `Bearer ${me}`)).status).toBe(400);
  });
});
