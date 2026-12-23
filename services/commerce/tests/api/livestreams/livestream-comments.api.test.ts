import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../../src/app.js";
import { InMemoryLivestreamRepository } from "../../../src/modules/livestream/repositories/livestream.repository.js";
import { InMemoryLivestreamCommentRepository } from "../../../src/modules/livestream/repositories/livestream-comment.repository.js";
import type { IAuthRepository } from "../../../src/modules/login/repositories/auth.repository.js";
import { createAccessToken } from "../../../src/modules/login/services/auth-token.service.js";
import type { User } from "../../../src/modules/login/types/auth.types.js";
import { InMemoryIvsService } from "../../../src/shared/ivs/ivs.service.js";
import { InMemoryIvsChatService } from "../../../src/shared/ivs/ivs-chat.service.js";
import {
  ISqsService,
  CommentCreatedEvent,
} from "../../../src/shared/queue/sqs.service.js";

const VALID_MERCHANT_ID = "a0000000-0000-0000-0000-000000000001";
const VALID_BUYER_UUID = "11111111-1111-4111-8111-111111111111";

const TEST_BUYER: User = {
  id: 101,
  email: "buyer@test.com",
  fullName: "Nguyễn Văn A",
  role: "customer",
  merchantId: null,
  shopName: null,
};

const TEST_MERCHANT: User = {
  id: 202,
  email: "merchant@test.com",
  fullName: "Chủ Shop",
  role: "shop_owner",
  merchantId: VALID_MERCHANT_ID,
  shopName: "Shop Test",
};

describe("Kiểm thử API các endpoint bình luận livestream", () => {
  let mockRepo: InMemoryLivestreamRepository;
  let mockCommentRepo: InMemoryLivestreamCommentRepository;
  let mockAuthRepo: IAuthRepository;
  let buyerToken: string;
  let merchantToken: string;
  let mockSqsService: ISqsService;
  let sentSqsEvents: CommentCreatedEvent[];
  let app: ReturnType<typeof createApp>;
  let createdSessionId: string;

  beforeEach(async () => {
    mockRepo = new InMemoryLivestreamRepository();
    mockCommentRepo = new InMemoryLivestreamCommentRepository();
    sentSqsEvents = [];
    buyerToken = createAccessToken(TEST_BUYER);
    merchantToken = createAccessToken(TEST_MERCHANT);

    mockAuthRepo = {
      findActiveUserById: vi.fn(async (id: number) => {
        if (id === TEST_BUYER.id) return TEST_BUYER;
        if (id === TEST_MERCHANT.id) return TEST_MERCHANT;
        return null;
      }),
    } as unknown as IAuthRepository;

    mockSqsService = {
      isConfigured: () => true,
      sendCommentCreatedEvent: vi.fn(async (event: CommentCreatedEvent) => {
        sentSqsEvents.push(event);
        return true;
      }),
    };

    app = createApp(
      mockRepo,
      undefined,
      undefined,
      undefined,
      mockAuthRepo,
      undefined,
      undefined,
      new InMemoryIvsService(),
      new InMemoryIvsChatService(),
      mockCommentRepo,
      mockSqsService
    );

    // Tạo phiên livestream mẫu (mặc định scheduled)
    const res = await request(app)
      .post("/api/livestreams")
      .set("X-Merchant-Id", VALID_MERCHANT_ID)
      .send({
        title: "Flash Sale Chat & Comment Live",
        status: "scheduled",
      });

    createdSessionId = res.body.id;
  });

  describe("GET /api/livestreams/:id/comments - Lấy bình luận", () => {
    it("trả về 404 nếu phiên livestream không tồn tại", async () => {
      const res = await request(app).get(
        "/api/livestreams/00000000-0000-0000-0000-000000000000/comments"
      );

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("NotFound");
    });

    it("trả về mảng rỗng nếu phiên chưa có bình luận nào", async () => {
      const res = await request(app).get(
        `/api/livestreams/${createdSessionId}/comments`
      );

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    });
  });

  describe("POST /api/livestreams/:id/comments - Tạo bình luận", () => {
    it("trả về 401 Unauthorized nếu chưa đăng nhập (thiếu Bearer token)", async () => {
      const res = await request(app)
        .post(`/api/livestreams/${createdSessionId}/comments`)
        .send({
          userId: VALID_BUYER_UUID,
          username: "Khách chưa đăng nhập",
          content: "Chốt Mã 1",
        });

      expect(res.status).toBe(401);
    });

    it("trả về 400 nếu gửi bình luận vào phiên chưa bắt đầu (status: scheduled)", async () => {
      const res = await request(app)
        .post(`/api/livestreams/${createdSessionId}/comments`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .send({
          userId: VALID_BUYER_UUID,
          username: "Nguyễn Văn A",
          content: "Chào shop phiên live",
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("InvalidLivestreamStatus");
      expect(res.body.message).toContain("Livestream has not started yet");
    });

    it("trả về 400 nếu gửi bình luận vào phiên đã kết thúc (status: ended)", async () => {
      // Chuyển sang ended
      await request(app)
        .patch(`/api/livestreams/${createdSessionId}/status`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({ status: "ended" });

      const res = await request(app)
        .post(`/api/livestreams/${createdSessionId}/comments`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .send({
          userId: VALID_BUYER_UUID,
          username: "Nguyễn Văn A",
          content: "Còn hàng không shop?",
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("InvalidLivestreamStatus");
      expect(res.body.message).toContain("Livestream has ended");
    });

    it("trả về 400 nếu thiếu nội dung hoặc thông tin người gửi", async () => {
      // Chuyển sang live trước
      await request(app)
        .patch(`/api/livestreams/${createdSessionId}/status`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({ status: "live" });

      const res = await request(app)
        .post(`/api/livestreams/${createdSessionId}/comments`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .send({
          userId: VALID_BUYER_UUID,
          username: "Nguyễn Văn A",
          content: "   ", // Trống
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("ValidationError");
    });

    it("trả về 404 nếu gửi bình luận vào phiên không tồn tại", async () => {
      const res = await request(app)
        .post("/api/livestreams/00000000-0000-0000-0000-000000000000/comments")
        .set("Authorization", `Bearer ${buyerToken}`)
        .send({
          userId: VALID_BUYER_UUID,
          username: "Nguyễn Văn A",
          content: "Chốt A12 màu đen size M",
        });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("NotFound");
    });

    it("cho phép gửi bình luận và đẩy sự kiện comment.created vào SQS khi phiên đang phát sóng (status: live)", async () => {
      // Chuyển sang live
      await request(app)
        .patch(`/api/livestreams/${createdSessionId}/status`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({ status: "live" });

      const payload = {
        userId: VALID_BUYER_UUID,
        username: "Trần Minh",
        avatarUrl: "https://example.com/avatar.jpg",
        content: "Chốt A12 màu đen size M, 2 cái",
        role: "buyer" as const,
      };

      const res = await request(app)
        .post(`/api/livestreams/${createdSessionId}/comments`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.data).toBeDefined();
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.content).toBe(payload.content);
      expect(res.body.data.username).toBe(payload.username);

      // 1. Kiểm tra gọi sang SQS service
      expect(mockSqsService.sendCommentCreatedEvent).toHaveBeenCalledTimes(1);
      expect(sentSqsEvents).toHaveLength(1);

      const sqsEvent = sentSqsEvents[0];
      // 2. Kiểm tra tính tuân thủ hợp đồng contracts/examples/comment-created.v1.json
      expect(sqsEvent.schema_version).toBe(1);
      expect(sqsEvent.event_type).toBe("comment.created");
      expect(sqsEvent.event_id).toBeDefined();
      expect(sqsEvent.occurred_at).toBeDefined();
      expect(sqsEvent.comment_id).toBe(res.body.data.id);
      expect(sqsEvent.session_id).toBe(createdSessionId);
      expect(sqsEvent.customer_id).toBe(payload.userId);
      expect(sqsEvent.content).toBe(payload.content);

      // 3. Comments are persisted in DB: GET trả về danh sách bình luận đã lưu (để khôi phục khi reload)
      const getRes = await request(app).get(
        `/api/livestreams/${createdSessionId}/comments`
      );
      expect(getRes.status).toBe(200);
      expect(getRes.body.data).toHaveLength(1);
      expect(getRes.body.data[0].content).toBe(payload.content);
      expect(getRes.body.data[0].userId).toBe(payload.userId);
    });
    it("trả về 403 Forbidden nếu tài khoản customer mạo danh role 'host'", async () => {
      // Chuyển sang live
      await request(app)
        .patch(`/api/livestreams/${createdSessionId}/status`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({ status: "live" });

      const res = await request(app)
        .post(`/api/livestreams/${createdSessionId}/comments`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          userId: "hacker-1",
          username: "Fake Host",
          content: "Tôi là chủ shop uy tín nè",
          role: "host",
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toBe("Forbidden");
    });

    it("cho phép chủ shop đã xác thực gửi bình luận với role 'host'", async () => {
      await request(app)
        .patch(`/api/livestreams/${createdSessionId}/status`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({ status: "live" });

      const res = await request(app)
        .post(`/api/livestreams/${createdSessionId}/comments`)
        .set("Authorization", `Bearer ${merchantToken}`)
        .send({
          userId: VALID_MERCHANT_ID,
          username: "Chủ Shop",
          content: "Mã 1 còn đủ size S M L nha cả nhà",
          role: "host",
        });

      expect(res.status).toBe(201);
      expect(res.body.data.role).toBe("host");
    });

    it("trả về 400 ProhibitedContent nếu buyer gửi nội dung lừa đảo chuyển khoản ngân hàng (STK/CK gấp)", async () => {
      // Chuyển sang live
      await request(app)
        .patch(`/api/livestreams/${createdSessionId}/status`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({ status: "live" });

      const res = await request(app)
        .post(`/api/livestreams/${createdSessionId}/comments`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .send({
          userId: VALID_BUYER_UUID,
          username: "HỖ TRỢ CHỐT ĐƠN LIVESTREAM",
          content: "Shop hết hàng trên giỏ, khách CK gấp vào STK 1903... để giữ đơn nhé!",
          role: "buyer",
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("ProhibitedContent");
    });
  });
});
