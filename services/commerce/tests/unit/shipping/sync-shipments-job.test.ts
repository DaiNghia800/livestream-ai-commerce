/**
 * Job đồng bộ vận đơn: hẹn giờ và các nhánh hỏng giữa chừng.
 *
 * Đường chính đã có test tích hợp. Ở đây dùng pool giả để ép database
 * hỏng đúng lúc, việc mà Postgres thật không làm theo ý được.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as carriers from "../../../src/modules/shipping/carriers/index.js";
import { SyncShipmentsJob, type SyncRunResult } from "../../../src/modules/shipping/jobs/sync-shipments.job.js";
import { fakePool } from "../../helpers/fake-pool.js";

const STUCK = /status = 'REQUESTED'\s+AND created_at/;
const STALE = /s\.last_synced_at IS NULL/;
const LOAD = /FROM shipments s\s+JOIN orders o ON o\.id = s\.order_id\s+WHERE s\.id = \$1/;
const EMPTY: SyncRunResult = { scanned: 0, adopted: 0, abandoned: 0, updated: 0, unchanged: 0, failed: 0 };

const shipment = (overrides: Record<string, unknown> = {}) => ({
  id: "s-1", orderId: "o-1", carrier: "mock", status: "CREATED", trackingCode: "MOCK1",
  clientOrderCode: "LIVE-1", createdAt: new Date().toISOString(), ...overrides,
});

function stubCarrier(overrides: Record<string, unknown>) {
  vi.spyOn(carriers, "getCarrier").mockReturnValue({
    name: "mock", supportsApi: true, getTracking: vi.fn().mockResolvedValue([]), ...overrides,
  } as never);
}

let log: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  error = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("hẹn giờ", () => {
  it("chạy theo chu kỳ, chỉ ghi log khi có việc, dừng là dừng hẳn", async () => {
    vi.useFakeTimers();
    const job = new SyncShipmentsJob(fakePool().pool, { intervalMs: 1000 });
    const runOnce = vi.spyOn(job, "runOnce")
      .mockResolvedValueOnce(EMPTY)
      .mockResolvedValue({ ...EMPTY, scanned: 3, updated: 2 });
    job.start();
    job.start(); // gọi hai lần không được sinh hai bộ hẹn giờ
    log.mockClear();

    await vi.advanceTimersByTimeAsync(1000);
    expect(runOnce).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("cập nhật 2"));

    job.stop();
    job.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(runOnce).toHaveBeenCalledTimes(2);
  });

  it("lượt trước chưa xong thì bỏ nhịp; lượt hỏng không giết job", async () => {
    vi.useFakeTimers();
    const job = new SyncShipmentsJob(fakePool().pool, { intervalMs: 1000 });
    let fail!: (reason: Error) => void;
    const runOnce = vi.spyOn(job, "runOnce")
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }))
      .mockResolvedValue(EMPTY);
    job.start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(runOnce).toHaveBeenCalledTimes(1);

    fail(new Error("db down"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("Lượt quét thất bại"), expect.any(Error));
    expect(runOnce).toHaveBeenCalledTimes(2);
    job.stop();
  });
});

describe("một vận đơn hỏng không làm hỏng cả lượt", () => {
  it("ghi mốc lỗi thì hoàn tác, đếm failed, trả kết nối", async () => {
    stubCarrier({ getTracking: vi.fn().mockResolvedValue([
      { eventCode: "picked", mappedStatus: "PICKED_UP", occurredAt: new Date(), description: "" },
    ]) });
    const db = fakePool([
      [STALE, { rows: [{ id: "s-1" }] }],
      [LOAD, { rows: [shipment()] }],
      [/INSERT INTO shipment_events/, new Error("db down")],
    ]);
    expect(await new SyncShipmentsJob(db.pool).runOnce()).toMatchObject({ scanned: 1, updated: 0, failed: 1 });
    expect(db.statements).toContain("ROLLBACK");
    expect(db.statements).not.toContain("COMMIT");
    expect(db.release).toHaveBeenCalledTimes(db.connect.mock.calls.length);
  });

  it("mốc cũ hơn trạng thái hiện tại không kéo vận đơn đi lùi", async () => {
    stubCarrier({ getTracking: vi.fn().mockResolvedValue([
      { eventCode: "picked", mappedStatus: "PICKED_UP", occurredAt: new Date(), description: "" },
    ]) });
    const db = fakePool([
      [STALE, { rows: [{ id: "s-1" }] }],
      [LOAD, { rows: [shipment({ status: "OUT_FOR_DELIVERY" })] }],
      [/INSERT INTO shipment_events/, { rowCount: 1 }],
    ]);
    expect(await new SyncShipmentsJob(db.pool).runOnce()).toMatchObject({ updated: 0, unchanged: 1 });
    expect(db.statements.some((sql) => /SET status\s+= \$3/.test(sql))).toBe(false);
  });

  it("hãng không có API thì bỏ qua, không tính là hỏng", async () => {
    stubCarrier({ supportsApi: false });
    const db = fakePool([[STALE, { rows: [{ id: "s-1" }] }], [LOAD, { rows: [shipment()] }]]);
    expect(await new SyncShipmentsJob(db.pool).runOnce()).toMatchObject({ unchanged: 1, failed: 0 });
  });
});

describe("dọn vận đơn mồ côi", () => {
  it("nhận nuôi hỏng giữa chừng thì hoàn tác, KHÔNG đếm là đã nhận", async () => {
    stubCarrier({ findByClientCode: vi.fn().mockResolvedValue("MOCK9") });
    const db = fakePool([
      [STUCK, { rows: [{ id: "s-1" }] }],
      [LOAD, { rows: [shipment({ status: "REQUESTED", trackingCode: null })] }],
      [/SET status = 'CREATED'/, new Error("db down")],
    ]);
    expect(await new SyncShipmentsJob(db.pool).runOnce()).toMatchObject({ adopted: 0, abandoned: 0, failed: 1 });
    expect(db.statements).toContain("ROLLBACK");
  });

  it("lời gọi gốc vừa về trước một nhịp thì không nhận nuôi đè lên", async () => {
    stubCarrier({ findByClientCode: vi.fn().mockResolvedValue("MOCK9") });
    const db = fakePool([
      [STUCK, { rows: [{ id: "s-1" }] }],
      [LOAD, { rows: [shipment({ status: "REQUESTED" })] }],
      [/SET status = 'CREATED'/, { rowCount: 0 }],
    ]);
    expect(await new SyncShipmentsJob(db.pool).runOnce()).toMatchObject({ adopted: 0, failed: 0 });
    expect(db.statements.some((sql) => /INSERT INTO shipment_events/.test(sql))).toBe(false);
  });

  it("hãng ném thứ không phải Error vẫn được ghi log và đếm", async () => {
    stubCarrier({ findByClientCode: vi.fn().mockRejectedValue("mất mạng") });
    const db = fakePool([[STUCK, { rows: [{ id: "s-1" }] }], [LOAD, { rows: [shipment({ status: "REQUESTED" })] }]]);
    expect((await new SyncShipmentsJob(db.pool).runOnce()).failed).toBe(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("LIVE-1"), "mất mạng");
  });
});
