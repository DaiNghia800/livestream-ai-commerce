/**
 * ShipmentService, applyMajorCheckpoint và shipment.repository ở những
 * nhánh "không tìm thấy" và "không có dòng nào đổi".
 */

import type { PoolClient } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as carriers from "../../../src/modules/shipping/carriers/index.js";
import { CarrierRejectedError } from "../../../src/modules/shipping/carriers/index.js";
import { findCurrentWard, listCurrentWards } from "../../../src/modules/shipping/address/current-wards.js";
import { oldProvincesOf } from "../../../src/modules/shipping/address/vietnam-provinces.js";
import {
  GhnHeavyShipmentNotSupportedError,
  InvalidSimulationStepError,
  ShipmentNotFoundError,
} from "../../../src/modules/shipping/errors/shipping.errors.js";
import * as repo from "../../../src/modules/shipping/repositories/shipment.repository.js";
import { applyMajorCheckpoint } from "../../../src/modules/shipping/services/apply-shipment-status.js";
import { ShipmentService } from "../../../src/modules/shipping/services/shipment.service.js";
import { fakePool } from "../../helpers/fake-pool.js";

const LOAD = /WHERE s\.id = \$1/;
const ORDER = /FOR UPDATE OF o/;

const order = (overrides: Record<string, unknown> = {}) => ({
  id: "o-1", orderCode: "LIVE-1", status: "CONFIRMED", totalAmount: "100000", paidAmount: "100000",
  codBlocked: false, shippingCarrier: null, shippingServiceCode: null,
  address: {
    recipientName: "Khách", recipientPhone: "0984122899", provinceName: "TP. Hồ Chí Minh",
    districtName: null, wardName: "Phường Bến Thành", streetLine: "1 Lê Duẩn",
    isNewFormat: true, normalizedAt: "2026-01-01",
  },
  items: [{ name: "SKU", quantity: 1, unitPrice: "100000" }],
  ...overrides,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("vận đơn hoặc đơn hàng không tồn tại", () => {
  it.each([
    ["tạo", (s: ShipmentService) => s.createShipment({ orderId: "x", weightGram: 500, carrier: "mock" })],
    ["đọc", (s: ShipmentService) => s.getShipment("x")],
    ["đọc chi tiết", (s: ShipmentService) => s.getShipmentDetail("x")],
    ["huỷ", (s: ShipmentService) => s.cancelShipment("x")],
    ["giả lập", (s: ShipmentService) => s.simulateCarrierEvent("x", "picked")],
    ["bấm tay", (s: ShipmentService) => s.pushManualStatus("x", "PICKED_UP")],
  ])("%s → ShipmentNotFoundError và trả kết nối", async (_name, act) => {
    const db = fakePool();
    await expect(act(new ShipmentService(db.pool))).rejects.toBeInstanceOf(ShipmentNotFoundError);
    expect(db.release).toHaveBeenCalledTimes(db.connect.mock.calls.length);
  });
});

describe("tạo vận đơn", () => {
  it("khách đã chọn GHN mà kiện nặng thì chặn ngay trong giao dịch", async () => {
    // Shop không nêu hãng nên lớp chặn sớm chỉ thấy hãng mặc định.
    const db = fakePool([[ORDER, { rows: [order({ shippingCarrier: "ghn" })] }]]);
    vi.spyOn(carriers, "getCarrier").mockImplementation((name?: string) => ({ name: name ?? "mock" }) as never);
    await expect(
      new ShipmentService(db.pool).createShipment({ orderId: "o-1", weightGram: 25000 })
    ).rejects.toBeInstanceOf(GhnHeavyShipmentNotSupportedError);
    expect(db.statements).toContain("ROLLBACK");
  });

  it("hãng từ chối thì ghi REJECTED kèm nguyên văn lý do", async () => {
    const db = fakePool([
      [ORDER, { rows: [order()] }],
      [/INSERT INTO shipments/, { rows: [{ id: "s-1" }] }],
    ]);
    vi.spyOn(carriers, "getCarrier").mockReturnValue({
      name: "mock", createShipment: vi.fn().mockRejectedValue(new CarrierRejectedError("mock", "sai địa chỉ")),
    } as never);
    await expect(
      new ShipmentService(db.pool).createShipment({ orderId: "o-1", weightGram: 500 })
    ).rejects.toBeInstanceOf(CarrierRejectedError);
    const rejection = db.query.mock.calls.find(([sql]) => /SET status = 'REJECTED'/.test(sql));
    expect(rejection?.[1]).toEqual(["s-1", "sai địa chỉ"]);
  });

  it("lưu kết quả hỏng thì hoàn tác, không để đơn PROCESSING dở dang", async () => {
    const db = fakePool([
      [ORDER, { rows: [order()] }],
      [/INSERT INTO shipments/, { rows: [{ id: "s-1" }] }],
      [/SET status\s+= 'CREATED'/, new Error("db down")],
    ]);
    vi.spyOn(carriers, "getCarrier").mockReturnValue({
      name: "mock", createShipment: vi.fn().mockResolvedValue({ trackingCode: "M1", fee: "1", raw: {} }),
    } as never);
    await expect(
      new ShipmentService(db.pool).createShipment({ orderId: "o-1", weightGram: 500 })
    ).rejects.toThrow("db down");
    // Giao dịch đầu đã COMMIT (đặt chỗ), giao dịch lưu kết quả thì ROLLBACK.
    expect(db.statements.filter((s) => s === "COMMIT")).toHaveLength(1);
    expect(db.statements.at(-1)).toBe("ROLLBACK");
  });
});

describe("giả lập và danh sách", () => {
  it.each([
    ["hãng không nhận webhook", "self", "picked"],
    ["mốc không có trong hành trình", "ghn", "bay-len-mat-trang"],
  ])("%s → InvalidSimulationStepError", async (_name, carrier, code) => {
    const db = fakePool([[LOAD, { rows: [{ id: "s-1", carrier }] }]]);
    await expect(
      new ShipmentService(db.pool).simulateCarrierEvent("s-1", code)
    ).rejects.toBeInstanceOf(InvalidSimulationStepError);
  });

  it("danh sách mặc định 50, trần 200", async () => {
    const db = fakePool();
    const service = new ShipmentService(db.pool);
    await service.listForMerchant({});
    await service.listForMerchant({ limit: 9999 });
    expect(db.query.mock.calls.map(([, params]) => params?.[3])).toEqual([50, 200]);
  });

  it("chi tiết: hãng lạ không có nút giả lập; thiếu địa chỉ thì người nhận null", async () => {
    const db = fakePool([[/^SELECT[\s\S]*tracking_code[\s\S]*WHERE s\.id = \$1/, { rows: [{ id: "s-1", carrier: "hang-la" }] }]]);
    expect(await new ShipmentService(db.pool).getShipmentDetail("s-1")).toMatchObject({
      simulated: [], recipient: null, items: [], events: [],
    });
  });
});

describe("hàng hoàn về kho", () => {
  it("cộng lại tồn, trả chỗ còn giữ, và dùng mã của shop khi thiếu mã hãng", async () => {
    const db = fakePool([
      [/status = 'CONSUMED'/, { rows: [{ sku_id: "7", quantity: 2 }] }],
      [/SET on_hand_quantity = on_hand_quantity \+/, { rows: [{ on_hand_quantity: 12, held_quantity: 0 }] }],
      [/status = 'HOLDING'\s+ORDER BY/, { rows: [{ id: "r-1" }] }],
    ]);
    await applyMajorCheckpoint(
      db.client,
      { orderId: "o-1", carrier: "ghn", trackingCode: null, clientOrderCode: "LIVE-1" } as never,
      "RETURNED"
    );
    const adjustment = db.query.mock.calls.find(([sql]) => /INSERT INTO inventory_adjustments/.test(sql));
    expect(adjustment?.[1]).toEqual(["7", 2, 12, 0, "Hoàn từ vận đơn LIVE-1"]);
    expect(db.query.mock.calls.some(([, params]) => params?.[0] === "r-1" && params?.[1] === "RETURNED")).toBe(true);
  });

  it("SKU không còn dòng kho thì bỏ qua, không ghi sổ ma", async () => {
    const db = fakePool([
      [/status = 'CONSUMED'/, { rows: [{ sku_id: "7", quantity: 2 }] }],
    ]);
    expect(await repo.restockFromReturn(db.client, "o-1", "ghi chú")).toBe(1);
    expect(db.statements.some((sql) => /inventory_adjustments/.test(sql))).toBe(false);
  });
});

describe("không có dòng nào đổi thì báo false, không báo thành công", () => {
  const event = {
    shipmentId: "s", eventCode: "e", mappedStatus: null, occurredAt: new Date(), description: "", rawPayload: null,
  };
  const step = { shipmentId: "s", from: "CREATED", to: "PICKED_UP", occurredAt: new Date(), incrementAttempt: false } as const;
  const calls: Array<[string, (client: PoolClient) => Promise<unknown>]> = [
    ["markShipmentCreated", (c) => repo.markShipmentCreated(c, { shipmentId: "s", trackingCode: "t", feeQuoted: null })],
    ["markShipmentCancelled", (c) => repo.markShipmentCancelled(c, "s")],
    ["insertEvent", (c) => repo.insertEvent(c, event)],
    ["advanceStatus", (c) => repo.advanceStatus(c, step)],
    ["markOrderProcessing", (c) => repo.markOrderProcessing(c, "o")],
    ["markOrderReadyForReshipment", (c) => repo.markOrderReadyForReshipment(c, "o")],
    ["markOrderStatus", (c) => repo.markOrderStatus(c, { orderId: "o", from: "A", to: "B", note: "" })],
    ["adoptOrphan", (c) => repo.adoptOrphan(c, "s", "t")],
  ];

  // pg khai rowCount là `number | null`; cả hai đều nghĩa là "không đổi".
  it.each(calls.flatMap(([name, call]) => [[name, 0, call], [name, null, call]] as const))(
    "%s với rowCount = %s", async (_name, rowCount, call) => {
      const db = fakePool([[/./, { rows: [], rowCount }]]);
      expect(await call(db.client)).toBe(false);
      // Không đổi được trạng thái thì cũng không được ghi lịch sử.
      expect(db.query).toHaveBeenCalledTimes(1);
    }
  );

  it("đơn hoặc vận đơn không có thì trả null", async () => {
    const { client } = fakePool();
    expect(await repo.findOrderForShipment(client, "o")).toBeNull();
    expect(await repo.findShipmentForEvent(client, {})).toBeNull();
  });
});

describe("danh mục tỉnh, phường", () => {
  it("tỉnh lạ thì không có phường nào", () => {
    expect(listCurrentWards("Atlantis")).toEqual([]);
    expect(findCurrentWard("Atlantis", "1")).toBeUndefined();
  });

  it("tỉnh mới kê đủ các tỉnh cũ đã nhập vào", () => {
    expect(oldProvincesOf("TP. Hồ Chí Minh")).toEqual(expect.arrayContaining(["binh duong"]));
  });
});
