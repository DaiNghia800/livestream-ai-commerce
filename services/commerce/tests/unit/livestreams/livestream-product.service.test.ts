import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LivestreamProductService,
  LivestreamNotFoundError,
  ForbiddenMerchantError,
  InvalidLivestreamStatusError,
  DuplicateProductError,
  ProductNotInLivestreamError,
  ProductNotFoundError,
} from "../../../src/modules/livestream/services/livestream-product.service.js";
import type { ILivestreamRepository } from "../../../src/modules/livestream/repositories/livestream.repository.js";
import type { ILivestreamProductRepository } from "../../../src/modules/livestream/repositories/livestream-product.repository.js";
import type { Livestream } from "../../../src/modules/livestream/types/livestream.types.js";
import type { LivestreamProduct } from "../../../src/modules/livestream/types/livestream-product.types.js";

const MERCHANT_ID = "a0000000-0000-0000-0000-000000000001";
const OTHER_MERCHANT_ID = "b0000000-0000-0000-0000-000000000002";
const LIVESTREAM_ID = "11111111-1111-4111-8111-111111111111";
const PRODUCT_ID = "22222222-2222-4222-8222-222222222222";

describe("Kiểm thử đơn vị LivestreamProductService", () => {
  let livestreamRepo: ILivestreamRepository;
  let productRepo: ILivestreamProductRepository;
  let service: LivestreamProductService;

  const sampleLivestream: Livestream = {
    id: LIVESTREAM_ID,
    merchantId: MERCHANT_ID,
    title: "Sale livestream",
    description: null,
    coverImageKey: null,
    status: "draft",
    channelArn: null,
    playbackUrl: null,
    scheduledAt: null,
    startedAt: null,
    endedAt: null,
    createdAt: "2026-10-08T00:00:00.000Z",
    updatedAt: "2026-10-08T00:00:00.000Z",
  };

  const sampleProduct: LivestreamProduct = {
    id: "33333333-3333-4333-8333-333333333333",
    livestreamId: LIVESTREAM_ID,
    productId: PRODUCT_ID,
    variantId: null,
    displayOrder: 0,
    isFeatured: false,
    createdAt: "2026-10-08T00:00:00.000Z",
  };

  beforeEach(() => {
    livestreamRepo = {
      create: vi.fn(),
      findById: vi.fn().mockResolvedValue(sampleLivestream),
    };

    productRepo = {
      addProduct: vi.fn().mockResolvedValue(sampleProduct),
      findByLivestreamAndProduct: vi.fn().mockResolvedValue(null),
      findByLivestreamId: vi.fn().mockResolvedValue([sampleProduct]),
      updateProduct: vi.fn().mockResolvedValue(sampleProduct),
      removeProduct: vi.fn().mockResolvedValue(true),
    };

    service = new LivestreamProductService(livestreamRepo, productRepo);
  });

  describe("Thêm sản phẩm", () => {
    it("UT-LP-001 - Thêm sản phẩm thành công với các giá trị mặc định", async () => {
      const result = await service.addProduct(MERCHANT_ID, LIVESTREAM_ID, {
        productId: PRODUCT_ID,
        displayOrder: 0,
        isFeatured: false,
      });

      expect(result).toEqual(sampleProduct);
      expect(productRepo.addProduct).toHaveBeenCalledWith({
        livestreamId: LIVESTREAM_ID,
        productId: PRODUCT_ID,
        variantId: undefined,
        displayOrder: 0,
        isFeatured: false,
      });
    });

    it("UT-LP-002 - Thêm sản phẩm với displayOrder tùy chỉnh và isFeatured là true", async () => {
      const featuredProduct = { ...sampleProduct, isFeatured: true, displayOrder: 1 };
      vi.mocked(productRepo.addProduct).mockResolvedValue(featuredProduct);

      const result = await service.addProduct(MERCHANT_ID, LIVESTREAM_ID, {
        productId: PRODUCT_ID,
        displayOrder: 1,
        isFeatured: true,
      });

      expect(result.isFeatured).toBe(true);
      expect(result.displayOrder).toBe(1);
    });

    it("UT-LP-003 - Ném LivestreamNotFoundError khi livestream không tồn tại", async () => {
      vi.mocked(livestreamRepo.findById).mockResolvedValue(null);

      await expect(
        service.addProduct(MERCHANT_ID, LIVESTREAM_ID, {
          productId: PRODUCT_ID,
          displayOrder: 0,
          isFeatured: false,
        })
      ).rejects.toThrow(LivestreamNotFoundError);
    });

    it("UT-LP-004 - Ném ForbiddenMerchantError khi merchant không sở hữu livestream", async () => {
      await expect(
        service.addProduct(OTHER_MERCHANT_ID, LIVESTREAM_ID, {
          productId: PRODUCT_ID,
          displayOrder: 0,
          isFeatured: false,
        })
      ).rejects.toThrow(ForbiddenMerchantError);
    });

    it("UT-LP-005 - Ném InvalidLivestreamStatusError khi livestream đã kết thúc", async () => {
      vi.mocked(livestreamRepo.findById).mockResolvedValue({
        ...sampleLivestream,
        status: "ended",
      });

      await expect(
        service.addProduct(MERCHANT_ID, LIVESTREAM_ID, {
          productId: PRODUCT_ID,
          displayOrder: 0,
          isFeatured: false,
        })
      ).rejects.toThrow(InvalidLivestreamStatusError);
    });

    it("UT-LP-006 - Ném InvalidLivestreamStatusError khi livestream đã bị hủy", async () => {
      vi.mocked(livestreamRepo.findById).mockResolvedValue({
        ...sampleLivestream,
        status: "cancelled",
      });

      await expect(
        service.addProduct(MERCHANT_ID, LIVESTREAM_ID, {
          productId: PRODUCT_ID,
          displayOrder: 0,
          isFeatured: false,
        })
      ).rejects.toThrow(InvalidLivestreamStatusError);
    });

    it("UT-LP-007 - Ném DuplicateProductError khi sản phẩm đã có trong livestream", async () => {
      vi.mocked(productRepo.findByLivestreamAndProduct).mockResolvedValue(sampleProduct);

      await expect(
        service.addProduct(MERCHANT_ID, LIVESTREAM_ID, {
          productId: PRODUCT_ID,
          displayOrder: 0,
          isFeatured: false,
        })
      ).rejects.toThrow(DuplicateProductError);
    });

    it("UT-LP-007b - Ném ProductNotFoundError khi sản phẩm không có trong danh mục", async () => {
      productRepo.productExists = vi.fn().mockResolvedValue(false);

      await expect(
        service.addProduct(MERCHANT_ID, LIVESTREAM_ID, {
          productId: "9999999",
          displayOrder: 0,
          isFeatured: false,
        })
      ).rejects.toThrow(ProductNotFoundError);
    });
  });

  describe("Lấy sản phẩm", () => {
    it("UT-LP-008 - Lấy danh sách sản phẩm thành công", async () => {
      const list = await service.getProducts(LIVESTREAM_ID);
      expect(list).toEqual([sampleProduct]);
      expect(productRepo.findByLivestreamId).toHaveBeenCalledWith(LIVESTREAM_ID);
    });

    it("UT-LP-009 - Ném LivestreamNotFoundError khi livestream không tồn tại", async () => {
      vi.mocked(livestreamRepo.findById).mockResolvedValue(null);

      await expect(service.getProducts(LIVESTREAM_ID)).rejects.toThrow(
        LivestreamNotFoundError
      );
    });
  });

  describe("Cập nhật sản phẩm", () => {
    it("UT-LP-010 - Cập nhật sản phẩm thành công", async () => {
      const updatedProduct = { ...sampleProduct, isFeatured: true, displayOrder: 5 };
      vi.mocked(productRepo.updateProduct).mockResolvedValue(updatedProduct);

      const result = await service.updateProduct(
        MERCHANT_ID,
        LIVESTREAM_ID,
        PRODUCT_ID,
        { isFeatured: true, displayOrder: 5 }
      );

      expect(result).toEqual(updatedProduct);
      expect(productRepo.updateProduct).toHaveBeenCalledWith(
        LIVESTREAM_ID,
        PRODUCT_ID,
        { isFeatured: true, displayOrder: 5 }
      );
    });

    it("UT-LP-011 - Ném LivestreamNotFoundError khi livestream không tồn tại", async () => {
      vi.mocked(livestreamRepo.findById).mockResolvedValue(null);

      await expect(
        service.updateProduct(MERCHANT_ID, LIVESTREAM_ID, PRODUCT_ID, {
          isFeatured: true,
        })
      ).rejects.toThrow(LivestreamNotFoundError);
    });

    it("UT-LP-012 - Ném ForbiddenMerchantError khi merchant không sở hữu livestream", async () => {
      await expect(
        service.updateProduct(OTHER_MERCHANT_ID, LIVESTREAM_ID, PRODUCT_ID, {
          isFeatured: true,
        })
      ).rejects.toThrow(ForbiddenMerchantError);
    });

    it("UT-LP-013 - Ném InvalidLivestreamStatusError khi livestream đã kết thúc", async () => {
      vi.mocked(livestreamRepo.findById).mockResolvedValue({
        ...sampleLivestream,
        status: "ended",
      });

      await expect(
        service.updateProduct(MERCHANT_ID, LIVESTREAM_ID, PRODUCT_ID, {
          isFeatured: true,
        })
      ).rejects.toThrow(InvalidLivestreamStatusError);
    });

    it("UT-LP-014 - Ném ProductNotInLivestreamError khi không tìm thấy sản phẩm trong livestream", async () => {
      vi.mocked(productRepo.updateProduct).mockResolvedValue(null);

      await expect(
        service.updateProduct(MERCHANT_ID, LIVESTREAM_ID, PRODUCT_ID, {
          isFeatured: true,
        })
      ).rejects.toThrow(ProductNotInLivestreamError);
    });
  });

  describe("Xóa sản phẩm", () => {
    it("UT-LP-015 - Xóa sản phẩm thành công", async () => {
      await service.removeProduct(MERCHANT_ID, LIVESTREAM_ID, PRODUCT_ID);
      expect(productRepo.removeProduct).toHaveBeenCalledWith(
        LIVESTREAM_ID,
        PRODUCT_ID
      );
    });

    it("UT-LP-016 - Ném LivestreamNotFoundError khi livestream không tồn tại", async () => {
      vi.mocked(livestreamRepo.findById).mockResolvedValue(null);

      await expect(
        service.removeProduct(MERCHANT_ID, LIVESTREAM_ID, PRODUCT_ID)
      ).rejects.toThrow(LivestreamNotFoundError);
    });

    it("UT-LP-017 - Ném ForbiddenMerchantError khi merchant không sở hữu livestream", async () => {
      await expect(
        service.removeProduct(OTHER_MERCHANT_ID, LIVESTREAM_ID, PRODUCT_ID)
      ).rejects.toThrow(ForbiddenMerchantError);
    });

    it("UT-LP-018 - Ném InvalidLivestreamStatusError khi livestream đã bị hủy", async () => {
      vi.mocked(livestreamRepo.findById).mockResolvedValue({
        ...sampleLivestream,
        status: "cancelled",
      });

      await expect(
        service.removeProduct(MERCHANT_ID, LIVESTREAM_ID, PRODUCT_ID)
      ).rejects.toThrow(InvalidLivestreamStatusError);
    });

    it("UT-LP-019 - Ném ProductNotInLivestreamError khi không tìm thấy sản phẩm trong livestream", async () => {
      vi.mocked(productRepo.removeProduct).mockResolvedValue(false);

      await expect(
        service.removeProduct(MERCHANT_ID, LIVESTREAM_ID, PRODUCT_ID)
      ).rejects.toThrow(ProductNotInLivestreamError);
    });
  });
});
