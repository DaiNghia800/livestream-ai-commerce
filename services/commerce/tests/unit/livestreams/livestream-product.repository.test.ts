import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../../src/shared/database/database.js";
import {
  InMemoryLivestreamProductRepository,
  PostgresLivestreamProductRepository,
  AddLivestreamProductDto,
} from "../../../src/modules/livestream/repositories/livestream-product.repository.js";

describe("Kiểm thử đơn vị LivestreamProductRepository", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("LivestreamProductRepository trên PostgreSQL", () => {
    let repo: PostgresLivestreamProductRepository;
    let mockClient: any;

    beforeEach(() => {
      repo = new PostgresLivestreamProductRepository();
      mockClient = {
        query: vi.fn(),
        release: vi.fn(),
      };
      vi.spyOn(pool, "connect").mockResolvedValue(mockClient);
    });

    it("REPO-LP-PG-001 - addProduct chạy transaction và bỏ ghim sản phẩm cũ nếu isFeatured", async () => {
      const now = new Date();
      const mockRow = {
        id: "prod-item-1",
        livestreamId: "ls-1",
        productId: "p-1",
        variantId: null,
        displayOrder: 0,
        isFeatured: true,
        createdAt: now,
      };

      mockClient.query.mockImplementation(async (sql: string) => {
        if (sql.includes("INSERT INTO livestream_products")) {
          return { rows: [mockRow] };
        }
        return { rows: [] };
      });

      const dto: AddLivestreamProductDto = {
        livestreamId: "ls-1",
        productId: "p-1",
        displayOrder: 0,
        isFeatured: true,
      };

      const result = await repo.addProduct(dto);

      expect(mockClient.query).toHaveBeenCalledWith("BEGIN;");
      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining("UPDATE livestream_products SET is_featured = FALSE"),
        ["ls-1"]
      );
      expect(mockClient.query).toHaveBeenCalledWith("COMMIT;");
      expect(mockClient.release).toHaveBeenCalled();
      expect(result.id).toBe("prod-item-1");
      expect(result.isFeatured).toBe(true);
    });

    it("REPO-LP-PG-002 - addProduct hoàn tác transaction khi xảy ra lỗi", async () => {
      mockClient.query.mockImplementation(async (sql: string) => {
        if (sql.includes("INSERT INTO")) {
          throw new Error("DB Error");
        }
        return { rows: [] };
      });

      const dto: AddLivestreamProductDto = {
        livestreamId: "ls-1",
        productId: "p-1",
        displayOrder: 0,
        isFeatured: false,
      };

      await expect(repo.addProduct(dto)).rejects.toThrow("DB Error");
      expect(mockClient.query).toHaveBeenCalledWith("ROLLBACK;");
      expect(mockClient.release).toHaveBeenCalled();
    });

    it("REPO-LP-PG-003 - findByLivestreamAndProduct trả về sản phẩm hoặc null", async () => {
      const mockRow = {
        id: "prod-item-1",
        livestreamId: "ls-1",
        productId: "p-1",
        variantId: null,
        displayOrder: 0,
        isFeatured: false,
        createdAt: new Date(),
      };

      vi.spyOn(pool, "query")
        .mockResolvedValueOnce({ rows: [mockRow] } as any)
        .mockResolvedValueOnce({ rows: [] } as any);

      const found = await repo.findByLivestreamAndProduct("ls-1", "p-1");
      expect(found?.id).toBe("prod-item-1");

      const notFound = await repo.findByLivestreamAndProduct("ls-1", "p-2");
      expect(notFound).toBeNull();
    });

    it("REPO-LP-PG-004 - findByLivestreamId trả về danh sách sản phẩm", async () => {
      const mockRows = [
        {
          id: "item-1",
          livestreamId: "ls-1",
          productId: "p-1",
          variantId: null,
          displayOrder: 0,
          isFeatured: true,
          createdAt: new Date(),
        },
      ];

      vi.spyOn(pool, "query").mockResolvedValueOnce({ rows: mockRows } as any);

      const list = await repo.findByLivestreamId("ls-1");
      expect(list).toHaveLength(1);
      expect(list[0].id).toBe("item-1");
    });

    it("REPO-LP-PG-005 - updateProduct cập nhật các trường và trả về sản phẩm đã cập nhật", async () => {
      const mockRow = {
        id: "item-1",
        livestreamId: "ls-1",
        productId: "p-1",
        variantId: null,
        displayOrder: 2,
        isFeatured: true,
        createdAt: new Date(),
      };

      mockClient.query.mockImplementation(async (sql: string) => {
        if (sql.includes("RETURNING")) {
          return { rows: [mockRow] };
        }
        return { rows: [] };
      });

      const updated = await repo.updateProduct("ls-1", "p-1", {
        displayOrder: 2,
        isFeatured: true,
      });

      expect(mockClient.query).toHaveBeenCalledWith(
        expect.stringContaining("UPDATE livestream_products SET is_featured = FALSE"),
        ["ls-1", "p-1"]
      );
      expect(updated?.displayOrder).toBe(2);
      expect(updated?.isFeatured).toBe(true);
    });

    it("REPO-LP-PG-006 - updateProduct trả về sản phẩm hiện tại khi không có trường nào thay đổi", async () => {
      const mockRow = {
        id: "item-1",
        livestreamId: "ls-1",
        productId: "p-1",
        variantId: null,
        displayOrder: 0,
        isFeatured: false,
        createdAt: new Date(),
      };

      vi.spyOn(pool, "query").mockResolvedValueOnce({ rows: [mockRow] } as any);

      const updated = await repo.updateProduct("ls-1", "p-1", {});
      expect(updated?.id).toBe("item-1");
    });

    it("REPO-LP-PG-007 - updateProduct trả về null khi không tìm thấy bản ghi", async () => {
      mockClient.query.mockResolvedValue({ rows: [] });

      const updated = await repo.updateProduct("ls-1", "p-not-found", {
        displayOrder: 1,
      });
      expect(updated).toBeNull();
    });

    it("REPO-LP-PG-008 - updateProduct hoàn tác transaction khi xảy ra lỗi", async () => {
      mockClient.query.mockImplementation(async (sql: string) => {
        if (sql.includes("UPDATE livestream_products")) {
          throw new Error("Update failed");
        }
        return { rows: [] };
      });

      await expect(
        repo.updateProduct("ls-1", "p-1", { displayOrder: 1, isFeatured: true })
      ).rejects.toThrow("Update failed");

      expect(mockClient.query).toHaveBeenCalledWith("ROLLBACK;");
    });

    it("REPO-LP-PG-009 - removeProduct xóa sản phẩm và trả về giá trị boolean", async () => {
      vi.spyOn(pool, "query")
        .mockResolvedValueOnce({ rowCount: 1 } as any)
        .mockResolvedValueOnce({ rowCount: 0 } as any);

      const deleted = await repo.removeProduct("ls-1", "p-1");
      expect(deleted).toBe(true);

      const notDeleted = await repo.removeProduct("ls-1", "p-2");
      expect(notDeleted).toBe(false);
    });

    it("REPO-LP-PG-010 - productExists kiểm tra bảng product và product_skus", async () => {
      // 1. Product không tồn tại -> false
      vi.spyOn(pool, "query").mockResolvedValueOnce({ rows: [] } as any);
      const exists1 = await repo.productExists("prod-none");
      expect(exists1).toBe(false);

      // 2. Product tồn tại, không có variantId -> true
      vi.spyOn(pool, "query").mockResolvedValueOnce({ rows: [{ "?column?": 1 }] } as any);
      const exists2 = await repo.productExists("prod-1");
      expect(exists2).toBe(true);

      // 3. Product tồn tại, có variantId và sku tồn tại -> true
      vi.spyOn(pool, "query")
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] } as any)
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] } as any);
      const exists3 = await repo.productExists("prod-1", "sku-1");
      expect(exists3).toBe(true);

      // 4. Product tồn tại nhưng variantId không tồn tại -> false
      vi.spyOn(pool, "query")
        .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] } as any)
        .mockResolvedValueOnce({ rows: [] } as any);
      const exists4 = await repo.productExists("prod-1", "sku-none");
      expect(exists4).toBe(false);
    });
  });

  describe("LivestreamProductRepository trong bộ nhớ", () => {
    let repo: InMemoryLivestreamProductRepository;

    beforeEach(() => {
      repo = new InMemoryLivestreamProductRepository();
    });

    it("REPO-LP-MEM-001 - addProduct, bỏ ghim sản phẩm trước, tìm kiếm và sắp xếp danh sách", async () => {
      const p1 = await repo.addProduct({
        livestreamId: "ls-1",
        productId: "prod-1",
        displayOrder: 1,
        isFeatured: true,
      });

      const p2 = await repo.addProduct({
        livestreamId: "ls-1",
        productId: "prod-2",
        displayOrder: 0,
        isFeatured: true, // Should unpin prod-1
      });

      const foundP1 = await repo.findByLivestreamAndProduct("ls-1", "prod-1");
      expect(foundP1?.isFeatured).toBe(false);

      const foundP2 = await repo.findByLivestreamAndProduct("ls-1", "prod-2");
      expect(foundP2?.isFeatured).toBe(true);

      const list = await repo.findByLivestreamId("ls-1");
      expect(list).toHaveLength(2);
      expect(list[0].productId).toBe("prod-2"); // Featured first
    });

    it("REPO-LP-MEM-002 - updateProduct cập nhật trường và bỏ ghim sản phẩm nổi bật cũ", async () => {
      await repo.addProduct({
        livestreamId: "ls-1",
        productId: "prod-1",
        displayOrder: 0,
        isFeatured: true,
      });

      await repo.addProduct({
        livestreamId: "ls-1",
        productId: "prod-2",
        displayOrder: 1,
        isFeatured: false,
      });

      const updated = await repo.updateProduct("ls-1", "prod-2", {
        isFeatured: true,
        displayOrder: 10,
      });

      expect(updated?.isFeatured).toBe(true);
      expect(updated?.displayOrder).toBe(10);

      const p1 = await repo.findByLivestreamAndProduct("ls-1", "prod-1");
      expect(p1?.isFeatured).toBe(false);
    });

    it("REPO-LP-MEM-003 - updateProduct trả về null nếu không tìm thấy", async () => {
      const updated = await repo.updateProduct("ls-1", "non-existent", {
        displayOrder: 5,
      });
      expect(updated).toBeNull();
    });

    it("REPO-LP-MEM-004 - removeProduct xóa sản phẩm khỏi repository", async () => {
      await repo.addProduct({
        livestreamId: "ls-1",
        productId: "prod-1",
        displayOrder: 0,
        isFeatured: false,
      });

      const removed = await repo.removeProduct("ls-1", "prod-1");
      expect(removed).toBe(true);

      const found = await repo.findByLivestreamAndProduct("ls-1", "prod-1");
      expect(found).toBeNull();

      const removedAgain = await repo.removeProduct("ls-1", "prod-1");
      expect(removedAgain).toBe(false);
    });

    it("REPO-LP-MEM-005 - findByLivestreamId sắp xếp theo displayOrder và createdAt khi trạng thái nổi bật giống nhau", async () => {
      await repo.addProduct({
        livestreamId: "ls-sort",
        productId: "p-2",
        displayOrder: 2,
        isFeatured: false,
      });
      await repo.addProduct({
        livestreamId: "ls-sort",
        productId: "p-1",
        displayOrder: 1,
        isFeatured: false,
      });

      const list = await repo.findByLivestreamId("ls-sort");
      expect(list[0].productId).toBe("p-1");
      expect(list[1].productId).toBe("p-2");
    });

    it("REPO-LP-MEM-006 - setValidProductIds và productExists hoạt động đúng", async () => {
      // Khi chưa thiết lập validProductIds, mặc định coi như sản phẩm tồn tại (true)
      expect(await repo.productExists("prod-any")).toBe(true);

      // Thiết lập danh sách ID hợp lệ
      repo.setValidProductIds(["prod-1", "prod-2"]);
      expect(await repo.productExists("prod-1")).toBe(true);
      expect(await repo.productExists("prod-2")).toBe(true);
      expect(await repo.productExists("prod-not-found")).toBe(false);
    });

    it("REPO-LP-MEM-007 - findByLivestreamId dùng createdAt để phân định khi isFeatured và displayOrder giống nhau", async () => {
      const p1 = await repo.addProduct({
        livestreamId: "ls-tie",
        productId: "p-tie-1",
        displayOrder: 1,
        isFeatured: false,
      });
      const p2 = await repo.addProduct({
        livestreamId: "ls-tie",
        productId: "p-tie-2",
        displayOrder: 1,
        isFeatured: false,
      });

      (p1 as any).createdAt = "2026-10-20T10:00:00.000Z";
      (p2 as any).createdAt = "2026-10-20T10:05:00.000Z";

      const list = await repo.findByLivestreamId("ls-tie");
      expect(list[0].productId).toBe("p-tie-1");
      expect(list[1].productId).toBe("p-tie-2");
    });
  });
});

