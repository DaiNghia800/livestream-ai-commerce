/**
 * Job nền: đẩy sự kiện trong outbox ra ngoài.
 *
 * Đây là nửa sau của mẫu transactional outbox. Nửa đầu đã có từ T4:
 * mọi nghiệp vụ đều ghi sự kiện CÙNG transaction với thay đổi dữ liệu,
 * nên đơn và sự kiện cùng sống hoặc cùng chết. Không có job này thì
 * bảng outbox chỉ là nơi chứa rác — tới giờ đã có năm loại sự kiện
 * được ghi vào mà chưa ai đọc ra.
 *
 * ĐẢM BẢO: at-least-once. Bên nhận PHẢI chịu được nhận trùng. Gửi xong
 * mà chết trước khi kịp đánh dấu SENT là chuyện hoàn toàn có thể xảy
 * ra, và chọn gửi trùng còn hơn mất sự kiện.
 *
 * ĐẢM BẢO THÊM: trong một lô, sự kiện của CÙNG một thực thể (một đơn,
 * một SKU) gửi lần lượt theo thứ tự sinh ra. Chỉ các thực thể khác
 * nhau mới gửi song song.
 *
 * KHÔNG ĐẢM BẢO: thứ tự tuyệt đối giữa nhiều worker hay giữa các lô.
 * Một sự kiện đang chờ backoff có thể bị sự kiện sinh sau vượt mặt.
 * Payload vì vậy luôn mang trạng thái hiện tại chứ không mang delta,
 * để bên nhận xử lý lệch thứ tự mà không sai số.
 *
 * TỐC ĐỘ (SCRUM-68): load test SCRUM-66 cho thấy ở 500 VU luồng mua
 * sinh khoảng 75 sự kiện/giây, trong khi bản cũ chỉ xả tối đa 100 sự
 * kiện mỗi 2 giây, gửi lần lượt từng cái và mượn kết nối riêng để
 * đánh dấu từng cái. Bản này gửi song song theo thực thể, đánh dấu cả
 * lô một lần, và lô đầy thì lấy lô tiếp ngay chứ không chờ nhịp sau.
 */

import type { Pool, PoolClient } from "pg";
import {
  claimDueEvents,
  markEventFailed,
  markEventsSent,
  type OutboxEventRow,
} from "../repositories/outbox.repository.js";
import type { EventTransport } from "../events/event-transport.js";

export interface PublishOutboxJobOptions {
  intervalMs?: number;
  batchSize?: number;
  /** Quá số lần này thì chuyển FAILED và thôi không thử nữa. */
  maxAttempts?: number;
  /** Thời gian giữ chỗ khi đang gửi, phải dài hơn timeout của transport. */
  leaseSeconds?: number;
  /** Số thực thể được gửi cùng lúc trong một lô. */
  concurrency?: number;
  /** Mỗi nhịp hẹn giờ rút tối đa bấy nhiêu lô nếu lô nào cũng đầy. */
  maxBatchesPerTick?: number;
}

export interface PublishRunResult {
  claimed: number;
  sent: number;
  failed: number;
}

/**
 * Số nguyên dương, sai thì dùng mặc định. Giá trị đến từ biến môi
 * trường: gõ nhầm thành chữ sẽ ra NaN, và `LIMIT NaN` làm hỏng mọi
 * lượt quét chứ không chỉ chậm đi.
 */
function positiveInt(value: number | undefined, fallback: number): number {
  return Number.isInteger(value) && (value as number) > 0
    ? (value as number)
    : fallback;
}

/**
 * Gom sự kiện theo thực thể, giữ nguyên thứ tự nhận việc (created_at)
 * cả giữa các nhóm lẫn bên trong mỗi nhóm.
 */
function groupByAggregate(events: OutboxEventRow[]): OutboxEventRow[][] {
  const groups = new Map<string, OutboxEventRow[]>();
  for (const event of events) {
    const key = `${event.aggregateType}:${event.aggregateId}`;
    const group = groups.get(key);
    if (group) {
      group.push(event);
    } else {
      groups.set(key, [event]);
    }
  }
  return [...groups.values()];
}

export class PublishOutboxJob {
  private readonly intervalMs: number;
  private readonly batchSize: number;
  private readonly maxAttempts: number;
  private readonly leaseSeconds: number;
  private readonly concurrency: number;
  private readonly maxBatchesPerTick: number;

  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly pool: Pool,
    private readonly transport: EventTransport,
    options: PublishOutboxJobOptions = {}
  ) {
    // 2 giây: acceptance của T10 là tồn khả dụng trên màn hình shop đổi
    // trong vòng 1 giây. Quét nhanh hơn thì tốn kết nối vô ích, chậm
    // hơn thì không kịp.
    this.intervalMs = positiveInt(options.intervalMs, 2_000);
    this.batchSize = positiveInt(options.batchSize, 100);
    this.maxAttempts = positiveInt(options.maxAttempts, 8);
    this.leaseSeconds = positiveInt(options.leaseSeconds, 30);
    // 10 request cùng lúc tới Realtime là vừa: đủ để không chờ nhau
    // từng cái, mà chưa tới mức tự mình làm nghẽn bên nhận.
    this.concurrency = positiveInt(options.concurrency, 10);
    // 10 lô x 100 sự kiện mỗi 2 giây: trần 500 sự kiện/giây, gấp
    // khoảng 6 lần lượng sinh ra ở 500 VU. Có trần để một backlog lớn
    // không giữ job chạy liền mạch mà không nhả lại nhịp.
    this.maxBatchesPerTick = positiveInt(options.maxBatchesPerTick, 10);
  }

  /** Một lô: nhận việc, gửi, đánh dấu. */
  async runOnce(): Promise<PublishRunResult> {
    const events = await this.claim();
    const result: PublishRunResult = {
      claimed: events.length,
      sent: 0,
      failed: 0,
    };

    const groups = groupByAggregate(events);
    const sentIds: string[] = [];
    let next = 0;

    // Mỗi worker lấy nhóm kế tiếp và gửi các sự kiện trong nhóm lần
    // lượt. JavaScript đơn luồng nên `next++` không bị hai worker giành
    // cùng một nhóm.
    const worker = async (): Promise<void> => {
      while (next < groups.length) {
        const group = groups[next++];
        for (const event of group) {
          if (await this.deliver(event)) {
            sentIds.push(event.id);
            result.sent += 1;
          } else {
            result.failed += 1;
          }
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(this.concurrency, groups.length) }, worker)
    );

    // Đánh dấu hỏng thì KHÔNG ném ra: các sự kiện này đã tới tay bên
    // nhận, hết hạn giữ chỗ thì được gửi lại một lần nữa. Đó đúng là
    // at-least-once, bên nhận vốn đã phải chịu được nhận trùng.
    await this.withClient((client) => markEventsSent(client, sentIds)).catch(
      (err) => {
        console.error(
          `[PublishOutboxJob] Không đánh dấu được ${sentIds.length} sự kiện ` +
            `đã gửi, sẽ gửi lại sau khi hết hạn giữ chỗ:`,
          err
        );
      }
    );

    return result;
  }

  /**
   * Rút backlog: lô vừa rồi đầy thì lấy lô tiếp ngay.
   *
   * Dừng sớm khi lô không đầy (đã hết việc tới hạn) hoặc có sự kiện
   * gửi hỏng. Bên nhận đang có vấn đề thì quay về nhịp một lô mỗi lần
   * hẹn giờ, không nã thêm hàng trăm request vào một service đang chết.
   */
  async drain(): Promise<PublishRunResult> {
    const total: PublishRunResult = { claimed: 0, sent: 0, failed: 0 };

    for (let i = 0; i < this.maxBatchesPerTick; i += 1) {
      const result = await this.runOnce();
      total.claimed += result.claimed;
      total.sent += result.sent;
      total.failed += result.failed;

      if (result.claimed < this.batchSize || result.failed > 0) {
        break;
      }
    }

    return total;
  }

  /** Gửi một sự kiện. Trả về false nếu hỏng (đã ghi lỗi để thử lại). */
  private async deliver(event: OutboxEventRow): Promise<boolean> {
    try {
      await this.transport.send(event);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      // Đánh dấu hỏng cũng có thể hỏng (mất kết nối database). Nuốt
      // lỗi ở đây là đúng: hết hạn giữ chỗ thì sự kiện tự quay lại
      // hàng chờ, còn ném ra sẽ giết cả lượt gửi.
      await this.withClient((client) =>
        markEventFailed(client, {
          eventId: event.id,
          maxAttempts: this.maxAttempts,
          error: message,
        })
      ).catch((markErr) => {
        console.error("[PublishOutboxJob] Không ghi được lỗi gửi:", markErr);
      });

      const giveUp = event.attempts >= this.maxAttempts;
      console.error(
        `[PublishOutboxJob] ${event.eventType} ${event.id} hỏng ` +
          `(lần ${event.attempts}/${this.maxAttempts})${giveUp ? " — BỎ CUỘC" : ""}: ${message}`
      );
      return false;
    }
  }

  private claim() {
    return this.withClient((client) =>
      claimDueEvents(client, {
        batchSize: this.batchSize,
        leaseSeconds: this.leaseSeconds,
      })
    );
  }

  /**
   * Mỗi thao tác một kết nối riêng, mượn rồi trả ngay.
   *
   * Cố ý không gom cả lượt vào một transaction: như vậy thì gửi hỏng ở
   * sự kiện thứ mười sẽ cuốn trôi cả chín cái đã gửi thành công trước
   * đó, và lượt sau gửi lại cả chín. Cũng không giữ kết nối trong lúc
   * gọi mạng: pool chỉ có vài kết nối, phải để dành cho request khách.
   */
  private async withClient<T>(
    fn: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      return await fn(client);
    } finally {
      client.release();
    }
  }

  start(): void {
    if (this.timer) {
      return;
    }

    this.timer = setInterval(() => {
      if (this.running) {
        return;
      }

      this.running = true;
      this.drain()
        .then((result) => {
          if (result.sent > 0 || result.failed > 0) {
            console.log(
              `[PublishOutboxJob] gửi ${result.sent} · hỏng ${result.failed}`
            );
          }
        })
        .catch((err) => {
          console.error("[PublishOutboxJob] Lượt gửi thất bại:", err);
        })
        .finally(() => {
          this.running = false;
        });
    }, this.intervalMs);

    this.timer.unref?.();

    console.log(
      `[PublishOutboxJob] Đã bật, gửi mỗi ${this.intervalMs / 1000}s, ` +
        `tối đa ${this.batchSize} sự kiện/lô, ${this.maxBatchesPerTick} lô/lượt, ` +
        `${this.concurrency} thực thể song song`
    );
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      console.log("[PublishOutboxJob] Đã dừng");
    }
  }
}
