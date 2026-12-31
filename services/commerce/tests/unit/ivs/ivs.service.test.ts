import { describe, expect, it, vi } from "vitest";
import {
  IvsService,
  InMemoryIvsService,
} from "../../../src/shared/ivs/ivs.service.js";

describe("Kiểm thử đơn vị IvsService", () => {
  it("xác định khi IVS chưa được cấu hình", () => {
    const unconfigured = new IvsService({});
    expect(unconfigured.isConfigured()).toBe(false);
  });

  it("xác định khi IVS được cấu hình bằng region", () => {
    const configured = new IvsService({ region: "ap-southeast-1" });
    expect(configured.isConfigured()).toBe(true);
  });

  it("báo lỗi rõ ràng khi tạo kênh nếu IVS chưa được cấu hình", async () => {
    const unconfigured = new IvsService({});
    await expect(unconfigured.createChannel("my-live")).rejects.toThrow(
      "AWS IVS is not configured: missing region or AWS credentials"
    );
  });

  it("báo lỗi rõ ràng khi lấy cấu hình luồng nếu IVS chưa được cấu hình", async () => {
    const unconfigured = new IvsService({});
    await expect(
      unconfigured.getStreamConfig("arn:aws:ivs:channel/123")
    ).rejects.toThrow(
      "AWS IVS is not configured: missing region or AWS credentials"
    );
  });

  it("gọi CreateChannelCommand của AWS IVS và định dạng ingestEndpoint đúng", async () => {
    const mockSend = vi.fn().mockResolvedValue({
      channel: {
        arn: "arn:aws:ivs:ap-southeast-1:123456789012:channel/test-ch-1",
        playbackUrl: "https://playback.test.net/test-ch-1.m3u8",
        ingestEndpoint: "a1b2c3d4.global-contribute.live-video.net",
      },
      streamKey: {
        arn: "arn:aws:ivs:ap-southeast-1:123456789012:stream-key/sk-1",
        value: "sk_ap-southeast-1_secret123",
      },
    });

    const mockClient = { send: mockSend } as any;
    const service = new IvsService({ region: "ap-southeast-1" }, mockClient);

    const result = await service.createChannel("Summer Sale 2026!");

    expect(result.channelArn).toBe(
      "arn:aws:ivs:ap-southeast-1:123456789012:channel/test-ch-1"
    );
    expect(result.playbackUrl).toBe(
      "https://playback.test.net/test-ch-1.m3u8"
    );
    expect(result.ingestEndpoint).toBe(
      "rtmps://a1b2c3d4.global-contribute.live-video.net:443/app/"
    );
    expect(result.streamKeyValue).toBe("sk_ap-southeast-1_secret123");
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it("InMemoryIvsService tạo kênh giả lập và lấy cấu hình luồng", async () => {
    const mockService = new InMemoryIvsService();
    expect(mockService.isConfigured()).toBe(true);

    const created = await mockService.createChannel("Flash Sale");
    expect(created.channelArn).toContain("arn:aws:ivs:ap-southeast-1:");
    expect(created.playbackUrl).toContain(".m3u8");
    expect(created.ingestEndpoint).toContain("rtmps://");
    expect(created.streamKeyValue).toBeDefined();

    const retrieved = await mockService.getStreamConfig(created.channelArn);
    expect(retrieved).toEqual(created);

    const deleted = await mockService.deleteChannel(created.channelArn);
    expect(deleted).toBe(true);
    expect(await mockService.getStreamConfig(created.channelArn)).toBeNull();
  });

  it("deleteChannel trả về false nếu IVS chưa được cấu hình", async () => {
    const unconfigured = new IvsService({});
    const result = await unconfigured.deleteChannel("arn:aws:ivs:channel/test");
    expect(result).toBe(false);
  });

  it("deleteChannel gửi DeleteChannelCommand đến client", async () => {
    const mockSend = vi.fn().mockResolvedValue({});
    const mockClient = { send: mockSend } as any;
    const service = new IvsService({ region: "ap-southeast-1" }, mockClient);

    const result = await service.deleteChannel("arn:aws:ivs:channel/test-1");
    expect(result).toBe(true);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it("deleteChannel xử lý nhẹ nhàng ResourceNotFoundException", async () => {
    const notFoundError = new Error("Resource not found");
    notFoundError.name = "ResourceNotFoundException";
    const mockSend = vi.fn().mockRejectedValue(notFoundError);
    const mockClient = { send: mockSend } as any;
    const service = new IvsService({ region: "ap-southeast-1" }, mockClient);

    const result = await service.deleteChannel("arn:aws:ivs:channel/test-1");
    expect(result).toBe(true);
  });

  it("deleteChannel dừng luồng và thử lại nếu kênh đang phát", async () => {
    let deleteCount = 0;
    const mockSend = vi.fn().mockImplementation((command) => {
      if (command.constructor.name === "DeleteChannelCommand") {
        deleteCount++;
        if (deleteCount === 1) {
          return Promise.reject(
            new Error("Unable to perform: ivs:DeleteChannel while resource: arn:aws:ivs:test is live")
          );
        }
        return Promise.resolve({});
      }
      return Promise.resolve({});
    });

    const mockClient = { send: mockSend } as any;
    const service = new IvsService({ region: "ap-southeast-1" }, mockClient);

    const result = await service.deleteChannel("arn:aws:ivs:test", 1);
    expect(result).toBe(true);
    expect(deleteCount).toBe(2);
    expect(mockSend).toHaveBeenCalledTimes(3); // DeleteChannel, StopStream, DeleteChannel
  });

  it("getStreamConfig trả về thông tin kênh và định dạng endpoint đúng", async () => {
    const mockSend = vi.fn().mockImplementation((command) => {
      if (command.constructor.name === "GetChannelCommand") {
        return Promise.resolve({
          channel: {
            arn: "arn:aws:ivs:ap-northeast-1:123:channel/ch-1",
            playbackUrl: "https://playback.test/ch-1.m3u8",
            ingestEndpoint: "ingest.test.net",
          },
        });
      }
      if (command.constructor.name === "ListStreamKeysCommand") {
        return Promise.resolve({
          streamKeys: [{ arn: "arn:aws:ivs:stream-key/sk-1" }],
        });
      }
      if (command.constructor.name === "GetStreamKeyCommand") {
        return Promise.resolve({
          streamKey: { value: "sk_secret_123" },
        });
      }
      return Promise.resolve({});
    });

    const mockClient = { send: mockSend } as any;
    const service = new IvsService({ region: "ap-northeast-1" }, mockClient);

    const result = await service.getStreamConfig("arn:aws:ivs:ap-northeast-1:123:channel/ch-1");
    expect(result).not.toBeNull();
    expect(result?.channelArn).toBe("arn:aws:ivs:ap-northeast-1:123:channel/ch-1");
    expect(result?.ingestEndpoint).toBe("rtmps://ingest.test.net:443/app/");
    expect(result?.streamKeyValue).toBe("sk_secret_123");
  });

  it("getStreamConfig giữ nguyên endpoint đã có tiền tố rtmps://", async () => {
    const mockSend = vi.fn().mockImplementation((command) => {
      if (command.constructor.name === "GetChannelCommand") {
        return Promise.resolve({
          channel: {
            arn: "arn:aws:ivs:ap-northeast-1:123:channel/ch-2",
            playbackUrl: "https://playback.test/ch-2.m3u8",
            ingestEndpoint: "rtmps://custom.test.net:443/app/",
          },
        });
      }
      if (command.constructor.name === "ListStreamKeysCommand") {
        return Promise.resolve({ streamKeys: [] });
      }
      return Promise.resolve({});
    });

    const mockClient = { send: mockSend } as any;
    const service = new IvsService({ region: "ap-northeast-1" }, mockClient);

    const result = await service.getStreamConfig("arn:aws:ivs:ap-northeast-1:123:channel/ch-2");
    expect(result?.ingestEndpoint).toBe("rtmps://custom.test.net:443/app/");
  });

  it("getStreamConfig trả về null khi gặp ResourceNotFoundException", async () => {
    const notFound = new Error("Channel not found");
    notFound.name = "ResourceNotFoundException";
    const mockSend = vi.fn().mockRejectedValue(notFound);
    const mockClient = { send: mockSend } as any;
    const service = new IvsService({ region: "ap-northeast-1" }, mockClient);

    const result = await service.getStreamConfig("arn:aws:ivs:channel/not-exist");
    expect(result).toBeNull();
  });

  it("getStreamConfig dùng dữ liệu giả lập dự phòng khi có lỗi ngoài môi trường production", async () => {
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      const mockSend = vi.fn().mockRejectedValue(new Error("AWS network glitch"));
      const mockClient = { send: mockSend } as any;
      const service = new IvsService({ region: "ap-northeast-1" }, mockClient);

      const result = await service.getStreamConfig("arn:aws:ivs:channel/fallback");
      expect(result).toBeNull(); // fallback in-memory empty channel returns null
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  it("deleteChannel trả về false khi vượt quá số lần thử lại tối đa vì kênh đang phát", async () => {
    const liveError = new Error("Unable to perform: ivs:DeleteChannel while resource: arn:test is live");
    const mockSend = vi.fn().mockImplementation((command) => {
      if (command.constructor.name === "DeleteChannelCommand") {
        return Promise.reject(liveError);
      }
      return Promise.resolve({});
    });

    const mockClient = { send: mockSend } as any;
    const service = new IvsService({ region: "ap-northeast-1" }, mockClient);

    const result = await service.deleteChannel("arn:test", 1);
    expect(result).toBe(false);
  });

  it("getOrCreateRecordingConfiguration trả về null nếu chưa đặt s3BucketName", async () => {
    const service = new IvsService({ region: "ap-northeast-1" });
    const result = await service.getOrCreateRecordingConfiguration();
    expect(result).toBeNull();
  });

  it("getOrCreateRecordingConfiguration tạo và trả về ARN khi bucket đã được cấu hình", async () => {
    const mockSend = vi.fn().mockImplementation((command) => {
      if (command.constructor.name === "ListRecordingConfigurationsCommand") {
        return Promise.resolve({ recordingConfigurations: [] });
      }
      if (command.constructor.name === "CreateRecordingConfigurationCommand") {
        return Promise.resolve({
          recordingConfiguration: {
            arn: "arn:aws:ivs:ap-northeast-1:123456789012:recording-configuration/test-arn",
          },
        });
      }
      return Promise.resolve({});
    });

    const mockClient = { send: mockSend } as any;
    const service = new IvsService(
      { region: "ap-northeast-1", s3BucketName: "liveorder-dev-media" },
      mockClient
    );

    const arn = await service.getOrCreateRecordingConfiguration();
    expect(arn).toBe("arn:aws:ivs:ap-northeast-1:123456789012:recording-configuration/test-arn");
    expect(mockSend).toHaveBeenCalledTimes(2);
  });

  it("getReplayUrl trả về URL S3 khi có s3BucketName và URL dự phòng khi không có", () => {
    const serviceWithBucket = new IvsService({
      region: "ap-southeast-1",
      s3BucketName: "liveorder-dev-realtime-media-12345",
    });
    const s3Url = serviceWithBucket.getReplayUrl("session-123");
    expect(s3Url).toBe(
      "https://liveorder-dev-realtime-media-12345.s3.ap-southeast-1.amazonaws.com/recordings/session-123/master.m3u8"
    );

    const serviceWithoutBucket = new IvsService({ region: "ap-northeast-1" });
    const fallbackUrl = serviceWithoutBucket.getReplayUrl("session-123");
    expect(fallbackUrl).toContain(".m3u8");
  });

  it("InMemoryIvsService.getReplayUrl trả về URL phát lại giả lập", () => {
    const mockService = new InMemoryIvsService();
    const replayUrl = mockService.getReplayUrl("session-123");
    expect(replayUrl).toBe("https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8");
  });

  it("deleteChannel xử lý lỗi khi StopStreamCommand thất bại trong vòng thử lại", async () => {
    let deleteCount = 0;
    const mockSend = vi.fn().mockImplementation((command) => {
      if (command.constructor.name === "DeleteChannelCommand") {
        deleteCount++;
        if (deleteCount === 1) {
          return Promise.reject(
            new Error("Unable to perform: ivs:DeleteChannel while resource: arn:aws:ivs:test is live")
          );
        }
        return Promise.resolve({});
      }
      if (command.constructor.name === "StopStreamCommand") {
        return Promise.reject(new Error("Stream already stopped"));
      }
      return Promise.resolve({});
    });

    const mockClient = { send: mockSend } as any;
    const service = new IvsService({ region: "ap-southeast-1" }, mockClient);

    const result = await service.deleteChannel("arn:aws:ivs:test", 1);
    expect(result).toBe(true);
    expect(deleteCount).toBe(2);
  });

  it("createChannel ném lại lỗi trong môi trường production", async () => {
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const mockSend = vi.fn().mockRejectedValue(new Error("AWS Quota Exceeded"));
      const mockClient = { send: mockSend } as any;
      const service = new IvsService({ region: "ap-southeast-1" }, mockClient);

      await expect(service.createChannel("Live Channel")).rejects.toThrow(
        "AWS Quota Exceeded"
      );
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  it("getStreamConfig định dạng ingestEndpoint chưa có rtmps:// và ném lại lỗi trong production", async () => {
    const mockSend = vi.fn().mockImplementation((command) => {
      if (command.constructor.name === "GetChannelCommand") {
        return Promise.resolve({
          channel: {
            arn: "arn:aws:ivs:channel/test-1",
            playbackUrl: "https://playback.test.net/stream.m3u8",
            ingestEndpoint: "ingest.test.net",
          },
        });
      }
      if (command.constructor.name === "ListStreamKeysCommand") {
        return Promise.resolve({ streamKeys: [] });
      }
      return Promise.resolve({});
    });

    const mockClient = { send: mockSend } as any;
    const service = new IvsService({ region: "ap-southeast-1" }, mockClient);

    const config = await service.getStreamConfig("arn:aws:ivs:channel/test-1");
    expect(config?.ingestEndpoint).toBe("rtmps://ingest.test.net:443/app/");

    // Production error branch
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      mockSend.mockRejectedValueOnce(new Error("AWS Outage"));
      await expect(
        service.getStreamConfig("arn:aws:ivs:channel/test-1")
      ).rejects.toThrow("AWS Outage");
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  it("createChannel giữ nguyên ingestEndpoint có rtmps:// và dùng dữ liệu giả lập dự phòng khi lỗi ở môi trường dev", async () => {
    const mockSend = vi.fn().mockResolvedValue({
      channel: {
        arn: "arn:aws:ivs:ap-southeast-1:123:channel/test-ch-rtmps",
        playbackUrl: "https://playback.test.net/stream.m3u8",
        ingestEndpoint: "rtmps://live-ingest.net/app/",
      },
      streamKey: { arn: "arn:sk", value: "sk_val" },
    });
    const service = new IvsService({ region: "ap-southeast-1" }, { send: mockSend } as any);
    const res = await service.createChannel("Live Channel");
    expect(res.ingestEndpoint).toBe("rtmps://live-ingest.net/app/");

    // Dev error fallback
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      mockSend.mockRejectedValueOnce(new Error("Network Glitch"));
      const fallbackRes = await service.createChannel("Fallback Channel");
      expect(fallbackRes.channelArn).toContain("arn:aws:ivs:");
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  it("getStreamConfig giữ nguyên ingestEndpoint đã có rtmps://", async () => {
    const mockSend = vi.fn().mockImplementation((command) => {
      if (command.constructor.name === "GetChannelCommand") {
        return Promise.resolve({
          channel: {
            arn: "arn:aws:ivs:channel/test-2",
            playbackUrl: "https://playback.test.net/stream.m3u8",
            ingestEndpoint: "rtmps://already-rtmps.net/app/",
          },
        });
      }
      return Promise.resolve({ streamKeys: [] });
    });
    const service = new IvsService({ region: "ap-southeast-1" }, { send: mockSend } as any);
    const config = await service.getStreamConfig("arn:aws:ivs:channel/test-2");
    expect(config?.ingestEndpoint).toBe("rtmps://already-rtmps.net/app/");
  });

  it("createChannel báo lỗi nếu thiếu ARN của kênh hoặc URL phát", async () => {
    const mockSend = vi.fn().mockResolvedValue({
      channel: {
        arn: "",
        playbackUrl: "",
      },
    });
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const service = new IvsService({ region: "ap-southeast-1" }, { send: mockSend } as any);
      await expect(service.createChannel("Bad Channel")).rejects.toThrow(
        "AWS IVS failed to return channel ARN or playback URL"
      );
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  it("xử lý ingestEndpoint rỗng trong createChannel và getStreamConfig", async () => {
    const mockSend = vi.fn().mockImplementation((command) => {
      if (command.constructor.name === "CreateChannelCommand") {
        return Promise.resolve({
          channel: {
            arn: "arn:aws:ivs:channel/no-ingest",
            playbackUrl: "https://playback.test.net/stream.m3u8",
          },
        });
      }
      if (command.constructor.name === "GetChannelCommand") {
        return Promise.resolve({
          channel: {
            arn: "arn:aws:ivs:channel/no-ingest",
            playbackUrl: "https://playback.test.net/stream.m3u8",
          },
        });
      }
      return Promise.resolve({ streamKeys: [] });
    });
    const service = new IvsService({ region: "ap-southeast-1" }, { send: mockSend } as any);
    const created = await service.createChannel("No Ingest Live");
    expect(created.ingestEndpoint).toBe("");

    const config = await service.getStreamConfig("arn:aws:ivs:channel/no-ingest");
    expect(config?.ingestEndpoint).toBe("");
  });
});
