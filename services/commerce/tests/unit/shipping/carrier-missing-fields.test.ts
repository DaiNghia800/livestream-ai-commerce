/**
 * AhaMove, GHTK, Viettel Post, GHN, Goship, hãng giả: gói tin THIẾU
 * TRƯỜNG hoặc mang mã lạ.
 *
 * Bổ sung cho carrier-fallbacks.test.ts (mới phủ GHN và Goship ở phần
 * tạo đơn). Hai điều cần giữ:
 *
 *   - Mã trạng thái lạ phải ra `mappedStatus: null`, không được đoán.
 *     Đoán nhầm thành DELIVERED là đơn tự đóng khi hàng còn trên đường.
 *   - Thiếu trường thì trả null hoặc "0", không được ra "undefined"
 *     hay "NaN" — các chuỗi đó lọt xuống cột numeric là hỏng giao dịch.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { AhamoveCarrier } from "../../../src/modules/shipping/carriers/ahamove.carrier.js";
import { GhnCarrier } from "../../../src/modules/shipping/carriers/ghn.carrier.js";
import { GhtkCarrier } from "../../../src/modules/shipping/carriers/ghtk.carrier.js";
import { GoshipCarrier } from "../../../src/modules/shipping/carriers/goship.carrier.js";
import { MockCarrier } from "../../../src/modules/shipping/carriers/mock.carrier.js";
import { VtpCarrier } from "../../../src/modules/shipping/carriers/vtp.carrier.js";

const SECRET = "bi-mat-gia";
const SIGNED = { "x-webhook-secret": SECRET };

const ahamove = () =>
  new AhamoveCarrier({
    apiKey: "key-gia", mobile: "0900000000", baseUrl: "https://partner-apistg.ahamove.com",
    webhookSecret: SECRET, fromAddress: "1 Nguyễn Văn Linh", fromName: "Kho", fromPhone: "0900000000",
  });
const ghtk = () =>
  new GhtkCarrier({
    token: "token-gia", partnerCode: "S1", baseUrl: "https://services-staging.ghtklab.com",
    webhookSecret: SECRET, fromName: "Kho", fromPhone: "0900000000", fromAddress: "1 Nguyễn Văn Linh",
    fromProvince: "Hồ Chí Minh", fromDistrict: "Quận 1", fromWard: "Phường Bến Thành",
  });
const vtp = () =>
  new VtpCarrier({
    username: "u", password: "p", baseUrl: "https://partnerdev.viettelpost.vn",
    webhookSecret: SECRET, senderWarehouseId: "1", fromName: "Kho", fromPhone: "0900000000",
    fromAddress: "1 Nguyễn Văn Linh",
  });
const ghn = (overrides: Record<string, unknown> = {}) =>
  new GhnCarrier({
    token: "token-gia", shopId: "123456", baseUrl: "https://dev-online-gateway.ghn.vn",
    webhookSecret: SECRET, fromWardName: "Phường Bến Thành", fromDistrictName: "Quận 1",
    fromProvinceName: "TP. Hồ Chí Minh", ...overrides,
  });
const goship = (overrides: Record<string, unknown> = {}) =>
  new GoshipCarrier({
    username: "u", password: "p", clientId: "c", clientSecret: "s",
    baseUrl: "https://sandbox.goship.io/api/v2", webhookSecret: SECRET, fromName: "Kho",
    fromPhone: "0900000000", fromStreet: "1 Nguyễn Văn Linh", fromProvince: "Hồ Chí Minh",
    fromDistrict: "Quận 1", fromWard: "Phường Bến Thành", ...overrides,
  });

function shipmentRequest(overrides: Record<string, unknown> = {}) {
  return {
    to: {
      recipientName: "Nguyễn Thuỳ Trang", recipientPhone: "0984122899",
      provinceName: "TP. Hồ Chí Minh", districtName: "Quận 1" as string | null,
      wardName: "Phường Bến Thành", streetLine: "128/4 Nguyễn Thị Minh Khai", isNewFormat: false,
    },
    weightGram: 600, lengthCm: null, widthCm: null, heightCm: null,
    codAmount: "0", insuranceValue: "0", clientOrderCode: "LIVE-TEST-0001",
    orderCode: "LIVE-20261019-abc",
    items: [{ name: "Áo sơ mi", quantity: 2 }],
    ...overrides,
  };
}

type Route = [part: string, json: unknown, status?: number];

/** fetch giả: trả JSON của đường dẫn đầu tiên khớp. */
function stubFetch(routes: Route[]) {
  const fetchMock = vi.fn(async (url: string, _init?: { body?: string }) => {
    const [, json, status = 200] = routes.find(([part]) => url.includes(part)) ?? ["", {}, 200];
    return { ok: status < 400, status, json: async () => json };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function sentBody(fetchMock: ReturnType<typeof stubFetch>, part: string) {
  const call = fetchMock.mock.calls.find(([url]) => url.includes(part));
  if (!call?.[1]?.body) throw new Error(`Chưa gọi tới ${part}`);
  return JSON.parse(call[1].body) as Record<string, any>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("webhook rỗng hoặc mang mã lạ", () => {
  it.each([
    ["ahamove", ahamove, { status: "TELEPORTED" }, "TELEPORTED"],
    ["ghtk", ghtk, { status_id: 999 }, "999"],
    ["vtp", vtp, { ORDER_STATUS: 999 }, "999"],
    ["ghn", ghn, { Type: "switch_status", Status: "teleported" }, "teleported"],
  ])("%s: mã lạ được giữ nguyên nhưng KHÔNG ánh xạ bừa", (_name, build, body, code) => {
    const event = build().parseWebhook(body, SIGNED);
    expect(event.eventCode).toBe(code);
    expect(event.mappedStatus).toBeNull();
  });

  it.each([
    ["ahamove", ahamove],
    ["ghtk", ghtk],
    ["vtp", vtp],
    ["ghn", ghn],
  ])("%s: thân rỗng vẫn đọc được, mọi mã đều null", (_name, build) => {
    const event = build().parseWebhook(undefined, SIGNED);
    expect(event).toMatchObject({
      eventCode: "unknown", mappedStatus: null, clientOrderCode: null, trackingCode: null,
      codTransferred: null, weightGram: null, feeActual: null,
    });
    expect(event.occurredAt).toBeInstanceOf(Date);
  });

  it("goship và hãng giả: thân rỗng ký đúng thì vẫn đọc được", () => {
    const real = goship();
    expect(
      real.parseWebhook(undefined, { "x-goship-hmac-sha256": real.signWebhook(undefined) })
    ).toMatchObject({ eventCode: "unknown", mappedStatus: null, trackingCode: null });

    const mock = new MockCarrier({ baseUrl: "http://localhost:8000", secret: SECRET } as never);
    expect(
      mock.parseWebhook(undefined, { "x-mock-signature": mock.signWebhook(undefined) })
    ).toMatchObject({ eventCode: "unknown", mappedStatus: null, trackingCode: null });
  });
});

describe("webhook đầy đủ trường", () => {
  it("ahamove đọc mã của shop, cước và thời điểm", () => {
    expect(
      ahamove().parseWebhook(
        { status: "completed", order_reference: "LIVE-1", order_id: "AHA1", total_price: 25000, time: 1_760_000_000 },
        SIGNED
      )
    ).toMatchObject({
      mappedStatus: "DELIVERED", clientOrderCode: "LIVE-1", trackingCode: "AHA1", feeActual: "25000",
      occurredAt: new Date(1_760_000_000_000),
    });
  });

  it("ghtk đổi kg sang gram, đọc mã của shop và cước", () => {
    expect(
      ghtk().parseWebhook(
        { status_id: 5, partner_id: "LIVE-1", label_id: "S1.A", weight: 0.6, fee: 30000, action_time: "2026-10-19T08:00:00Z" },
        SIGNED
      )
    ).toMatchObject({
      mappedStatus: "DELIVERED", clientOrderCode: "LIVE-1", weightGram: 600, feeActual: "30000",
      occurredAt: new Date("2026-10-19T08:00:00Z"),
    });
  });

  it("vtp đọc cân nặng, cước và ngày trạng thái", () => {
    expect(
      vtp().parseWebhook(
        { ORDER_STATUS: 500, ORDER_REFERENCE: "LIVE-1", ORDER_NUMBER: "VTP1", PRODUCT_WEIGHT: 700, MONEY_TOTAL: 31000, ORDER_STATUSDATE: "2026-10-19T08:00:00Z" },
        SIGNED
      )
    ).toMatchObject({
      mappedStatus: "DELIVERED", clientOrderCode: "LIVE-1", trackingCode: "VTP1", weightGram: 700,
      feeActual: "31000", occurredAt: new Date("2026-10-19T08:00:00Z"),
    });
  });
});

describe("mã đối soát COD phải ổn định giữa các lần hãng gửi lại", () => {
  it("ghn thiếu cả mã vận đơn lẫn ngày chuyển thì lùi về mã của shop", () => {
    const body = { Type: "cod", CODAmount: 598000, ClientOrderCode: "LIVE-1" };
    const first = ghn().parseWebhook(body, SIGNED).codTransferred;
    expect(first).toEqual({ amount: "598000", reference: "LIVE-1" });
    expect(ghn().parseWebhook(body, SIGNED).codTransferred).toEqual(first);
    expect(ghn().parseWebhook({ Type: "cod", CODAmount: 1 }, SIGNED).codTransferred?.reference).toBe("cod");
  });

  it("goship không có mã nào thì dùng mã sự kiện, không dùng đồng hồ", () => {
    const carrier = goship();
    const body = { status: "911", cod: 598000 };
    const event = carrier.parseWebhook(body, { "x-goship-hmac-sha256": carrier.signWebhook(body) });
    expect(event.codTransferred).toEqual({ amount: "598000", reference: "cod-911" });
  });

  it.each([
    [{ status: "DELIVERED", codAmount: 1000, codReference: "R1", trackingCode: "M1" }, "R1"],
    [{ status: "DELIVERED", codAmount: 1000, trackingCode: "M1", clientOrderCode: "L1" }, "M1"],
    [{ status: "DELIVERED", codAmount: 1000, clientOrderCode: "L1" }, "L1"],
    [{ status: "DELIVERED", codAmount: 1000 }, "cod"],
  ])("hãng giả lùi dần qua các mã ổn định: %j → %s", (body, reference) => {
    const mock = new MockCarrier({ baseUrl: "http://localhost:8000", secret: SECRET } as never);
    const event = mock.parseWebhook(body, { "x-mock-signature": mock.signWebhook(body) });
    expect(event.codTransferred?.reference).toBe(reference);
  });
});

describe("AhaMove gọi API", () => {
  const token: Route = ["/v3/accounts/token", { token: "t" }];

  it("lấy token hỏng mà hãng không nói lý do thì báo mã HTTP", async () => {
    stubFetch([["/v3/accounts/token", {}, 500]]);
    await expect(ahamove().quoteFee(shipmentRequest())).rejects.toMatchObject({
      reason: expect.stringContaining("HTTP 500"),
    });
  });

  it("báo giá thiếu cước là 0; tạo đơn thiếu cước là null", async () => {
    stubFetch([token, ["/v3/orders/estimate", {}], ["/v3/orders", { order_id: "AHA1" }]]);
    expect((await ahamove().quoteFee(shipmentRequest())).fee).toBe("0");
    expect(await ahamove().createShipment(shipmentRequest())).toMatchObject({ trackingCode: "AHA1", fee: null });
  });

  it("tra cứu gặp mã lạ và không có tên trạng thái thì hiện chính mã đó", async () => {
    stubFetch([token, ["/v3/orders/AHA1", { status: "TELEPORTED" }]]);
    expect((await ahamove().getTracking("AHA1"))[0]).toMatchObject({
      mappedStatus: null, description: "TELEPORTED",
    });
  });
});

describe("GHTK gọi API", () => {
  it("địa chỉ hai cấp: phường được gửi vào chỗ quận/huyện", async () => {
    const fetchMock = stubFetch([["/shipment/fee", { fee: { fee: 22000 } }], ["/shipment/order", { order: { label: "S1.A" } }]]);
    const base = shipmentRequest();
    const request = shipmentRequest({
      to: { ...base.to, districtName: null, isNewFormat: true },
      codAmount: "598000",
      items: [{ name: "Áo", quantity: 1, weightGram: 500, price: "299000" }],
    });
    await ghtk().quoteFee(request);
    expect(decodeURIComponent(String(fetchMock.mock.calls[0][0]).replace(/\+/g, " "))).toContain("district=Phường Bến Thành");

    expect((await ghtk().createShipment(request)).fee).toBeNull();
    const body = sentBody(fetchMock, "/shipment/order");
    expect(body.order.district).toBe("Phường Bến Thành");
    // Có thu hộ thì không phải đơn miễn cước cho người nhận.
    expect(body.order.is_freeship).toBe(0);
    expect(body.products[0]).toMatchObject({ weight: 0.5, price: 299000 });
  });

  it("địa chỉ ba cấp thiếu quận gửi chuỗi rỗng, món thiếu cân nặng gửi 0", async () => {
    const fetchMock = stubFetch([["/shipment/fee", {}], ["/shipment/order", { order: { label: "S1.A" } }]]);
    const base = shipmentRequest();
    const request = shipmentRequest({ to: { ...base.to, districtName: null } });
    expect((await ghtk().quoteFee(request)).fee).toBe("0");
    await ghtk().createShipment(request);
    const body = sentBody(fetchMock, "/shipment/order");
    expect(body.order.district).toBe("");
    expect(body.products[0].weight).toBe(0);
    expect(body.products[0]).not.toHaveProperty("price");
  });

  it("tra cứu: mã lạ không ánh xạ, thời điểm lấy theo hãng khi có", async () => {
    stubFetch([["/shipment/v2/", { order: { status: 999, modified: "2026-10-19T08:00:00Z" } }]]);
    expect((await ghtk().getTracking("S1.A"))[0]).toMatchObject({
      mappedStatus: null, occurredAt: new Date("2026-10-19T08:00:00Z"), description: "999",
    });
    stubFetch([["/shipment/v2/", { order: { status: 5 } }]]);
    expect((await ghtk().getTracking("S1.A"))[0].mappedStatus).toBe("DELIVERED");
    stubFetch([["/shipment/v2/", {}]]);
    expect(await ghtk().getTracking("S1.A")).toEqual([]);
  });
});

describe("Viettel Post gọi API", () => {
  const login: Route = ["/v2/user/Login", { data: { token: "t" } }];

  it("đăng nhập hỏng không kèm lý do thì báo mã HTTP", async () => {
    stubFetch([["/v2/user/Login", {}, 401]]);
    await expect(vtp().quoteFee(shipmentRequest())).rejects.toMatchObject({
      reason: expect.stringContaining("HTTP 401"),
    });
  });

  it("nghiệp vụ hỏng không kèm lý do thì báo mã HTTP", async () => {
    stubFetch([login, ["/v2/order/getPriceAllNlp", {}, 500]]);
    await expect(vtp().quoteFee(shipmentRequest())).rejects.toMatchObject({ reason: "HTTP 500" });
  });

  it("báo giá không phải mảng thì cước là 0", async () => {
    stubFetch([login, ["/v2/order/getPriceAllNlp", { data: {} }]]);
    expect((await vtp().quoteFee(shipmentRequest())).fee).toBe("0");
  });

  it("tạo đơn: thiếu mã vận đơn là lỗi, thiếu cước thì null", async () => {
    stubFetch([login, ["/v2/order/createOrderNlp", { data: {} }]]);
    await expect(vtp().createShipment(shipmentRequest())).rejects.toMatchObject({
      reason: "Hãng không trả về mã vận đơn",
    });
    stubFetch([login, ["/v2/order/createOrderNlp", { data: { ORDER_NUMBER: "VTP1" } }]]);
    expect((await vtp().createShipment(shipmentRequest())).fee).toBeNull();
  });

  it("tra cứu: chưa có trạng thái thì rỗng, mã lạ thì không ánh xạ", async () => {
    stubFetch([login, ["/v2/order/getOrderDetail", { data: {} }]]);
    expect(await vtp().getTracking("VTP1")).toEqual([]);
    stubFetch([login, ["/v2/order/getOrderDetail", { data: { ORDER_STATUS: 999 } }]]);
    expect((await vtp().getTracking("VTP1"))[0]).toMatchObject({ mappedStatus: null, description: "999" });
  });
});

describe("GHN — danh mục cho màn chọn địa chỉ", () => {
  const provinces: Route = ["master-data/province", {
    code: 200,
    data: [
      { ProvinceID: 202, ProvinceName: "Hồ Chí Minh" },
      { ProvinceID: 205, ProvinceName: "Bình Dương" },
      { ProvinceID: 201, ProvinceName: "Hà Nội" },
    ],
  }];

  /** Quận trả theo tỉnh, vì TP. Hồ Chí Minh mới gồm cả Bình Dương cũ. */
  function stubCatalog() {
    const fetchMock = vi.fn(async (url: string, init?: { body?: string }) => {
      let data: unknown = provinces[1] && (provinces[1] as { data: unknown }).data;
      if (url.includes("master-data/district")) {
        const { province_id } = JSON.parse(init!.body!) as { province_id: number };
        data = province_id === 202
          ? [{ DistrictID: 1, DistrictName: "Quận 1" }]
          : [{ DistrictID: 2, DistrictName: "Thành phố Thủ Dầu Một" }];
      } else if (url.includes("master-data/ward")) {
        data = [{ WardCode: "b", WardName: "Phường Phú Lợi" }, { WardCode: "a", WardName: "Phường Chánh Nghĩa" }];
      }
      return { ok: true, status: 200, json: async () => ({ code: 200, data }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("quận của tỉnh mới gộp từ mọi tỉnh cũ, không lẫn tỉnh khác", async () => {
    stubCatalog();
    expect(await ghn().listDistricts("TP. Hồ Chí Minh")).toEqual(["Quận 1", "Thành phố Thủ Dầu Một"]);
  });

  it("phường tìm được cả khi quận nằm ở tỉnh cũ, sắp theo tiếng Việt", async () => {
    stubCatalog();
    expect(await ghn().listWards("TP. Hồ Chí Minh", "Thủ Dầu Một")).toEqual([
      "Phường Chánh Nghĩa", "Phường Phú Lợi",
    ]);
  });

  it("quận không tồn tại thì trả rỗng, không ném lỗi", async () => {
    stubCatalog();
    expect(await ghn().listWards("TP. Hồ Chí Minh", "Quận 99")).toEqual([]);
  });

  it("danh mục quận trống không làm hỏng màn chọn", async () => {
    stubFetch([provinces, ["master-data/district", { code: 200 }]]);
    expect(await ghn().listDistricts("TP. Hồ Chí Minh")).toEqual([]);
    expect(await ghn().listWards("TP. Hồ Chí Minh", "Quận 1")).toEqual([]);
  });

  it("hãng lỗi không kèm lý do thì báo mã HTTP", async () => {
    stubFetch([["master-data/province", {}, 503]]);
    await expect(ghn().listDistricts("TP. Hồ Chí Minh")).rejects.toMatchObject({ reason: "HTTP 503" });
  });

  it("tra cứu gặp trạng thái lạ không kèm nhật ký thì không ánh xạ", async () => {
    stubFetch([["shipping-order/detail", { code: 200, data: { status: "teleported" } }]]);
    expect((await ghn().getTracking("GHN1"))[0]).toMatchObject({ eventCode: "teleported", mappedStatus: null });
  });
});

describe("Goship — lỗi và địa danh mơ hồ", () => {
  const login: Route = ["/login", { access_token: "t" }];
  const wards: Route = ["/wards", { code: 200, data: [{ id: 1, name: "Phường Bến Thành" }] }];

  it("lỗi theo từng trường được ghép thành câu đọc được", async () => {
    stubFetch([["/login", { data: { errors: { username: ["sai", "trống"], password: "ngắn" } } }, 422]]);
    await expect(goship().quoteFee(shipmentRequest())).rejects.toMatchObject({
      reason: "username: sai, trống; password: ngắn",
    });
  });

  it("tên tỉnh khớp nhiều mục thì dừng và nêu các ứng viên", async () => {
    stubFetch([login, ["/cities", { code: 200, data: [
      { id: 1, name: "Tỉnh Hồ Chí Minh" }, { id: 2, name: "Thành phố Hồ Chí Minh" },
    ] }]]);
    const base = shipmentRequest();
    await expect(
      goship().quoteFee(shipmentRequest({ to: { ...base.to, provinceName: "Hồ Chí Minh" } }))
    ).rejects.toMatchObject({ reason: expect.stringContaining("khớp nhiều mục") });
  });

  it("phường hai cấp không có trong danh mục thì gợi ý ghi kiểu cũ", async () => {
    stubFetch([login, wards, ["/districts", { code: 200, data: [{ id: 10, name: "Quận 1" }] }],
      ["/cities", { code: 200, data: [{ id: 1, name: "Hồ Chí Minh" }] }]]);
    const base = shipmentRequest();
    await expect(
      goship({ fromDistrict: "" }).quoteFee(
        shipmentRequest({ to: { ...base.to, districtName: null, wardName: "Phường Không Có" } })
      )
    ).rejects.toMatchObject({ reason: expect.stringContaining("kiểu cũ có quận/huyện") });
  });

  it("danh mục trả về không phải mảng được coi là rỗng", async () => {
    stubFetch([login, ["/cities", { code: 200, data: { note: "bảo trì" } }]]);
    await expect(goship().quoteFee(shipmentRequest())).rejects.toMatchObject({
      reason: expect.stringContaining("Không tìm thấy tỉnh/thành"),
    });
  });

  it("nhật ký: bỏ mốc hỏng, giữ mốc lạ mà không ánh xạ", async () => {
    // Bản này trả kết quả lồng thêm một tầng `data`.
    stubFetch([login, ["/shipments/search", { code: 200, data: { data: [{ id: "GS1", history: [
      { status: "999", updated_time: 1_760_000_000 },
      { status: null, updated_time: 1_760_000_000 },
      { status: "900", updated_time: "hỏng" },
      { status: "900", updated_time: 0 },
    ] }] } }]]);
    const events = await goship().getTracking("GS1");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ eventCode: "999", mappedStatus: null, description: "999" });
  });
});
