/**
 * Trang thanh toán của khách: các ca bị từ chối và lỗi hệ thống.
 * Toàn bộ dùng tài khoản ngân hàng giả và pool giả.
 */

import crypto from "crypto";
import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../../../src/config.js";
import { CustomerBankTransferController } from "../../../src/modules/payment/controllers/customer-bank-transfer.controller.js";
import { UnknownTransferError } from "../../../src/modules/payment/errors/payment.errors.js";
import { CustomerBankTransferService } from "../../../src/modules/payment/services/customer-bank-transfer.service.js";
import type { PaymentService } from "../../../src/modules/payment/services/payment.service.js";
import { fakePool } from "../../helpers/fake-pool.js";

const BANK = {
  merchantId: "m-1", bankCode: "Vietcombank", accountNumber: "1234567890",
  accountName: "TEST ACCOUNT", sepayWebhookSecret: "test-sepay-secret",
};
const previous = { ...config.customerBankTransfer };
type Rules = NonNullable<Parameters<typeof fakePool>[0]>;

const orderRow = (overrides: Record<string, unknown> = {}): Rules[number] => [
  /FROM orders WHERE confirm_token/, { rows: [{ id: "o-1", merchantId: "m-1", status: "AWAITING_PAYMENT", ...overrides }] },
];
const paymentRow = (overrides: Record<string, unknown> = {}): Rules[number] => [
  /FROM payments p/, { rows: [{ method: "ONLINE", provider: "sepay-test", status: "PENDING", amount: "100000", paidAmount: "0", txnRef: "LV1", ...overrides }] },
];

function appWith(rules: Rules, payments: Partial<Record<keyof PaymentService, unknown>> = {}) {
  const db = fakePool(rules);
  const paymentService = payments as unknown as PaymentService;
  const controller = new CustomerBankTransferController(
    new CustomerBankTransferService(db.pool, paymentService), paymentService
  );
  const app = express();
  app.use(express.json({ verify: (req, _res, buf) => { (req as { rawBody?: Buffer }).rawBody = buf; } }));
  app.get("/:token", controller.get);
  app.post("/:token", controller.create);
  app.get("/:token/status", controller.status);
  app.get("/:token/gateways", controller.gateways);
  app.post("/:token/checkout", controller.checkout);
  app.put("/webhook", controller.sepayTestWebhook);
  return { app, db };
}

beforeEach(() => {
  Object.assign(config.customerBankTransfer, BANK);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  Object.assign(config.customerBankTransfer, previous);
  vi.restoreAllMocks();
});

const ENDPOINTS: Array<["get" | "post", string]> = [
  ["get", "/t"], ["post", "/t"], ["get", "/t/status"], ["get", "/t/gateways"], ["post", "/t/checkout"],
];

describe("mọi endpoint của khách", () => {
  it.each(ENDPOINTS)("%s %s: token bịa là 404", async (method, path) => {
    const { app, db } = appWith([]);
    expect((await request(app)[method](path)).status).toBe(404);
    expect(db.release).toHaveBeenCalledTimes(1);
  });

  it.each(ENDPOINTS)("%s %s: database hỏng là 500, không lộ chi tiết", async (method, path) => {
    const { app } = appWith([[/./, new Error("ECONNRESET 10.0.0.5")]]);
    const res = await request(app)[method](path);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "InternalServerError" });
  });
});

describe("khởi tạo chuyển khoản và thanh toán", () => {
  it("shop chưa cấu hình ngân hàng là 503", async () => {
    config.customerBankTransfer.accountNumber = "";
    const createForOrder = vi.fn();
    expect((await request(appWith([orderRow()], { createForOrder }).app).post("/t")).status).toBe(503);
    expect(createForOrder).not.toHaveBeenCalled();
  });

  it.each(["/t", "/t/checkout"])("%s: đơn đã huỷ thì không nhận tiền nữa", async (path) => {
    const res = await request(appWith([orderRow({ status: "CANCELLED" })]).app).post(path);
    expect(res.status).toBe(409);
  });

  it("đơn đã chọn cách trả khác là 409", async () => {
    const { app } = appWith([orderRow(), paymentRow({ method: "COD", provider: null })], {
      createForOrder: vi.fn().mockResolvedValue({}),
    });
    expect((await request(app).post("/t")).status).toBe(409);
  });

  it("checkout chuyển đúng cổng và IP khách cho dịch vụ thanh toán", async () => {
    const startCheckout = vi.fn().mockResolvedValue({ payUrl: "http://pay", provider: "mock", extra: "bí mật" });
    const { app } = appWith([orderRow()], { startCheckout });
    const res = await request(app).post("/t/checkout").set("X-Forwarded-For", "203.0.113.7, 10.0.0.1").send({ gateway: "mock" });
    expect(res.body).toEqual({ payUrl: "http://pay", provider: "mock" });
    expect(startCheckout).toHaveBeenCalledWith({ orderId: "o-1", gateway: "mock", clientIp: "203.0.113.7" });

    await request(app).post("/t/checkout").send({ gateway: 123 });
    expect(startCheckout.mock.calls[1][0].gateway).toBeUndefined();
  });
});

describe("tình trạng thanh toán", () => {
  it.each<[string, Rules, string | null]>([
    ["đơn đã đóng", [orderRow({ status: "CANCELLED" })], "ORDER_CLOSED"],
    ["khách chọn COD", [orderRow(), paymentRow({ method: "COD", provider: null })], "OTHER_PAYMENT_SELECTED"],
    ["đang trả qua cổng khác", [orderRow(), paymentRow({ provider: "vnpay" })], "OTHER_PAYMENT_SELECTED"],
    ["shop khác", [orderRow({ merchantId: "m-2" })], "UNCONFIGURED"],
  ])("%s thì không hiện số tài khoản", async (_name, rules, reason) => {
    const { body } = await request(appWith(rules).app).get("/t");
    expect(body).toMatchObject({ available: false, reason, accountNumber: null, qrUrl: null });
  });

  it("mã QR chỉ đòi phần còn thiếu", async () => {
    const { body } = await request(appWith([orderRow(), paymentRow({ paidAmount: "40000" })]).app).get("/t");
    expect(new URL(body.qrUrl).searchParams.get("amount")).toBe("60000");
  });

  it.each([{ paidAmount: "100000" }, { txnRef: null }, { amount: "abc" }])(
    "số tiền hoặc mã không hợp lệ thì không sinh QR: %j", async (payment) => {
      expect((await request(appWith([orderRow(), paymentRow(payment)]).app).get("/t")).status).toBe(409);
    }
  );

  it("hỏi trạng thái: chưa có thanh toán thì mọi trường null", async () => {
    const { app } = appWith([orderRow()]);
    expect((await request(app).get("/t/status")).body).toEqual({ method: null, status: null, amount: null, paidAmount: null });
    const paid = appWith([orderRow(), paymentRow({ status: "PAID", paidAmount: "100000" })]);
    expect((await request(paid.app).get("/t/status")).body).toMatchObject({ method: "ONLINE", status: "PAID" });
  });
});

describe("webhook SePay", () => {
  const TRANSFER = { id: 1, code: "LV1", accountNumber: BANK.accountNumber, transferType: "in", transferAmount: 100000 };

  function send(recordBankTransfer: ReturnType<typeof vi.fn>, headers: (raw: string) => Record<string, string>, body: object = TRANSFER) {
    const raw = JSON.stringify(body);
    return request(appWith([], { recordBankTransfer }).app).put("/webhook")
      .set("Content-Type", "application/json").set(headers(raw)).send(raw);
  }
  const signed = (ageSeconds = 0) => (raw: string) => {
    const timestamp = String(Math.floor(Date.now() / 1000) - ageSeconds);
    const signature = "sha256=" + crypto.createHmac("sha256", BANK.sepayWebhookSecret).update(`${timestamp}.${raw}`).digest("hex");
    return { "X-SePay-Timestamp": timestamp, "X-SePay-Signature": signature };
  };

  it.each<[string, (raw: string) => Record<string, string>]>([
    ["không có header nào", () => ({})],
    ["gói tin cũ quá 5 phút (phát lại)", signed(600)],
    ["thiếu chữ ký", (raw) => ({ "X-SePay-Timestamp": signed()(raw)["X-SePay-Timestamp"] })],
  ])("%s → 401 và không ghi tiền", async (_name, headers) => {
    const record = vi.fn();
    expect((await send(record, headers)).status).toBe(401);
    expect(record).not.toHaveBeenCalled();
  });

  it("chuyển vào tài khoản khác → 400 và không ghi tiền", async () => {
    const record = vi.fn();
    expect((await send(record, signed(), { ...TRANSFER, accountNumber: "999" })).status).toBe(400);
    expect(record).not.toHaveBeenCalled();
  });

  it("mã chuyển khoản không khớp đơn nào → 409; lỗi hệ thống → 500", async () => {
    expect((await send(vi.fn().mockRejectedValue(new UnknownTransferError("LV1")), signed())).status).toBe(409);
    expect((await send(vi.fn().mockRejectedValue(new Error("db down")), signed())).status).toBe(500);
  });
});
