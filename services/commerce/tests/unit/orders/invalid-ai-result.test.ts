import { DeleteMessageCommand, type SQSClient } from "@aws-sdk/client-sqs";
import type { Pool } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  AiResultProcessor,
  ConsumeAiResultsJob,
  REJECT_REASONS,
  describeInvalidAiResult,
  isInvalidAiResultError,
  readInvalidResultIds,
} from "../../../src/modules/order/jobs/consume-ai-results.job.js";
import { AiResultsConsumerJob } from "../../../src/modules/order/jobs/ai-results-consumer.job.js";
import type { DraftOrderService } from "../../../src/modules/order/services/draft-order.service.js";
import type { PurchaseRequestService } from "../../../src/modules/order/services/purchase-request.service.js";
import type { IIvsChatService } from "../../../src/shared/ivs/ivs-chat.service.js";

// TD-17 (M11.8): kết quả AI sai schema/JSON hỏng → REJECTED INVALID_AI_RESULT
// (nếu đọc được ID) rồi xoá message; lỗi DB/mạng vẫn để SQS giao lại.
const MARKER = "PRIVACYMARK";
const ids = {
  event_id: "11111111-1111-4111-8111-111111111111",
  comment_id: "cmt-invalid-001",
  session_id: "33333333-3333-4333-8333-333333333333",
  customer_id: "44444444-4444-4444-8444-444444444444",
};
const merchantId = "55555555-5555-4555-8555-555555555555";
// Sai schema: quantity > 100 (TD-17 nêu đúng ví dụ này), có nội dung comment.
const badSchema = JSON.stringify({
  schema_version: 1,
  event_type: "comment.analyzed",
  ...ids,
  status: "ok",
  content: `Chốt A12 101 cái ${MARKER}`,
  intent: { decision: "purchase_candidate", confidence: "high", source: "regex", product_code: "A12", quantity: 101 },
});

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.restoreAllMocks();
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

function logged(): string {
  return warn.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
}

function processorWith(query: ReturnType<typeof vi.fn>, recordRejected = vi.fn().mockResolvedValue({})) {
  const processor = new AiResultProcessor(
    { query } as unknown as Pool,
    { submit: vi.fn(), recordRejected } as unknown as PurchaseRequestService
  );
  return { processor, recordRejected };
}

describe("helpers", () => {
  it("phân loại lỗi do message (SyntaxError, ZodError) khác lỗi hạ tầng", () => {
    expect(isInvalidAiResultError(new SyntaxError("x"))).toBe(true);
    expect(isInvalidAiResultError(new z.ZodError([]))).toBe(true);
    expect(isInvalidAiResultError(new Error("connection refused"))).toBe(false);
    expect(isInvalidAiResultError({ code: "ECONNRESET" })).toBe(false);
  });

  it("mô tả lỗi chỉ gồm đường dẫn và mã, không gồm giá trị", () => {
    expect(describeInvalidAiResult(new SyntaxError(`bad ${MARKER}`))).toBe("invalid JSON");
    const result = z.object({ a: z.object({ b: z.number().max(1) }) }).safeParse({ a: { b: 5 } });
    const zod = (result as { error: z.ZodError }).error;
    expect(describeInvalidAiResult(zod)).toBe("a.b:too_big");
    const root = z.string().safeParse(1) as { error: z.ZodError };
    expect(describeInvalidAiResult(root.error)).toBe("(root):invalid_type");
  });

  it.each([
    ["JSON hỏng", "{ nope"],
    ["mảng", "[]"],
    ["thiếu comment_id", JSON.stringify({ ...ids, comment_id: undefined })],
    ["comment_id rỗng", JSON.stringify({ ...ids, comment_id: "" })],
    ["session_id không phải UUID", JSON.stringify({ ...ids, session_id: "synthetic-session" })],
    ["customer_id không phải UUID", JSON.stringify({ ...ids, customer_id: "5" })],
  ])("readInvalidResultIds trả null khi %s", (_label, body) => {
    expect(readInvalidResultIds(body)).toBeNull();
  });

  it("readInvalidResultIds đọc được ID từ message sai schema", () => {
    expect(readInvalidResultIds(badSchema)).toEqual(ids);
  });
});

describe("AiResultProcessor.process – kết quả không hợp lệ", () => {
  it("sai schema nhưng đọc được ID: ghi REJECTED INVALID_AI_RESULT, không ném lỗi, log không chứa nội dung", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ merchant_id: merchantId }] });
    const { processor, recordRejected } = processorWith(query);

    await expect(processor.process(badSchema)).resolves.toBeUndefined();

    expect(recordRejected).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: ids.customer_id,
        merchantId,
        livestreamId: ids.session_id,
        commentId: ids.comment_id,
        source: "COMMENT_AI",
        aiResult: expect.objectContaining({
          eventId: ids.event_id,
          reason: REJECT_REASONS.INVALID_AI_RESULT,
        }),
      }),
      REJECT_REASONS.INVALID_AI_RESULT
    );
    const stored = JSON.stringify(recordRejected.mock.calls[0][0]);
    expect(stored).not.toContain(MARKER);
    expect(logged()).toContain(`commentId=${ids.comment_id}`);
    expect(logged()).not.toContain(MARKER);
  });

  it("không có event_id: vẫn ghi REJECTED với eventId null", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ merchant_id: merchantId }] });
    const { processor, recordRejected } = processorWith(query);
    const body = JSON.stringify({ ...JSON.parse(badSchema), event_id: undefined });
    await processor.process(body);
    expect(recordRejected.mock.calls[0][0].aiResult.eventId).toBeNull();
  });

  it("JSON hỏng: không đụng DB, không ném lỗi (job sẽ xoá message)", async () => {
    const query = vi.fn();
    const { processor, recordRejected } = processorWith(query);
    await expect(processor.process(`{ bad ${MARKER}`)).resolves.toBeUndefined();
    expect(query).not.toHaveBeenCalled();
    expect(recordRejected).not.toHaveBeenCalled();
    expect(logged()).toContain("invalid JSON");
    expect(logged()).not.toContain(MARKER);
  });

  it("phiên không tồn tại: bỏ message, không ghi gì", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [] });
    const { processor, recordRejected } = processorWith(query);
    await expect(processor.process(badSchema)).resolves.toBeUndefined();
    expect(recordRejected).not.toHaveBeenCalled();
    expect(logged()).toContain("unknown session");
  });

  it("lỗi DB khi tra phiên: ném ra để SQS giao lại", async () => {
    const query = vi.fn().mockRejectedValueOnce(new Error("connection refused"));
    const { processor } = processorWith(query);
    await expect(processor.process(badSchema)).rejects.toThrow("connection refused");
  });

  it("lỗi DB khi ghi REJECTED: ném ra để SQS giao lại", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ merchant_id: merchantId }] });
    const { processor } = processorWith(query, vi.fn().mockRejectedValue(new Error("db down")));
    await expect(processor.process(badSchema)).rejects.toThrow("db down");
  });
});

describe("ConsumeAiResultsJob.runOnce – xoá message sai schema, giữ message lỗi hạ tầng", () => {
  function jobFor(body: string, query: ReturnType<typeof vi.fn>) {
    const send = vi.fn()
      .mockResolvedValueOnce({ Messages: [{ Body: body, ReceiptHandle: "rh-1" }] })
      .mockResolvedValue({});
    const { processor } = processorWith(query);
    return { job: new ConsumeAiResultsJob({ send } as unknown as SQSClient, "q", processor), send };
  }

  it("sai schema → xoá message", async () => {
    const { job, send } = jobFor(badSchema, vi.fn().mockResolvedValueOnce({ rows: [{ merchant_id: merchantId }] }));
    await job.runOnce();
    expect(send.mock.calls[1][0]).toBeInstanceOf(DeleteMessageCommand);
  });

  it("lỗi DB → không xoá message", async () => {
    const { job, send } = jobFor(badSchema, vi.fn().mockRejectedValue(new Error("db down")));
    await job.runOnce();
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("AiResultsConsumerJob.pollAndProcess – message không phải JSON object", () => {
  function setup(body: string, deleteFails = false) {
    const send = vi.fn().mockResolvedValueOnce({ Messages: [{ MessageId: "m-bad", ReceiptHandle: "rh", Body: body }] });
    if (deleteFails) send.mockRejectedValueOnce(new Error("sqs down"));
    else send.mockResolvedValueOnce({});
    const createDraftOrder = vi.fn();
    const job = new AiResultsConsumerJob(
      { query: vi.fn() } as unknown as Pool,
      { createDraftOrder } as unknown as DraftOrderService,
      { isConfigured: vi.fn(), sendEvent: vi.fn() } as unknown as IIvsChatService,
      { queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/r", customClient: { send } as unknown as SQSClient }
    );
    return { job, send, createDraftOrder };
  }

  it.each([
    ["JSON hỏng", `{ bad ${MARKER}`],
    ["null", "null"],
    ["số", "42"],
    ["mảng", "[1]"],
  ])("%s → xoá message, không tạo đơn, log chỉ có messageId", async (_label, body) => {
    const { job, send, createDraftOrder } = setup(body);
    expect(await job.pollAndProcess()).toBe(1);
    expect(send.mock.calls[1][0]).toBeInstanceOf(DeleteMessageCommand);
    expect(createDraftOrder).not.toHaveBeenCalled();
    expect(logged()).toContain("m-bad");
    expect(logged()).not.toContain(MARKER);
  });

  it("xoá thất bại → processed 0 (SQS giao lại, lần sau thử xoá tiếp)", async () => {
    const { job } = setup("null", true);
    expect(await job.pollAndProcess()).toBe(0);
  });
});
