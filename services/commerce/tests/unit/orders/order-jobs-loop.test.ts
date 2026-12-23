/**
 * Vòng chạy nền của hai job đơn hàng: đọc kết quả AI từ SQS và dọn đơn
 * chờ thanh toán. File này lo phần bật/tắt và chịu lỗi, còn quy tắc
 * nghiệp vụ của chúng nằm ở consume-ai-results và
 * expire-awaiting-payment.job.
 */

import type { SQSClient } from "@aws-sdk/client-sqs";
import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AiResultProcessor,
  ConsumeAiResultsJob,
  REJECT_REASONS,
  UnresolvedAiProductError,
  resolveAnalyzedSku,
} from "../../../src/modules/order/jobs/consume-ai-results.job.js";
import { ExpireAwaitingPaymentJob } from "../../../src/modules/order/jobs/expire-awaiting-payment.job.js";
import type { PurchaseRequestService } from "../../../src/modules/order/services/purchase-request.service.js";
import { LivestreamNotOpenError, SkuNotFoundError } from "../../../src/shared/errors/domain.errors.js";
import { fakePool } from "../../helpers/fake-pool.js";

let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  error = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const SESSION = "33333333-3333-4333-8333-333333333333";

function comment(intent: Record<string, unknown> = {}) {
  return JSON.stringify({
    schema_version: 1, event_type: "comment.analyzed",
    event_id: "11111111-1111-4111-8111-111111111111",
    comment_id: "22222222-2222-4222-8222-222222222222",
    session_id: SESSION, customer_id: "44444444-4444-4444-8444-444444444444", status: "ok",
    intent: { decision: "purchase_candidate", confidence: "high", source: "gemini", product_code: "A12", quantity: 2, ...intent },
  });
}

const CATALOG: Parameters<typeof fakePool>[0] = [
  [/SELECT merchant_id FROM livestreams/, { rows: [{ merchant_id: "m-1" }] }],
  [/FROM livestream_products/, { rows: [{ id: "7", variant_name: "Đen / M" }] }],
];

describe("AiResultProcessor — lý do từ chối", () => {
  function processorWith(submit: ReturnType<typeof vi.fn>, rules = CATALOG) {
    const recordRejected = vi.fn().mockResolvedValue({});
    const service = { submit, recordRejected } as unknown as PurchaseRequestService;
    return { processor: new AiResultProcessor(fakePool(rules).pool, service), recordRejected };
  }

  it("không có ý định mua thì ghi đúng lý do đó, nguồn là AI", async () => {
    const submit = vi.fn();
    const { processor, recordRejected } = processorWith(submit);
    await processor.process(comment({ decision: "no_purchase" }));
    expect(submit).not.toHaveBeenCalled();
    expect(recordRejected).toHaveBeenCalledWith(
      expect.objectContaining({ source: "COMMENT_AI", merchantId: "m-1" }), REJECT_REASONS.NO_PURCHASE_INTENT
    );
  });

  it.each([
    ["mã ngừng bán giữa chừng", new SkuNotFoundError("7"), REJECT_REASONS.SKU_NOT_FOUND],
    ["phiên vừa đóng", new LivestreamNotOpenError(SESSION, "ended"), REJECT_REASONS.LIVESTREAM_CLOSED],
  ])("%s", async (_name, thrown, reason) => {
    const { processor, recordRejected } = processorWith(vi.fn().mockRejectedValue(thrown));
    await processor.process(comment());
    expect(recordRejected).toHaveBeenCalledWith(expect.anything(), reason);
  });

  it("phiên không tồn tại thì không có shop nào để ghi, và không ném lỗi", async () => {
    const { processor, recordRejected } = processorWith(vi.fn(), []);
    await processor.process(comment({ decision: "no_purchase" }));
    expect(recordRejected).not.toHaveBeenCalled();
    await expect(resolveAnalyzedSku(fakePool().pool, SESSION, "A12")).rejects.toBeInstanceOf(UnresolvedAiProductError);
  });

  it("lỗi hạ tầng phải ném ra để SQS giao lại, không được ghi là từ chối", async () => {
    const down = new Error("db down");
    const lookup = processorWith(vi.fn(), [[/SELECT merchant_id/, down]]);
    await expect(lookup.processor.process(comment())).rejects.toBe(down);
    const submit = processorWith(vi.fn().mockRejectedValue(down));
    await expect(submit.processor.process(comment())).rejects.toBe(down);
    expect(lookup.recordRejected).not.toHaveBeenCalled();
    expect(submit.recordRejected).not.toHaveBeenCalled();
  });
});

describe("ConsumeAiResultsJob", () => {
  function jobWith(send: ReturnType<typeof vi.fn>, process = vi.fn().mockResolvedValue(undefined)) {
    const destroy = vi.fn();
    const job = new ConsumeAiResultsJob(
      { send, destroy } as unknown as SQSClient, "https://sqs/q", { process } as unknown as AiResultProcessor
    );
    return { job, destroy, process };
  }

  it("message thiếu thân hoặc biên nhận thì bỏ qua, message sau vẫn xử lý", async () => {
    const send = vi.fn().mockResolvedValueOnce({
      Messages: [{ ReceiptHandle: "r" }, { Body: "b" }, { Body: "ok", ReceiptHandle: "r3" }],
    }).mockResolvedValue({});
    const { job, process } = jobWith(send);
    await job.runOnce();
    expect(process.mock.calls).toEqual([["ok"]]);
    expect(send).toHaveBeenCalledTimes(2); // một lần nhận, một lần xoá
  });

  it("queue trống thì không làm gì", async () => {
    const { job, process } = jobWith(vi.fn().mockResolvedValue({}));
    await job.runOnce();
    expect(process).not.toHaveBeenCalled();
  });

  it("SQS chết thì chờ 5 giây rồi thử lại; dừng thì đóng kết nối", async () => {
    vi.useFakeTimers();
    let finishPoll!: (value: object) => void;
    const send = vi.fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockImplementation(() => new Promise((resolve) => { finishPoll = resolve; }));
    const { job, destroy } = jobWith(send);
    job.start();
    job.start(); // bật hai lần vẫn chỉ một vòng lặp

    await vi.advanceTimersByTimeAsync(4_999);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("SQS receive failed"), expect.any(Error));

    const stopped = job.stop();
    expect(destroy).not.toHaveBeenCalled(); // còn đang đợi lượt nhận dở
    finishPoll({});
    await stopped;
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("ExpireAwaitingPaymentJob — hẹn giờ", () => {
  const jobWith = (ttlMinutes: number) =>
    new ExpireAwaitingPaymentJob({} as Pool, {} as never, { ttlMinutes, intervalMs: 1000 });

  it("không chạy chồng lượt, lượt hỏng không giết job, dừng là dừng hẳn", async () => {
    vi.useFakeTimers();
    const job = jobWith(30);
    let fail!: (reason: Error) => void;
    const runOnce = vi.spyOn(job, "runOnce")
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }))
      .mockResolvedValue({ scanned: 0, cancelled: 0, failed: 0 });
    job.start();
    job.start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(runOnce).toHaveBeenCalledTimes(1);

    fail(new Error("db down"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(error).toHaveBeenCalled();
    expect(runOnce).toHaveBeenCalledTimes(2);

    job.stop();
    job.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(runOnce).toHaveBeenCalledTimes(2);
  });

  it("ttl = 0 là tắt", async () => {
    vi.useFakeTimers();
    const job = jobWith(0);
    const runOnce = vi.spyOn(job, "runOnce");
    job.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(runOnce).not.toHaveBeenCalled();
    expect(await job.runOnce()).toEqual({ scanned: 0, cancelled: 0, failed: 0 });
  });
});
