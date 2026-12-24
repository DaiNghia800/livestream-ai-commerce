/**
 * Kiểm thử đường cơ sở cho applyMajorCheckpoint, V(G) = 6.
 *
 * Quyết định: PICKED_UP?, còn chỗ giữ để xuất?, DELIVERED?, RETURNED?,
 * còn chỗ giữ để trả? Năm quyết định + 1 = 6 đường.
 *
 * Repository được làm giả vì ở đây chỉ kiểm đường đi. Tồn kho thật do
 * tests/integration/shipping/webhook.integration.test.ts kiểm.
 */

import type { PoolClient } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  commitStock: vi.fn(),
  releaseStock: vi.fn(),
  findHoldingReservationIds: vi.fn(),
  markOrderStatus: vi.fn(),
  restockFromReturn: vi.fn(),
}));

vi.mock("../../../src/modules/order/repositories/inventory.repository.js", () => ({
  commitStock: mocks.commitStock,
  releaseStock: mocks.releaseStock,
}));
vi.mock("../../../src/modules/order/repositories/order-lifecycle.repository.js", () => ({
  findHoldingReservationIds: mocks.findHoldingReservationIds,
}));
vi.mock("../../../src/modules/shipping/repositories/shipment.repository.js", () => ({
  markOrderStatus: mocks.markOrderStatus,
  restockFromReturn: mocks.restockFromReturn,
}));

import { applyMajorCheckpoint } from "../../../src/modules/shipping/services/apply-shipment-status.js";

const client = {} as PoolClient;
const shipment = {
  orderId: "order-1",
  carrier: "mock",
  trackingCode: "TRACK-1",
  clientOrderCode: "CLIENT-1",
} as Parameters<typeof applyMajorCheckpoint>[1];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findHoldingReservationIds.mockResolvedValue([]);
});

function expectOrderMove(from: string, to: string) {
  expect(mocks.markOrderStatus).toHaveBeenCalledTimes(1);
  expect(mocks.markOrderStatus).toHaveBeenCalledWith(
    client,
    expect.objectContaining({ orderId: "order-1", from, to })
  );
}

describe("applyMajorCheckpoint: 6 đường cơ sở", () => {
  it("P1: PICKED_UP, không còn chỗ giữ -> chỉ chuyển đơn", async () => {
    await applyMajorCheckpoint(client, shipment, "PICKED_UP");

    expect(mocks.commitStock).not.toHaveBeenCalled();
    expectOrderMove("PROCESSING", "SHIPPING");
  });

  it("P2: PICKED_UP, còn chỗ giữ -> trừ kho từng chỗ giữ rồi chuyển đơn", async () => {
    mocks.findHoldingReservationIds.mockResolvedValue(["r1", "r2"]);

    await applyMajorCheckpoint(client, shipment, "PICKED_UP");

    expect(mocks.commitStock.mock.calls).toEqual([[client, "r1"], [client, "r2"]]);
    expect(mocks.releaseStock).not.toHaveBeenCalled();
    expectOrderMove("PROCESSING", "SHIPPING");
  });

  it("P3: DELIVERED -> đóng đơn, không đụng kho", async () => {
    await applyMajorCheckpoint(client, shipment, "DELIVERED");

    expect(mocks.commitStock).not.toHaveBeenCalled();
    expect(mocks.restockFromReturn).not.toHaveBeenCalled();
    expectOrderMove("SHIPPING", "COMPLETED");
  });

  it("P4: mốc khác (IN_TRANSIT) -> không đổi gì", async () => {
    await applyMajorCheckpoint(client, shipment, "IN_TRANSIT");

    for (const mock of Object.values(mocks)) expect(mock).not.toHaveBeenCalled();
  });

  it("P5: RETURNED, không còn chỗ giữ -> nhập lại kho, đơn RETURNED", async () => {
    await applyMajorCheckpoint(client, shipment, "RETURNED");

    expect(mocks.restockFromReturn).toHaveBeenCalledTimes(1);
    expect(mocks.releaseStock).not.toHaveBeenCalled();
    expectOrderMove("SHIPPING", "RETURNED");
  });

  it("P6: RETURNED, còn chỗ giữ -> nhập lại kho và nhả phần chưa xuất", async () => {
    mocks.findHoldingReservationIds.mockResolvedValue(["r1"]);

    await applyMajorCheckpoint(client, shipment, "RETURNED");

    expect(mocks.restockFromReturn).toHaveBeenCalledTimes(1);
    expect(mocks.releaseStock).toHaveBeenCalledWith(client, "r1", "RETURNED");
    expect(mocks.commitStock).not.toHaveBeenCalled();
    expectOrderMove("SHIPPING", "RETURNED");
  });
});
