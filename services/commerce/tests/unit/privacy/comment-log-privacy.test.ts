import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Pool } from "pg";
import type { SQSClient } from "@aws-sdk/client-sqs";
import { AiResultsConsumerJob } from "../../../src/modules/order/jobs/ai-results-consumer.job.js";
import type { DraftOrderService } from "../../../src/modules/order/services/draft-order.service.js";
import type { IIvsChatService } from "../../../src/shared/ivs/ivs-chat.service.js";
import { LivestreamCommentService } from "../../../src/modules/livestream/services/livestream-comment.service.js";
import { InMemoryLivestreamRepository } from "../../../src/modules/livestream/repositories/livestream.repository.js";
import { InMemoryLivestreamCommentRepository } from "../../../src/modules/livestream/repositories/livestream-comment.repository.js";
import { SqsService, type CommentCreatedEvent, type ISqsService } from "../../../src/shared/queue/sqs.service.js";

// Luật "không log nội dung comment" của Commerce (D-22, TD-16, D-24, dòng log
// self-heal của TD-18) – tương tự services/ai-worker/tests/test_log_privacy.py.
// Comment có chuỗi đánh dấu; mọi console.* trong lúc chạy không được chứa nó.
const MARKER = "PRIVACYMARK";

let spies: ReturnType<typeof vi.spyOn>[] = [];

function allLogged(): string {
  return spies.flatMap((s) => s.mock.calls.map((c) => c.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "))).join("\n");
}

function ivsMock(): IIvsChatService {
  return {
    isConfigured: vi.fn().mockReturnValue(true),
    createRoom: vi.fn(),
    getRoom: vi.fn(),
    createChatToken: vi.fn(),
    deleteRoom: vi.fn().mockResolvedValue(true),
    sendEvent: vi.fn().mockResolvedValue(true),
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  spies = (["log", "warn", "error", "info", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SqsService (TD-16)", () => {
  const event: CommentCreatedEvent = {
    schema_version: 1,
    event_id: "11111111-1111-4111-8111-111111111111",
    event_type: "comment.created",
    occurred_at: "2026-12-20T00:00:00Z",
    comment_id: "22222222-2222-4222-8222-222222222222",
    session_id: "33333333-3333-4333-8333-333333333333",
    customer_id: "44444444-4444-4444-8444-444444444444",
    content: `Chốt A12 2 cái ${MARKER}`,
  };

  it("chế độ giả lập chỉ log comment_id", async () => {
    await new SqsService({}).sendCommentCreatedEvent(event);
    expect(allLogged()).toContain(`comment_id=${event.comment_id}`);
    expect(allLogged()).not.toContain(MARKER);
  });

  it("gửi SQS (client giả) chỉ log id", async () => {
    const client = { send: vi.fn().mockResolvedValue({ MessageId: "msg-1" }) } as unknown as SQSClient;
    await new SqsService({ queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/q" }, client).sendCommentCreatedEvent(event);
    expect(allLogged()).toContain("sqs_message_id=msg-1");
    expect(allLogged()).not.toContain(MARKER);
  });
});

describe("LivestreamCommentService (D-22, D-24)", () => {
  let livestreamRepo: InMemoryLivestreamRepository;
  let service: LivestreamCommentService;
  let sqs: ISqsService;

  beforeEach(() => {
    livestreamRepo = new InMemoryLivestreamRepository();
    sqs = { isConfigured: vi.fn().mockReturnValue(true), sendCommentCreatedEvent: vi.fn().mockResolvedValue(true) };
    service = new LivestreamCommentService(livestreamRepo, new InMemoryLivestreamCommentRepository(), sqs, ivsMock());
  });

  async function liveWithRoom() {
    const live = await livestreamRepo.create({ merchantId: "m-1", title: "Privacy", status: "live" });
    await livestreamRepo.updateIvsChatRoom(live.id, "arn:aws:ivschat:room/privacy", "room-p");
    return live;
  }

  it("comment mua hàng đẩy SQS: log nhận/đẩy không chứa nội dung", async () => {
    const live = await liveWithRoom();
    await service.addComment(live.id, { userId: "u-1", username: "Khách", content: `Chốt mã 1 2 cái ${MARKER}`, role: "buyer" });
    expect(sqs.sendCommentCreatedEvent).toHaveBeenCalledTimes(1);
    expect(allLogged()).toContain("[TRACE-SQS-PUSH]");
    expect(allLogged()).not.toContain(MARKER);
  });

  it("chat thường bị lọc (no_purchase_signal): dòng [CommentFilter] chỉ có id", async () => {
    const live = await liveWithRoom();
    await service.addComment(live.id, { userId: "u-2", username: "Khách", content: `áo đẹp quá shop ơi ${MARKER}`, role: "buyer" });
    expect(sqs.sendCommentCreatedEvent).not.toHaveBeenCalled();
    expect(allLogged()).toContain("[CommentFilter] Skipped SQS");
    expect(allLogged()).not.toContain(MARKER);
  });

  it("comment của host bị lọc (non_buyer_role): không log nội dung", async () => {
    const live = await liveWithRoom();
    await service.addComment(live.id, { userId: "host-1", username: "Chủ shop", content: `Chốt đơn nha ${MARKER}`, role: "host" }, live.merchantId);
    expect(allLogged()).toContain("[CommentFilter] Skipped SQS");
    expect(allLogged()).not.toContain(MARKER);
  });
});

describe("AiResultsConsumerJob (TD-18 log, D-24)", () => {
  const sessionId = "a1111111-1111-4111-8111-111111111111";
  let pool: { query: ReturnType<typeof vi.fn> };

  function job() {
    return new AiResultsConsumerJob(
      pool as unknown as Pool,
      { createDraftOrder: vi.fn().mockRejectedValue(new Error("stop")) } as unknown as DraftOrderService,
      ivsMock(),
      { queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/r", customClient: { send: vi.fn() } as unknown as SQSClient }
    );
  }

  beforeEach(() => {
    pool = { query: vi.fn().mockResolvedValue({ rowCount: 0, rows: [] }) };
  });

  it("payload thiếu session_id: cảnh báo chỉ có commentId, không in payload", async () => {
    await job().processSingleMessage({ comment_id: "cmt-nosession", content: `Chốt A12 ${MARKER}` });
    expect(allLogged()).toContain("commentId=cmt-nosession");
    expect(allLogged()).not.toContain(MARKER);
  });

  it("có mã nhưng thiếu từ chốt: lời nhắc không log nội dung", async () => {
    pool.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: "arn:r", status: "live" }] });
    await job().processSingleMessage({
      comment_id: "cmt-noverb",
      session_id: sessionId,
      customer_id: "c-1",
      content: `A12 size M ${MARKER}`,
      intent: { decision: "no_purchase", reason_codes: ["no_purchase_intent"] },
    });
    expect(allLogged()).toContain("Detected product syntax without buy verb: commentId=cmt-noverb");
    expect(allLogged()).not.toContain(MARKER);
  });

  it("reconciler: dòng phát hiện comment chưa có đơn không in nội dung", async () => {
    pool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "cmt-rec", livestream_id: sessionId, user_id: "u-9", username: "Khách", content: `Chốt Mã 1 x2 ${MARKER}`, created_at: new Date().toISOString() }],
      })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] });
    await job().reconcileMissingOrders();
    expect(allLogged()).toContain("commentId=cmt-rec");
    expect(allLogged()).not.toContain(MARKER);
  });
});
