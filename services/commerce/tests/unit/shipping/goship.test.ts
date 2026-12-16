/**
 * Goship — nhà tổng hợp.
 *
 * Để riêng file vì luồng của họ dài hơn hẳn các hãng khác: đăng nhập
 * → tra danh mục ba cấp → hỏi giá (trả về NHIỀU hãng) → chọn một
 * dòng cước → mới tạo đơn.
 *
 * Hai thứ đáng test nhất, và cả hai đều là quyết định nghiệp vụ chứ
 * không phải kỹ thuật:
 *
 *   - Không nêu hãng thì chọn rẻ nhất; nêu rồi thì đi đúng hãng đó,
 *     kể cả khi đắt hơn. Đổi ngầm sang hãng khác là giao sai cam kết
 *     shop đã hứa với khách.
 *   - Mốc "Goship đã chuyển tiền COD" tách hẳn khỏi mốc "đã giao".
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CarrierNotConfiguredError,
  GoshipCarrier,
  WebhookAuthError,
} from "../../../src/modules/shipping/carriers/index.js";

const GOSHIP = {
  username: "user@shop.vn",
  password: "pass-gia",
  clientId: "client-gia",
  clientSecret: "secret-gia",
  baseUrl: "https://sandbox.goship.io/api/v2",
  webhookSecret: "bi-mat-gia",
  fromName: "Kho test",
  fromPhone: "0900000000",
  fromStreet: "1 Nguyễn Văn Linh",
  fromProvince: "Hồ Chí Minh",
  fromDistrict: "Quận 1",
  fromWard: "Phường Bến Thành",
};

const RECIPIENT_TWO_LEVEL = {
  recipientName: "Nguyễn Thuỳ Trang",
  recipientPhone: "0984122899",
  provinceName: "Hồ Chí Minh",
  districtName: null as string | null,
  wardName: "Phường Bến Thành",
  streetLine: "1 Lê Duẩn",
  isNewFormat: true,
};

const RECIPIENT_THREE_LEVEL = {
  ...RECIPIENT_TWO_LEVEL,
  districtName: "Quận 1",
  isNewFormat: false,
};

function quoteRequest(to = RECIPIENT_THREE_LEVEL, overrides: Record<string, unknown> = {}) {
  return {
    to,
    weightGram: 600,
    lengthCm: 20,
    widthCm: 15,
    heightCm: 10,
    codAmount: "0",
    insuranceValue: "0",
    clientOrderCode: "LIVE-TEST-0001",
    orderCode: "LIVE-20261018-abc",
    items: [{ name: "Áo", quantity: 1 }],
    ...overrides,
  };
}

const DEFAULT_RATES = [
  {
    id: "rate-ghtk",
    carrier_short_name: "ghtk",
    carrier_name: "Giao Hàng Tiết Kiệm",
    total_fee: 24500,
    expected: "2 ngày",
  },
  {
    id: "rate-ghn",
    carrier_short_name: "ghn",
    carrier_name: "Giao Hàng Nhanh",
    total_fee: 20900,
    expected: "1 ngày",
  },
];

/**
 * Giả lập Goship: trả lời theo ĐƯỜNG DẪN, không theo thứ tự gọi.
 *
 * Một lần hỏi giá là bốn năm lời gọi (đăng nhập, cities, districts,
 * wards, rates). Giả lập theo thứ tự thì đổi một bước nhỏ là test
 * vỡ, mà thứ tự tra danh mục không phải hành vi đáng bảo vệ.
 */
function fakeGoship(rates: unknown[] = DEFAULT_RATES) {
  const fetchMock = vi.fn(async (url: string) => {
    const respond = (data: unknown) => ({
      ok: true,
      status: 200,
      json: async () => ({ code: 200, data }),
    });

    if (url.endsWith("/login")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ access_token: "tok", expires_in: 86400 }),
      };
    }
    if (url.endsWith("/cities")) {
      return respond([
        { id: 1, name: "Hồ Chí Minh" },
        { id: 2, name: "Hà Nội" },
      ]);
    }
    if (url.includes("/districts") && !url.includes("/wards")) {
      return respond([
        { id: 10, name: "Quận 1" },
        { id: 11, name: "Thành Phố Thủ Đức" },
      ]);
    }
    if (url.includes("/wards")) {
      const id = Number(url.match(/districts\/(\d+)\/wards/)?.[1]);
      // "Phường 1" có ở MỌI quận — dùng để thử nhánh trùng tên.
      const common = [{ id: id * 100 + 1, name: "Phường 1" }];
      if (id === 10) {
        return respond([...common, { id: 1001, name: "Phường Bến Thành" }]);
      }
      return respond([...common, { id: 1101, name: "Phường Tăng Nhơn Phú A" }]);
    }
    if (url.endsWith("/rates")) {
      return respond(rates);
    }
    return respond({ code: "GS123ABC", fee: 20900, expected: "1 ngày" });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** Thân của lời gọi tới một endpoint cụ thể. */
function bodySentTo(fetchMock: ReturnType<typeof vi.fn>, suffix: string) {
  const call = fetchMock.mock.calls.find((c) => String(c[0]).endsWith(suffix));
  if (!call) throw new Error(`Chưa gọi tới ${suffix}`);
  return JSON.parse((call[1] as { body: string }).body) as {
    shipment: Record<string, Record<string, unknown>>;
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Goship — cấu hình", () => {
  it("thiếu khoá thì nêu đích danh biến môi trường", () => {
    try {
      new GoshipCarrier({ ...GOSHIP, clientId: "", clientSecret: "" });
      expect.unreachable("phải ném lỗi");
    } catch (err) {
      expect(err).toBeInstanceOf(CarrierNotConfiguredError);
      expect((err as CarrierNotConfiguredError).missing).toEqual([
        "GOSHIP_CLIENT_ID",
        "GOSHIP_CLIENT_SECRET",
      ]);
    }
  });

  it("KHÔNG đòi khoá webhook riêng — Goship ký bằng Client Secret", () => {
    // Cổng quản trị của họ chỉ có Event và Endpoint, không có ô khoá.
    // Bắt khai thêm một biến không tồn tại là đẩy người dùng vào chỗ
    // tự bịa ra giá trị, rồi mọi gói tin bị từ chối 401.
    expect(
      () => new GoshipCarrier({ ...GOSHIP, webhookSecret: "" }),
    ).not.toThrow();
  });

  it("chặn endpoint production", () => {
    expect(
      () =>
        new GoshipCarrier({
          ...GOSHIP,
          baseUrl: "https://api.goship.io/api/v2",
        }),
    ).toThrow(/không nằm trong danh sách/);
  });
});

describe("Goship — chọn hãng trong bảng giá", () => {
  it("không nêu hãng thì lấy RẺ NHẤT", async () => {
    fakeGoship();
    const result = await new GoshipCarrier(GOSHIP).quoteFee(quoteRequest());
    expect(result.serviceCode).toBe("ghn");
    expect(result.fee).toBe("20900");
    expect(result.etaText).toBe("1 ngày");
  });

  it("nêu hãng thì đi đúng hãng đó, kể cả khi đắt hơn", async () => {
    fakeGoship();
    const result = await new GoshipCarrier(GOSHIP).quoteFee(
      quoteRequest(RECIPIENT_THREE_LEVEL, { serviceCode: "ghtk" }),
    );
    expect(result.serviceCode).toBe("ghtk");
    expect(result.fee).toBe("24500");
  });

  it("hãng được chọn không nhận tuyến thì BÁO, không lặng lẽ đổi", async () => {
    fakeGoship();
    // Đổi ngầm sang hãng khác là giao sai cam kết shop đã hứa với
    // khách, và shop không có cách nào biết.
    await expect(
      new GoshipCarrier(GOSHIP).quoteFee(
        quoteRequest(RECIPIENT_THREE_LEVEL, { serviceCode: "vtp" }),
      ),
    ).rejects.toThrow(/không nhận tuyến này/);
  });

  it("không hãng nào nhận tuyến thì nói rõ", async () => {
    fakeGoship([]);
    await expect(
      new GoshipCarrier(GOSHIP).quoteFee(quoteRequest()),
    ).rejects.toThrow(/Không hãng nào nhận tuyến này/);
  });

  it("bày được CẢ BẢNG GIÁ để shop so sánh", async () => {
    fakeGoship();
    const list = await new GoshipCarrier(GOSHIP).quoteAll(quoteRequest());
    expect(list.map((r) => r.serviceCode)).toEqual(["ghtk", "ghn"]);
    expect(list.map((r) => r.fee)).toEqual(["24500", "20900"]);
  });
});

describe("Goship — tra mã địa danh", () => {
  it("địa chỉ 2 cấp: quét ngược từ phường để tìm quận", async () => {
    const fetchMock = fakeGoship();
    await new GoshipCarrier(GOSHIP).quoteFee(quoteRequest(RECIPIENT_TWO_LEVEL));

    const body = bodySentTo(fetchMock, "/rates");
    expect(body.shipment.address_to.district).toBe(10);
    expect(body.shipment.address_to.ward).toBe(1001);
  });

  it("phường trùng tên ở nhiều quận thì dừng lại", async () => {
    fakeGoship();
    await expect(
      new GoshipCarrier(GOSHIP).quoteFee(
        quoteRequest({ ...RECIPIENT_TWO_LEVEL, wardName: "Phường 1" }),
      ),
    ).rejects.toThrow(/có ở nhiều quận\/huyện/);
  });

  it("tỉnh không có trong danh mục thì báo rõ", async () => {
    fakeGoship();
    await expect(
      new GoshipCarrier(GOSHIP).quoteFee(
        quoteRequest({ ...RECIPIENT_THREE_LEVEL, provinceName: "Tỉnh Bịa Đặt" }),
      ),
    ).rejects.toThrow(/Không tìm thấy tỉnh\/thành/);
  });

  it("nhớ lại danh mục, không tra lại từ đầu", async () => {
    const fetchMock = fakeGoship();
    const g = new GoshipCarrier(GOSHIP);
    await g.quoteFee(quoteRequest());
    const afterFirst = fetchMock.mock.calls.length;
    await g.quoteFee(quoteRequest());
    // Lần hai chỉ còn đúng một lời gọi hỏi giá
    expect(fetchMock.mock.calls.length - afterFirst).toBe(1);
  });
});

describe("Goship — tạo vận đơn", () => {
  it("gửi kèm mã bảng giá đã chọn và mã đơn của ta", async () => {
    const fetchMock = fakeGoship();
    const result = await new GoshipCarrier(GOSHIP).createShipment(quoteRequest());
    expect(result.trackingCode).toBe("GS123ABC");

    const body = bodySentTo(fetchMock, "/shipments");
    // Thiếu `rate` là Goship từ chối: họ bắt hỏi giá trước khi tạo
    expect(body.shipment.rate).toBe("rate-ghn");
    // Mã của ta đi theo đơn để khớp webhook đến sớm
    expect(body.shipment.parcel.metadata).toBe("LIVE-TEST-0001");
  });

  it("Goship không trả mã thì coi là từ chối", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/login")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ access_token: "t", expires_in: 999 }),
        };
      }
      if (url.endsWith("/cities")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ code: 200, data: [{ id: 1, name: "Hồ Chí Minh" }] }),
        };
      }
      if (url.includes("/districts") && !url.includes("/wards")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ code: 200, data: [{ id: 10, name: "Quận 1" }] }),
        };
      }
      if (url.includes("/wards")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 200,
            data: [{ id: 1001, name: "Phường Bến Thành" }],
          }),
        };
      }
      if (url.endsWith("/rates")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ code: 200, data: DEFAULT_RATES }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ code: 200, data: {} }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      new GoshipCarrier(GOSHIP).createShipment(quoteRequest()),
    ).rejects.toThrow(/không trả về mã vận đơn/);
  });

  it("đăng nhập hỏng thì báo rõ, không giả vờ thành công", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({ status: "Sai thông tin đăng nhập" }),
      })),
    );
    await expect(
      new GoshipCarrier(GOSHIP).quoteFee(quoteRequest()),
    ).rejects.toThrow(/Sai thông tin đăng nhập/);
  });
});

describe("Goship — webhook có chữ ký", () => {
  const g = new GoshipCarrier(GOSHIP);
  const sign = (b: unknown) => ({ "x-goship-hmac-sha256": g.signWebhook(b) });

  it("không ký hoặc ký sai đều bị từ chối", () => {
    const body = { status: "903", code: "GS1" };
    expect(() => g.parseWebhook(body, {})).toThrow(WebhookAuthError);
    expect(() =>
      g.parseWebhook(body, { "x-goship-hmac-sha256": "ky-bia" }),
    ).toThrow(WebhookAuthError);
  });

  it("ký đúng thì đọc được, ánh xạ đúng mã số", () => {
    for (const [status, expected] of [
      ["901", "CREATED"],
      ["903", "PICKED_UP"],
      ["919", "IN_TRANSIT"],
      ["904", "OUT_FOR_DELIVERY"],
      ["905", "DELIVERED"],
      ["906", "FAILED"],
      ["907", "RETURNING"],
      ["908", "RETURNED"],
      ["914", "CANCELLED"],
      ["1000", "REJECTED"],
    ]) {
      const b = { status, code: "GS1" };
      expect(g.parseWebhook(b, sign(b)).mappedStatus).toBe(expected);
    }
  });

  it("mốc TIỀN VỀ tách hẳn khỏi mốc giao thành công", () => {
    const delivering = { status: "905", code: "GS1", cod: "598000" };
    const deliveredEvent = g.parseWebhook(delivering, sign(delivering));
    expect(deliveredEvent.mappedStatus).toBe("DELIVERED");
    // Khách đã nhận hàng, nhưng Goship chưa chuyển tiền về cho shop
    expect(deliveredEvent.codTransferred).toBeNull();

    const codEvent = { status: "911", gcode: "GS6ZE", cod: "598000" };
    const codParsed = g.parseWebhook(codEvent, sign(codEvent));
    expect(codParsed.codTransferred?.amount).toBe("598000");
    expect(codParsed.codTransferred?.reference).toBe("GS6ZE");
    // Mốc tiền không phải một bước trên đường đi của kiện hàng
    expect(codParsed.mappedStatus).toBeNull();
  });

  it("mã sổ sách và mã chậm trễ KHÔNG đổi trạng thái vận đơn", () => {
    // 909/910 đối soát · 915 chậm nhưng hàng vẫn đang đi ·
    // 916 giao một phần, cần người xem chứ không tự quyết được
    for (const status of ["909", "910", "915", "916"]) {
      const b = { status };
      expect(g.parseWebhook(b, sign(b)).mappedStatus).toBeNull();
    }
  });

  it("đọc được cân nặng và cước hãng chốt lại", () => {
    const b = { status: "903", code: "GS1", weight: "2360.4", fee: "35650" };
    const sk = g.parseWebhook(b, sign(b));
    expect(sk.weightGram).toBe(2360);
    expect(sk.feeActual).toBe("35650");
  });

  it("khớp được bằng mã của ta gửi kèm", () => {
    const b = { status: "903", metadata: "LIVE-TEST-0001" };
    expect(g.parseWebhook(b, sign(b)).clientOrderCode).toBe("LIVE-TEST-0001");
  });

  it("gói tin thiếu trường vẫn đọc được", () => {
    const b = {};
    const sk = g.parseWebhook(b, sign(b));
    expect(sk.eventCode).toBe("unknown");
    expect(sk.mappedStatus).toBeNull();
    expect(sk.trackingCode).toBeNull();
    expect(sk.clientOrderCode).toBeNull();
    expect(sk.codTransferred).toBeNull();
    expect(sk.weightGram).toBeNull();
    expect(sk.feeActual).toBeNull();
    expect(sk.occurredAt.getTime()).not.toBeNaN();
  });
});

describe("Goship — tra cứu", () => {
  it("tìm theo mã Goship và đọc các mốc lịch sử", async () => {
    const fetchMock = vi.fn(async (url: string, options?: { method?: string }) => {
      if (url.endsWith("/login")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ access_token: "t", expires_in: 999 }),
        };
      }
      expect(url).toBe(`${GOSHIP.baseUrl}/shipments/search?code=GS1`);
      expect(options?.method).toBe("GET");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: [
            { id: "GS-OTHER", history: [{ status: 905, updated_time: 1760000000 }] },
            {
              id: "GS1",
              status_code: 904,
              history: [
                { status: 903, status_text: "Đã lấy hàng", updated_time: 1759990000 },
                { status: 904, status_text: "Đang giao hàng", status_desc: "Shipper đang giao", updated_time: 1760000000 },
              ],
            },
          ],
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const checkpoints = await new GoshipCarrier(GOSHIP).getTracking("GS1");
    expect(checkpoints.map((m) => m.mappedStatus)).toEqual(["PICKED_UP", "OUT_FOR_DELIVERY"]);
    expect(checkpoints[1].description).toBe("Shipper đang giao");
    expect(checkpoints[1].occurredAt).toEqual(new Date(1760000000 * 1000));
  });

  it("mã tra cứu được URL encode", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/login")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ access_token: "t", expires_in: 999 }),
          };
        }
        expect(url).toBe(`${GOSHIP.baseUrl}/shipments/search?code=GS%2F1`);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 200,
            data: [{ id: "GS/1", history: [{ status: 904, status_text: "Đang giao hàng", updated_time: 1760000000 }] }],
          }),
        };
      }),
    );

    const checkpoints = await new GoshipCarrier(GOSHIP).getTracking("GS/1");
    expect(checkpoints[0].mappedStatus).toBe("OUT_FOR_DELIVERY");
    expect(checkpoints[0].description).toBe("Đang giao hàng");
  });

  it("chưa có trạng thái thì trả rỗng", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/login")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ access_token: "t", expires_in: 999 }),
          };
        }
        return { ok: true, status: 200, json: async () => ({ code: 200, data: [] }) };
      }),
    );
    await expect(new GoshipCarrier(GOSHIP).getTracking("GS1")).resolves.toEqual(
      [],
    );
  });
});

describe("Goship — những nhánh ít đi tới", () => {
  it("huỷ vận đơn gọi đúng đường dẫn", async () => {
    const fetchMock = fakeGoship();
    await new GoshipCarrier(GOSHIP).cancelShipment("GS1");
    expect(fetchMock.mock.calls.some((c) =>
      String(c[0]).endsWith("/shipments/GS1") &&
      (c[1] as { method?: string }).method === "DELETE"
    )).toBe(true);
  });

  it("tạo đơn theo hãng được chỉ định", async () => {
    const fetchMock = fakeGoship();
    await new GoshipCarrier(GOSHIP).createShipment(
      quoteRequest(RECIPIENT_THREE_LEVEL, { serviceCode: "ghtk" }),
    );
    expect(bodySentTo(fetchMock, "/shipments").shipment.rate).toBe("rate-ghtk");
  });

  it("bảng giá thiếu số tiền thì coi là 0, không ra NaN", async () => {
    fakeGoship([{ id: "r1", carrier_short_name: "ghn" }]);
    const result = await new GoshipCarrier(GOSHIP).quoteFee(quoteRequest());
    expect(result.fee).toBe("0");
    expect(result.etaText).toBeNull();
  });

  it("chọn được theo chính mã bảng giá, không chỉ theo tên hãng", async () => {
    fakeGoship();
    const result = await new GoshipCarrier(GOSHIP).quoteFee(
      quoteRequest(RECIPIENT_THREE_LEVEL, { serviceCode: "rate-ghtk" }),
    );
    expect(result.fee).toBe("24500");
  });

  it("thiếu kích thước thì điền mặc định, hãng vẫn nhận", async () => {
    const fetchMock = fakeGoship();
    await new GoshipCarrier(GOSHIP).quoteFee({
      ...quoteRequest(),
      lengthCm: null,
      widthCm: null,
      heightCm: null,
    });
    const parcel = bodySentTo(fetchMock, "/rates").shipment.parcel;
    expect(parcel.length).toBe(10);
    expect(parcel.width).toBe(10);
    expect(parcel.height).toBe(10);
  });

  it("Goship trả gcode thay vì code thì vẫn lấy được mã", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/login")) {
        return {
          ok: true,
          status: 200,
          // Không có expires_in: phải tự đặt hạn mặc định chứ không
          // coi như token hết hạn ngay.
          json: async () => ({ access_token: "t" }),
        };
      }
      if (url.endsWith("/cities")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ code: 200, data: [{ id: 1, name: "Hồ Chí Minh" }] }),
        };
      }
      if (url.includes("/districts") && !url.includes("/wards")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ code: 200, data: [{ id: 10, name: "Quận 1" }] }),
        };
      }
      if (url.includes("/wards")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 200,
            data: [{ id: 1001, name: "Phường Bến Thành" }],
          }),
        };
      }
      if (url.endsWith("/rates")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ code: 200, data: DEFAULT_RATES }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ code: 200, data: { gcode: "GS-ONLY-GCODE" } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await new GoshipCarrier(GOSHIP).createShipment(quoteRequest());
    expect(result.trackingCode).toBe("GS-ONLY-GCODE");
    // Không có fee trong phản hồi thì lấy theo bảng giá đã chọn
    expect(result.fee).toBe("20900");
  });

  it("webhook lấy mô tả từ trường nào có", () => {
    const g = new GoshipCarrier(GOSHIP);
    const sign = (b: unknown) => ({ "x-goship-hmac-sha256": g.signWebhook(b) });

    const a = { status: "903", message: "Shipper đã lấy hàng" };
    expect(g.parseWebhook(a, sign(a)).description).toBe("Shipper đã lấy hàng");

    const b = { status: "903", description: "Mô tả dự phòng" };
    expect(g.parseWebhook(b, sign(b)).description).toBe("Mô tả dự phòng");
  });

  it("webhook chỉ có gcode vẫn khớp được vận đơn", () => {
    const g = new GoshipCarrier(GOSHIP);
    const b = { status: "903", gcode: "GS6ZE" };
    const sk = g.parseWebhook(b, { "x-goship-hmac-sha256": g.signWebhook(b) });
    expect(sk.trackingCode).toBe("GS6ZE");
  });

  it("mốc tiền về nhưng thiếu số tiền thì không ghi nhận", () => {
    const g = new GoshipCarrier(GOSHIP);
    const b = { status: "911", gcode: "GS1" };
    const sk = g.parseWebhook(b, { "x-goship-hmac-sha256": g.signWebhook(b) });
    expect(sk.codTransferred).toBeNull();
  });
});

/**
 * Goship nhét lý do lỗi vào `data.errors`, còn `message` chỉ là câu
 * HTTP chung chung ("Unprocessable Entity").
 *
 * Đọc nhầm chỗ thì người dùng nhận đúng một chữ "error" và không có
 * đường nào lần ra nguyên nhân — đúng chuyện đã xảy ra lần gọi thật
 * đầu tiên, mất một lúc mới biết là sai mật khẩu.
 */
describe("Goship — đọc đúng chỗ báo lỗi", () => {
  function handleError(body: unknown, status = 422) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status, json: async () => body })),
    );
    return new GoshipCarrier(GOSHIP).quoteFee(quoteRequest());
  }

  it("lấy câu trong data.errors dạng mảng", async () => {
    await expect(
      handleError({
        code: 422,
        status: "error",
        message: "Unprocessable Entity",
        data: { errors: ["Thông tin đăng nhập không chính xác."] },
      }),
    ).rejects.toThrow(/Thông tin đăng nhập không chính xác/);
  });

  it("gộp nhiều câu lỗi lại", async () => {
    await expect(
      handleError({ data: { errors: ["Thiếu cân nặng", "Thiếu địa chỉ"] } }),
    ).rejects.toThrow(/Thiếu cân nặng; Thiếu địa chỉ/);
  });

  it("đọc được dạng { tên_trường: [câu lỗi] }", async () => {
    await expect(
      handleError({ data: { errors: { weight: ["phải lớn hơn 0"] } } }),
    ).rejects.toThrow(/weight: phải lớn hơn 0/);
  });

  it("không có data.errors thì lùi về message", async () => {
    await expect(handleError({ message: "Hết hạn mức gọi" })).rejects.toThrow(
      /Hết hạn mức gọi/,
    );
  });

  it("không có gì thì nêu mã HTTP", async () => {
    await expect(handleError({}, 503)).rejects.toThrow(/HTTP 503/);
  });

  it("errors rỗng thì vẫn lùi về message chứ không trả chuỗi rỗng", async () => {
    await expect(
      handleError({ data: { errors: [] }, message: "Lỗi hệ thống" }),
    ).rejects.toThrow(/Lỗi hệ thống/);
  });
});
