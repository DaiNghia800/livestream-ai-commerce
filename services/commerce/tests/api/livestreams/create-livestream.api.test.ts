import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../../src/app.js";
import {
    InMemoryLivestreamRepository,
} from "../../../src/modules/livestream/repositories/livestream.repository.js";

const VALID_MERCHANT_ID =
    "a0000000-0000-0000-0000-000000000001";

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * API / Component Tests
 *
 * Dùng Express + Supertest + InMemoryLivestreamRepository.
 * Không sử dụng PostgreSQL thật trong nhóm này.
 *
 * Mỗi test được đặt tên theo TC ID trong tài liệu Test Case.
 */
describe("Kiểm thử API/Component POST /api/livestreams", () => {
    let mockRepo: InMemoryLivestreamRepository;
    let app: ReturnType<typeof createApp>;

    beforeEach(() => {
        // Tạo repository mới cho mỗi test để tránh dữ liệu test trước
        // ảnh hưởng đến test sau.
        mockRepo = new InMemoryLivestreamRepository();
        app = createApp(mockRepo);
    });

    // =========================================================
    // AC01 - title là bắt buộc
    // =========================================================

    it("TC-CL-001 - Tạo livestream với tiêu đề hợp lệ -> HTTP 201", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Live Sale",
            });

        expect(res.status).toBe(201);
        expect(res.body.title).toBe("Live Sale");
    });

    it("TC-CL-002 - Thiếu tiêu đề -> HTTP 400", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                description: "Không có title",
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("ValidationError");
    });

    // =========================================================
    // AC02 - title sau trim không được rỗng
    // =========================================================

    it('TC-CL-003 - Tiêu đề rỗng "" -> HTTP 400', async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "",
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("ValidationError");
    });

    it("TC-CL-004 - Tiêu đề chỉ chứa khoảng trắng -> HTTP 400", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "     ",
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("ValidationError");
    });

    it("TC-CL-005 - Loại bỏ khoảng trắng đầu và cuối tiêu đề", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "   Live Sale   ",
            });

        expect(res.status).toBe(201);
        expect(res.body.title).toBe("Live Sale");
    });

    // =========================================================
    // AC03 - title tối đa 255 ký tự
    // Boundary Value Analysis: 254 / 255 / 256
    // =========================================================

    it("TC-CL-006 - Tiêu đề có 254 ký tự -> HTTP 201", async () => {
        const title = "A".repeat(254);

        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title,
            });

        expect(res.status).toBe(201);
        expect(res.body.title).toBe(title);
        expect(res.body.title.length).toBe(254);
    });

    it("TC-CL-007 - Tiêu đề có 255 ký tự -> HTTP 201", async () => {
        const title = "A".repeat(255);

        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title,
            });

        expect(res.status).toBe(201);
        expect(res.body.title).toBe(title);
        expect(res.body.title.length).toBe(255);
    });

    it("TC-CL-008 - Tiêu đề có 256 ký tự -> HTTP 400", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "A".repeat(256),
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("ValidationError");
    });

    // =========================================================
    // AC04 - description là optional
    // =========================================================

    it("TC-CL-009 - Không gửi description -> HTTP 201 và description là null", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Live without description",
            });

        expect(res.status).toBe(201);
        expect(res.body.description).toBeNull();
    });

    it("TC-CL-010 - Giữ nguyên description hợp lệ", async () => {
        const description = "Sale các sản phẩm mới";

        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Live Sale",
                description,
            });

        expect(res.status).toBe(201);
        expect(res.body.description).toBe(description);
    });

    // =========================================================
    // AC05 - scheduledAt optional, nếu có phải ISO-8601 hợp lệ
    // =========================================================

    it("TC-CL-011 - Không gửi scheduledAt -> HTTP 201 và scheduledAt là null", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Live without schedule",
            });

        expect(res.status).toBe(201);
        expect(res.body.scheduledAt).toBeNull();
    });

    it("TC-CL-012 - Giữ nguyên scheduledAt hợp lệ", async () => {
        const scheduledAt = "2026-10-15T19:00:00.000Z";

        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Scheduled Live",
                scheduledAt,
            });

        expect(res.status).toBe(201);
        expect(res.body.scheduledAt).toBe(scheduledAt);
    });

    it("TC-CL-013 - scheduledAt không hợp lệ -> HTTP 400", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Scheduled Live",
                scheduledAt: "abc",
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("ValidationError");
    });

    // =========================================================
    // AC06 - status mặc định = draft
    // =========================================================

    it('TC-CL-014 - Livestream mới có trạng thái mặc định là "draft"', async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Draft Livestream",
            });

        expect(res.status).toBe(201);
        expect(res.body.status).toBe("draft");
    });

    it('TC-CL-014B - Trạng thái "scheduled" được chỉ định sẽ tạo livestream đã lên lịch', async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Scheduled Livestream",
                status: "scheduled",
            });

        expect(res.status).toBe(201);
        expect(res.body.status).toBe("scheduled");
    });

    // =========================================================
    // AC07 - Livestream thuộc Merchant thực hiện request
    // =========================================================

    it("TC-CL-015 - UUID Merchant hợp lệ -> livestream thuộc về merchant đó", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Merchant Live",
            });

        expect(res.status).toBe(201);
        expect(res.body.merchantId).toBe(VALID_MERCHANT_ID);
    });

    it("TC-CL-016 - UUID Merchant không hợp lệ -> HTTP 400", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", "abc")
            .send({
                title: "Invalid Merchant",
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("BadRequest");
        expect(res.body.message).toContain("Must be a valid UUID");
    });

    it("TC-CL-017 - Thiếu X-Merchant-Id -> HTTP 400", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .send({
                title: "Missing Merchant",
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("BadRequest");
        expect(res.body.message).toContain(
            "X-Merchant-Id header is required",
        );
    });

    // =========================================================
    // AC08 - Client không được tự thiết lập field hệ thống
    // =========================================================

    it("TC-CL-018 - Client gửi status -> HTTP 400", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Hack Status",
                status: "live",
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("ValidationError");
    });

    it("TC-CL-019 - Client gửi id -> HTTP 400", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                id: "550e8400-e29b-41d4-a716-446655440000",
                title: "Custom ID",
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("ValidationError");
    });

    it("TC-CL-020 - Client gửi merchantId trong body -> HTTP 400", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Merchant ID Injection",
                merchantId: "550e8400-e29b-41d4-a716-446655440000",
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("ValidationError");
    });

    // =========================================================
    // AC09 - Response khi tạo thành công
    // =========================================================

    it("TC-CL-021 - Tạo thành công trả về HTTP 201 và đầy đủ dữ liệu livestream", async () => {
        const scheduledAt = "2026-10-15T19:00:00.000Z";

        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Full Livestream Response",
                description: "Test response",
                scheduledAt,
            });

        expect(res.status).toBe(201);

        expect(UUID_REGEX.test(res.body.id)).toBe(true);

        expect(res.body.merchantId).toBe(VALID_MERCHANT_ID);
        expect(res.body.title).toBe("Full Livestream Response");
        expect(res.body.description).toBe("Test response");
        expect(res.body.status).toBe("draft");

        expect(res.body.scheduledAt).toBe(scheduledAt);

        expect(res.body.playbackUrl).toBeNull();
        expect(res.body.startedAt).toBeNull();
        expect(res.body.endedAt).toBeNull();

        expect(res.body.createdAt).toBeDefined();
        expect(res.body.updatedAt).toBeDefined();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // =========================================================
    // AC11 - Invalid input không được lưu
    // =========================================================

    it("TC-CL-023 - Không lưu dữ liệu bị từ chối khi yêu cầu không hợp lệ", async () => {
        const rejectedId =
            "11111111-1111-4111-8111-111111111111";

        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                id: rejectedId,
                title: "",
            });

        expect(res.status).toBe(400);

        const stored = await mockRepo.findById(rejectedId);

        expect(stored).toBeNull();
    });

    // =========================================================
    // AC12 - Internal server error handling
    // =========================================================

    it("TC-CL-024 - Lỗi ngoài dự kiến khi tạo livestream -> HTTP 500", async () => {
        vi.spyOn(mockRepo, "create").mockRejectedValueOnce(
            new Error("Unexpected repository failure")
        );
        vi.spyOn(console, "error").mockImplementation(() => {});

        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Internal Error Live",
            });

        expect(res.status).toBe(500);
        expect(res.body.error).toBe("InternalServerError");
        expect(res.body.message).toBe("Failed to create livestream session");
    });

    // =========================================================
    // AC13 - Cover Image Key (S3 Object Key) handling
    // =========================================================

    it("TC-CL-025 - Tạo livestream với coverImageKey hợp lệ -> HTTP 201 kèm coverImageKey", async () => {
        const coverKey = "livestreams/covers/a1b2c3d4-e5f6-47a8-b9c0-123456789abc.webp";
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Live With Cover Key",
                coverImageKey: coverKey,
            });

        expect(res.status).toBe(201);
        expect(res.body.coverImageKey).toBe(coverKey);

        const stored = await mockRepo.findById(res.body.id);
        expect(stored?.coverImageKey).toBe(coverKey);
    });

    it("TC-CL-026 - Tạo livestream với coverImageKey là null -> HTTP 201 kèm coverImageKey null", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Live Without Cover Null",
                coverImageKey: null,
            });

        expect(res.status).toBe(201);
        expect(res.body.coverImageKey).toBeNull();
    });

    it("TC-CL-027 - Tạo livestream không gửi coverImageKey -> HTTP 201 kèm coverImageKey null", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Live Without Cover Omitted",
            });

        expect(res.status).toBe(201);
        expect(res.body.coverImageKey).toBeNull();
    });

    it("TC-CL-028 - Từ chối coverImageKey dài hơn 1024 ký tự -> HTTP 400", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .send({
                title: "Live With Huge Key",
                coverImageKey: "a".repeat(1025),
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("ValidationError");
        expect(res.body.message).toContain("coverImageKey cannot exceed 1024 characters");
    });

    it("TC-CL-029 - Từ chối body JSON sai định dạng -> HTTP 400 BadRequest", async () => {
        const res = await request(app)
            .post("/api/livestreams")
            .set("X-Merchant-Id", VALID_MERCHANT_ID)
            .set("Content-Type", "application/json")
            .send('{"title": "Unclosed JSON');

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("BadRequest");
        expect(res.body.message).toBe("Malformed JSON payload in request body");
    });

    // =========================================================
    // Healthcheck endpoint
    // =========================================================

    it("TC-HC-001 - GET /health -> HTTP 200 với trạng thái ok", async () => {
        const res = await request(app).get("/health");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            status: "ok",
            service: "Commerce Service",
        });
    });
});
