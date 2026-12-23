import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  LivestreamService,
  LivestreamNotFoundError,
  UnauthorizedLivestreamAccessError,
  InvalidLivestreamEditStatusError,
  InvalidLivestreamDeleteStatusError,
  LivestreamHasOrdersError,
  LivestreamScheduleConflictError,
  MerchantAlreadyLiveError,
} from "../../../src/modules/livestream/services/livestream.service.js";
import type {
  CreateLivestreamDto,
  ILivestreamRepository,
} from "../../../src/modules/livestream/repositories/livestream.repository.js";
import type { Livestream } from "../../../src/modules/livestream/types/livestream.types.js";

const MERCHANT_ID = "a0000000-0000-0000-0000-000000000001";

describe("Kiểm thử đơn vị LivestreamService", () => {
  let repository: ILivestreamRepository;
  let service: LivestreamService;

  const createdLivestream: Livestream = {
    id: "11111111-1111-4111-8111-111111111111",
    merchantId: MERCHANT_ID,
    title: "Live Sale",
    description: null,
    coverImageKey: null,
    status: "draft",
    channelArn: null,
    playbackUrl: null,
    scheduledAt: null,
    startedAt: null,
    endedAt: null,
    createdAt: "2026-10-04T00:00:00.000Z",
    updatedAt: "2026-10-04T00:00:00.000Z",
  };

  beforeEach(() => {
    repository = {
      create: vi.fn(),
      findById: vi.fn(),
      findConflictingSchedule: vi.fn().mockResolvedValue(null),
      findActiveLiveByMerchantId: vi.fn().mockResolvedValue(null),
      updateIvsChannel: vi.fn(),
      updateIvsChatRoom: vi.fn(),
    } as unknown as ILivestreamRepository;

    service = new LivestreamService(repository);
  });

  it("UT-LS-001 - Tạo livestream thành công", async () => {
    vi.mocked(repository.create).mockResolvedValue(createdLivestream);

    const result = await service.createLivestream({
      merchantId: MERCHANT_ID,
      title: "Live Sale",
    });

    expect(result).toEqual(createdLivestream);
    expect(repository.create).toHaveBeenCalledTimes(1);
  });

  it("UT-LS-002 - Loại bỏ khoảng trắng đầu và cuối tiêu đề", async () => {
    vi.mocked(repository.create).mockImplementation(
      async (dto: CreateLivestreamDto) => ({
        ...createdLivestream,
        title: dto.title,
      }),
    );

    const result = await service.createLivestream({
      merchantId: MERCHANT_ID,
      title: "   Live Sale   ",
    });

    expect(result.title).toBe("Live Sale");

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Live Sale",
      }),
    );
  });

  it("UT-LS-003 - Báo lỗi khi tiêu đề rỗng", async () => {
    await expect(
      service.createLivestream({
        merchantId: MERCHANT_ID,
        title: "",
      }),
    ).rejects.toThrow("title cannot be empty or only whitespace");

    expect(repository.create).not.toHaveBeenCalled();
  });

  it("UT-LS-004 - Báo lỗi khi tiêu đề chỉ chứa khoảng trắng", async () => {
    await expect(
      service.createLivestream({
        merchantId: MERCHANT_ID,
        title: "     ",
      }),
    ).rejects.toThrow("title cannot be empty or only whitespace");

    expect(repository.create).not.toHaveBeenCalled();
  });

  it("UT-LS-005 - Chấp nhận tiêu đề có 255 ký tự", async () => {
    const title = "A".repeat(255);

    vi.mocked(repository.create).mockImplementation(
      async (dto: CreateLivestreamDto) => ({
        ...createdLivestream,
        title: dto.title,
      }),
    );

    const result = await service.createLivestream({
      merchantId: MERCHANT_ID,
      title,
    });

    expect(result.title).toHaveLength(255);
    expect(repository.create).toHaveBeenCalledTimes(1);
  });

  it("UT-LS-006 - Báo lỗi khi tiêu đề dài hơn 255 ký tự", async () => {
    await expect(
      service.createLivestream({
        merchantId: MERCHANT_ID,
        title: "A".repeat(256),
      }),
    ).rejects.toThrow("title cannot exceed 255 characters");

    expect(repository.create).not.toHaveBeenCalled();
  });

  it("UT-LS-007 - Chuyển mô tả bị thiếu thành null", async () => {
    vi.mocked(repository.create).mockResolvedValue(createdLivestream);

    await service.createLivestream({
      merchantId: MERCHANT_ID,
      title: "Live Sale",
    });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        description: null,
      }),
    );
  });

  it("UT-LS-008 - Loại bỏ khoảng trắng thừa trong mô tả", async () => {
    vi.mocked(repository.create).mockImplementation(
      async (dto: CreateLivestreamDto) => ({
        ...createdLivestream,
        description: dto.description,
      }),
    );

    const result = await service.createLivestream({
      merchantId: MERCHANT_ID,
      title: "Live Sale",
      description: "   Sale sản phẩm mới   ",
    });

    expect(result.description).toBe("Sale sản phẩm mới");

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Sale sản phẩm mới",
      }),
    );
  });

  it("UT-LS-009 - Chuyển scheduledAt bị thiếu thành null", async () => {
    vi.mocked(repository.create).mockResolvedValue(createdLivestream);

    await service.createLivestream({
      merchantId: MERCHANT_ID,
      title: "Live Sale",
    });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        scheduledAt: null,
      }),
    );
  });

  it("UT-LS-010 - Truyền scheduledAt đến repository", async () => {
    const scheduledAt = "2026-10-15T19:00:00.000Z";

    vi.mocked(repository.create).mockImplementation(
      async (dto: CreateLivestreamDto) => ({
        ...createdLivestream,
        scheduledAt: dto.scheduledAt,
      }),
    );

    const result = await service.createLivestream({
      merchantId: MERCHANT_ID,
      title: "Scheduled Live",
      scheduledAt,
    });

    expect(result.scheduledAt).toBe(scheduledAt);

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        scheduledAt,
      }),
    );
  });

  it("UT-LS-011 - Livestream mới mặc định có trạng thái draft và các trường phát trực tiếp là null", async () => {
    vi.mocked(repository.create).mockResolvedValue({
      ...createdLivestream,
      status: "draft",
    });

    await service.createLivestream({
      merchantId: MERCHANT_ID,
      title: "Live Sale",
    });

    expect(repository.create).toHaveBeenCalledWith({
      merchantId: MERCHANT_ID,
      title: "Live Sale",
      description: null,
      coverImageKey: null,
      status: "draft",
      channelArn: null,
      playbackUrl: null,
      scheduledAt: null,
      startedAt: null,
      endedAt: null,
    });
  });

  it("UT-LS-018 - Livestream mới dùng trạng thái scheduled nếu được cung cấp", async () => {
    vi.mocked(repository.create).mockResolvedValue({
      ...createdLivestream,
      status: "scheduled",
    });

    await service.createLivestream({
      merchantId: MERCHANT_ID,
      title: "Scheduled Sale",
      status: "scheduled",
    });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "scheduled",
      })
    );
  });

  it("UT-LS-012 - Truyền đúng mã merchant đến repository", async () => {
    vi.mocked(repository.create).mockResolvedValue(createdLivestream);

    await service.createLivestream({
      merchantId: MERCHANT_ID,
      title: "Live Sale",
    });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        merchantId: MERCHANT_ID,
      }),
    );
  });

  it("UT-LS-013 - Loại bỏ khoảng trắng trong khóa ảnh bìa và truyền đúng đến repository", async () => {
    vi.mocked(repository.create).mockResolvedValue({
      ...createdLivestream,
      coverImageKey: "livestreams/covers/test.webp",
    });

    const result = await service.createLivestream({
      merchantId: MERCHANT_ID,
      title: "Live Sale",
      coverImageKey: "   livestreams/covers/test.webp   ",
    });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        coverImageKey: "livestreams/covers/test.webp",
      }),
    );
  });

  it("UT-LS-014 - listLivestreams gọi repository.findMany", async () => {
    const mockListResult = {
      items: [{ ...createdLivestream, productCount: 3 }],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    };
    repository.findMany = vi.fn().mockResolvedValue(mockListResult);

    const query = {
      merchantId: MERCHANT_ID,
      status: "draft" as const,
      search: "sale",
      page: 1,
      limit: 10,
    };

    const result = await service.listLivestreams(query);

    expect(result).toEqual(mockListResult);
    expect(repository.findMany).toHaveBeenCalledWith(query);
  });

  it("UT-LS-015 - getLivestreamById trả về null khi livestream không tồn tại", async () => {
    vi.mocked(repository.findById).mockResolvedValue(null);

    const result = await service.getLivestreamById("non-existent-id");

    expect(result).toBeNull();
    expect(repository.findById).toHaveBeenCalledWith("non-existent-id");
  });

  it("UT-LS-016 - getLivestreamById trả về livestream kèm sản phẩm khi có productRepo", async () => {
    vi.mocked(repository.findById).mockResolvedValue(createdLivestream);

    const mockProductRepo = {
      addProduct: vi.fn(),
      findByLivestreamId: vi.fn().mockResolvedValue([
        {
          id: "p-entry-1",
          livestreamId: createdLivestream.id,
          productId: "prod-1",
          variantId: null,
          displayOrder: 1,
          isFeatured: true,
          createdAt: "2026-10-04T00:00:00.000Z",
        },
      ]),
      findByLivestreamAndProduct: vi.fn(),
      updateProduct: vi.fn(),
      removeProduct: vi.fn(),
      countByLivestreamId: vi.fn(),
      unfeatureAll: vi.fn(),
    };

    const serviceWithProducts = new LivestreamService(repository, mockProductRepo as any);
    const result = await serviceWithProducts.getLivestreamById(createdLivestream.id);

    expect(result).not.toBeNull();
    expect(result?.id).toBe(createdLivestream.id);
    expect(result?.products).toHaveLength(1);
    expect(result?.products[0].productId).toBe("prod-1");
  });

  it("UT-LS-017 - getLivestreamById trả về danh sách sản phẩm rỗng khi không có productRepo", async () => {
    vi.mocked(repository.findById).mockResolvedValue(createdLivestream);

    const result = await service.getLivestreamById(createdLivestream.id);

    expect(result).not.toBeNull();
    expect(result?.products).toEqual([]);
  });

  it("UT-LS-018 - updateLivestreamStatus trả về null khi livestream không tồn tại", async () => {
    vi.mocked(repository.findById).mockResolvedValue(null);

    const result = await service.updateLivestreamStatus("missing-id", "live");

    expect(result).toBeNull();
  });

  it("UT-LS-019 - updateLivestreamStatus báo lỗi khi khởi động lại livestream đã kết thúc", async () => {
    vi.mocked(repository.findById).mockResolvedValue({
      ...createdLivestream,
      status: "ended",
    });

    await expect(
      service.updateLivestreamStatus(createdLivestream.id, "live")
    ).rejects.toThrow("Cannot restart an ended livestream");
  });

  it("UT-LS-020 - updateLivestreamStatus gọi repository khi chuyển trạng thái hợp lệ", async () => {
    vi.mocked(repository.findById).mockResolvedValue(createdLivestream);
    const updatedLivestream = { ...createdLivestream, status: "live" as const };
    (repository as any).updateStatus = vi.fn().mockResolvedValue(updatedLivestream);

    const result = await service.updateLivestreamStatus(createdLivestream.id, "live");

    expect(result).toEqual(updatedLivestream);
    expect((repository as any).updateStatus).toHaveBeenCalledWith(createdLivestream.id, "live");
  });

  it("UT-LS-021 - getOrCreateIvsStreamConfig trả về null khi không tìm thấy livestream", async () => {
    vi.mocked(repository.findById).mockResolvedValue(null);

    const result = await service.getOrCreateIvsStreamConfig("missing-id");

    expect(result).toBeNull();
    expect(repository.findById).toHaveBeenCalledWith("missing-id");
  });

  it("UT-LS-022 - getOrCreateIvsStreamConfig báo lỗi khi chưa cung cấp IVS service", async () => {
    vi.mocked(repository.findById).mockResolvedValue(createdLivestream);
    const serviceNoIvs = new LivestreamService(repository, undefined, undefined);

    await expect(
      serviceNoIvs.getOrCreateIvsStreamConfig(createdLivestream.id)
    ).rejects.toThrow("AWS IVS service is not configured");
  });

  it("UT-LS-023 - getOrCreateIvsStreamConfig trả về cấu hình hiện có nếu kênh đã được tạo", async () => {
    const livestreamWithIvs = {
      ...createdLivestream,
      channelArn: "arn:aws:ivs:ap-northeast-1:123456789012:channel/existing-ch",
      playbackUrl: "https://playback.live-video.net/existing.m3u8",
    };
    vi.mocked(repository.findById).mockResolvedValue(livestreamWithIvs);

    const mockIvs = {
      isConfigured: () => true,
      createChannel: vi.fn(),
      getStreamConfig: vi.fn().mockResolvedValue({
        channelArn: livestreamWithIvs.channelArn,
        playbackUrl: livestreamWithIvs.playbackUrl,
        ingestEndpoint: "rtmps://existing.live-video.net:443/app/",
        streamKeyValue: "mock-stream-key-existing",
      }),
    };

    const serviceWithIvs = new LivestreamService(repository, undefined, mockIvs as any);
    const result = await serviceWithIvs.getOrCreateIvsStreamConfig(livestreamWithIvs.id);

    expect(result).toEqual({
      channelArn: livestreamWithIvs.channelArn,
      playbackUrl: livestreamWithIvs.playbackUrl,
      ingestEndpoint: "rtmps://existing.live-video.net:443/app/",
      streamKey: "mock-stream-key-existing",
    });
    expect(mockIvs.getStreamConfig).toHaveBeenCalledWith(livestreamWithIvs.channelArn);
    expect(mockIvs.createChannel).not.toHaveBeenCalled();
  });

  it("UT-LS-024 - getOrCreateIvsStreamConfig tạo kênh mới và cập nhật repository nếu kênh chưa được tạo", async () => {
    vi.mocked(repository.findById).mockResolvedValue(createdLivestream);
    (repository as any).updateIvsChannel = vi.fn().mockResolvedValue(undefined);

    const mockIvs = {
      isConfigured: () => true,
      createChannel: vi.fn().mockResolvedValue({
        channelArn: "arn:aws:ivs:ap-northeast-1:123456789012:channel/new-ch",
        playbackUrl: "https://playback.live-video.net/new.m3u8",
        ingestEndpoint: "rtmps://new.live-video.net:443/app/",
        streamKeyValue: "mock-stream-key-new",
      }),
      getStreamConfig: vi.fn().mockResolvedValue(null),
    };

    const serviceWithIvs = new LivestreamService(repository, undefined, mockIvs as any);
    const result = await serviceWithIvs.getOrCreateIvsStreamConfig(createdLivestream.id);

    expect(result).toEqual({
      channelArn: "arn:aws:ivs:ap-northeast-1:123456789012:channel/new-ch",
      playbackUrl: "https://playback.live-video.net/new.m3u8",
      ingestEndpoint: "rtmps://new.live-video.net:443/app/",
      streamKey: "mock-stream-key-new",
    });
    expect(mockIvs.createChannel).toHaveBeenCalledWith(createdLivestream.title);
    expect((repository as any).updateIvsChannel).toHaveBeenCalledWith(
      createdLivestream.id,
      "arn:aws:ivs:ap-northeast-1:123456789012:channel/new-ch",
      "https://playback.live-video.net/new.m3u8"
    );
  });

  it("UT-LS-025 - updateLivestreamStatus gọi ivsService.deleteChannel khi chuyển sang ended", async () => {
    const livestreamWithIvs = {
      ...createdLivestream,
      channelArn: "arn:aws:ivs:ap-northeast-1:123456789012:channel/live-to-end",
    };
    vi.mocked(repository.findById).mockResolvedValue(livestreamWithIvs);
    const updatedLivestream = { ...livestreamWithIvs, status: "ended" as const };
    (repository as any).updateStatus = vi.fn().mockResolvedValue(updatedLivestream);

    const mockIvs = {
      isConfigured: () => true,
      createChannel: vi.fn(),
      getStreamConfig: vi.fn(),
      deleteChannel: vi.fn().mockResolvedValue(true),
      getReplayUrl: vi.fn().mockReturnValue(null),
    };

    const serviceWithIvs = new LivestreamService(repository, undefined, mockIvs as any);
    const result = await serviceWithIvs.updateLivestreamStatus(livestreamWithIvs.id, "ended");

    expect(result).toEqual(updatedLivestream);
    expect(mockIvs.deleteChannel).toHaveBeenCalledWith(livestreamWithIvs.channelArn);
  });

  it("UT-LS-026 - updateLivestreamStatus gọi ivsService.deleteChannel khi chuyển sang cancelled", async () => {
    const livestreamWithIvs = {
      ...createdLivestream,
      channelArn: "arn:aws:ivs:ap-northeast-1:123456789012:channel/live-to-cancel",
    };
    vi.mocked(repository.findById).mockResolvedValue(livestreamWithIvs);
    const updatedLivestream = { ...livestreamWithIvs, status: "cancelled" as const };
    (repository as any).updateStatus = vi.fn().mockResolvedValue(updatedLivestream);

    const mockIvs = {
      isConfigured: () => true,
      createChannel: vi.fn(),
      getStreamConfig: vi.fn(),
      deleteChannel: vi.fn().mockResolvedValue(true),
      getReplayUrl: vi.fn().mockReturnValue(null),
    };

    const serviceWithIvs = new LivestreamService(repository, undefined, mockIvs as any);
    const result = await serviceWithIvs.updateLivestreamStatus(livestreamWithIvs.id, "cancelled");

    expect(result).toEqual(updatedLivestream);
    expect(mockIvs.deleteChannel).toHaveBeenCalledWith(livestreamWithIvs.channelArn);
  });

  it("UT-LS-027 - updateLivestreamStatus không gọi deleteChannel khi trạng thái là live", async () => {
    const livestreamWithIvs = {
      ...createdLivestream,
      channelArn: "arn:aws:ivs:ap-northeast-1:123456789012:channel/stay-live",
    };
    vi.mocked(repository.findById).mockResolvedValue(livestreamWithIvs);
    const updatedLivestream = { ...livestreamWithIvs, status: "live" as const };
    (repository as any).updateStatus = vi.fn().mockResolvedValue(updatedLivestream);

    const mockIvs = {
      isConfigured: () => true,
      createChannel: vi.fn(),
      getStreamConfig: vi.fn(),
      deleteChannel: vi.fn().mockResolvedValue(true),
      getReplayUrl: vi.fn().mockReturnValue(null),
    };

    const serviceWithIvs = new LivestreamService(repository, undefined, mockIvs as any);
    const result = await serviceWithIvs.updateLivestreamStatus(livestreamWithIvs.id, "live");

    expect(result).toEqual(updatedLivestream);
    expect(mockIvs.deleteChannel).not.toHaveBeenCalled();
  });

  it("UT-LS-028 - updateLivestreamStatus vẫn thành công nếu ivsService.deleteChannel thất bại", async () => {
    const livestreamWithIvs = {
      ...createdLivestream,
      channelArn: "arn:aws:ivs:ap-northeast-1:123456789012:channel/error-channel",
    };
    vi.mocked(repository.findById).mockResolvedValue(livestreamWithIvs);
    const updatedLivestream = { ...livestreamWithIvs, status: "ended" as const };
    (repository as any).updateStatus = vi.fn().mockResolvedValue(updatedLivestream);

    const mockIvs = {
      isConfigured: () => true,
      createChannel: vi.fn(),
      getStreamConfig: vi.fn(),
      deleteChannel: vi.fn().mockRejectedValue(new Error("IVS AWS API down")),
      getReplayUrl: vi.fn().mockReturnValue(null),
    };

    const serviceWithIvs = new LivestreamService(repository, undefined, mockIvs as any);
    const result = await serviceWithIvs.updateLivestreamStatus(livestreamWithIvs.id, "ended");

    expect(result).toEqual(updatedLivestream);
    expect(mockIvs.deleteChannel).toHaveBeenCalledWith(livestreamWithIvs.channelArn);
  });

  it("UT-LS-029 - updateLivestreamStatus lưu replayUrl khi chuyển sang ended và luồng có video", async () => {
    const livestreamWithIvs = {
      ...createdLivestream,
      channelArn: "arn:aws:ivs:ap-northeast-1:123456789012:channel/replay-channel",
      playbackUrl: "https://playback.live-video.net/api/video/v1/channel.m3u8",
    };
    vi.mocked(repository.findById).mockResolvedValue(livestreamWithIvs);
    const endedLivestream = { ...livestreamWithIvs, status: "ended" as const };
    (repository as any).updateStatus = vi.fn().mockResolvedValue(endedLivestream);
    const withReplayLivestream = {
      ...endedLivestream,
      replayUrl: "https://mybucket.s3.ap-southeast-1.amazonaws.com/recordings/test/master.m3u8",
    };
    (repository as any).updateReplayUrl = vi.fn().mockResolvedValue(withReplayLivestream);

    const mockIvs = {
      isConfigured: () => true,
      createChannel: vi.fn(),
      getStreamConfig: vi.fn(),
      deleteChannel: vi.fn().mockResolvedValue(true),
      getReplayUrl: vi.fn().mockReturnValue("https://mybucket.s3.ap-southeast-1.amazonaws.com/recordings/test/master.m3u8"),
    };

    const serviceWithIvs = new LivestreamService(repository, undefined, mockIvs as any);
    const result = await serviceWithIvs.updateLivestreamStatus(livestreamWithIvs.id, "ended");

    expect(mockIvs.getReplayUrl).toHaveBeenCalledWith(livestreamWithIvs.id, livestreamWithIvs.channelArn);
    expect((repository as any).updateReplayUrl).toHaveBeenCalledWith(
      livestreamWithIvs.id,
      "https://mybucket.s3.ap-southeast-1.amazonaws.com/recordings/test/master.m3u8"
    );
    expect(result?.replayUrl).toBe("https://mybucket.s3.ap-southeast-1.amazonaws.com/recordings/test/master.m3u8");
  });

  describe("Cập nhật livestream", () => {
    it("UT-LS-030 - Cập nhật livestream draft thành công với một phần trường dữ liệu", async () => {
      const existing = { ...createdLivestream, status: "draft" as const };
      const updated = { ...existing, title: "Updated Title", description: "Updated Desc" };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      (repository as any).update = vi.fn().mockResolvedValue(updated);

      const res = await service.updateLivestream({
        id: existing.id,
        merchantId: MERCHANT_ID,
        title: "  Updated Title  ",
        description: "Updated Desc",
      });

      expect(res).toEqual(updated);
      expect((repository as any).update).toHaveBeenCalledWith(existing.id, {
        title: "Updated Title",
        description: "Updated Desc",
        scheduledAt: undefined,
        coverImageKey: undefined,
      });
    });

    it("UT-LS-031 - Cập nhật livestream scheduled thành công với đầy đủ trường dữ liệu", async () => {
      const futureDate = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
      const existing = { ...createdLivestream, status: "scheduled" as const };
      const updated = {
        ...existing,
        title: "New Schedule Title",
        description: null,
        coverImageKey: "covers/new.jpg",
        scheduledAt: futureDate,
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      (repository as any).update = vi.fn().mockResolvedValue(updated);

      const res = await service.updateLivestream({
        id: existing.id,
        merchantId: MERCHANT_ID,
        title: "New Schedule Title",
        description: null,
        coverImageKey: "covers/new.jpg",
        scheduledAt: futureDate,
      });

      expect(res).toEqual(updated);
      expect((repository as any).update).toHaveBeenCalledWith(existing.id, {
        title: "New Schedule Title",
        description: null,
        coverImageKey: "covers/new.jpg",
        scheduledAt: futureDate,
      });
    });

    it("UT-LS-032 - Ném LivestreamNotFoundError khi phiên không tồn tại", async () => {
      vi.mocked(repository.findById).mockResolvedValue(null);

      await expect(
        service.updateLivestream({
          id: "missing-id",
          merchantId: MERCHANT_ID,
          title: "Valid Title",
        })
      ).rejects.toThrow(LivestreamNotFoundError);
    });

    it("UT-LS-033 - Ném UnauthorizedLivestreamAccessError khi merchantId không khớp", async () => {
      const existing = { ...createdLivestream, merchantId: "other-merchant" };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      await expect(
        service.updateLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
          title: "Valid Title",
        })
      ).rejects.toThrow(UnauthorizedLivestreamAccessError);
    });

    it("UT-LS-034 - Ném InvalidLivestreamEditStatusError khi livestream đang live, ended hoặc cancelled", async () => {
      const statuses = ["live", "ended", "cancelled"] as const;
      for (const st of statuses) {
        const existing = { ...createdLivestream, status: st };
        vi.mocked(repository.findById).mockResolvedValue(existing);

        await expect(
          service.updateLivestream({
            id: existing.id,
            merchantId: MERCHANT_ID,
            title: "New Title",
          })
        ).rejects.toThrow(InvalidLivestreamEditStatusError);
      }
    });

    it("UT-LS-035 - Báo lỗi khi tiêu đề rỗng hoặc chỉ có khoảng trắng", async () => {
      const existing = { ...createdLivestream, status: "draft" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      await expect(
        service.updateLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
          title: "   ",
        })
      ).rejects.toThrow("title cannot be empty or only whitespace");
    });

    it("UT-LS-036 - Báo lỗi khi tiêu đề vượt quá 255 ký tự", async () => {
      const existing = { ...createdLivestream, status: "draft" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      await expect(
        service.updateLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
          title: "a".repeat(256),
        })
      ).rejects.toThrow("title cannot exceed 255 characters");
    });

    it("UT-LS-037 - Ném LivestreamNotFoundError nếu repository.update trả về null", async () => {
      const existing = { ...createdLivestream, status: "draft" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      (repository as any).update = vi.fn().mockResolvedValue(null);

      await expect(
        service.updateLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
          title: "Valid Title",
        })
      ).rejects.toThrow(LivestreamNotFoundError);
    });

    it("UT-LS-038 - Báo lỗi khi scheduledAt nằm trong quá khứ", async () => {
      const existing = { ...createdLivestream, status: "scheduled" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      await expect(
        service.updateLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
          scheduledAt: "2020-01-01T00:00:00.000Z",
        })
      ).rejects.toThrow("scheduledAt cannot be in the past");
    });

    it("UT-LS-038b - Báo lỗi khi scheduledAt không phải dấu thời gian hợp lệ", async () => {
      const existing = { ...createdLivestream, status: "scheduled" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      await expect(
        service.updateLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
          scheduledAt: "invalid-timestamp",
        })
      ).rejects.toThrow("scheduledAt must be a valid ISO-8601 timestamp");
    });
  });

  describe("Xóa livestream", () => {
    it("UT-LS-039 - Xóa livestream draft thành công", async () => {
      const existing = { ...createdLivestream, status: "draft" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      (repository as any).delete = vi.fn().mockResolvedValue(true);

      await expect(
        service.deleteLivestream({ id: existing.id, merchantId: MERCHANT_ID })
      ).resolves.toBeUndefined();

      expect((repository as any).delete).toHaveBeenCalledWith(existing.id);
    });

    it("UT-LS-040 - Xóa livestream scheduled và dọn dẹp kênh IVS cùng phòng chat", async () => {
      const existing = {
        ...createdLivestream,
        status: "scheduled" as const,
        channelArn: "arn:aws:ivs:ap-northeast-1:123456789012:channel/test-ch",
        chatRoomArn: "arn:aws:ivschat:ap-northeast-1:123456789012:room/test-rm",
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      (repository as any).delete = vi.fn().mockResolvedValue(true);

      const mockIvs = {
        isConfigured: () => true,
        deleteChannel: vi.fn().mockResolvedValue(true),
      };
      const mockChat = {
        deleteRoom: vi.fn().mockResolvedValue(true),
      };

      const svc = new LivestreamService(repository, undefined, mockIvs as any, mockChat as any);
      await svc.deleteLivestream({ id: existing.id, merchantId: MERCHANT_ID });

      expect(mockIvs.deleteChannel).toHaveBeenCalledWith(existing.channelArn);
      expect(mockChat.deleteRoom).toHaveBeenCalledWith(existing.chatRoomArn);
      expect((repository as any).delete).toHaveBeenCalledWith(existing.id);
    });

    it("UT-LS-041 - Ném LivestreamNotFoundError khi livestream không tồn tại", async () => {
      vi.mocked(repository.findById).mockResolvedValue(null);

      await expect(
        service.deleteLivestream({ id: "non-existent-id", merchantId: MERCHANT_ID })
      ).rejects.toThrow(LivestreamNotFoundError);
    });

    it("UT-LS-042 - Ném UnauthorizedLivestreamAccessError khi merchant không sở hữu livestream", async () => {
      const existing = { ...createdLivestream, merchantId: "other-merchant-uuid" };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      await expect(
        service.deleteLivestream({ id: existing.id, merchantId: MERCHANT_ID })
      ).rejects.toThrow(UnauthorizedLivestreamAccessError);
    });

    it("UT-LS-043 - Ném InvalidLivestreamDeleteStatusError khi livestream đang phát", async () => {
      const existing = { ...createdLivestream, status: "live" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      await expect(
        service.deleteLivestream({ id: existing.id, merchantId: MERCHANT_ID })
      ).rejects.toThrow(InvalidLivestreamDeleteStatusError);
    });

    it("UT-LS-044 - Ném LivestreamHasOrdersError khi repository báo vi phạm khóa ngoại lúc xóa", async () => {
      const existing = { ...createdLivestream, status: "ended" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      const fkError = new Error("update or delete on table violates foreign key constraint");
      (fkError as any).code = "23503";
      (repository as any).delete = vi.fn().mockRejectedValue(fkError);

      await expect(
        service.deleteLivestream({ id: existing.id, merchantId: MERCHANT_ID })
      ).rejects.toThrow(LivestreamHasOrdersError);
    });

    it("UT-LS-044b - Ghi cảnh báo khi IVS deleteChannel hoặc deleteRoom bị từ chối", async () => {
      const mockIvs = { deleteChannel: vi.fn().mockRejectedValue(new Error("AWS IVS error")) };
      const mockChat = { deleteRoom: vi.fn().mockRejectedValue(new Error("AWS Chat error")) };
      const svc = new LivestreamService(repository, undefined, mockIvs as any, mockChat as any);

      const existing = {
        ...createdLivestream,
        status: "ended" as const,
        channelArn: "arn:aws:ivs:channel-test",
        chatRoomArn: "arn:aws:ivschat:room-test",
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      (repository as any).delete = vi.fn().mockResolvedValue(true);

      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      await svc.deleteLivestream({ id: existing.id, merchantId: MERCHANT_ID });

      // Chờ microtasks để unhandled catch callback chạy
      await new Promise((r) => setTimeout(r, 10));

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("Error deleting IVS channel"),
        expect.any(Error)
      );
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("Error deleting IVS chat room"),
        expect.any(Error)
      );
      warnSpy.mockRestore();
    });
  });

  describe("Quản lý luồng IVS và phòng chat", () => {
    const mockIvs = {
      createChannel: vi.fn(),
      getStreamConfig: vi.fn(),
      deleteChannel: vi.fn(),
    };
    const mockChat = {
      createRoom: vi.fn(),
      getRoom: vi.fn(),
      deleteRoom: vi.fn(),
      createChatToken: vi.fn(),
    };

    it("UT-LS-058 - getOrCreateIvsStreamConfig trả về null nếu không tìm thấy livestream", async () => {
      vi.mocked(repository.findById).mockResolvedValue(null);
      const svc = new LivestreamService(repository, undefined, mockIvs as any, mockChat as any);
      const res = await svc.getOrCreateIvsStreamConfig("not-found");
      expect(res).toBeNull();
    });

    it("UT-LS-059 - getOrCreateIvsStreamConfig báo lỗi khi ivsService chưa được cấu hình", async () => {
      const svcWithoutIvs = new LivestreamService(repository);
      vi.mocked(repository.findById).mockResolvedValue(createdLivestream);

      await expect(
        svcWithoutIvs.getOrCreateIvsStreamConfig(createdLivestream.id)
      ).rejects.toThrow("AWS IVS service is not configured");
    });

    it("UT-LS-060 - getOrCreateIvsStreamConfig trả về cấu hình hiện có nếu đã có channelArn", async () => {
      const existing = {
        ...createdLivestream,
        channelArn: "arn:aws:ivs:channel-1",
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      mockIvs.getStreamConfig.mockResolvedValueOnce({
        channelArn: "arn:aws:ivs:channel-1",
        playbackUrl: "https://playback.m3u8",
        ingestEndpoint: "rtmps://live.net",
        streamKeyValue: "sk_val_1",
      });

      const svc = new LivestreamService(repository, undefined, mockIvs as any, mockChat as any);
      const config = await svc.getOrCreateIvsStreamConfig(existing.id);
      expect(config?.channelArn).toBe("arn:aws:ivs:channel-1");
      expect(config?.streamKey).toBe("sk_val_1");
    });

    it("UT-LS-061 - getOrCreateIvsStreamConfig tạo kênh và cập nhật repository khi thiếu channelArn hoặc kênh không có trên IVS", async () => {
      const existing = {
        ...createdLivestream,
        channelArn: null,
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      mockIvs.createChannel.mockResolvedValueOnce({
        channelArn: "arn:aws:ivs:channel-new",
        playbackUrl: "https://playback-new.m3u8",
        ingestEndpoint: "rtmps://live-new.net",
        streamKeyValue: "sk_new",
      });

      const svc = new LivestreamService(repository, undefined, mockIvs as any, mockChat as any);
      const config = await svc.getOrCreateIvsStreamConfig(existing.id);
      expect(config?.channelArn).toBe("arn:aws:ivs:channel-new");
      expect((repository as any).updateIvsChannel).toHaveBeenCalledWith(
        existing.id,
        "arn:aws:ivs:channel-new",
        "https://playback-new.m3u8"
      );
    });

    it("UT-LS-062 - getOrCreateIvsChatRoom trả về null nếu không tìm thấy livestream", async () => {
      vi.mocked(repository.findById).mockResolvedValue(null);
      const svc = new LivestreamService(repository, undefined, mockIvs as any, mockChat as any);
      const res = await svc.getOrCreateIvsChatRoom("not-found");
      expect(res).toBeNull();
    });

    it("UT-LS-063 - getOrCreateIvsChatRoom báo lỗi khi ivsChatService chưa được cấu hình", async () => {
      const svcWithoutChat = new LivestreamService(repository);
      vi.mocked(repository.findById).mockResolvedValue(createdLivestream);

      await expect(
        svcWithoutChat.getOrCreateIvsChatRoom(createdLivestream.id)
      ).rejects.toThrow("AWS IVS Chat service is not configured");
    });

    it("UT-LS-064 - getOrCreateIvsChatRoom trả về phòng hiện có nếu phòng đã tồn tại", async () => {
      const existing = {
        ...createdLivestream,
        chatRoomArn: "arn:aws:ivschat:room-1",
        chatRoomId: "room-1",
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      mockChat.getRoom.mockResolvedValueOnce({
        roomArn: "arn:aws:ivschat:room-1",
        roomId: "room-1",
      });

      const svc = new LivestreamService(repository, undefined, mockIvs as any, mockChat as any);
      const room = await svc.getOrCreateIvsChatRoom(existing.id);
      expect(room?.roomArn).toBe("arn:aws:ivschat:room-1");
    });

    it("UT-LS-065 - getOrCreateIvsChatRoom tạo phòng khi thiếu chatRoomArn hoặc phòng không có trên IVS", async () => {
      const existing = {
        ...createdLivestream,
        chatRoomArn: null,
        chatRoomId: null,
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      mockChat.createRoom.mockResolvedValueOnce({
        roomArn: "arn:aws:ivschat:room-new",
        roomId: "room-new",
      });

      const svc = new LivestreamService(repository, undefined, mockIvs as any, mockChat as any);
      const room = await svc.getOrCreateIvsChatRoom(existing.id);
      expect(room?.roomArn).toBe("arn:aws:ivschat:room-new");
      expect((repository as any).updateIvsChatRoom).toHaveBeenCalledWith(
        existing.id,
        "arn:aws:ivschat:room-new",
        "room-new"
      );
    });

    it("UT-LS-066 - createIvsChatToken trả về null nếu không tìm thấy phòng", async () => {
      vi.mocked(repository.findById).mockResolvedValue(null);
      const svc = new LivestreamService(repository, undefined, mockIvs as any, mockChat as any);
      const res = await svc.createIvsChatToken("not-found", {
        userId: "u-1",
        role: "VIEWER",
      });
      expect(res).toBeNull();
    });

    it("UT-LS-067 - createIvsChatToken báo lỗi khi ivsChatService chưa được cấu hình", async () => {
      const existing = {
        ...createdLivestream,
        chatRoomArn: "arn:aws:ivschat:room-1",
        chatRoomId: "room-1",
      };
      const svc = new LivestreamService(repository, undefined, mockIvs as any);
      vi.mocked(repository.findById).mockResolvedValue(existing);
      vi.spyOn(svc, "getOrCreateIvsChatRoom").mockResolvedValueOnce({
        roomArn: "arn:aws:ivschat:room-1",
        roomId: "room-1",
      });

      await expect(
        svc.createIvsChatToken(existing.id, { userId: "u-1", role: "VIEWER" })
      ).rejects.toThrow("AWS IVS Chat service is not configured");
    });

    it("UT-LS-068 - createIvsChatToken tạo mã thành công và gắn roomArn", async () => {
      const existing = {
        ...createdLivestream,
        chatRoomArn: "arn:aws:ivschat:room-1",
        chatRoomId: "room-1",
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      mockChat.getRoom.mockResolvedValueOnce({
        roomArn: "arn:aws:ivschat:room-1",
        roomId: "room-1",
      });
      mockChat.createChatToken.mockResolvedValueOnce({
        token: "jwt_token_123",
        sessionExpirationTime: "2026-10-21T00:00:00.000Z",
        tokenExpirationTime: "2026-10-20T12:00:00.000Z",
      });

      const svc = new LivestreamService(repository, undefined, mockIvs as any, mockChat as any);
      const tokenRes = await svc.createIvsChatToken(existing.id, {
        userId: "u-1",
        role: "VIEWER",
      });

      expect(tokenRes?.token).toBe("jwt_token_123");
      expect(tokenRes?.roomArn).toBe("arn:aws:ivschat:room-1");
      expect(tokenRes?.roomId).toBe("room-1");
    });
  });

  describe("Kiểm soát xung đột lịch và phiên phát đồng thời", () => {
    it("UT-LS-045 - Ném LivestreamScheduleConflictError khi createLivestream có lịch trùng trong vòng 30 phút", async () => {
      const scheduledAt = "2026-10-25T19:30:00.000Z";
      const conflictingLivestream = {
        ...createdLivestream,
        id: "22222222-2222-4222-8222-222222222222",
        title: "Phiên live xả kho cũ",
        scheduledAt: "2026-10-25T19:40:00.000Z",
        status: "scheduled" as const,
      };

      vi.mocked(repository.findConflictingSchedule).mockResolvedValue(conflictingLivestream);

      await expect(
        service.createLivestream({
          merchantId: MERCHANT_ID,
          title: "Phiên live mới",
          scheduledAt,
        })
      ).rejects.toThrow(LivestreamScheduleConflictError);

      expect(repository.findConflictingSchedule).toHaveBeenCalledWith(
        MERCHANT_ID,
        scheduledAt,
        30
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it("UT-LS-046 - createLivestream thành công khi scheduledAt không bị trùng lịch", async () => {
      const scheduledAt = "2026-10-25T19:30:00.000Z";
      vi.mocked(repository.findConflictingSchedule).mockResolvedValue(null);
      vi.mocked(repository.create).mockResolvedValue({
        ...createdLivestream,
        scheduledAt,
      });

      const result = await service.createLivestream({
        merchantId: MERCHANT_ID,
        title: "Phiên live mới",
        scheduledAt,
      });

      expect(result.scheduledAt).toBe(scheduledAt);
      expect(repository.create).toHaveBeenCalled();
    });

    it("UT-LS-047 - Ném LivestreamScheduleConflictError khi updateLivestream có lịch trùng trong vòng 30 phút", async () => {
      const existing = { ...createdLivestream, status: "scheduled" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      const futureConflict = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
      const futureTarget = new Date(Date.now() + 7 * 24 * 3600 * 1000 - 10 * 60 * 1000).toISOString();

      const conflictingLivestream = {
        ...createdLivestream,
        id: "33333333-3333-4333-8333-333333333333",
        title: "Phiên live thời trang",
        scheduledAt: futureConflict,
        status: "scheduled" as const,
      };

      vi.mocked(repository.findConflictingSchedule).mockResolvedValue(conflictingLivestream);

      await expect(
        service.updateLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
          scheduledAt: futureTarget,
        })
      ).rejects.toThrow(LivestreamScheduleConflictError);
    });

    it("UT-LS-048 - updateLivestream không xung đột với chính phiên đó khi giữ nguyên lịch", async () => {
      const futureDate = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
      const existing = {
        ...createdLivestream,
        status: "scheduled" as const,
        scheduledAt: futureDate,
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      vi.mocked(repository.findConflictingSchedule).mockResolvedValue(null);
      (repository as any).update = vi.fn().mockResolvedValue({
        ...existing,
        title: "Tiêu đề mới",
      });

      const updated = await service.updateLivestream({
        id: existing.id,
        merchantId: MERCHANT_ID,
        title: "Tiêu đề mới",
        scheduledAt: futureDate,
      });

      expect(updated.title).toBe("Tiêu đề mới");
      expect(repository.findConflictingSchedule).toHaveBeenCalledWith(
        MERCHANT_ID,
        futureDate,
        30,
        existing.id
      );
    });

    it("UT-LS-049 - Ném MerchantAlreadyLiveError khi merchant đã có phiên phát và updateLivestreamStatus chuyển sang 'live'", async () => {
      const existing = { ...createdLivestream, status: "scheduled" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      const activeLiveSession = {
        ...createdLivestream,
        id: "44444444-4444-4444-8444-444444444444",
        title: "Phiên live đang diễn ra",
        status: "live" as const,
      };

      vi.mocked(repository.findActiveLiveByMerchantId).mockResolvedValue(activeLiveSession);

      await expect(
        service.updateLivestreamStatus(existing.id, "live")
      ).rejects.toThrow(MerchantAlreadyLiveError);
    });

    it("UT-LS-050 - updateLivestreamStatus chuyển sang 'live' thành công khi merchant không có phiên phát nào khác", async () => {
      const existing = { ...createdLivestream, status: "scheduled" as const };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      vi.mocked(repository.findActiveLiveByMerchantId).mockResolvedValue(null);
      (repository as any).updateStatus = vi.fn().mockResolvedValue({
        ...existing,
        status: "live",
      });

      const updated = await service.updateLivestreamStatus(existing.id, "live");
      expect(updated?.status).toBe("live");
      expect((repository as any).updateStatus).toHaveBeenCalledWith(existing.id, "live");
    });
  });

  describe("Xóa livestream", () => {
    it("UT-LS-051 - deleteLivestream dọn dẹp kênh IVS, phòng chat và xóa bản ghi thành công", async () => {
      const mockIvsService = {
        deleteChannel: vi.fn().mockResolvedValue(undefined),
      } as any;
      const mockIvsChatService = {
        deleteRoom: vi.fn().mockResolvedValue(undefined),
      } as any;

      const svc = new LivestreamService(
        repository,
        undefined,
        mockIvsService,
        mockIvsChatService
      );

      const existing = {
        ...createdLivestream,
        status: "scheduled" as const,
        channelArn: "arn:aws:ivs:channel/test-1",
        chatRoomArn: "arn:aws:ivschat:room/test-1",
      };

      vi.mocked(repository.findById).mockResolvedValue(existing);
      (repository as any).delete = vi.fn().mockResolvedValue(true);

      await svc.deleteLivestream({
        id: existing.id,
        merchantId: MERCHANT_ID,
      });

      expect(repository.findById).toHaveBeenCalledWith(existing.id);
      expect(mockIvsService.deleteChannel).toHaveBeenCalledWith(existing.channelArn);
      expect(mockIvsChatService.deleteRoom).toHaveBeenCalledWith(existing.chatRoomArn);
      expect((repository as any).delete).toHaveBeenCalledWith(existing.id);
    });

    it("UT-LS-052 - deleteLivestream ném LivestreamNotFoundError khi phiên không tồn tại", async () => {
      vi.mocked(repository.findById).mockResolvedValue(null);

      await expect(
        service.deleteLivestream({
          id: "missing-id",
          merchantId: MERCHANT_ID,
        })
      ).rejects.toThrow(LivestreamNotFoundError);
    });

    it("UT-LS-053 - deleteLivestream ném UnauthorizedLivestreamAccessError khi merchantId không khớp", async () => {
      const existing = {
        ...createdLivestream,
        merchantId: "other-merchant",
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      await expect(
        service.deleteLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
        })
      ).rejects.toThrow(UnauthorizedLivestreamAccessError);
    });

    it("UT-LS-054 - deleteLivestream ném InvalidLivestreamDeleteStatusError khi phiên đang phát", async () => {
      const existing = {
        ...createdLivestream,
        status: "live" as const,
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);

      await expect(
        service.deleteLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
        })
      ).rejects.toThrow(InvalidLivestreamDeleteStatusError);
    });

    it("UT-LS-055 - deleteLivestream ném LivestreamNotFoundError khi repository.delete trả về false", async () => {
      const existing = {
        ...createdLivestream,
        status: "draft" as const,
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      (repository as any).delete = vi.fn().mockResolvedValue(false);

      await expect(
        service.deleteLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
        })
      ).rejects.toThrow(LivestreamNotFoundError);
    });

    it("UT-LS-056 - deleteLivestream ném LivestreamHasOrdersError khi gặp lỗi khóa ngoại (23503)", async () => {
      const existing = {
        ...createdLivestream,
        status: "draft" as const,
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      (repository as any).delete = vi.fn().mockRejectedValue({ code: "23503" });

      await expect(
        service.deleteLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
        })
      ).rejects.toThrow(LivestreamHasOrdersError);

      // Cũng xử lý khi error message có chứa 'foreign key'
      (repository as any).delete = vi.fn().mockRejectedValue({ message: "violates foreign key constraint" });
      await expect(
        service.deleteLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
        })
      ).rejects.toThrow(LivestreamHasOrdersError);
    });

    it("UT-LS-057 - deleteLivestream ném lại lỗi cơ sở dữ liệu không mong đợi", async () => {
      const existing = {
        ...createdLivestream,
        status: "draft" as const,
      };
      vi.mocked(repository.findById).mockResolvedValue(existing);
      (repository as any).delete = vi.fn().mockRejectedValue(new Error("Connection reset by peer"));

      await expect(
        service.deleteLivestream({
          id: existing.id,
          merchantId: MERCHANT_ID,
        })
      ).rejects.toThrow("Connection reset by peer");
    });
  });
});
