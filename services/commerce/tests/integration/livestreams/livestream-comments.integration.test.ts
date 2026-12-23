import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../../src/app.js";
import { pool } from "../../../src/shared/database/database.js";
import { PostgresLivestreamRepository } from "../../../src/modules/livestream/repositories/livestream.repository.js";
import { PostgresLivestreamCommentRepository } from "../../../src/modules/livestream/repositories/livestream-comment.repository.js";
import type { IAuthRepository } from "../../../src/modules/login/repositories/auth.repository.js";
import { createAccessToken } from "../../../src/modules/login/services/auth-token.service.js";
import type { User } from "../../../src/modules/login/types/auth.types.js";
import { InMemoryIvsService } from "../../../src/shared/ivs/ivs.service.js";
import { InMemoryIvsChatService } from "../../../src/shared/ivs/ivs-chat.service.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("Kiểm thử tích hợp PostgreSQL cho bình luận livestream", () => {
  const merchantId = "99999999-9999-4999-8999-999999999999";
  const testBuyer: User = {
    id: 901,
    email: "buyer-pg@test.com",
    fullName: "Nguyễn Hải",
    role: "customer",
    merchantId: null,
    shopName: null,
  };
  const testMerchant: User = {
    id: 902,
    email: "merchant-pg@test.com",
    fullName: "Chủ shop",
    role: "shop_owner",
    merchantId,
    shopName: "Shop Integration",
  };
  const authRepoStub = {
    findActiveUserById: async (id: number) => {
      if (id === testBuyer.id) return testBuyer;
      if (id === testMerchant.id) return testMerchant;
      return null;
    },
  } as unknown as IAuthRepository;
  const buyerToken = createAccessToken(testBuyer);
  const merchantToken = createAccessToken(testMerchant);

  const liveRepo = new PostgresLivestreamRepository();
  const commentRepo = new PostgresLivestreamCommentRepository();
  const app = createApp(
    liveRepo,
    undefined,
    undefined,
    undefined,
    authRepoStub,
    undefined,
    undefined,
    new InMemoryIvsService(),
    new InMemoryIvsChatService(),
    commentRepo
  );
  let dbConnected = false;

  beforeAll(async () => {
    try {
      const client = await pool.connect();
      client.release();
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
  });

  it("TC-CMT-INT-001 - Tạo và lấy bình luận trên PostgreSQL từ đầu đến cuối", async (ctx) => {
    if (!dbConnected) {
      ctx.skip();
      return;
    }

    // 1. Tạo phiên livestream trong PostgreSQL (status: scheduled)
    const lsRes = await request(app)
      .post("/api/livestreams")
      .set("X-Merchant-Id", merchantId)
      .send({
        title: "PostgreSQL Live Comments Integration Test",
        status: "scheduled",
      });
    expect(lsRes.status).toBe(201);
    const livestreamId = lsRes.body.id;
    expect(UUID_REGEX.test(livestreamId)).toBe(true);

    // 2. Gửi bình luận khi chưa phát sóng (scheduled) -> phải trả về 400
    const earlyCmtRes = await request(app)
      .post(`/api/livestreams/${livestreamId}/comments`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        userId: "customer-pg-1",
        username: "Nguyễn Hải",
        content: "Bình luận trước giờ live",
      });
    expect(earlyCmtRes.status).toBe(400);
    expect(earlyCmtRes.body.error).toBe("InvalidLivestreamStatus");

    // 3. Chuyển sang live
    const patchRes = await request(app)
      .patch(`/api/livestreams/${livestreamId}/status`)
      .set("X-Merchant-Id", merchantId)
      .send({ status: "live" });
    expect(patchRes.status).toBe(200);

    // 4. Thêm bình luận thứ nhất khi đang live (từ Buyer)
    const cmt1Res = await request(app)
      .post(`/api/livestreams/${livestreamId}/comments`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        userId: "customer-pg-1",
        username: "Nguyễn Hải",
        avatarUrl: "https://example.com/avatar1.png",
        content: "Shop ơi áo này có size L không?",
        role: "buyer",
      });
    expect(cmt1Res.status).toBe(201);
    expect(UUID_REGEX.test(cmt1Res.body.data.id)).toBe(true);
    expect(cmt1Res.body.data.content).toBe("Shop ơi áo này có size L không?");

    // 5. Thêm bình luận thứ hai (từ Host đã xác thực JWT)
    const cmt2Res = await request(app)
      .post(`/api/livestreams/${livestreamId}/comments`)
      .set("Authorization", `Bearer ${merchantToken}`)
      .set("X-Merchant-Id", merchantId)
      .send({
        userId: merchantId,
        username: "Chủ shop",
        content: "Dạ còn đầy đủ size S, M, L bạn nhé!",
        role: "host",
      });
    expect(cmt2Res.status).toBe(201);
    expect(cmt2Res.body.data.role).toBe("host");

    // 6. Bình luận được lưu trữ vào PostgreSQL để khôi phục khi reload trang -> GET trả về các bình luận đã lưu
    const listRes = await request(app).get(
      `/api/livestreams/${livestreamId}/comments`
    );
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);
    expect(listRes.body.data[0].content).toBe("Shop ơi áo này có size L không?");
    expect(listRes.body.data[1].content).toBe("Dạ còn đầy đủ size S, M, L bạn nhé!");

    // 7. Chuyển sang ended -> gửi bình luận phải bị chặn (400)
    await request(app)
      .patch(`/api/livestreams/${livestreamId}/status`)
      .set("X-Merchant-Id", merchantId)
      .send({ status: "ended" });

    const lateCmtRes = await request(app)
      .post(`/api/livestreams/${livestreamId}/comments`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        userId: "customer-pg-1",
        username: "Nguyễn Hải",
        content: "Shop còn live không?",
      });
    expect(lateCmtRes.status).toBe(400);
    expect(lateCmtRes.body.error).toBe("InvalidLivestreamStatus");
  });
});
