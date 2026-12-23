/**
 * HTTP của module vận chuyển: danh mục địa chỉ, giả lập hãng, và bảng
 * tra lỗi → mã HTTP. Service là đồ giả nên không cần database.
 */

import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as carriers from "../../../src/modules/shipping/carriers/index.js";
import {
  CarrierNotConfiguredError,
  CarrierRejectedError,
  GhnCarrier,
  UnknownCarrierError,
  WebhookAuthError,
} from "../../../src/modules/shipping/carriers/index.js";
import { ShipmentController } from "../../../src/modules/shipping/controllers/shipment.controller.js";
import { ShippingWebhookController } from "../../../src/modules/shipping/controllers/shipping-webhook.controller.js";
import { TrackingController } from "../../../src/modules/shipping/controllers/tracking.controller.js";
import { ShipmentNotFoundError } from "../../../src/modules/shipping/errors/shipping.errors.js";
import type { ShipmentService } from "../../../src/modules/shipping/services/shipment.service.js";
import type { ShippingWebhookService } from "../../../src/modules/shipping/services/shipping-webhook.service.js";
import { DomainError } from "../../../src/shared/errors/domain.errors.js";
import { fakePool } from "../../helpers/fake-pool.js";

const originalNodeEnv = process.env.NODE_ENV;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  process.env.NODE_ENV = originalNodeEnv;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function appWith(service: Partial<Record<keyof ShipmentService, unknown>> = {}) {
  const controller = new ShipmentController(service as unknown as ShipmentService);
  const app = express();
  app.use(express.json());
  app.get("/", controller.list);
  app.get("/provinces", controller.provinces);
  app.get("/current-wards", controller.currentWards);
  app.get("/places", controller.places);
  app.get("/:id", controller.detail);
  app.post("/:id/simulate", controller.simulate);
  app.post("/:id/status", controller.pushStatus);
  return app;
}

describe("danh mục địa chỉ", () => {
  it("trả đủ 34 tỉnh/thành hiện hành", async () => {
    const res = await request(appWith()).get("/provinces");
    expect(res.body.items).toHaveLength(34);
  });

  it("phường theo tỉnh; tỉnh lạ hoặc bỏ trống là 400", async () => {
    const app = appWith();
    const { body } = await request(app).get("/provinces");
    const ok = await request(app).get("/current-wards").query({ province: body.items[0] });
    expect(ok.status).toBe(200);
    expect(ok.body.items.length).toBeGreaterThan(0);
    expect((await request(app).get("/current-wards").query({ province: "Atlantis" })).status).toBe(400);
    expect((await request(app).get("/current-wards")).status).toBe(400);
  });

  it("quận/phường: tỉnh lạ hoặc bỏ trống là 400", async () => {
    expect((await request(appWith()).get("/places").query({ province: "Atlantis" })).status).toBe(400);
    expect((await request(appWith()).get("/places")).status).toBe(400);
  });

  it("chưa khai khoá GHN thì trả rỗng kèm lý do, không khoá người dùng", async () => {
    vi.spyOn(carriers, "getCarrier").mockImplementation(() => {
      throw new CarrierNotConfiguredError("ghn", ["GHN_TOKEN"]);
    });
    const res = await request(appWith()).get("/places").query({ province: "Hà Nội" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], reason: "CARRIER_NOT_CONFIGURED" });
  });

  it("có quận thì hỏi phường, không có thì hỏi quận", async () => {
    const districts = vi.spyOn(GhnCarrier.prototype, "listDistricts").mockResolvedValue(["Quận Ba Đình"]);
    const wards = vi.spyOn(GhnCarrier.prototype, "listWards").mockResolvedValue(["Phường Điện Biên"]);
    const first = await request(appWith()).get("/places").query({ province: "Hà Nội" });
    expect(first.body.items).toEqual(["Quận Ba Đình"]);
    const second = await request(appWith()).get("/places").query({ province: "Hà Nội", district: "Quận Ba Đình" });
    expect(second.body.items).toEqual(["Phường Điện Biên"]);
    expect(districts).toHaveBeenCalledTimes(1);
    expect(wards).toHaveBeenCalledWith(expect.any(String), "Quận Ba Đình");
  });

  it("GHN chết thì vẫn 200 để màn hình lùi về ô gõ tay", async () => {
    vi.spyOn(GhnCarrier.prototype, "listDistricts").mockRejectedValue(new Error("timeout"));
    const res = await request(appWith()).get("/places").query({ province: "Hà Nội" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], reason: "CARRIER_UNAVAILABLE" });
  });
});

describe("giả lập hãng", () => {
  it("production thì bị chặn 403 và không chạm service", async () => {
    process.env.NODE_ENV = "production";
    const simulateCarrierEvent = vi.fn();
    const res = await request(appWith({ simulateCarrierEvent })).post("/s-1/simulate").send({ code: "picked" });
    expect(res.status).toBe(403);
    expect(simulateCarrierEvent).not.toHaveBeenCalled();
  });

  it("thiếu mã mốc là 400", async () => {
    expect((await request(appWith()).post("/s-1/simulate").send({})).status).toBe(400);
  });
});

describe("lỗi nghiệp vụ ra đúng mã HTTP", () => {
  class UnlistedError extends DomainError {
    readonly code = "CHUA_KHAI_TRONG_BANG";
  }

  it.each([
    ["không tìm thấy", new ShipmentNotFoundError("s-1"), 404, "SHIPMENT_NOT_FOUND"],
    ["lỗi nghiệp vụ chưa khai trong bảng", new UnlistedError("lạ"), 400, "CHUA_KHAI_TRONG_BANG"],
    ["hãng chưa khai khoá", new CarrierNotConfiguredError("ghtk", ["GHTK_TOKEN"]), 503, "CARRIER_NOT_CONFIGURED"],
    ["hãng không tồn tại", new UnknownCarrierError("abc"), 400, "UNKNOWN_CARRIER"],
    ["hãng từ chối", new CarrierRejectedError("ghn", "sai địa chỉ"), 502, "CARRIER_REJECTED"],
    ["lỗi ngoài dự kiến", new Error("ECONNRESET 10.0.0.5"), 500, "INTERNAL_ERROR"],
  ])("%s", async (_name, error, status, code) => {
    const res = await request(
      appWith({ getShipmentDetail: vi.fn().mockRejectedValue(error) })
    ).get("/s-1");
    expect(res.status).toBe(status);
    expect(res.body.error).toBe(code);
    // Chi tiết hạ tầng không được lộ ra ngoài.
    expect(JSON.stringify(res.body)).not.toContain("10.0.0.5");
  });

  it("danh sách hỏng cũng đi qua cùng một bảng lỗi", async () => {
    const app = appWith({ listForMerchant: vi.fn().mockRejectedValue(new Error("db down")) });
    expect((await request(app).get("/")).status).toBe(500);
    expect((await request(app).get("/").query({ limit: 9999 })).status).toBe(400);
  });

  it("trạng thái bấm tay không hợp lệ là 400", async () => {
    expect((await request(appWith()).post("/s-1/status").send({ status: "CREATED" })).status).toBe(400);
  });
});

describe("webhook của hãng", () => {
  function webhookApp(handle: ReturnType<typeof vi.fn>) {
    const app = express();
    app.use(express.json());
    app.post("/:carrier", new ShippingWebhookController({ handle } as unknown as ShippingWebhookService).receive);
    return app;
  }

  it("bí mật nhận từ query, và query thắng header", async () => {
    const handle = vi.fn().mockResolvedValue({ result: "APPLIED" });
    await request(webhookApp(handle)).post("/ghn?s=tu-query").set("x-webhook-secret", "tu-header").send({});
    expect(handle.mock.calls[0][2]["x-webhook-secret"]).toBe("tu-query");
    await request(webhookApp(handle)).post("/ghn").set("x-webhook-secret", "tu-header").send({});
    expect(handle.mock.calls[1][2]["x-webhook-secret"]).toBe("tu-header");
  });

  it.each([
    ["sai chữ ký", new WebhookAuthError("ghn"), 401],
    ["hãng lạ", new UnknownCarrierError("abc"), 404],
    // 500 là cố ý: chỉ trường hợp này mới đáng để hãng gửi lại.
    ["lỗi nội bộ", new Error("db down"), 500],
  ])("%s", async (_name, error, status) => {
    const res = await request(webhookApp(vi.fn().mockRejectedValue(error))).post("/ghn").send({});
    expect(res.status).toBe(status);
  });
});

describe("trang theo dõi công khai", () => {
  it("database hỏng thì 500 và vẫn trả kết nối về pool", async () => {
    const { pool, release } = fakePool([[/tracking_token/, new Error("db down")]]);
    const app = express();
    app.get("/:token", new TrackingController(pool).get);
    const res = await request(app).get("/abc");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "INTERNAL_ERROR" });
    expect(release).toHaveBeenCalledTimes(1);
  });
});
