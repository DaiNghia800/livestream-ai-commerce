import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Pool } from "pg";
import type { SQSClient } from "@aws-sdk/client-sqs";
import {
  AiResultsConsumerJob,
  allowsSelfHeal,
} from "../../../src/modules/order/jobs/ai-results-consumer.job.js";
import type { DraftOrderService } from "../../../src/modules/order/services/draft-order.service.js";
import type { IIvsChatService } from "../../../src/shared/ivs/ivs-chat.service.js";

// TD-18 (M11.7): self-heal needs_clarification → đơn CHỈ khi worker không nêu
// lý do hỏi lại cụ thể. Danh sách chặn gồm mọi reason worker sinh ra
// (services/ai-worker/intent_policy.py) + reason Commerce từng dùng trong test.
const BLOCKING_REASONS = [
  "conditional_purchase",
  "invalid_quantity",
  "multiple_products",
  "ambiguous_color",
  "missing_size",
  "missing_product_code",
  "missing_quantity",
  "ambiguous_question",
  "ambiguous_negation",
  "explicit_negation",
  "no_purchase_intent",
  "missing_variant",
  "invalid_variant",
];

describe("allowsSelfHeal – bảng quyết định reason_codes (TD-18)", () => {
  it.each([
    ["vắng (undefined)", undefined],
    ["null", null],
    ["mảng rỗng", []],
    ["chỉ uncertain_intent", ["uncertain_intent"]],
    ["chỉ missing_action_keyword", ["missing_action_keyword"]],
    ["cả hai reason cho phép", ["uncertain_intent", "missing_action_keyword"]],
  ])("cho phép khi reason_codes %s", (_label, codes) => {
    expect(allowsSelfHeal(codes)).toBe(true);
  });

  it.each(BLOCKING_REASONS)("chặn khi có reason %s", (reason) => {
    expect(allowsSelfHeal([reason])).toBe(false);
  });

  it.each([
    ["trộn reason cho phép với reason chặn", ["uncertain_intent", "missing_size"]],
    ["không phải mảng", "uncertain_intent"],
    ["phần tử không phải chuỗi", [1]],
    ["object", { 0: "uncertain_intent" }],
  ])("chặn khi reason_codes %s", (_label, codes) => {
    expect(allowsSelfHeal(codes)).toBe(false);
  });
});

describe("AiResultsConsumerJob.processSingleMessage – self-heal theo reason_codes", () => {
  const sessionId = "a1111111-1111-4111-8111-111111111111";
  const customerId = "c0000000-0000-4000-8000-000000000018";
  const chatRoomArn = "arn:room:td18";
  let mockPool: { query: ReturnType<typeof vi.fn> };
  let mockDraftOrderService: { createDraftOrder: ReturnType<typeof vi.fn> };
  let mockIvsChatService: IIvsChatService;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockPool = { query: vi.fn().mockResolvedValue({ rowCount: 0, rows: [] }) };
    mockPool.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
    });
    mockDraftOrderService = { createDraftOrder: vi.fn() };
    mockIvsChatService = {
      isConfigured: vi.fn().mockReturnValue(true),
      createRoom: vi.fn(),
      getRoom: vi.fn(),
      createChatToken: vi.fn(),
      deleteRoom: vi.fn(),
      sendEvent: vi.fn().mockResolvedValue(true),
    };
  });

  function newJob(orderRecoveryEnabled?: boolean) {
    return new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: { send: vi.fn().mockResolvedValue({}) } as unknown as SQSClient,
        orderRecoveryEnabled,
      }
    );
  }

  // Comment có đủ điều kiện self-heal cũ (từ chốt + mã + số lượng, không phủ định).
  const content = "Chốt A12 2 cái";

  it.each(BLOCKING_REASONS)(
    "reason %s: không tạo đơn, gửi câu hỏi lại cho khách",
    async (reason) => {
      await newJob().processSingleMessage({
        comment_id: "cmt-td18",
        session_id: sessionId,
        customer_id: customerId,
        username: "Khách TD18",
        content,
        intent: { has_intent: true, decision: "needs_clarification", reason_codes: [reason] },
      });

      expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
      const logged = logSpy.mock.calls.map((c) => String(c[0])).join("\n");
      expect(logged).not.toContain("Self-healed");
    }
  );

  it.each([["uncertain_intent", ["uncertain_intent"]], ["vắng", undefined]])(
    "tắt order recovery, reason_codes %s: không tạo đơn, vẫn hỏi lại khách (#110)",
    async (_label, reasonCodes) => {
      await newJob(false).processSingleMessage({
        comment_id: "cmt-110",
        session_id: sessionId,
        customer_id: customerId,
        username: "Khách 110",
        content,
        intent: { has_intent: true, decision: "needs_clarification", reason_codes: reasonCodes },
      });

      expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
      expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
        chatRoomArn,
        "app:order_needs_clarification",
        expect.objectContaining({ commentId: "cmt-110" })
      );
    }
  );

  it.each([
    ["mặc định: có chạy", undefined, true],
    ["bật: có chạy", true, true],
    ["tắt: không chạy", false, false],
  ])("job quét bù khi order recovery %s", async (_label, enabled, runs) => {
    vi.useFakeTimers();
    const job = newJob(enabled);
    const reconcile = vi.spyOn(job, "reconcileMissingOrders").mockResolvedValue();
    try {
      job.start();
      await vi.advanceTimersByTimeAsync(4_000);
      expect(reconcile.mock.calls.length > 0).toBe(runs);
    } finally {
      job.stop();
      vi.useRealTimers();
    }
  });

  it("reason_codes chỉ có uncertain_intent: vẫn self-heal và log không chứa nội dung comment", async () => {
    const marker = "PRIVACYMARK";
    mockPool.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: "p-a12", code: "A12", name: "Áo A12" }] })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-a12", product_id: "p-a12", sku_code: "A12-M", variant_name: "mặc định", price: 100000 }],
      })
      .mockResolvedValueOnce({ rows: [{ total: "0" }] });
    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "draft-td18",
      orderCode: "ORD-TD18",
      heldUntil: new Date().toISOString(),
      confirmToken: "tok-td18",
    });

    await newJob().processSingleMessage({
      comment_id: "cmt-td18-heal",
      session_id: sessionId,
      customer_id: customerId,
      username: "Khách TD18",
      content: `${content} ${marker}`,
      intent: { has_intent: true, decision: "needs_clarification", reason_codes: ["uncertain_intent"] },
    });

    expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledTimes(1);
    const logged = logSpy.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
    expect(logged).toContain("Self-healed needs_clarification into purchase_candidate: commentId=cmt-td18-heal");
    expect(logged).not.toContain(marker);
    expect(logged).not.toContain(content);
  });
});
