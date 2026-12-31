import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Pool } from "pg";
import type { SQSClient } from "@aws-sdk/client-sqs";
import { AiResultsConsumerJob } from "../../../src/modules/order/jobs/ai-results-consumer.job.js";
import type { DraftOrderService } from "../../../src/modules/order/services/draft-order.service.js";
import type { IIvsChatService } from "../../../src/shared/ivs/ivs-chat.service.js";
import {
  AllLinesOutOfStockError,
  LivestreamNotOpenError,
  IdempotencyKeyReusedError,
} from "../../../src/shared/errors/domain.errors.js";

describe("AiResultsConsumerJob - Unit Tests", () => {
  let mockPool: any;
  let mockDraftOrderService: any;
  let mockIvsChatService: IIvsChatService;
  let mockSqsClient: any;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    mockPool = {
      query: vi.fn(),
    };

    mockDraftOrderService = {
      createDraftOrder: vi.fn(),
    };

    mockIvsChatService = {
      isConfigured: vi.fn().mockReturnValue(true),
      createRoom: vi.fn(),
      getRoom: vi.fn(),
      createChatToken: vi.fn(),
      deleteRoom: vi.fn(),
      sendEvent: vi.fn().mockResolvedValue(true),
    };

    mockSqsClient = {
      send: vi.fn(),
    };
  });

  it("isConfigured returns false when queueUrl is empty", () => {
    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService
    );
    expect(job.isConfigured()).toBe(false);
  });

  it("isConfigured returns true when customClient and queueUrl are provided", () => {
    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );
    expect(job.isConfigured()).toBe(true);
  });

  it("pollAndProcess returns 0 when no messages available in SQS", async () => {
    mockSqsClient.send.mockResolvedValueOnce({ Messages: [] });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    const processed = await job.pollAndProcess();
    expect(processed).toBe(0);
    expect(mockSqsClient.send).toHaveBeenCalledTimes(1);
    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
  });

  it("processes purchase_candidate: creates draft order and broadcasts app:order_detected event", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    const customerId = "b2222222-2222-2222-2222-222222222222";
    const merchantId = "m3333333-3333-3333-3333-333333333333";
    const chatRoomArn = "arn:aws:ivschat:ap-northeast-1:123:room/room1";

    const aiMessage = {
      status: "ok",
      event_id: "evt-001",
      comment_id: "cmt-001",
      session_id: sessionId,
      customer_id: customerId,
      username: "Mai Phương",
      content: "chốt AO01 size M 2 cái",
      intent: {
        has_intent: true,
        confidence: "high",
        decision: "purchase_candidate",
        product_code: "AO01",
        quantity: 2,
        color: "đen",
        size: "M",
      },
    };

    // 1. SQS receive message
    mockSqsClient.send
      .mockResolvedValueOnce({
        Messages: [
          {
            MessageId: "sqs-msg-1",
            ReceiptHandle: "receipt-handle-1",
            Body: JSON.stringify(aiMessage),
          },
        ],
      })
      // 2. SQS delete message
      .mockResolvedValueOnce({});

    // Database mocks
    mockPool.query
      // 1. Livestream lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: sessionId,
            merchant_id: merchantId,
            chat_room_arn: chatRoomArn,
            status: "live",
          },
        ],
      })
      // 2. Product lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "101", name: "Áo Thun Cotton", code: "AO01" }],
      })
      // 3. SKU lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: "sku-501",
            sku_code: "AO01-DEN-M",
            variant_name: "Đen - M",
            price: 150000,
          },
        ],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "ord-999",
      orderCode: "LIVE-20261028-0001",
      confirmToken: "tok-test",
      heldUntil: "2026-10-28T16:00:00.000Z",
      totalAmount: "300000",
      status: "DRAFT",
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    const processed = await job.pollAndProcess();
    expect(processed).toBe(1);

    // Verified Draft Order created with correct SKU and quantity
    expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledWith(
      {
        customerId,
        merchantId,
        livestreamId: sessionId,
        source: "COMMENT_AI",
        lines: [{ skuId: "sku-501", quantity: 2 }],
      },
      "ai-comment-cmt-001"
    );

    // Verified broadcasted to IVS Chat Room
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_detected",
      expect.objectContaining({
        orderCode: "LIVE-20261028-0001",
        productCode: "AO01",
        quantity: "2",
        customerName: "Mai Phương",
        confirmToken: "tok-test",
      })
    );

    // Verified SQS message was deleted
    expect(mockSqsClient.send).toHaveBeenCalledTimes(2);
  });

  it("processes needs_clarification: broadcasts clarification message without creating draft order", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    const customerId = "b2222222-2222-2222-2222-222222222222";
    const chatRoomArn = "arn:aws:ivschat:ap-northeast-1:123:room/room1";

    const aiMessage = {
      status: "ok",
      event_id: "evt-002",
      comment_id: "cmt-002",
      session_id: sessionId,
      customer_id: customerId,
      username: "Hải Đăng",
      content: "chốt áo này",
      intent: {
        has_intent: true,
        decision: "needs_clarification",
        product_code: "AO01",
        reason_codes: ["missing_quantity"],
      },
    };

    mockSqsClient.send
      .mockResolvedValueOnce({
        Messages: [
          {
            MessageId: "sqs-msg-2",
            ReceiptHandle: "receipt-handle-2",
            Body: JSON.stringify(aiMessage),
          },
        ],
      })
      .mockResolvedValueOnce({});

    mockPool.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [
        {
          id: sessionId,
          merchant_id: "m333",
          chat_room_arn: chatRoomArn,
          status: "live",
        },
      ],
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    const processed = await job.pollAndProcess();
    expect(processed).toBe(1);
    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();

    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        customerName: "Hải Đăng",
        productCode: "AO01",
        message: expect.stringContaining("bạn muốn chốt số lượng mấy cái ạ?"),
      })
    );
  });

  // TD-17 (M11.8): JSON hỏng không bao giờ tự hết khi giao lại → message bị xoá
  // (trước đây processed = 0 và message quay lại tới DLQ).
  it("handles malformed message JSON gracefully without crashing", async () => {
    mockSqsClient.send
      .mockResolvedValueOnce({
        Messages: [
          {
            MessageId: "bad-msg",
            ReceiptHandle: "receipt-bad",
            Body: "{ invalid json ...",
          },
        ],
      });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    const processed = await job.pollAndProcess();
    expect(processed).toBe(1);
    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
    expect(mockSqsClient.send).toHaveBeenCalledTimes(2);
  });

  it("start and stop management", () => {
    const unconfiguredJob = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService
    );
    unconfiguredJob.start();
    unconfiguredJob.stop();

    const configuredJob = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
        intervalMs: 100,
      }
    );
    configuredJob.start();
    configuredJob.stop();
  });

  it("skips messages with missing Body or ReceiptHandle", async () => {
    mockSqsClient.send.mockResolvedValueOnce({
      Messages: [{ MessageId: "no-body" }, { MessageId: "no-handle", Body: "{}" }],
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    const count = await job.pollAndProcess();
    expect(count).toBe(0);
  });

  it("handles SQS receive errors gracefully", async () => {
    mockSqsClient.send.mockRejectedValueOnce(new Error("SQS Network Error"));

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    const count = await job.pollAndProcess();
    expect(count).toBe(0);
  });

  it("ignores payload without session_id", async () => {
    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({ content: "test" });
    expect(mockPool.query).not.toHaveBeenCalled();
  });

  it("ignores payload when livestream session is not found in database", async () => {
    mockPool.query.mockResolvedValueOnce({ rowCount: 0, rows: [] });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({ session_id: "s-1", intent: { has_intent: true, product_code: "A1" } });
    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
  });

  it("ignores non-purchase decision (e.g. no_purchase)", async () => {
    mockPool.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: "s-1", merchant_id: "m-1", chat_room_arn: "arn:room", status: "live" }],
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({ session_id: "s-1", intent: { decision: "no_purchase" } });
    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
  });

  it("resolves username from comments table when missing or default", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    mockPool.query
      // 1. Livestream lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: "arn:room", status: "live" }],
      })
      // 2. Comment lookup to resolve username
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ username: "Resolved User", user_id: "u-res-123" }],
      })
      // 3. Product lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "101", name: "Áo sơ mi", code: "A001" }],
      })
      // 4. SKU lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-1", sku_code: "A001-S", variant_name: "Size S", price: 200000 }],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "ord-1",
      orderCode: "ORD-1",
      totalAmount: "200000",
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      comment_id: "cmt-999",
      intent: { decision: "purchase_candidate", product_code: "A001", quantity: 1 },
    });

    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      "arn:room",
      "app:order_detected",
      expect.objectContaining({ customerName: "Resolved User" })
    );
  });

  it("falls back to sequential catalog index when direct code does not match", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    mockPool.query
      // 1. Livestream lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: "arn:room", status: "live" }],
      })
      // 2. Direct code lookup (not found)
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      // 3. Sequential index lookup (offset 1 for Mã 2)
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "202", name: "Đầm maxi", code: "DM02" }],
      })
      // 4. SKU lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-2", sku_code: "DM02-M", variant_name: "M", price: 350000 }],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "ord-2",
      orderCode: "ORD-2",
      totalAmount: "350000",
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      intent: { decision: "purchase_candidate", product_code: "Mã 2", quantity: 1 },
    });

    expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalled();
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      "arn:room",
      "app:order_detected",
      expect.objectContaining({
        productCode: "DM02",
        displayIndex: "2",
        displayCode: "Mã 2",
      })
    );
  });

  it("handles needs_clarification with missing_product_code and missing_quantity tips", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    mockPool.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: "arn:room", status: "live" }],
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      username: "Lan Anh",
      intent: {
        decision: "needs_clarification",
        reason_codes: ["missing_product_code"],
      },
    });

    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      "arn:room",
      "app:order_needs_clarification",
      expect.objectContaining({
        message: expect.stringContaining("bạn vui lòng nhập mã sản phẩm"),
      })
    );
  });

  it("handles broadcast failures gracefully without rethrowing", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: "arn:room", status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "101", name: "Áo sơ mi", code: "A001" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-1", sku_code: "A001-S", variant_name: "Size S", price: 200000 }],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "ord-1",
      orderCode: "ORD-1",
      totalAmount: "200000",
    });

    (mockIvsChatService.sendEvent as any).mockRejectedValueOnce(new Error("IVS Broadcast Down"));

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await expect(
      job.processSingleMessage({
        session_id: sessionId,
        customer_id: "c0000000-0000-0000-0000-000000000001",
        username: "Mai Phương",
        intent: { decision: "purchase_candidate", product_code: "A001" },
      })
    ).resolves.not.toThrow();
  });

  it("handles invalid variant (e.g. size K): triggers clarification without creating draft order", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: "arn:room", status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "101", name: "Áo khoác Blazer", code: "AO03" }],
      })
      .mockResolvedValueOnce({
        rowCount: 2,
        rows: [
          { id: "sku-m", sku_code: "AO03-M", variant_name: "Đen - M", price: 250000 },
          { id: "sku-l", sku_code: "AO03-L", variant_name: "Đen - L", price: 250000 },
        ],
      });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: "c0000000-0000-0000-0000-000000000001",
      username: "Hoàng Long",
      intent: {
        decision: "purchase_candidate",
        product_code: "AO03",
        size: "k",
        quantity: 2,
      },
    });

    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      "arn:room",
      "app:order_needs_clarification",
      expect.objectContaining({
        customerName: "Hoàng Long",
        reviewReason: expect.stringContaining("không có/hết hàng"),
      })
    );
  });

  it("gửi thông báo yêu cầu thêm từ Chốt/Lấy khi comment có mã sản phẩm nhưng thiếu từ hành động mua", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: "arn:room", status: "live" }],
      });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: "c0000000-0000-0000-0000-000000000001",
      username: "Hoàng Long",
      content: "mã 1 2 cái",
      intent: {
        decision: "no_purchase",
        reason_codes: ["no_purchase_intent"],
      },
    });

    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      "arn:room",
      "app:order_needs_clarification",
      expect.objectContaining({
        customerName: "Hoàng Long",
        reviewReason: "Thiếu từ khóa chốt đơn (Chốt/Lấy)",
        message: expect.stringContaining("bình luận thêm từ \"Chốt\" hoặc \"Lấy\""),
      })
    );
  });

  it("chặn chốt đơn quá nhanh trong vòng 2 giây (cooldown rate-limit)", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000002";
    const chatRoomArn = "arn:room";

    // Mock session, products, skus for 1st call
    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-1", code: "AO01", name: "Áo Thun" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-1", product_id: "p-1", sku_code: "AO01-M", variant_name: "Đen - M", price: 100000 }],
      })
      .mockResolvedValueOnce({
        rows: [{ total: "0" }],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "ord-1",
      orderCode: "LIVE-001",
      totalAmount: 100000,
      heldUntil: new Date(Date.now() + 300000).toISOString(),
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    // Call 1: Success
    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Hoàng Long",
      content: "chốt AO01 1 cái",
      intent: {
        has_intent: true,
        decision: "purchase_candidate",
        product_code: "AO01",
        quantity: 1,
      },
    });

    expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledTimes(1);

    // Mock for 2nd call right away (< 2000ms)
    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-1", code: "AO01", name: "Áo Thun" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-1", product_id: "p-1", sku_code: "AO01-M", variant_name: "Đen - M", price: 100000 }],
      });

    // Call 2 immediately: Trigger cooldown
    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Hoàng Long",
      content: "chốt AO01 1 cái nữa",
      intent: {
        has_intent: true,
        decision: "purchase_candidate",
        product_code: "AO01",
        quantity: 1,
      },
    });

    // Should not create a 2nd draft order due to cooldown
    expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledTimes(1);
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        reviewReason: "Thao tác quá nhanh (Cooldown 2s)",
        message: expect.stringContaining("bạn thao tác hơi nhanh"),
      })
    );
  });

  it("chặn chốt đơn khi vượt quá giới hạn giữ chỗ trong phiên (SESSION_HOLD_CAP)", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000003";
    const chatRoomArn = "arn:room";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-1", code: "AO01", name: "Áo Thun" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-1", product_id: "p-1", sku_code: "AO01-M", variant_name: "Đen - M", price: 100000 }],
      })
      .mockResolvedValueOnce({
        // Currently already holding 30 items
        rows: [{ total: "30" }],
      });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Troll Spammer",
      content: "chốt AO01 1 cái",
      intent: {
        has_intent: true,
        decision: "purchase_candidate",
        product_code: "AO01",
        quantity: 1,
      },
    });

    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        reviewReason: expect.stringContaining("Đạt giới hạn giữ chỗ"),
        message: expect.stringContaining("đang giữ 30 sản phẩm"),
      })
    );
  });

  it("thông báo rõ khi khách chốt phân loại không có hoặc đã hết hàng", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000004";
    const chatRoomArn = "arn:room";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-3", code: "BLAZER", name: "Áo khoác Blazer" }],
      })
      .mockResolvedValueOnce({
        rowCount: 3,
        rows: [
          { id: "sku-1", product_id: "p-3", sku_code: "BL-DEN-M", variant_name: "Đen · M", price: 200000 },
          { id: "sku-2", product_id: "p-3", sku_code: "BL-DEN-L", variant_name: "Đen · L", price: 200000 },
          { id: "sku-3", product_id: "p-3", sku_code: "BL-NAU-M", variant_name: "Nâu tây · M", price: 200000 },
        ],
      });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Hoàng Long",
      content: "chốt mã 3 2 cái size L màu nâu",
      intent: {
        has_intent: true,
        decision: "purchase_candidate",
        product_code: "Mã 3",
        quantity: 2,
        color: "nâu",
        size: "l",
      },
    });

    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        reviewReason: expect.stringContaining("không có/hết hàng"),
        message: expect.stringMatching(/hiện không có hoặc đã hết hàng.*size L/i),
      })
    );
  });

  it("tự động chọn biến thể khả dụng và tạo đơn khi SQS trả về purchase_candidate mà khách không ghi size/màu", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000004";
    const chatRoomArn = "arn:room";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-2", code: "JEAN-02", name: "Quần Jean ống suông" }],
      })
      .mockResolvedValueOnce({
        rowCount: 3,
        rows: [
          { id: "sku-1", product_id: "p-2", sku_code: "JEAN-DEN-M", variant_name: "Đen khói · M", price: 299000, stock: 10 },
          { id: "sku-2", product_id: "p-2", sku_code: "JEAN-XANH-S", variant_name: "Xanh nhạt · S", price: 299000, stock: 10 },
          { id: "sku-3", product_id: "p-2", sku_code: "JEAN-XANH-M", variant_name: "Xanh nhạt · M", price: 299000, stock: 10 },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ total: "0" }],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "draft-777",
      orderCode: "ORD-777",
      heldUntil: new Date().toISOString(),
      confirmToken: "token-777",
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Bùi Đại Nghĩa",
      content: "Chốt Mã 2 1 cái",
      intent: {
        has_intent: true,
        decision: "purchase_candidate",
        product_code: "Mã 2",
        quantity: 1,
      },
    });

    expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [{ skuId: "sku-1", quantity: 1 }],
      }),
      expect.any(String)
    );
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_detected",
      expect.objectContaining({
        productName: "Quần Jean ống suông",
        customerName: "Bùi Đại Nghĩa",
      })
    );
  });

  it("xử lý AllLinesOutOfStockError khi createDraftOrder báo hết hàng trong kho", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000005";
    const chatRoomArn = "arn:room";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-1", code: "AO01", name: "Áo Thun" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-1", product_id: "p-1", sku_code: "AO01-M", variant_name: "Đen - M", price: 100000 }],
      })
      .mockResolvedValueOnce({
        rows: [{ total: "0" }],
      });

    mockDraftOrderService.createDraftOrder.mockRejectedValueOnce(
      new AllLinesOutOfStockError([{ skuId: "sku-1", requested: 1, available: 0 }])
    );

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Hoàng Long",
      content: "chốt AO01 1 cái",
      intent: {
        has_intent: true,
        decision: "purchase_candidate",
        product_code: "AO01",
        quantity: 1,
      },
    });

    expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledTimes(1);
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        reviewReason: "Hết hàng",
        message: expect.stringContaining("hiện đã hết hàng rồi ạ!"),
      })
    );
  });

  it("nhắc khách thêm từ 'Chốt' hoặc 'Lấy' khi comment có mã SP01 nhưng thiếu động từ mua", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000006";
    const chatRoomArn = "arn:room";

    mockPool.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Hải Nam",
      content: "SP01 1 cái size M",
      intent: {
        has_intent: false,
        decision: "no_purchase",
      },
    });

    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        reviewReason: expect.stringContaining("Thiếu từ khóa chốt đơn"),
        message: expect.stringMatching(/bình luận thêm từ "Chốt" hoặc "Lấy"/i),
      })
    );
  });

  it("tự phục hồi khi khách chốt có dấu '#' và sl (VD: #SP02 sl: 2) dù decision ban đầu là needs_clarification", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000007";
    const chatRoomArn = "arn:room";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-2", code: "SP02", name: "Quần Jean" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-2", product_id: "p-2", sku_code: "SP02-29", variant_name: "Xanh - 29", price: 250000 }],
      })
      .mockResolvedValueOnce({
        rows: [{ total: "0" }],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "draft-777",
      orderCode: "ORD-777",
      heldUntil: new Date().toISOString(),
      confirmToken: "token-777",
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Hải Nam",
      content: "Chốt #SP02 sl: 2 cái",
      intent: {
        has_intent: false,
        decision: "needs_clarification",
        raw: "Chốt #SP02 sl: 2 cái",
      },
    });

    expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledTimes(1);
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_detected",
      expect.objectContaining({
        orderCode: "ORD-777",
      })
    );
  });

  it("khớp đúng SKU khi khách chỉ chọn màu sắc hoặc chỉ chọn size hợp lệ", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000008";
    const chatRoomArn = "arn:room";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-1", code: "AO01", name: "Áo Thun" }],
      })
      .mockResolvedValueOnce({
        rowCount: 2,
        rows: [
          { id: "sku-den", product_id: "p-1", sku_code: "AO01-BLK", variant_name: "Đen", price: 100000 },
          { id: "sku-trang", product_id: "p-1", sku_code: "AO01-WHT", variant_name: "Trắng", price: 100000 },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ total: "0" }],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "draft-888",
      orderCode: "ORD-888",
      heldUntil: new Date().toISOString(),
      confirmToken: "token-888",
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Hải Nam",
      content: "Chốt AO01 1 cái màu đen",
      intent: {
        has_intent: true,
        decision: "purchase_candidate",
        product_code: "AO01",
        quantity: 1,
        color: "đen",
      },
    });

    expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [{ skuId: "sku-den", quantity: 1 }],
      }),
      expect.any(String)
    );
  });

  it("tra cứu username và customerId từ DB khi payload chỉ nhận là 'Khách chốt đơn'", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const chatRoomArn = "arn:room";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ username: "Nguyễn Văn A", user_id: "user-real-999" }],
      });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      comment_id: "comm-123",
      customer_id: "guest-buyer",
      username: "Khách chốt đơn",
      content: "Tư vấn cho mình mã này với",
      intent: {
        has_intent: false,
        decision: "needs_clarification",
        reason_codes: ["missing_quantity"],
      },
    });

    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        rawCustomerId: "user-real-999",
        userId: "user-real-999",
        customerName: "Nguyễn Văn A",
        message: expect.stringContaining("@Nguyễn Văn A ơi, bạn muốn chốt số lượng mấy cái ạ?"),
      })
    );
  });

  it("khôi phục đơn hàng khi nhận diện dạng 'Chốt mã số 1 số lượng: 3' và khớp sản phẩm theo STT phiên live", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000001";
    const chatRoomArn = "arn:room";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      // 1st query: query product by code -> not found (rowCount: 0)
      .mockResolvedValueOnce({
        rowCount: 0,
        rows: [],
      })
      // 2nd query: fallback query by offset in livestream_products -> found!
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-offset-1", name: "Đầm Dạ Hội", code: "DX01" }],
      })
      // 3rd query: query skus for p-offset-1
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-dx", sku_code: "DX01-FREE", variant_name: "Freesize", price: 350000 }],
      })
      // 4th query: customer hold check
      .mockResolvedValueOnce({
        rows: [{ total: "0" }],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "ord-recovered",
      orderCode: "LIVE-REC-01",
      totalAmount: 1050000,
      heldUntil: new Date(Date.now() + 300000).toISOString(),
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Hải Anh",
      content: "Chốt mã số 1 số lượng: 3",
      intent: {
        has_intent: true,
        decision: "needs_clarification",
        // TD-18 (M11.7): trước đây dùng "missing_variant" và vẫn ra đơn; nay
        // reason đó chặn self-heal (xem self-heal-reason-codes.test.ts), nên ca
        // khôi phục "mã số N" dùng reason duy nhất còn được phép.
        reason_codes: ["uncertain_intent"],
      },
    });

    expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [{ skuId: "sku-dx", quantity: 3 }],
      }),
      expect.any(String)
    );
  });

  it("xử lý needs_clarification khi chatRoomArn bị thiếu hoặc mã sản phẩm không có trong giỏ live", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";

    // Subcase 1: chat_room_arn is null -> returns early without broadcasting
    mockPool.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: null, status: "live" }],
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: "c-1",
      username: "Văn Hùng",
      intent: {
        decision: "needs_clarification",
        reason_codes: ["missing_product_code"],
      },
    });
    expect(mockIvsChatService.sendEvent).not.toHaveBeenCalled();

    // Subcase 2: product not found in DB neither by code nor offset -> prompts invalid_code
    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: "arn:room", status: "live" }],
      })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // code lookup
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }); // offset lookup

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: "c-1",
      username: "Văn Hùng",
      content: "Chốt SP999 1 cái",
      intent: {
        decision: "purchase_candidate",
        product_code: "SP999",
        quantity: 1,
      },
    });

    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      "arn:room",
      "app:order_needs_clarification",
      expect.objectContaining({
        isInvalidCode: "false",
        reviewReason: expect.stringContaining("không có trong giỏ live"),
      })
    );

    // Subcase 3: reason_codes contains invalid_variant
    mockPool.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: "arn:room", status: "live" }],
    });

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: "c-1",
      username: "Thu Hương",
      content: "Chốt size XXL",
      intent: {
        decision: "needs_clarification",
        reason_codes: ["invalid_variant"],
      },
    });

    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      "arn:room",
      "app:order_needs_clarification",
      expect.objectContaining({
        reviewReason: "Không có/hết hàng phân loại này",
        message: expect.stringContaining("phân loại bạn chọn hiện không có hoặc đã hết hàng"),
      })
    );
  });

  it("hiển thị đúng 'Mã 999' thay vì 'SP0999' khi khách chốt mã không có trong giỏ live", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000099";
    const chatRoomArn = "arn:room-livestream-999";

    // 1. Tìm phiên live
    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      // 2. Tìm product theo code 'Mã 999' -> 0 row
      .mockResolvedValueOnce({
        rowCount: 0,
        rows: [],
      })
      // 3. Tìm product theo index offset (999 - 1 = 998) -> 0 row
      .mockResolvedValueOnce({
        rowCount: 0,
        rows: [],
      });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Minh Hằng",
      content: "chốt mã 999",
      intent: {
        has_intent: false,
        decision: "needs_clarification",
        raw: "chốt mã 999",
      },
    });

    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        customerName: "Minh Hằng",
        displayCode: "Mã 999",
        displayIndex: "999",
        productCode: "Mã 999",
        message: "@Minh Hằng ơi, Mã 999 hiện không có trong giỏ hàng phiên live này ạ! Bạn kiểm tra lại mã sản phẩm trên màn hình nhé!",
        reviewReason: "Mã 999 không có trong giỏ live",
      })
    );
  });

  it("thông báo rõ ràng khi size khách chốt bị hết hàng trong kho", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000099";
    const chatRoomArn = "arn:room-livestream-stock";

    // 1. Tìm phiên live
    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      // 2. Tìm product theo code 'Mã 1' -> 0 row
      .mockResolvedValueOnce({
        rowCount: 0,
        rows: [],
      })
      // 3. Tìm product theo offset (1 - 1 = 0) -> rowCount: 1
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "prod-10", name: "Áo Polo Nam", code: "POLO10" }],
      })
      // 4. Tìm SKUs với stock: Size S hết hàng (stock = 0), Size M còn hàng (stock = 5)
      .mockResolvedValueOnce({
        rowCount: 2,
        rows: [
          { id: "sku-s", sku_code: "POLO-S", variant_name: "Xanh - S", price: 150000, stock: 0 },
          { id: "sku-m", sku_code: "POLO-M", variant_name: "Xanh - M", price: 150000, stock: 5 },
        ],
      });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Minh Hằng",
      content: "Chốt mã 1 size S 1 cái",
      intent: {
        has_intent: false,
        decision: "needs_clarification",
        raw: "Chốt mã 1 size S 1 cái",
      },
    });

    expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        customerName: "Minh Hằng",
        displayCode: "Mã 1",
        displayIndex: "1",
        reviewReason: "Hết hàng",
        message: expect.stringMatching(/Áo Polo Nam.*size S.*hiện đã hết hàng rồi ạ!/i),
      })
    );
  });

  it("fallback reviewReason về 'Cần bổ sung chi tiết' khi reasonCodes không thuộc các mã định sẵn", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000099";
    const chatRoomArn = "arn:room-livestream-fallback";

    mockPool.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Minh Hằng",
      content: "Chốt gì đó",
      intent: {
        has_intent: false,
        decision: "needs_clarification",
        reason_codes: ["unrecognized_reason_code"],
      },
    });

    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        reviewReason: "Cần bổ sung chi tiết",
      })
    );
  });

  it("xử lý nhẹ nhàng khi ivsChatService.sendEvent ném lỗi trong handleNeedsClarification", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000099";
    const chatRoomArn = "arn:room-livestream-fail";

    mockPool.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
    });

    mockIvsChatService.sendEvent.mockRejectedValueOnce(new Error("IVS Chat WebSocket Down"));

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    // Không được quăng exception ra ngoài (graceful non-blocking)
    await expect(
      job.processSingleMessage({
        session_id: sessionId,
        customer_id: customerId,
        username: "Minh Hằng",
        content: "chốt",
        intent: {
          has_intent: false,
          decision: "needs_clarification",
        },
      })
    ).resolves.not.toThrow();
  });

  it("thông báo rõ khi createDraftOrder ném LivestreamNotOpenError thay vì vứt bỏ tin nhắn trong im lặng", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000005";
    const chatRoomArn = "arn:room-livestream";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-1", code: "AO01", name: "Áo Thun" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-1", product_id: "p-1", sku_code: "AO01-M", variant_name: "Đen - M", price: 100000 }],
      })
      .mockResolvedValueOnce({
        rows: [{ total: "0" }],
      });

    mockDraftOrderService.createDraftOrder.mockRejectedValueOnce(
      new LivestreamNotOpenError("Livestream is closed")
    );

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Anh Tuấn",
      content: "chốt mã 1 1 cái",
      intent: {
        has_intent: true,
        decision: "purchase_candidate",
        product_code: "AO01",
        quantity: 1,
      },
    });

    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        reviewReason: expect.stringContaining("Phiên live chưa mở / đã kết thúc"),
      })
    );
  });

  it("thông báo rõ khi createDraftOrder ném IdempotencyKeyReusedError", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000006";
    const chatRoomArn = "arn:room-livestream";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-1", code: "AO01", name: "Áo Thun" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-1", product_id: "p-1", sku_code: "AO01-M", variant_name: "Đen - M", price: 100000 }],
      })
      .mockResolvedValueOnce({
        rows: [{ total: "0" }],
      });

    mockDraftOrderService.createDraftOrder.mockRejectedValueOnce(
      new IdempotencyKeyReusedError("Duplicate order key")
    );

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Anh Tuấn",
      content: "chốt mã 1 1 cái",
      intent: {
        has_intent: true,
        decision: "purchase_candidate",
        product_code: "AO01",
        quantity: 1,
      },
    });

    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        reviewReason: expect.stringContaining("Đơn đã được ghi nhận trước đó"),
      })
    );
  });

  it("thông báo nhẹ nhàng khi createDraftOrder gặp lỗi bất ngờ thay vì vứt bỏ tin nhắn", async () => {
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    const customerId = "c0000000-0000-0000-0000-000000000007";
    const chatRoomArn = "arn:room-livestream";

    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: "m-1", chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "p-1", code: "AO01", name: "Áo Thun" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-1", product_id: "p-1", sku_code: "AO01-M", variant_name: "Đen - M", price: 100000 }],
      })
      .mockResolvedValueOnce({
        rows: [{ total: "0" }],
      });

    mockDraftOrderService.createDraftOrder.mockRejectedValueOnce(
      new Error("Unexpected DB constraint or network error")
    );

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Anh Tuấn",
      content: "chốt mã 1 1 cái",
      intent: {
        has_intent: true,
        decision: "purchase_candidate",
        product_code: "AO01",
        quantity: 1,
      },
    });

    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_needs_clarification",
      expect.objectContaining({
        reviewReason: expect.stringContaining("Lỗi xử lý đơn hàng"),
      })
    );
  });

  it("broadcasts accumulated cumulative quantity from draft.items when customer comments multiple times", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    const customerId = "b2222222-2222-2222-2222-222222222222";
    const merchantId = "m3333333-3333-3333-3333-333333333333";
    const chatRoomArn = "arn:aws:ivschat:ap-northeast-1:123:room/room1";

    mockPool.query
      // 1. Livestream lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: sessionId,
            merchant_id: merchantId,
            chat_room_arn: chatRoomArn,
            status: "live",
          },
        ],
      })
      // 2. Product lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "101", name: "Áo Thun Cotton", code: "AO01" }],
      })
      // 3. SKU lookup
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: "sku-501",
            sku_code: "AO01-DEN-M",
            variant_name: "Đen - M",
            price: 150000,
          },
        ],
      });

    // Draft order already has 2 items from previous comments; this comment adds 1, making total 3
    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "ord-999",
      orderCode: "LIVE-20261028-0001",
      confirmToken: "tok-test",
      heldUntil: "2026-10-28T16:00:00.000Z",
      totalAmount: "450000",
      status: "DRAFT",
      items: [
        {
          id: "item-1",
          skuId: "sku-501",
          quantity: 3,
          requestedQty: 3,
          isPartial: false,
          unitPrice: "150000",
        },
      ],
    });

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService,
      {
        queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
        customClient: mockSqsClient as unknown as SQSClient,
      }
    );

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: customerId,
      username: "Mai Phương",
      content: "chốt AO01 size M 1 cái",
      intent: {
        has_intent: true,
        confidence: "high",
        decision: "purchase_candidate",
        product_code: "AO01",
        quantity: 1,
        color: "đen",
        size: "M",
      },
    });

    // Verify broadcast received the cumulative quantity (3) from draft.items instead of delta (1)
    expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
      chatRoomArn,
      "app:order_detected",
      expect.objectContaining({
        orderCode: "LIVE-20261028-0001",
        productCode: "AO01",
        quantity: "3",
        deltaQuantity: "1",
        totalAmount: "450000",
        customerName: "Mai Phương",
        confirmToken: "tok-test",
      })
    );
  });

  it("resolves integer user IDs into distinct deterministic UUIDs for different customers", async () => {
    const sessionId = "a1111111-1111-1111-1111-111111111111";
    const merchantId = "m3333333-3333-3333-3333-333333333333";
    const chatRoomArn = "arn:aws:ivschat:ap-northeast-1:123:room/room1";

    const job = new AiResultsConsumerJob(
      mockPool as unknown as Pool,
      mockDraftOrderService as unknown as DraftOrderService,
      mockIvsChatService
    );

    // Mocks for Customer 1 (user ID "16", Nghĩa)
    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: merchantId, chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "prod-1", name: "Túi xách", code: "TUI-01" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-1", sku_code: "TUI-01-DEN", variant_name: "Đen tuyền", price: 269000, stock: 10 }],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "ord-1",
      orderCode: "LIVE-001",
      totalAmount: 269000,
      confirmToken: "tok-1",
      heldUntil: new Date().toISOString(),
      items: [{ skuId: "sku-1", quantity: 1 }],
    });

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: "16",
      username: "Nghĩa",
      content: "Chốt Mã 1 x1",
      intent: {
        has_intent: true,
        confidence: "high",
        decision: "purchase_candidate",
        product_code: "TUI-01",
        quantity: 1,
      },
    });

    const call1CustomerId = mockDraftOrderService.createDraftOrder.mock.calls[0][0].customerId;
    expect(call1CustomerId).not.toBe("c0000000-0000-0000-0000-000000000001");
    expect(call1CustomerId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

    // Mocks for Customer 2 (user ID "15", Nguyễn Anh Nguyên)
    mockPool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: sessionId, merchant_id: merchantId, chat_room_arn: chatRoomArn, status: "live" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "prod-2", name: "Quần Jean", code: "JEAN-02" }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: "sku-2", sku_code: "JEAN-02-XANH", variant_name: "Xanh nhạt · S", price: 299000, stock: 10 }],
      });

    mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
      id: "ord-2",
      orderCode: "LIVE-002",
      totalAmount: 299000,
      confirmToken: "tok-2",
      heldUntil: new Date().toISOString(),
      items: [{ skuId: "sku-2", quantity: 1 }],
    });

    await job.processSingleMessage({
      session_id: sessionId,
      customer_id: "15",
      username: "Nguyễn Anh Nguyên",
      content: "Chốt Mã 2 x1",
      intent: {
        has_intent: true,
        confidence: "high",
        decision: "purchase_candidate",
        product_code: "JEAN-02",
        quantity: 1,
      },
    });

    const call2CustomerId = mockDraftOrderService.createDraftOrder.mock.calls[1][0].customerId;
    expect(call2CustomerId).not.toBe("c0000000-0000-0000-0000-000000000001");
    expect(call2CustomerId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(call1CustomerId).not.toBe(call2CustomerId);

    expect(mockIvsChatService.sendEvent).toHaveBeenLastCalledWith(
      chatRoomArn,
      "app:order_detected",
      expect.objectContaining({
        rawCustomerId: "15",
        userId: "15",
        customerName: "Nguyễn Anh Nguyên",
      })
    );
  });

  describe("Background Reconciler (Zero-Drop Guarantee)", () => {
    it("recovers missing order for valid purchase comment and marks idempotency key", async () => {
      const sessionId = "a1111111-1111-1111-1111-111111111111";
      const commentId = "cm-reconcile-001";

      mockPool.query
        // 1. SELECT lc.id, ... FROM livestream_comments
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: commentId,
              livestream_id: sessionId,
              user_id: "user-88",
              username: "Đoàn Thu Hà",
              content: "Chốt Mã 1 x2 cái",
              created_at: new Date().toISOString(),
            },
          ],
        })
        // 2. INSERT INTO order_idempotency_keys for comment
        .mockResolvedValueOnce({ rowCount: 1 })
        // 3. SELECT id, merchant_id, ... FROM livestreams WHERE id = $1
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: sessionId,
              merchant_id: "merch-1",
              chat_room_arn: "arn:aws:ivschat:room-rec",
              status: "live",
            },
          ],
        })
        // 4. SELECT p.id, p.name, ... FROM products p (direct code or offset lookup)
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [{ id: "prod-rec-1", name: "Đầm Dự Tiệc", code: "DAM-01" }],
        })
        // 5. SELECT id, sku_code, ... FROM product_skus WHERE product_id = $1
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: "sku-rec-1",
              sku_code: "DAM-01-FREE",
              variant_name: "Freesize",
              price: 350000,
              stock: 15,
            },
          ],
        });

      mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
        id: "ord-rec-1",
        orderCode: "LIVE-REC-01",
        totalAmount: 700000,
        confirmToken: "tok-rec-1",
        heldUntil: new Date(Date.now() + 120000).toISOString(),
        items: [{ skuId: "sku-rec-1", quantity: 2 }],
      });

      const job = new AiResultsConsumerJob(
        mockPool as unknown as Pool,
        mockDraftOrderService as unknown as DraftOrderService,
        mockIvsChatService,
        {
          queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
          customClient: mockSqsClient as unknown as SQSClient,
        }
      );

      await job.reconcileMissingOrders();

      // Verified: draft order was created for recovered comment
      expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          lines: [expect.objectContaining({ quantity: 2 })],
        }),
        `ai-comment-${commentId}`
      );

      // Verified: IVS chat event was broadcasted
      expect(mockIvsChatService.sendEvent).toHaveBeenCalledWith(
        "arn:aws:ivschat:room-rec",
        "app:order_detected",
        expect.objectContaining({
          commentId,
          orderCode: "LIVE-REC-01",
        })
      );
    });

    it("skips negative and non-purchase comments but records idempotency key to prevent infinite reprocessing", async () => {
      const sessionId = "a1111111-1111-1111-1111-111111111111";

      mockPool.query
        // 1. SELECT lc.id, ... FROM livestream_comments
        .mockResolvedValueOnce({
          rowCount: 2,
          rows: [
            {
              id: "cm-neg-001",
              livestream_id: sessionId,
              user_id: "user-99",
              username: "Khách 1",
              content: "em không chốt mã 1 nữa nha shop",
              created_at: new Date().toISOString(),
            },
            {
              id: "cm-info-002",
              livestream_id: sessionId,
              user_id: "user-100",
              username: "Khách 2",
              content: "chất vải này là cotton hay lụa vậy shop?",
              created_at: new Date().toISOString(),
            },
          ],
        })
        // 2. INSERT INTO order_idempotency_keys for cm-neg-001
        .mockResolvedValueOnce({ rowCount: 1 })
        // 3. INSERT INTO order_idempotency_keys for cm-info-002
        .mockResolvedValueOnce({ rowCount: 1 });

      const job = new AiResultsConsumerJob(
        mockPool as unknown as Pool,
        mockDraftOrderService as unknown as DraftOrderService,
        mockIvsChatService,
        {
          queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
          customClient: mockSqsClient as unknown as SQSClient,
        }
      );

      await job.reconcileMissingOrders();

      // No draft order should be created for non-purchase or negative intent
      expect(mockDraftOrderService.createDraftOrder).not.toHaveBeenCalled();
    });

    it("recovers purchase candidate with alphanumeric code and custom quantity pattern", async () => {
      const sessionId = "a1111111-1111-1111-1111-111111111111";

      mockPool.query
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: "cm-alpha-001",
              livestream_id: sessionId,
              user_id: "user-101",
              username: "Minh Trang",
              content: "Lấy SP02 sl: 3 cái",
              created_at: new Date().toISOString(),
            },
          ],
        })
        .mockResolvedValueOnce({ rowCount: 1 })
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: sessionId,
              merchant_id: "merch-1",
              chat_room_arn: "arn:aws:ivschat:room-alpha",
              status: "live",
            },
          ],
        })
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [{ id: "prod-alpha-1", name: "Chân Váy Jean", code: "SP02" }],
        })
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [
            {
              id: "sku-alpha-1",
              sku_code: "SP02-S",
              variant_name: "Size S",
              price: 180000,
              stock: 10,
            },
          ],
        });

      mockDraftOrderService.createDraftOrder.mockResolvedValueOnce({
        id: "ord-alpha-1",
        orderCode: "LIVE-ALPHA-01",
        totalAmount: 540000,
        confirmToken: "tok-alpha-1",
        heldUntil: new Date().toISOString(),
        items: [{ skuId: "sku-alpha-1", quantity: 3 }],
      });

      const job = new AiResultsConsumerJob(
        mockPool as unknown as Pool,
        mockDraftOrderService as unknown as DraftOrderService,
        mockIvsChatService,
        {
          queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
          customClient: mockSqsClient as unknown as SQSClient,
        }
      );

      await job.reconcileMissingOrders();

      expect(mockDraftOrderService.createDraftOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          lines: [expect.objectContaining({ quantity: 3 })],
        }),
        "ai-comment-cm-alpha-001"
      );
    });

    it("handles database query errors in reconciler cycle gracefully", async () => {
      mockPool.query.mockRejectedValueOnce(new Error("Database disconnected"));

      const job = new AiResultsConsumerJob(
        mockPool as unknown as Pool,
        mockDraftOrderService as unknown as DraftOrderService,
        mockIvsChatService,
        {
          queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
          customClient: mockSqsClient as unknown as SQSClient,
        }
      );

      await expect(job.reconcileMissingOrders()).resolves.not.toThrow();
    });

    it("starts and stops the reconciler timer cleanly", () => {
      const job = new AiResultsConsumerJob(
        mockPool as unknown as Pool,
        mockDraftOrderService as unknown as DraftOrderService,
        mockIvsChatService,
        {
          queueUrl: "https://sqs.ap-southeast-1.amazonaws.com/123/ai-results",
          customClient: mockSqsClient as unknown as SQSClient,
        }
      );

      job.start();
      expect((job as any).reconcilerTimer).not.toBeNull();

      job.stop();
      expect((job as any).reconcilerTimer).toBeNull();
    });
  });
});
