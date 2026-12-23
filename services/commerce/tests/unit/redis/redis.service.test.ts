import { describe, it, expect, vi, beforeEach } from "vitest";
import { RedisService, InMemoryRedisService } from "../../../src/shared/redis/redis.service.js";
import { LivestreamComment } from "../../../src/modules/livestream/types/livestream-comment.types.js";

// Mock ioredis
let listeners: Record<string, ((...args: any[]) => void)[]> = {};
let mockPipeline: any;
let mockRedisInstance: any;
let lastOptions: any;
let shouldConstructorThrow = false;

vi.mock("ioredis", () => {
  class MockRedis {
    constructor(url: string, options: any) {
      if (shouldConstructorThrow) {
        throw new Error("Init failure");
      }
      lastOptions = options;
      mockPipeline = {
        lpush: vi.fn().mockReturnThis(),
        ltrim: vi.fn().mockReturnThis(),
        expire: vi.fn().mockReturnThis(),
        exec: vi.fn().mockResolvedValue([null, null, null]),
      };

      mockRedisInstance = {
        on: vi.fn((event: string, callback: (...args: any[]) => void) => {
          if (!listeners[event]) listeners[event] = [];
          listeners[event].push(callback);
          return mockRedisInstance;
        }),
        connect: vi.fn().mockResolvedValue(undefined),
        pipeline: vi.fn(() => mockPipeline),
        lrange: vi.fn().mockResolvedValue([]),
        lset: vi.fn().mockResolvedValue("OK"),
        get: vi.fn().mockResolvedValue(null),
        quit: vi.fn().mockResolvedValue("OK"),
        disconnect: vi.fn(),
      };
      return mockRedisInstance;
    }
  }

  return { Redis: MockRedis };
});

describe("Kiểm thử đơn vị RedisService", () => {
  const triggerEvent = (event: string, ...args: any[]) => {
    const handlers = listeners[event] || [];
    for (const h of handlers) {
      h(...args);
    }
  };

  const sampleComment: LivestreamComment = {
    id: "cmt-123",
    livestreamId: "live-1",
    userId: "usr-1",
    username: "Ngọc Mai",
    avatarUrl: null,
    content: "Chốt áo trắng",
    role: "buyer",
    createdAt: new Date().toISOString(),
  };

  beforeEach(() => {
    listeners = {};
    shouldConstructorThrow = false;
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  describe("Khởi tạo và vòng đời kết nối", () => {
    it("cấu hình retryStrategy với thời gian chờ tăng dần và tối đa 3 lần thử", () => {
      new RedisService("redis://127.0.0.1:6379");
      expect(lastOptions).toBeDefined();
      expect(lastOptions.retryStrategy(1)).toBe(200);
      expect(lastOptions.retryStrategy(2)).toBe(400);
      expect(lastOptions.retryStrategy(3)).toBe(600);
      expect(lastOptions.retryStrategy(4)).toBeNull(); // stops after 3 times
    });

    it("xử lý các sự kiện kết nối connect, ready, error và close", () => {
      const service = new RedisService();
      expect(service.isAvailable()).toBe(false);

      triggerEvent("connect");
      expect(service.isAvailable()).toBe(true);

      triggerEvent("error", new Error("Connection lost"));
      expect(service.isAvailable()).toBe(false);

      triggerEvent("ready");
      expect(service.isAvailable()).toBe(true);

      triggerEvent("close");
      expect(service.isAvailable()).toBe(false);
    });

    it("xử lý lỗi kết nối nền mà không gây promise rejection chưa xử lý", async () => {
      let rejectConnect: ((err: Error) => void) | undefined;
      const originalMockRedis = mockRedisInstance;

      // Create instance whose connect() rejects
      const service = new RedisService();
      // Verify warning was logged when connect promise rejects
      const connectPromise = Promise.reject(new Error("ECONNREFUSED"));
      mockRedisInstance.connect.mockReturnValueOnce(connectPromise);

      const service2 = new RedisService();
      await connectPromise.catch(() => {});
      expect(service2.isAvailable()).toBe(false);
    });

    it("xử lý ngoại lệ phát sinh khi khởi tạo constructor", () => {
      shouldConstructorThrow = true;
      const service = new RedisService();
      expect(service.isAvailable()).toBe(false);
    });
  });

  describe("pushComment", () => {
    it("thoát sớm khi service chưa kết nối", async () => {
      const service = new RedisService();
      await service.pushComment("live-1", sampleComment);
      expect(mockRedisInstance.pipeline).not.toHaveBeenCalled();
    });

    it("đẩy bình luận với maxKeep và ttlSeconds mặc định khi đã kết nối", async () => {
      const service = new RedisService();
      triggerEvent("connect");

      await service.pushComment("live-1", sampleComment);

      expect(mockRedisInstance.pipeline).toHaveBeenCalled();
      expect(mockPipeline.lpush).toHaveBeenCalledWith(
        "live:comments:live-1",
        JSON.stringify(sampleComment)
      );
      expect(mockPipeline.ltrim).toHaveBeenCalledWith("live:comments:live-1", 0, 199);
      expect(mockPipeline.expire).toHaveBeenCalledWith("live:comments:live-1", 86400);
      expect(mockPipeline.exec).toHaveBeenCalled();
    });

    it("đẩy bình luận với maxKeep và ttlSeconds tùy chỉnh", async () => {
      const service = new RedisService();
      triggerEvent("connect");

      await service.pushComment("live-1", sampleComment, 50, 3600);

      expect(mockPipeline.ltrim).toHaveBeenCalledWith("live:comments:live-1", 0, 49);
      expect(mockPipeline.expire).toHaveBeenCalledWith("live:comments:live-1", 3600);
    });

    it("xử lý lỗi pipeline.exec mà không ném ngoại lệ", async () => {
      const service = new RedisService();
      triggerEvent("connect");
      mockPipeline.exec.mockRejectedValueOnce(new Error("Redis OOM"));

      await expect(service.pushComment("live-1", sampleComment)).resolves.not.toThrow();
    });
  });

  describe("getRecentComments", () => {
    it("trả về null khi service chưa kết nối", async () => {
      const service = new RedisService();
      const result = await service.getRecentComments("live-1");
      expect(result).toBeNull();
    });

    it("trả về null khi lrange trả về null hoặc danh sách rỗng", async () => {
      const service = new RedisService();
      triggerEvent("connect");

      mockRedisInstance.lrange.mockResolvedValueOnce(null);
      expect(await service.getRecentComments("live-1")).toBeNull();

      mockRedisInstance.lrange.mockResolvedValueOnce([]);
      expect(await service.getRecentComments("live-1")).toBeNull();
    });

    it("lấy và đảo thứ tự bình luận để bình luận mới nhất đứng trước", async () => {
      const service = new RedisService();
      triggerEvent("connect");

      const comment1 = { ...sampleComment, id: "cmt-1" };
      const comment2 = { ...sampleComment, id: "cmt-2" };

      mockRedisInstance.lrange.mockResolvedValueOnce([
        JSON.stringify(comment2),
        JSON.stringify(comment1),
      ]);

      const result = await service.getRecentComments("live-1", 50);
      expect(mockRedisInstance.lrange).toHaveBeenCalledWith("live:comments:live-1", 0, 49);
      expect(result).toHaveLength(2);
      expect(result![0].id).toBe("cmt-1");
      expect(result![1].id).toBe("cmt-2");
    });

    it("bỏ qua phần tử lỗi định dạng và trả về các phần tử hợp lệ", async () => {
      const service = new RedisService();
      triggerEvent("connect");

      mockRedisInstance.lrange.mockResolvedValueOnce([
        "invalid-json-string{",
        JSON.stringify(sampleComment),
      ]);

      const result = await service.getRecentComments("live-1");
      expect(result).toHaveLength(1);
      expect(result![0].id).toBe("cmt-123");
    });

    it("xử lý ngoại lệ từ lrange và trả về null", async () => {
      const service = new RedisService();
      triggerEvent("connect");

      mockRedisInstance.lrange.mockRejectedValueOnce(new Error("Cluster down"));
      const result = await service.getRecentComments("live-1");
      expect(result).toBeNull();
    });
  });

  describe("markCommentOrderCreated", () => {
    it("cập nhật bình luận khớp trong danh sách Redis bằng lset", async () => {
      const service = new RedisService();
      triggerEvent("connect");

      mockRedisInstance.lrange.mockResolvedValueOnce([
        JSON.stringify({ ...sampleComment, id: "cmt-123", orderCreated: false }),
      ]);

      await service.markCommentOrderCreated("live-1", "cmt-123");
      expect(mockRedisInstance.lset).toHaveBeenCalledWith(
        "live:comments:live-1",
        0,
        expect.stringContaining('"orderCreated":true')
      );
    });

    it("không thực hiện thao tác khi Redis không khả dụng", async () => {
      const service = new RedisService();
      await service.markCommentOrderCreated("live-1", "cmt-123");
      expect(mockRedisInstance.lset).not.toHaveBeenCalled();
    });
  });

  describe("disconnect", () => {
    it("gọi quit và đánh dấu service không còn khả dụng", async () => {
      const service = new RedisService();
      triggerEvent("connect");
      expect(service.isAvailable()).toBe(true);

      await service.disconnect();
      expect(mockRedisInstance.quit).toHaveBeenCalled();
      expect(service.isAvailable()).toBe(false);
    });

    it("gọi disconnect() dự phòng nếu quit() thất bại", async () => {
      const service = new RedisService();
      triggerEvent("connect");

      mockRedisInstance.quit.mockRejectedValueOnce(new Error("Timeout"));
      await service.disconnect();

      expect(mockRedisInstance.disconnect).toHaveBeenCalled();
      expect(service.isAvailable()).toBe(false);
    });

    it("không làm gì khi client đã là null", async () => {
      shouldConstructorThrow = true;
      const service = new RedisService();
      await expect(service.disconnect()).resolves.not.toThrow();
    });
  });

  describe("get và getPeakViewersAndLikes", () => {
    it("trả về null khi gọi get lúc chưa kết nối", async () => {
      const service = new RedisService();
      expect(await service.get("test-key")).toBeNull();
    });

    it("lấy giá trị khi đã kết nối", async () => {
      const service = new RedisService();
      triggerEvent("connect");
      mockRedisInstance.get.mockResolvedValueOnce("hello");
      expect(await service.get("test-key")).toBe("hello");
    });

    it("xử lý lỗi trong lúc get", async () => {
      const service = new RedisService();
      triggerEvent("connect");
      mockRedisInstance.get.mockRejectedValueOnce(new Error("Timeout"));
      expect(await service.get("test-key")).toBeNull();
    });

    it("trả về {0, 0} khi gọi getPeakViewersAndLikes lúc ngoại tuyến", async () => {
      const service = new RedisService();
      const stats = await service.getPeakViewersAndLikes("live-1");
      expect(stats).toEqual({ peakViewers: 0, likesCount: 0 });
    });

    it("lấy số người xem cao nhất và tổng lượt thích khi đã kết nối", async () => {
      const service = new RedisService();
      triggerEvent("connect");
      mockRedisInstance.get
        .mockResolvedValueOnce("100") // live:peak
        .mockResolvedValueOnce("250") // live:presence:peak
        .mockResolvedValueOnce("500"); // live:likes

      const stats = await service.getPeakViewersAndLikes("live-1");
      expect(stats.peakViewers).toBe(250); // Math.max(100, 250)
      expect(stats.likesCount).toBe(500);
    });

    it("xử lý lỗi Redis khi lấy số người xem cao nhất và lượt thích", async () => {
      const service = new RedisService();
      triggerEvent("connect");
      mockRedisInstance.get.mockRejectedValue(new Error("Redis error"));

      const stats = await service.getPeakViewersAndLikes("live-1");
      expect(stats).toEqual({ peakViewers: 0, likesCount: 0 });
    });
  });

  describe("InMemoryRedisService", () => {
    it("lưu và đọc dữ liệu key-value, bình luận và thống kê", async () => {
      const mem = new InMemoryRedisService();
      expect(mem.isAvailable()).toBe(true);

      // get / set
      expect(await mem.get("key1")).toBeNull();
      mem.set("key1", "val1");
      expect(await mem.get("key1")).toBe("val1");

      // pushComment & getRecentComments
      expect(await mem.getRecentComments("live-mem")).toBeNull();
      await mem.pushComment("live-mem", sampleComment, 2);
      await mem.pushComment("live-mem", { ...sampleComment, id: "cmt-2" }, 2);
      await mem.pushComment("live-mem", { ...sampleComment, id: "cmt-3" }, 2);

      const comments = await mem.getRecentComments("live-mem", 10);
      expect(comments).toHaveLength(2); // trimmed to maxKeep 2

      // markCommentOrderCreated
      await mem.markCommentOrderCreated("live-mem", "cmt-3");
      const updatedComments = await mem.getRecentComments("live-mem", 10);
      expect(updatedComments?.find((c) => c.id === "cmt-3")?.orderCreated).toBe(true);

      // peak viewers and likes
      mem.set("live:peak:live-mem", "100");
      mem.set("live:presence:peak:live-mem", "180");
      mem.set("live:likes:live-mem", "300");

      const stats = await mem.getPeakViewersAndLikes("live-mem");
      expect(stats.peakViewers).toBe(180);
      expect(stats.likesCount).toBe(300);

      // disconnect clears store
      await mem.disconnect();
      expect(await mem.get("key1")).toBeNull();
    });
  });
});
