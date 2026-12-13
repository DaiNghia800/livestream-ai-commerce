/**
 * Khách tự chọn dịch vụ vận chuyển TRƯỚC khi trả tiền (2026-11-10).
 *
 *   1. Trang xác nhận xin bảng giá theo địa chỉ đã chọn.
 *   2. Khách chọn một dòng; lúc xác nhận server báo giá LẠI, lệch là từ chối.
 *   3. Phí nằm trong tổng đơn → khoản thu (COD/online) và số bưu tá thu
 *      đều đã gồm ship, shop không gánh.
 *   4. Shop tạo vận đơn không nêu hãng thì dùng hãng khách đã chọn.
 *   5. Gọi hãng NGOÀI transaction xác nhận (SCRUM-60): hãng chậm không
 *      được giữ kết nối pool hay khoá dòng đơn.
 */

import crypto from "crypto";
import pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../../src/app.js";
import { config } from "../../../src/config.js";
import type {
  ShippingOption,
  ShippingQuoteService,
} from "../../../src/modules/shipping/services/shipping-quote.service.js";
import { OrderLifecycleService } from "../../../src/modules/order/services/order-lifecycle.service.js";
import { createSkuWithStock } from "../../helpers/catalog.helper.js";

const pool = new pg.Pool({ connectionString: config.databaseUrl });
const app = createApp();

let wardCode = "";

beforeAll(async () => {
  const res = await request(app).get(
    `/api/shipments/wards-current?province=${encodeURIComponent("Khánh Hòa")}`
  );
  const ward = (res.body.items as Array<{ code: string; name: string }>).find((w) =>
    /^Phường Nha Trang$/.test(w.name)
  );
  expect(ward).toBeDefined();
  wardCode = ward!.code;
});

afterAll(async () => {
  await pool.end();
});

const ADDRESS = {
  recipientName: "Lê Trần Tiến",
  recipientPhone: "0989541246",
  provinceName: "Khánh Hòa",
  streetLine: "88 Trần Phú",
};

async function createDraft(quantity = 2) {
  const skuId = await createSkuWithStock(pool, 50);
  const res = await request(app)
    .post("/api/orders/draft")
    .set("Idempotency-Key", crypto.randomUUID())
    .send({
      customerId: crypto.randomUUID(),
      merchantId: crypto.randomUUID(),
      source: "BUTTON",
      lines: [{ skuId, quantity }],
    });
  expect(res.status).toBe(201);
  return {
    ...(res.body as { id: string; orderCode: string; confirmToken: string; totalAmount: string }),
    skuId,
  };
}

function requestQuotes(token: string, paymentMethod?: "COD" | "ONLINE") {
  return request(app)
    .post(`/api/orders/confirm/${token}/shipping-options`)
    .send({ provinceName: ADDRESS.provinceName, wardCode, streetLine: ADDRESS.streetLine, paymentMethod });
}

interface QuoteRow { carrier: string; serviceCode: string; fee: string }

function confirmWith(token: string, extra: Record<string, unknown> = {}) {
  return request(app)
    .post(`/api/orders/confirm/${token}`)
    .send({ ...ADDRESS, wardCode, paymentMethod: "COD", ...extra });
}

async function readOrder(orderId: string) {
  const r = await pool.query<{
    status: string; total_amount: string; shipping_fee: string;
    shipping_carrier: string | null; shipping_service_code: string | null;
  }>(
    `SELECT status, total_amount, shipping_fee, shipping_carrier, shipping_service_code
       FROM orders WHERE id = $1`,
    [orderId]
  );
  return r.rows[0];
}

async function readPayment(orderId: string) {
  const r = await pool.query<{ amount: string; method: string }>(
    `SELECT amount, method FROM payments WHERE order_id = $1`,
    [orderId]
  );
  return r.rows[0];
}

describe("Bảng giá vận chuyển cho khách", () => {
  it("trả cổng giả và shop tự giao, khối lượng ước theo số món", async () => {
    const order = await createDraft(2);
    const res = await requestQuotes(order.confirmToken);

    expect(res.status).toBe(200);
    expect(res.body.weightGram).toBe(2 * config.shippingQuoteWeightGram);
    const goods = (res.body.items as QuoteRow[]).map((o) => o.carrier).sort();
    expect(goods).toEqual(["mock", "self"]);
    const self = (res.body.items as QuoteRow[]).find((o) => o.carrier === "self")!;
    expect(self.fee).toBe(config.selfDeliveryFee);
  });

  it("giỏ chưa thành đơn (trang live): báo giá theo số món và tiền hàng client gửi", async () => {
    const res = await request(app).post("/api/orders/shipping-options").send({
      provinceName: ADDRESS.provinceName,
      wardCode,
      streetLine: ADDRESS.streetLine,
      paymentMethod: "COD",
      itemCount: 3,
      goodsAmount: "750000",
    });
    expect(res.status).toBe(200);
    expect(res.body.weightGram).toBe(3 * config.shippingQuoteWeightGram);
    const goods = (res.body.items as QuoteRow[]).map((o) => o.carrier).sort();
    expect(goods).toEqual(["mock", "self"]);

    // Cùng địa chỉ, cùng số món → cùng giá với bảng theo token: khách thấy
    // một con số ở màn live và bước xác nhận không bị 409 vô cớ.
    const order = await createDraft(3);
    const byToken = (await requestQuotes(order.confirmToken, "COD")).body.items as QuoteRow[];
    const fromCart = res.body.items as QuoteRow[];
    for (const o of byToken) {
      expect(fromCart.find((x) => x.carrier === o.carrier && x.serviceCode === o.serviceCode)?.fee).toBe(o.fee);
    }
  });

  it("giỏ chưa thành đơn: thiếu số món hoặc tiền hàng sai dạng thì 400", async () => {
    const res = await request(app).post("/api/orders/shipping-options").send({
      provinceName: ADDRESS.provinceName,
      wardCode,
      streetLine: ADDRESS.streetLine,
      itemCount: 0,
      goodsAmount: "abc",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("ValidationError");
  });

  it("token sai thì 404, phường không thuộc tỉnh thì 400", async () => {
    expect((await requestQuotes("khong-co-token")).status).toBe(404);

    const order = await createDraft();
    const res = await request(app)
      .post(`/api/orders/confirm/${order.confirmToken}/shipping-options`)
      .send({ provinceName: "Hà Nội", wardCode, streetLine: ADDRESS.streetLine });
    expect(res.status).toBe(400);
  });
});

describe("Xác nhận kèm dịch vụ đã chọn", () => {
  it("COD: phí ghi vào đơn, tổng và khoản thu đều gồm ship", async () => {
    const order = await createDraft(2);
    const quotes = (await requestQuotes(order.confirmToken)).body.items as QuoteRow[];
    const mock = quotes.find((o) => o.carrier === "mock")!;
    expect(Number(mock.fee)).toBeGreaterThan(0);

    const res = await confirmWith(order.confirmToken, {
      shippingOption: { carrier: "mock", serviceCode: mock.serviceCode, fee: mock.fee },
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CONFIRMED");
    expect(res.body.shippingCarrier).toBe("mock");
    expect(res.body.shippingFee).toBe(`${mock.fee}.00`);

    const goodsAmount = Number(order.totalAmount);
    const total = goodsAmount + Number(mock.fee);
    expect(Number(res.body.totalAmount)).toBe(total);

    const db = await readOrder(order.id);
    expect(db.shipping_carrier).toBe("mock");
    expect(db.shipping_service_code).toBe(mock.serviceCode);
    expect(Number(db.total_amount)).toBe(total);
    // Khoản thu chụp tổng ĐÃ gồm ship: bưu tá thu đúng số này.
    expect(Number((await readPayment(order.id)).amount)).toBe(total);
  });

  it("ONLINE: khoản thu chờ tiền về cũng đã gồm phí ship", async () => {
    const order = await createDraft(1);
    const quotes = (await requestQuotes(order.confirmToken, "ONLINE")).body.items as QuoteRow[];
    const mock = quotes.find((o) => o.carrier === "mock")!;

    const res = await confirmWith(order.confirmToken, {
      paymentMethod: "ONLINE",
      shippingOption: { carrier: "mock", serviceCode: mock.serviceCode, fee: mock.fee },
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("AWAITING_PAYMENT");
    const payment = await readPayment(order.id);
    expect(payment.method).toBe("ONLINE");
    expect(Number(payment.amount)).toBe(Number(order.totalAmount) + Number(mock.fee));
  });

  it("giá khách gửi lệch giá server → 409 kèm giá thật, đơn vẫn là nháp", async () => {
    const order = await createDraft(2);
    const quotes = (await requestQuotes(order.confirmToken)).body.items as QuoteRow[];
    const mock = quotes.find((o) => o.carrier === "mock")!;

    const res = await confirmWith(order.confirmToken, {
      shippingOption: { carrier: "mock", serviceCode: mock.serviceCode, fee: "1" },
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("ShippingQuoteChanged");
    expect(res.body.actualFee).toBe(mock.fee);
    expect(res.body.expectedFee).toBe("1");

    const db = await readOrder(order.id);
    expect(["DRAFT", "PENDING_CONFIRMATION"]).toContain(db.status);
    expect(Number(db.shipping_fee)).toBe(0);
    expect(db.shipping_carrier).toBeNull();
  });

  it("hãng shop không mở cho khách → 422", async () => {
    const order = await createDraft();
    const res = await confirmWith(order.confirmToken, {
      shippingOption: { carrier: "ghn", serviceCode: "2", fee: "30000" },
    });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("ShippingOptionUnavailable");
  });

  it("không chọn gì thì như trước: phí 0, hãng để shop quyết", async () => {
    const order = await createDraft();
    const res = await confirmWith(order.confirmToken);
    expect(res.status).toBe(200);
    expect(res.body.shippingCarrier).toBeNull();
    expect(res.body.shippingFee).toBe("0.00");
    expect(res.body.totalAmount).toBe(order.totalAmount);
  });

  it("token sai thì 404 ngay ở bước báo giá, chưa gọi hãng", async () => {
    const res = await confirmWith("khong-co-token-nay", {
      shippingOption: { carrier: "mock", serviceCode: "std", fee: "25000" },
    });
    expect(res.status).toBe(404);
  });

  it("địa chỉ gõ tay không tách được tỉnh/phường thì 409, đơn vẫn nháp", async () => {
    const order = await createDraft();
    const res = await request(app)
      .post(`/api/orders/confirm/${order.confirmToken}`)
      .send({
        recipientName: ADDRESS.recipientName,
        recipientPhone: ADDRESS.recipientPhone,
        shippingAddress: "gần chợ, hỏi ai cũng biết nhà",
        paymentMethod: "COD",
        shippingOption: { carrier: "mock", serviceCode: "std", fee: "25000" },
      });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("ShippingQuoteChanged");
    expect(["DRAFT", "PENDING_CONFIRMATION"]).toContain((await readOrder(order.id)).status);
  });

  it("shop tự giao: phí theo cấu hình, không gọi hãng nào", async () => {
    const order = await createDraft();
    const res = await confirmWith(order.confirmToken, {
      shippingOption: { carrier: "self", serviceCode: "self", fee: config.selfDeliveryFee },
    });
    expect(res.status).toBe(200);
    expect(res.body.shippingCarrier).toBe("self");
  });
});

describe("Shop tạo vận đơn sau khi khách đã chọn hãng", () => {
  it("không nêu hãng thì dùng hãng khách chọn; bưu tá thu tổng đã gồm ship", async () => {
    const order = await createDraft(2);
    const quotes = (await requestQuotes(order.confirmToken)).body.items as QuoteRow[];
    const mock = quotes.find((o) => o.carrier === "mock")!;
    const confirmRes = await confirmWith(order.confirmToken, {
      shippingOption: { carrier: "mock", serviceCode: mock.serviceCode, fee: mock.fee },
    });
    expect(confirmRes.status).toBe(200);

    const shipment = await request(app).post("/api/shipments").send({ orderId: order.id, weightGram: 600 });
    expect(shipment.status).toBe(201);
    expect(shipment.body.carrier).toBe("mock");
    expect(Number(shipment.body.codAmount)).toBe(Number(order.totalAmount) + Number(mock.fee));
  });
});

describe("Gọi hãng ngoài transaction xác nhận (SCRUM-60)", () => {
  const QUOTED_FEE = "25000";

  /**
   * Service dùng pool riêng để đếm kết nối đang bị mượn đúng lúc gọi
   * hãng. Hãng giả trả phí cố định và cho phép chen một việc vào giữa
   * lúc "đang chờ hãng" — mô phỏng shop đổi giá trong mấy giây đó.
   */
  function buildService(duringQuote?: () => Promise<void>) {
    const isolatedPool = new pg.Pool({ connectionString: config.databaseUrl });
    const checkedOutOnQuote: number[] = [];
    const fakeCarrier = {
      async quoteOne(carrier: string, serviceCode: string | null): Promise<ShippingOption> {
        checkedOutOnQuote.push(isolatedPool.totalCount - isolatedPool.idleCount);
        if (duringQuote) await duringQuote();
        return { carrier, carrierLabel: "Hãng giả", serviceCode: serviceCode ?? "std", fee: QUOTED_FEE, etaText: null };
      },
    } as unknown as ShippingQuoteService;
    return { service: new OrderLifecycleService(isolatedPool, fakeCarrier), isolatedPool, checkedOutOnQuote };
  }

  const chosenOption = { carrier: "mock", serviceCode: "std", fee: QUOTED_FEE };

  it("lúc chờ hãng trả lời không giữ kết nối nào; phí vẫn vào đơn", async () => {
    const order = await createDraft(2);
    const { service, isolatedPool, checkedOutOnQuote } = buildService();
    try {
      const confirmed = await service.confirmOrder(order.confirmToken, {
        ...ADDRESS, wardCode, paymentMethod: "COD", shippingOption: chosenOption,
      });
      expect(confirmed.status).toBe("CONFIRMED");
      expect(checkedOutOnQuote).toEqual([0]);
      expect(Number((await readOrder(order.id)).shipping_fee)).toBe(Number(QUOTED_FEE));
    } finally {
      await isolatedPool.end();
    }
  });

  it("giá hàng giảm trong lúc chờ hãng → 409 báo giá lại, đơn vẫn nháp; lần sau qua", async () => {
    const order = await createDraft(2);
    let priceDropped = false;
    const { service, isolatedPool } = buildService(async () => {
      if (priceDropped) return;
      priceDropped = true;
      await pool.query(`UPDATE product_skus SET price = 150000 WHERE id = $1`, [order.skuId]);
    });
    const confirmInput = { ...ADDRESS, wardCode, paymentMethod: "COD" as const, shippingOption: chosenOption };
    try {
      await expect(service.confirmOrder(order.confirmToken, confirmInput)).rejects.toMatchObject({
        code: "SHIPPING_QUOTE_CHANGED",
        actualFee: "đơn vừa thay đổi, cần báo giá lại",
      });
      const draft = await readOrder(order.id);
      expect(["DRAFT", "PENDING_CONFIRMATION"]).toContain(draft.status);
      expect(Number(draft.shipping_fee)).toBe(0);

      // Khách bấm lại: lần này báo giá theo giá mới, transaction khớp.
      const confirmed = await service.confirmOrder(order.confirmToken, confirmInput);
      expect(confirmed.status).toBe("CONFIRMED");
      expect(Number(confirmed.totalAmount)).toBe(2 * 150000 + Number(QUOTED_FEE));
    } finally {
      await isolatedPool.end();
    }
  });

  it("xác nhận lại đơn đã xác nhận không gọi hãng lần nữa", async () => {
    const order = await createDraft(1);
    const { service, isolatedPool, checkedOutOnQuote } = buildService();
    const confirmInput = { ...ADDRESS, wardCode, paymentMethod: "COD" as const, shippingOption: chosenOption };
    try {
      await service.confirmOrder(order.confirmToken, confirmInput);
      const again = await service.confirmOrder(order.confirmToken, confirmInput);
      expect(again.status).toBe("CONFIRMED");
      expect(checkedOutOnQuote).toHaveLength(1);
    } finally {
      await isolatedPool.end();
    }
  });
});
