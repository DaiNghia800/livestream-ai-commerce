import { describe, expect, it, vi } from "vitest";
import {
  IvsChatService,
  InMemoryIvsChatService,
} from "../../../src/shared/ivs/ivs-chat.service.js";

describe("Kiểm thử đơn vị IvsChatService", () => {
  it("xác định khi IVS Chat chưa được cấu hình", () => {
    const unconfigured = new IvsChatService({});
    expect(unconfigured.isConfigured()).toBe(false);
  });

  it("xác định khi IVS Chat được cấu hình bằng region", () => {
    const configured = new IvsChatService({ region: "ap-southeast-1" });
    expect(configured.isConfigured()).toBe(true);
  });

  it("báo lỗi rõ ràng khi tạo phòng nếu IVS Chat chưa được cấu hình", async () => {
    const unconfigured = new IvsChatService({});
    await expect(unconfigured.createRoom("my-chat-room")).rejects.toThrow(
      "AWS IVS Chat is not configured: missing region or AWS credentials"
    );
  });

  it("báo lỗi rõ ràng khi tạo mã chat nếu IVS Chat chưa được cấu hình", async () => {
    const unconfigured = new IvsChatService({});
    await expect(
      unconfigured.createChatToken({
        roomArn: "arn:aws:ivschat:room/123",
        userId: "user-1",
      })
    ).rejects.toThrow("AWS IVS Chat is not configured");
  });

  it("gọi CreateRoomCommand và trả về ARN cùng ID của phòng", async () => {
    const mockSend = vi.fn().mockResolvedValue({
      arn: "arn:aws:ivschat:ap-southeast-1:123456789012:room/room-abc",
      id: "room-abc",
      name: "liveorder-chat-flashsale",
    });

    const mockClient = { send: mockSend } as any;
    const service = new IvsChatService({ region: "ap-southeast-1" }, mockClient);

    const result = await service.createRoom("flashsale");

    expect(result.roomArn).toBe(
      "arn:aws:ivschat:ap-southeast-1:123456789012:room/room-abc"
    );
    expect(result.roomId).toBe("room-abc");
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it("gọi CreateChatTokenCommand với quyền phù hợp cho HOST và VIEWER", async () => {
    const mockSend = vi.fn().mockResolvedValue({
      token: "mock-jwt-token-string",
      sessionExpirationTime: new Date("2026-10-13T12:00:00Z"),
      tokenExpirationTime: new Date("2026-10-13T12:00:00Z"),
    });

    const mockClient = { send: mockSend } as any;
    const service = new IvsChatService({ region: "ap-southeast-1" }, mockClient);

    // Host token
    const hostResult = await service.createChatToken({
      roomArn: "arn:aws:ivschat:ap-southeast-1:123456789012:room/room-abc",
      userId: "merchant-123",
      role: "HOST",
      username: "Host Merchant",
    });

    expect(hostResult.token).toBe("mock-jwt-token-string");

    // Viewer token
    const viewerResult = await service.createChatToken({
      roomArn: "arn:aws:ivschat:ap-southeast-1:123456789012:room/room-abc",
      userId: "viewer-456",
      role: "VIEWER",
      username: "Viewer A",
    });

    expect(viewerResult.token).toBe("mock-jwt-token-string");
    expect(mockSend).toHaveBeenCalledTimes(2);
  });

  it("InMemoryIvsChatService tạo phòng và mã chat ngoại tuyến để kiểm thử", async () => {
    const mockService = new InMemoryIvsChatService();
    expect(mockService.isConfigured()).toBe(true);

    const room = await mockService.createRoom("offline-room");
    expect(room.roomArn).toContain("arn:aws:ivschat");
    expect(room.roomId).toBeDefined();

    const tokenRes = await mockService.createChatToken({
      roomArn: room.roomArn,
      userId: "test-user",
      role: "HOST",
    });

    expect(tokenRes.token).toContain("mock-ivs-token");
    expect(tokenRes.sessionExpirationTime).toBeInstanceOf(Date);

    const fetchedRoom = await mockService.getRoom(room.roomArn);
    expect(fetchedRoom?.roomArn).toBe(room.roomArn);

    const deleted = await mockService.deleteRoom(room.roomArn);
    expect(deleted).toBe(true);
  });

  it("gọi SendEventCommand với roomIdentifier, eventName và attributes", async () => {
    const mockSend = vi.fn().mockResolvedValue({ id: "evt-123" });
    const mockClient = { send: mockSend } as any;
    const service = new IvsChatService({ region: "ap-southeast-1" }, mockClient);

    const success = await service.sendEvent(
      "arn:aws:ivschat:ap-southeast-1:123456789012:room/room-abc",
      "app:comment",
      { id: "cmt-1", content: "Chốt đơn" }
    );

    expect(success).toBe(true);
    expect(mockSend).toHaveBeenCalledTimes(1);
    const sentCommand = mockSend.mock.calls[0][0];
    expect(sentCommand.input.roomIdentifier).toBe(
      "arn:aws:ivschat:ap-southeast-1:123456789012:room/room-abc"
    );
    expect(sentCommand.input.eventName).toBe("app:comment");
    expect(sentCommand.input.attributes).toEqual({
      id: "cmt-1",
      content: "Chốt đơn",
    });
  });

  it("sendEvent trả về false nếu client chưa cấu hình hoặc gửi sự kiện phát sinh lỗi", async () => {
    const unconfigured = new IvsChatService({});
    const unconfiguredResult = await unconfigured.sendEvent(
      "arn:aws:ivschat:room/123",
      "app:comment"
    );
    expect(unconfiguredResult).toBe(false);

    const failingSend = vi.fn().mockRejectedValue(new Error("AWS Network Error"));
    const failingService = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: failingSend } as any
    );
    const failResult = await failingService.sendEvent(
      "arn:aws:ivschat:room/123",
      "app:comment"
    );
    expect(failResult).toBe(false);
  });

  it("InMemoryIvsChatService.sendEvent trả về true", async () => {
    const mockService = new InMemoryIvsChatService();
    const result = await mockService.sendEvent(
      "arn:aws:ivschat:room/123",
      "app:comment",
      { content: "Hello" }
    );
    expect(result).toBe(true);
  });

  it("createChatToken dùng mã giả lập dự phòng khi có lỗi ngoài môi trường production", async () => {
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      const failingSend = vi.fn().mockRejectedValue(new Error("AWS Rate Limit"));
      const service = new IvsChatService(
        { region: "ap-southeast-1" },
        { send: failingSend } as any
      );

      const result = await service.createChatToken({
        roomArn: "arn:aws:ivschat:room/abc",
        userId: "user-dev",
      });

      expect(result.token).toContain("mock-ivs-token");
      expect(result.sessionExpirationTime).toBeInstanceOf(Date);
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  it("createChatToken ném lại lỗi trong môi trường production khi AWS thất bại", async () => {
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const failingSend = vi.fn().mockRejectedValue(new Error("AWS Rate Limit"));
      const service = new IvsChatService(
        { region: "ap-southeast-1" },
        { send: failingSend } as any
      );

      await expect(
        service.createChatToken({
          roomArn: "arn:aws:ivschat:room/abc",
          userId: "user-prod",
        })
      ).rejects.toThrow("AWS Rate Limit");
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  it("createChatToken báo lỗi nếu phản hồi không có mã chat", async () => {
    const emptySend = vi.fn().mockResolvedValue({});
    const service = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: emptySend } as any
    );

    // in production so it doesn't fall back to mock
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      await expect(
        service.createChatToken({
          roomArn: "arn:aws:ivschat:room/abc",
          userId: "user-empty",
        })
      ).rejects.toThrow("AWS IVS Chat failed to return chat token");
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  it("deleteRoom trả về false nếu chưa cấu hình hoặc SDK phát sinh lỗi", async () => {
    const unconfigured = new IvsChatService({});
    expect(await unconfigured.deleteRoom("arn:aws:ivschat:room/1")).toBe(false);

    const failingSend = vi.fn().mockRejectedValue(new Error("Cannot delete room"));
    const service = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: failingSend } as any
    );
    expect(await service.deleteRoom("arn:aws:ivschat:room/1")).toBe(false);

    // Idempotent delete: ResourceNotFoundException treated as success
    const notFoundErr = new Error("Resource: arn:aws:ivschat:room/1 not found");
    notFoundErr.name = "ResourceNotFoundException";
    const notFoundSend = vi.fn().mockRejectedValue(notFoundErr);
    const notFoundService = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: notFoundSend } as any
    );
    expect(await notFoundService.deleteRoom("arn:aws:ivschat:room/1")).toBe(true);

    const successSend = vi.fn().mockResolvedValue({});
    const okService = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: successSend } as any
    );
    expect(await okService.deleteRoom("arn:aws:ivschat:room/1")).toBe(true);
  });

  it("getRoom trả về thông tin khi thành công và null khi có lỗi hoặc chưa cấu hình", async () => {
    const unconfigured = new IvsChatService({});
    expect(await unconfigured.getRoom("arn:aws:ivschat:room/1")).toBeNull();

    const okSend = vi.fn().mockResolvedValue({
      arn: "arn:aws:ivschat:room/1",
      id: "room-1",
      name: "Test Room",
    });
    const okService = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: okSend } as any
    );
    const room = await okService.getRoom("arn:aws:ivschat:room/1");
    expect(room?.roomId).toBe("room-1");

    const failingSend = vi.fn().mockRejectedValue(new Error("Room not found"));
    const failingService = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: failingSend } as any
    );
    expect(await failingService.getRoom("arn:aws:ivschat:room/1")).toBeNull();
  });

  it("getRoom xử lý AccessDeniedException bằng cách lấy roomId từ roomArn", async () => {
    const accessDeniedErr = new Error("User is not authorized to perform: ivschat:GetRoom");
    accessDeniedErr.name = "AccessDeniedException";
    const mockSend = vi.fn().mockRejectedValue(accessDeniedErr);
    const service = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: mockSend } as any
    );

    const room = await service.getRoom(
      "arn:aws:ivschat:ap-southeast-1:123456789012:room/room-fallback-123"
    );
    expect(room).toEqual({
      roomArn: "arn:aws:ivschat:ap-southeast-1:123456789012:room/room-fallback-123",
      roomId: "room-fallback-123",
    });
  });

  it("createChatToken thêm avatarUrl vào attributes nếu được cung cấp", async () => {
    const mockSend = vi.fn().mockResolvedValue({
      token: "tok-with-avatar",
      sessionExpirationTime: new Date(),
    });
    const service = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: mockSend } as any
    );

    await service.createChatToken({
      roomArn: "arn:aws:ivschat:room/1",
      userId: "u-1",
      username: "Lan",
      avatarUrl: "https://cdn.example.com/avatar.jpg",
    });

    const sentCommand = mockSend.mock.calls[0][0];
    expect(sentCommand.input.attributes.avatarUrl).toBe(
      "https://cdn.example.com/avatar.jpg"
    );
  });

  it("createRoom dùng dữ liệu giả lập dự phòng ở dev và ném lại lỗi ở prod", async () => {
    const mockSend = vi.fn().mockRejectedValue(new Error("AWS IVS Chat Outage"));
    const service = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: mockSend } as any
    );

    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      const room = await service.createRoom("dev-chat");
      expect(room.roomArn).toContain("arn:aws:ivschat:");
      expect(room.roomId).toBeDefined();

      process.env.NODE_ENV = "production";
      await expect(service.createRoom("prod-chat")).rejects.toThrow(
        "AWS IVS Chat Outage"
      );
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  it("getRoom trả về null khi gặp ResourceNotFoundException", async () => {
    const err = new Error("Room not found");
    (err as any).name = "ResourceNotFoundException";
    const mockSend = vi.fn().mockRejectedValue(err);
    const service = new IvsChatService(
      { region: "ap-southeast-1" },
      { send: mockSend } as any
    );
    expect(await service.getRoom("arn:aws:ivschat:room/not-found")).toBeNull();
  });
});
