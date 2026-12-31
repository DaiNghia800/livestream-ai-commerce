import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../../src/app.js";
import { InMemoryLivestreamRepository } from "../../../src/modules/livestream/repositories/livestream.repository.js";
import { InMemoryLivestreamProductRepository } from "../../../src/modules/livestream/repositories/livestream-product.repository.js";

const VALID_MERCHANT_ID = "a0000000-0000-0000-0000-000000000001";
const OTHER_MERCHANT_ID = "b0000000-0000-0000-0000-000000000002";
const PRODUCT_1_ID = "22222222-2222-4222-8222-222222222222";
const PRODUCT_2_ID = "33333333-3333-4333-8333-333333333333";

describe("Kiểm thử API sản phẩm livestream", () => {
  let livestreamRepo: InMemoryLivestreamRepository;
  let productRepo: InMemoryLivestreamProductRepository;
  let app: ReturnType<typeof createApp>;
  let activeLivestreamId: string;

  beforeEach(async () => {
    livestreamRepo = new InMemoryLivestreamRepository();
    productRepo = new InMemoryLivestreamProductRepository();
    app = createApp(livestreamRepo, undefined, productRepo);

    // Create a base livestream for tests
    const ls = await livestreamRepo.create({
      merchantId: VALID_MERCHANT_ID,
      title: "Active Live Sale",
      description: null,
      coverImageKey: null,
      status: "draft",
      channelArn: null,
      playbackUrl: null,
      scheduledAt: null,
      startedAt: null,
      endedAt: null,
    });
    activeLivestreamId = ls.id;
  });

  describe("POST /api/livestreams/:id/products - Thêm sản phẩm", () => {
    it("TC-LP-001 - Thêm sản phẩm vào livestream thành công -> HTTP 201", async () => {
      const res = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: PRODUCT_1_ID,
          displayOrder: 1,
          isFeatured: false,
        });

      expect(res.status).toBe(201);
      expect(res.body.productId).toBe(PRODUCT_1_ID);
      expect(res.body.livestreamId).toBe(activeLivestreamId);
      expect(res.body.displayOrder).toBe(1);
      expect(res.body.isFeatured).toBe(false);
    });

    it("TC-LP-002 - Thêm sản phẩm nổi bật sẽ bỏ ghim sản phẩm nổi bật trước đó -> HTTP 201", async () => {
      // Add first product as featured
      await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: PRODUCT_1_ID,
          isFeatured: true,
        });

      // Add second product as featured
      const res2 = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: PRODUCT_2_ID,
          isFeatured: true,
        });

      expect(res2.status).toBe(201);
      expect(res2.body.isFeatured).toBe(true);

      // Check first product is unpinned
      const p1 = await productRepo.findByLivestreamAndProduct(
        activeLivestreamId,
        PRODUCT_1_ID
      );
      expect(p1?.isFeatured).toBe(false);
    });

    it("TC-LP-003 - Thiếu X-Merchant-Id -> HTTP 400", async () => {
      const res = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .send({
          productId: PRODUCT_1_ID,
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("BadRequest");
    });

    it("TC-LP-004 - UUID mã livestream không hợp lệ -> HTTP 400", async () => {
      const res = await request(app)
        .post("/api/livestreams/invalid-uuid/products")
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: PRODUCT_1_ID,
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("ValidationError");
    });

    it("TC-LP-005 - Thiếu productId trong body -> HTTP 400", async () => {
      const res = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("ValidationError");
    });

    it("TC-LP-006 - productId sai định dạng UUID -> HTTP 400", async () => {
      const res = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: "not-a-uuid",
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("ValidationError");
    });

    it("TC-LP-007 - Body chứa trường bổ sung không được phép -> HTTP 400", async () => {
      const res = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: PRODUCT_1_ID,
          hackedField: "injected",
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("ValidationError");
    });

    it("TC-LP-008 - Không tìm thấy livestream -> HTTP 404", async () => {
      const res = await request(app)
        .post("/api/livestreams/99999999-9999-4999-8999-999999999999/products")
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: PRODUCT_1_ID,
        });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("NotFoundError");
    });

    it("TC-LP-008b - Không tìm thấy sản phẩm trong danh mục -> HTTP 404", async () => {
      productRepo.productExists = vi.fn().mockResolvedValue(false);

      const res = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: "9999999",
        });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("NotFoundError");
      expect(res.body.message).toBe("Product not found in catalog");
    });

    it("TC-LP-009 - Merchant không sở hữu livestream -> HTTP 403", async () => {
      const res = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", OTHER_MERCHANT_ID)
        .send({
          productId: PRODUCT_1_ID,
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toBe("ForbiddenError");
    });

    it("TC-LP-010 - Livestream đã kết thúc -> HTTP 400", async () => {
      const endedLs = await livestreamRepo.create({
        merchantId: VALID_MERCHANT_ID,
        title: "Ended Live",
        description: null,
        coverImageKey: null,
        status: "ended",
        channelArn: null,
        playbackUrl: null,
        scheduledAt: null,
        startedAt: null,
        endedAt: null,
      });

      const res = await request(app)
        .post(`/api/livestreams/${endedLs.id}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: PRODUCT_1_ID,
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("BadRequest");
    });

    it("TC-LP-011 - Thêm trùng sản phẩm -> HTTP 409", async () => {
      // First addition
      await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: PRODUCT_1_ID,
        });

      // Second addition
      const res = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: PRODUCT_1_ID,
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe("ConflictError");
    });
  });

  describe("GET /api/livestreams/:id/products - Lấy danh sách sản phẩm", () => {
    it("TC-LP-012 - Lấy danh sách sản phẩm thành công -> HTTP 200", async () => {
      await productRepo.addProduct({
        livestreamId: activeLivestreamId,
        productId: PRODUCT_1_ID,
        displayOrder: 0,
        isFeatured: false,
      });

      const res = await request(app).get(
        `/api/livestreams/${activeLivestreamId}/products`
      );

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0].productId).toBe(PRODUCT_1_ID);
    });

    it("TC-LP-013 - Mã livestream sai định dạng -> HTTP 400", async () => {
      const res = await request(app).get("/api/livestreams/invalid/products");
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("ValidationError");
    });

    it("TC-LP-014 - Không tìm thấy livestream -> HTTP 404", async () => {
      const res = await request(app).get(
        "/api/livestreams/99999999-9999-4999-8999-999999999999/products"
      );
      expect(res.status).toBe(404);
      expect(res.body.error).toBe("NotFoundError");
    });
  });

  describe("PATCH /api/livestreams/:id/products/:productId - Cập nhật sản phẩm", () => {
    beforeEach(async () => {
      await productRepo.addProduct({
        livestreamId: activeLivestreamId,
        productId: PRODUCT_1_ID,
        displayOrder: 0,
        isFeatured: false,
      });
    });

    it("TC-LP-015 - Cập nhật displayOrder và isFeatured của sản phẩm thành công -> HTTP 200", async () => {
      const res = await request(app)
        .patch(
          `/api/livestreams/${activeLivestreamId}/products/${PRODUCT_1_ID}`
        )
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          displayOrder: 10,
          isFeatured: true,
        });

      expect(res.status).toBe(200);
      expect(res.body.displayOrder).toBe(10);
      expect(res.body.isFeatured).toBe(true);
    });

    it("TC-LP-016 - Body cập nhật rỗng -> HTTP 400", async () => {
      const res = await request(app)
        .patch(
          `/api/livestreams/${activeLivestreamId}/products/${PRODUCT_1_ID}`
        )
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("ValidationError");
    });

    it("TC-LP-017 - Tham số UUID không hợp lệ -> HTTP 400", async () => {
      const res1 = await request(app)
        .patch(`/api/livestreams/invalid-uuid/products/${PRODUCT_1_ID}`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({ isFeatured: true });

      expect(res1.status).toBe(400);
      expect(res1.body.error).toBe("ValidationError");

      const res2 = await request(app)
        .patch(`/api/livestreams/${activeLivestreamId}/products/not-uuid`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({ isFeatured: true });

      expect(res2.status).toBe(400);
      expect(res2.body.error).toBe("ValidationError");
    });

    it("TC-LP-018 - Sản phẩm không thuộc livestream -> HTTP 404", async () => {
      const res = await request(app)
        .patch(
          `/api/livestreams/${activeLivestreamId}/products/99999999-9999-4999-8999-999999999999`
        )
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({ isFeatured: true });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("NotFoundError");
    });

    it("TC-LP-019 - Merchant không sở hữu livestream -> HTTP 403", async () => {
      const res = await request(app)
        .patch(
          `/api/livestreams/${activeLivestreamId}/products/${PRODUCT_1_ID}`
        )
        .set("X-Merchant-Id", OTHER_MERCHANT_ID)
        .send({ isFeatured: true });

      expect(res.status).toBe(403);
      expect(res.body.error).toBe("ForbiddenError");
    });

    it("TC-LP-019B - Livestream đã kết thúc khi gọi patch -> HTTP 400", async () => {
      const endedLs = await livestreamRepo.create({
        merchantId: VALID_MERCHANT_ID,
        title: "Ended Live",
        description: null,
        coverImageKey: null,
        status: "ended",
        channelArn: null,
        playbackUrl: null,
        scheduledAt: null,
        startedAt: null,
        endedAt: null,
      });

      const res = await request(app)
        .patch(`/api/livestreams/${endedLs.id}/products/${PRODUCT_1_ID}`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({ isFeatured: true });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("BadRequest");
    });
  });

  describe("DELETE /api/livestreams/:id/products/:productId - Xóa sản phẩm", () => {
    beforeEach(async () => {
      await productRepo.addProduct({
        livestreamId: activeLivestreamId,
        productId: PRODUCT_1_ID,
        displayOrder: 0,
        isFeatured: false,
      });
    });

    it("TC-LP-020 - Xóa sản phẩm thành công -> HTTP 200", async () => {
      const res = await request(app)
        .delete(
          `/api/livestreams/${activeLivestreamId}/products/${PRODUCT_1_ID}`
        )
        .set("X-Merchant-Id", VALID_MERCHANT_ID);

      expect(res.status).toBe(200);
      expect(res.body.message).toContain("removed");

      const check = await productRepo.findByLivestreamAndProduct(
        activeLivestreamId,
        PRODUCT_1_ID
      );
      expect(check).toBeNull();
    });

    it("TC-LP-020B - Tham số UUID không hợp lệ khi DELETE -> HTTP 400", async () => {
      const res1 = await request(app)
        .delete(`/api/livestreams/invalid-uuid/products/${PRODUCT_1_ID}`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID);
      expect(res1.status).toBe(400);

      const res2 = await request(app)
        .delete(`/api/livestreams/${activeLivestreamId}/products/invalid-uuid`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID);
      expect(res2.status).toBe(400);
    });

    it("TC-LP-021 - Xóa sản phẩm không tồn tại -> HTTP 404", async () => {
      const res = await request(app)
        .delete(
          `/api/livestreams/${activeLivestreamId}/products/99999999-9999-4999-8999-999999999999`
        )
        .set("X-Merchant-Id", VALID_MERCHANT_ID);

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("NotFoundError");
    });

    it("TC-LP-022 - Từ chối xóa khi merchant không sở hữu livestream -> HTTP 403", async () => {
      const res = await request(app)
        .delete(
          `/api/livestreams/${activeLivestreamId}/products/${PRODUCT_1_ID}`
        )
        .set("X-Merchant-Id", OTHER_MERCHANT_ID);

      expect(res.status).toBe(403);
      expect(res.body.error).toBe("ForbiddenError");
    });

    it("TC-LP-022B - Từ chối xóa khi livestream đã kết thúc -> HTTP 400", async () => {
      const endedLs = await livestreamRepo.create({
        merchantId: VALID_MERCHANT_ID,
        title: "Ended Live",
        description: null,
        coverImageKey: null,
        status: "ended",
        channelArn: null,
        playbackUrl: null,
        scheduledAt: null,
        startedAt: null,
        endedAt: null,
      });

      const res = await request(app)
        .delete(`/api/livestreams/${endedLs.id}/products/${PRODUCT_1_ID}`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("BadRequest");
    });

  });

  describe("Xử lý lỗi máy chủ nội bộ", () => {
    it("TC-LP-023 - Lỗi máy chủ ngoài dự kiến -> HTTP 500", async () => {
      vi.spyOn(productRepo, "addProduct").mockRejectedValueOnce(
        new Error("Unexpected DB crash")
      );
      vi.spyOn(console, "error").mockImplementation(() => {});

      const res = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: PRODUCT_1_ID,
        });

      expect(res.status).toBe(500);
      expect(res.body.error).toBe("InternalServerError");
    });
  });

  describe("Tích hợp sản phẩm danh mục", () => {
    it("TC-LP-024 - Thêm sản phẩm danh mục có BIGINT ID dạng số thành công -> HTTP 201", async () => {
      const res = await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: "105",
          variantId: "302",
          displayOrder: 2,
          isFeatured: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.productId).toBe("105");
      expect(res.body.variantId).toBe("302");
      expect(res.body.isFeatured).toBe(true);
    });

    it("TC-LP-025 - Cập nhật và xóa sản phẩm danh mục có ID dạng số thành công", async () => {
      // 1. Add numeric product
      await request(app)
        .post(`/api/livestreams/${activeLivestreamId}/products`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          productId: "201",
          displayOrder: 1,
        });

      // 2. Update display order and pin status
      const updateRes = await request(app)
        .patch(`/api/livestreams/${activeLivestreamId}/products/201`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID)
        .send({
          isFeatured: true,
          displayOrder: 0,
        });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.isFeatured).toBe(true);
      expect(updateRes.body.displayOrder).toBe(0);

      // 3. Remove numeric product
      const delRes = await request(app)
        .delete(`/api/livestreams/${activeLivestreamId}/products/201`)
        .set("X-Merchant-Id", VALID_MERCHANT_ID);
      expect(delRes.status).toBe(200);
      expect(delRes.body.message).toContain("successfully");
    });
  });
});
