/**
 * Giỏ hàng, đơn của tôi, liên kết mã khách và tra đơn theo bình luận:
 * nhánh lỗi ở tầng HTTP, dùng pool giả nên không cần database.
 */

import express, { type Router } from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCartRouter } from "../../../src/modules/order/routes/cart.routes.js";
import { createMyOrdersRouter } from "../../../src/modules/order/routes/my-orders.routes.js";
import { createOrderRouter } from "../../../src/modules/order/routes/order.routes.js";
import { createCommentConfirmationReceipt } from "../../../src/modules/order/services/comment-confirmation-receipt.js";
import { createCustomerIdentityRouter } from "../../../src/modules/profile/routes/customer-identity.routes.js";
import { activeUsers, bearer } from "../../helpers/access-token.js";
import { fakePool } from "../../helpers/fake-pool.js";

const LIVESTREAM = "33333333-3333-4333-8333-333333333333";
const CUSTOMER = "44444444-4444-4444-8444-444444444444";
const COMMENT = "22222222-2222-4222-8222-222222222222";
const DB_DOWN = new Error("ECONNRESET 10.0.0.5");

function mount(router: Router) {
  const app = express();
  app.use(express.json());
  app.use("/", router);
  return app;
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("database hỏng: 500, không lộ chi tiết, trả kết nối về pool", () => {
  it.each([
    ["xem giỏ", createCartRouter, (app: express.Express) => request(app).get("/").query({ livestreamId: LIVESTREAM })],
    ["đơn của tôi", createMyOrdersRouter, (app: express.Express) => request(app).get("/")],
    ["liên kết mã khách", createCustomerIdentityRouter, (app: express.Express) => request(app).post("/").send({ customerId: CUSTOMER })],
  ])("%s", async (_name, createRouter, send) => {
    const db = fakePool([[/./, DB_DOWN]]);
    const res = await send(mount(createRouter(activeUsers, db.pool))).set("Authorization", bearer(10));
    expect(res.status).toBe(500);
    expect(res.body.error).toBe("InternalServerError");
    expect(JSON.stringify(res.body)).not.toContain("10.0.0.5");
    expect(db.release).toHaveBeenCalledTimes(1);
  });
});

describe("chưa đăng nhập thì không chạm database", () => {
  it.each([
    ["giỏ", createCartRouter],
    ["đơn của tôi", createMyOrdersRouter],
  ])("%s", async (_name, createRouter) => {
    // Không truyền gì: router tự dựng kho tài khoản và pool mặc định.
    expect((await request(mount(createRouter())).get("/")).status).toBe(401);
  });

  it("liên kết mã khách", async () => {
    expect((await request(mount(createCustomerIdentityRouter())).post("/").send({})).status).toBe(401);
  });
});

describe("dữ liệu vào không hợp lệ", () => {
  it("giỏ: thiếu mã phiên là 400", async () => {
    const res = await request(mount(createCartRouter(activeUsers, fakePool().pool)))
      .get("/").set("Authorization", bearer(10));
    expect(res.status).toBe(400);
  });

  it("thêm món mà phiên không bán mã đó là 404", async () => {
    const app = mount(createCartRouter(activeUsers, fakePool().pool));
    for (const product of [{ skuId: "7" }, { skuCode: "A12" }]) {
      const res = await request(app).post("/items").set("Authorization", bearer(10))
        .send({ livestreamId: LIVESTREAM, quantity: 1, ...product });
      expect(res.status).toBe(404);
      expect(res.body.error).toBe("SkuNotFound");
    }
  });

  it("mã khách không phải UUID là 400 kèm lý do", async () => {
    const res = await request(mount(createCustomerIdentityRouter(activeUsers, fakePool().pool)))
      .post("/").set("Authorization", bearer(10)).send({ customerId: "abc" });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain("UUID");
  });
});

describe("tra đơn theo bình luận", () => {
  const lookup = (rules: Parameters<typeof fakePool>[0]) =>
    request(mount(createOrderRouter(fakePool(rules).pool, activeUsers)))
      .get(`/by-comment/${COMMENT}/confirmation`)
      .set("X-Comment-Receipt", createCommentConfirmationReceipt(COMMENT, CUSTOMER, LIVESTREAM));

  it.each([
    ["chờ shop duyệt", { status: "PENDING", reject_reason: null }, { status: "needs_review", reason: null }],
    ["hết hàng", { status: "REJECTED", reject_reason: "OUT_OF_STOCK" }, { status: "unavailable", reason: "OUT_OF_STOCK" }],
  ])("%s", async (_name, row, expected) => {
    const res = await lookup([[/FROM purchase_requests/, { rows: [row] }]]);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(expected);
  });

  it("chưa có đề nghị nhưng đơn nháp đã tạo thì trả luôn link", async () => {
    const res = await lookup([[/idempotency_key = \$1/, { rows: [{ order_code: "LIVE-1", confirm_token: "a/b" }] }]]);
    expect(res.body).toEqual({ status: "ready", orderCode: "LIVE-1", confirmPath: "/confirm/a%2Fb" });
  });

  it("database hỏng là 500", async () => {
    expect((await lookup([[/./, DB_DOWN]])).status).toBe(500);
  });
});

describe("liên kết mã khách với tài khoản", () => {
  it.each([
    ["mã chưa ai nhận, hoặc đã là của chính mình: 204", "10", 204, undefined],
    ["mã đã thuộc tài khoản khác: 409", "99", 409, "CustomerIdClaimed"],
  ])("%s", async (_name, ownerId, status, error) => {
    const db = fakePool([[/INSERT INTO customer_identities/, { rows: [{ user_id: ownerId }] }]]);
    const res = await request(mount(createCustomerIdentityRouter(activeUsers, db.pool)))
      .post("/").set("Authorization", bearer(10)).send({ customerId: CUSTOMER });
    expect(res.status).toBe(status);
    expect(res.body.error).toBe(error);
    expect(db.release).toHaveBeenCalledTimes(1);
  });
});
