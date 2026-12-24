/**
 * SCRUM-68 — outbox xả kịp tốc độ sinh sự kiện.
 *
 * Unit test với pool giả, không đụng database: cần điều khiển chính
 * xác lô nào được nhận và transport chậm bao lâu để thấy được thứ tự và
 * độ song song. Phần SQL thật đã có ở publish-outbox.integration.test.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Pool, PoolClient } from "pg";
import type {
  EventTransport,
  OutboxEvent,
} from "../../../src/modules/order/events/event-transport.js";
import { PublishOutboxJob } from "../../../src/modules/order/jobs/publish-outbox.job.js";
import { markEventsSent } from "../../../src/modules/order/repositories/outbox.repository.js";

interface Row {
  id: string;
  aggregate_type: string;
  aggregate_id: string;
  event_type: string;
  payload: unknown;
  attempts: number;
}

function row(id: string, aggregateId: string): Row {
  return {
    id,
    aggregate_type: "order",
    aggregate_id: aggregateId,
    event_type: "order.test",
    payload: {},
    attempts: 1,
  };
}

/**
 * Pool giả: mỗi lần nhận việc trả lô kế tiếp trong `batches`, hết lô
 * thì trả rỗng. Ghi lại mọi câu UPDATE đánh dấu SENT.
 */
function fakePool(batches: Row[][], opts: { failMarkSent?: boolean } = {}) {
  const claimParams: unknown[][] = [];
  const sentCalls: string[][] = [];
  let connects = 0;

  const client = {
    query: vi.fn(async (sql: string, params: unknown[]) => {
      if (sql.includes("RETURNING id, aggregate_type")) {
        claimParams.push(params);
        return { rows: batches.shift() ?? [] };
      }
      if (sql.includes("status = 'SENT'")) {
        if (opts.failMarkSent) {
          throw new Error("mất kết nối");
        }
        sentCalls.push(params[0] as string[]);
      }
      return { rows: [], rowCount: 0 };
    }),
    release: vi.fn(),
  };

  const pool = {
    connect: vi.fn(async () => {
      connects += 1;
      return client as unknown as PoolClient;
    }),
  } as unknown as Pool;

  return {
    pool,
    claimParams,
    sentCalls,
    connects: () => connects,
  };
}

/** Transport ghi lại lúc bắt đầu/kết thúc từng sự kiện và số đang bay. */
class TimedTransport implements EventTransport {
  readonly log: string[] = [];
  inFlight = 0;
  maxInFlight = 0;
  inFlightByAggregate = new Map<string, number>();
  overlappedSameAggregate = false;
  failIds = new Set<string>();

  constructor(private readonly delayMs = 10) {}

  async send(event: OutboxEvent): Promise<void> {
    this.inFlight += 1;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    const agg = this.inFlightByAggregate.get(event.aggregateId) ?? 0;
    if (agg > 0) {
      this.overlappedSameAggregate = true;
    }
    this.inFlightByAggregate.set(event.aggregateId, agg + 1);

    await new Promise((resolve) => setTimeout(resolve, this.delayMs));

    this.inFlight -= 1;
    this.inFlightByAggregate.set(event.aggregateId, agg);
    if (this.failIds.has(event.id)) {
      throw new Error("realtime đang chết");
    }
    this.log.push(event.id);
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Outbox gửi song song theo thực thể", () => {
  it("cùng một đơn gửi lần lượt đúng thứ tự, khác đơn thì song song", async () => {
    const { pool } = fakePool([
      [row("a1", "A"), row("b1", "B"), row("a2", "A"), row("c1", "C"), row("a3", "A")],
    ]);
    const transport = new TimedTransport();
    const job = new PublishOutboxJob(pool, transport);

    const result = await job.runOnce();

    expect(result).toEqual({ claimed: 5, sent: 5, failed: 0 });
    // Ba đơn khác nhau thì phải có lúc bay cùng nhau
    expect(transport.maxInFlight).toBeGreaterThan(1);
    // Nhưng hai sự kiện của cùng một đơn không bao giờ bay cùng lúc
    expect(transport.overlappedSameAggregate).toBe(false);
    expect(transport.log.filter((id) => id.startsWith("a"))).toEqual([
      "a1",
      "a2",
      "a3",
    ]);
  });

  it("không vượt quá số thực thể song song đã cấu hình", async () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(`e${i}`, `agg-${i}`));
    const { pool } = fakePool([rows]);
    const transport = new TimedTransport();
    const job = new PublishOutboxJob(pool, transport, { concurrency: 3 });

    await job.runOnce();

    expect(transport.maxInFlight).toBe(3);
    expect(transport.log).toHaveLength(12);
  });

  it("đánh dấu SENT cả lô trong một câu, bỏ ra cái gửi hỏng", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { pool, sentCalls, connects } = fakePool([
      [row("x1", "X"), row("y1", "Y"), row("z1", "Z")],
    ]);
    const transport = new TimedTransport(0);
    transport.failIds.add("y1");
    const job = new PublishOutboxJob(pool, transport);

    const result = await job.runOnce();

    expect(result).toEqual({ claimed: 3, sent: 2, failed: 1 });
    expect(sentCalls).toHaveLength(1);
    expect([...sentCalls[0]].sort()).toEqual(["x1", "z1"]);
    // Một lần nhận việc + một lần ghi lỗi + một lần đánh dấu SENT.
    // Bản cũ mượn kết nối riêng cho từng sự kiện gửi xong.
    expect(connects()).toBe(3);
  });

  it("đánh dấu SENT hỏng thì KHÔNG ném, chỉ ghi log để gửi lại sau", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { pool } = fakePool([[row("m1", "M")]], { failMarkSent: true });
    const job = new PublishOutboxJob(pool, new TimedTransport(0));

    await expect(job.runOnce()).resolves.toEqual({
      claimed: 1,
      sent: 1,
      failed: 0,
    });
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Không đánh dấu được 1 sự kiện"),
      expect.any(Error)
    );
  });
});

describe("Outbox rút backlog", () => {
  const full = (prefix: string, n: number) =>
    Array.from({ length: n }, (_, i) => row(`${prefix}${i}`, `${prefix}${i}`));

  it("lô đầy thì lấy lô tiếp ngay, lô thiếu thì dừng", async () => {
    const { pool, claimParams } = fakePool([full("a", 2), full("b", 2), full("c", 1)]);
    const job = new PublishOutboxJob(pool, new TimedTransport(0), { batchSize: 2 });

    const result = await job.drain();

    expect(result).toEqual({ claimed: 5, sent: 5, failed: 0 });
    expect(claimParams).toHaveLength(3);
  });

  it("không quá số lô mỗi lượt dù backlog còn", async () => {
    const { pool, claimParams } = fakePool([
      full("a", 2),
      full("b", 2),
      full("c", 2),
      full("d", 2),
    ]);
    const job = new PublishOutboxJob(pool, new TimedTransport(0), {
      batchSize: 2,
      maxBatchesPerTick: 2,
    });

    const result = await job.drain();

    expect(result.claimed).toBe(4);
    expect(claimParams).toHaveLength(2);
  });

  it("có sự kiện gửi hỏng thì dừng rút, không nã vào bên nhận đang chết", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { pool, claimParams } = fakePool([full("a", 2), full("b", 2)]);
    const transport = new TimedTransport(0);
    transport.failIds.add("a0");
    const job = new PublishOutboxJob(pool, transport, { batchSize: 2 });

    const result = await job.drain();

    expect(result).toEqual({ claimed: 2, sent: 1, failed: 1 });
    expect(claimParams).toHaveLength(1);
  });

  it("hẹn giờ chạy cả vòng rút, không chỉ một lô", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { pool, claimParams } = fakePool([full("a", 2), full("b", 1)]);
    const job = new PublishOutboxJob(pool, new TimedTransport(0), {
      batchSize: 2,
      intervalMs: 10,
    });

    job.start();
    await new Promise((resolve) => setTimeout(resolve, 60));
    job.stop();

    // Hai lô trong lượt đầu, các lượt sau nhận rỗng
    expect(claimParams.length).toBeGreaterThanOrEqual(2);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining("gửi 3"));
  });
});

describe("Cấu hình outbox từ biến môi trường", () => {
  it("giá trị sai (NaN, 0, âm) thì dùng mặc định thay vì LIMIT NaN", async () => {
    const { pool, claimParams } = fakePool([[]]);
    const job = new PublishOutboxJob(pool, new TimedTransport(0), {
      batchSize: Number.NaN,
      leaseSeconds: 0,
      concurrency: -1,
      maxBatchesPerTick: 1.5,
    });

    await job.drain();

    // [batchSize, leaseSeconds] của câu nhận việc
    expect(claimParams[0]).toEqual([100, 30]);
  });
});

describe("markEventsSent", () => {
  it("danh sách rỗng thì không chạy câu nào", async () => {
    const client = { query: vi.fn() } as unknown as PoolClient;

    await markEventsSent(client, []);

    expect(client.query).not.toHaveBeenCalled();
  });
});
