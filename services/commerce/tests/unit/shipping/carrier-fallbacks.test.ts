/**
 * Hãng trả THIẾU TRƯỜNG thì adapter phải làm gì.
 *
 * Tài liệu của hãng nào cũng liệt kê đầy đủ trường, nhưng sandbox và
 * môi trường thật đều trả thiếu — `tracking_number` là chuỗi "NULL"
 * lúc vừa tạo, `expected` vắng mặt khi hãng chưa tính được, nhật ký
 * rỗng khi đơn mới vào hệ thống. Ba cách hỏng khác nhau:
 *
 *   - Nổ (đọc thuộc tính của undefined) — mất luôn vận đơn.
 *   - Bịa (lấy đại giá trị gần đó) — lưu mã HTTP làm mã vận đơn.
 *   - Trôi (sinh giá trị mới mỗi lần) — mã đối soát COD đổi theo
 *     từng lần hãng gửi lại, chống trùng mất tác dụng, tiền được
 *     ghi nhận nhiều lần.
 *
 * File này khoá cả ba. Mỗi ca cố ý bỏ đúng một trường để biết adapter
 * ngã về đâu, thay vì dựng một payload đầy đủ rồi tin là xong.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GhnCarrier,
  GoshipCarrier,
} from "../../../src/modules/shipping/carriers/index.js";

const GHN = {
  token: "token-gia",
  shopId: "123456",
  baseUrl: "https://dev-online-gateway.ghn.vn",
  webhookSecret: "bi-mat-gia",
  fromWardName: "Phường Tăng Nhơn Phú A",
  fromDistrictName: "Thành Phố Thủ Đức",
  fromProvinceName: "TP. Hồ Chí Minh",
};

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

const ADDRESS = {
  recipientName: "Nguyễn Thuỳ Trang",
  recipientPhone: "0984122899",
  provinceName: "TP. Hồ Chí Minh",
  districtName: "Quận 1",
  wardName: "Phường Bến Thành",
  streetLine: "128/4 Nguyễn Thị Minh Khai",
  isNewFormat: false,
};

function quoteRequest(overrides: Record<string, unknown> = {}) {
  return {
    to: ADDRESS,
    weightGram: 600,
    lengthCm: 28,
    widthCm: 20,
    heightCm: 5,
    codAmount: "0",
    insuranceValue: "0",
    clientOrderCode: "LIVE-TEST-0001",
    orderCode: "LIVE-20261019-abc",
    items: [{ name: "Áo sơ mi", quantity: 2, weightGram: 300, price: "299000" }],
    ...overrides,
  };
}

/** Giả lập GHN; `cuoi` là phản hồi cho lời gọi nghiệp vụ cuối cùng. */
function fakeGhn(finalResponse: unknown = { order_code: "GHN123", total_fee: 20900 }) {
  const fetchMock = vi.fn(async (url: string) => {
    const respond = (data: unknown) => ({
      ok: true,
      status: 200,
      json: async () => ({ code: 200, data }),
    });
    if (url.includes("master-data/province")) {
      return respond([{ ProvinceID: 202, ProvinceName: "Hồ Chí Minh" }]);
    }
    if (url.includes("master-data/district")) {
      // Phải có cả quận của KHO GỬI: API tính cước của GHN đòi mã số
      // cho cả hai đầu, thiếu một đầu là không hỏi giá được.
      return respond([
        { DistrictID: 1442, DistrictName: "Quận 1" },
        { DistrictID: 3695, DistrictName: "Thành Phố Thủ Đức" },
      ]);
    }
    if (url.includes("master-data/ward")) {
      const id = Number(
        new URL(url, "http://x").searchParams.get("district_id")
      );
      return respond(
        id === 3695
          ? [{ WardCode: "90755", WardName: "Phường Tăng Nhơn Phú A" }]
          : [{ WardCode: "20104", WardName: "Phường Bến Thành" }]
      );
    }
    return respond(finalResponse);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function fakeGoship(rates: unknown[], createOrder: unknown) {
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
    if (url.endsWith("/cities")) return respond([{ id: 1, name: "Hồ Chí Minh" }]);
    if (url.includes("/districts") && !url.includes("/wards")) {
      return respond([{ id: 10, name: "Quận 1" }]);
    }
    if (url.includes("/wards")) {
      return respond([{ id: 1001, name: "Phường Bến Thành" }]);
    }
    if (url.endsWith("/rates")) return respond(rates);
    return respond(createOrder);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** Thân của lời gọi tới một endpoint cụ thể. */
function body(fetchMock: ReturnType<typeof vi.fn>, part: string) {
  const call = fetchMock.mock.calls.find((c) => String(c[0]).includes(part));
  if (!call) throw new Error(`Chưa gọi tới ${part}`);
  // Thân gói tin lồng nhiều tầng (items[], parcel{}) nên để lỏng kiểu
  // ở đây; từng ca tự khẳng định đúng trường nó quan tâm.
  return JSON.parse((call[1] as { body: string }).body) as Record<
    string,
    any
  >;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// ── GHN ────────────────────────────────────────────────────────────

describe("GHN — hãng trả thiếu trường", () => {
  it("hỏi giá: không có `total` thì lấy `service_fee`", async () => {
    fakeGhn({ service_fee: 18000 });
    const result = await new GhnCarrier(GHN).quoteFee(quoteRequest());
    expect(result.fee).toBe("18000");
  });

  it("hỏi giá: không có trường cước nào thì là 0, KHÔNG phải NaN", async () => {
    // "NaN" lọt xuống cột numeric của Postgres là hỏng cả giao dịch.
    fakeGhn({});
    const result = await new GhnCarrier(GHN).quoteFee(quoteRequest());
    expect(result.fee).toBe("0");
  });

  it("tạo đơn: thiếu cước và hạn giao thì để trống, không bịa số", async () => {
    // Để trống còn sửa được; bịa 0đ là shop tin rằng miễn phí ship.
    fakeGhn({ order_code: "GHN999" });
    const result = await new GhnCarrier(GHN).createShipment(quoteRequest());
    expect(result.trackingCode).toBe("GHN999");
    expect(result.fee).toBeNull();
    expect(result.expectedDeliveryText).toBeNull();
  });

  it("tạo đơn: món hàng thiếu cân nặng/giá thì bỏ trống trường đó", async () => {
    const fetchMock = fakeGhn();
    await new GhnCarrier(GHN).createShipment(
      quoteRequest({
        lengthCm: null,
        widthCm: null,
        items: [{ name: "Quà tặng kèm", quantity: 1 }],
      })
    );
    const b = body(fetchMock, "shipping-order/create");
    expect(b.length).toBeUndefined();
    expect(b.items[0].weight).toBeUndefined();
    expect(b.items[0].price).toBeUndefined();
  });

  it("chọn gói dịch vụ theo cân khi shop không nêu, theo shop khi có nêu", async () => {
    const fetchMock = fakeGhn();
    await new GhnCarrier(GHN).createShipment(quoteRequest({ weightGram: 25000 }));
    const heavy = body(fetchMock, "shipping-order/create").service_type_id;

    vi.unstubAllGlobals();
    const goi2 = fakeGhn();
    await new GhnCarrier(GHN).createShipment(quoteRequest({ serviceCode: "2" }));
    expect(body(goi2, "shipping-order/create").service_type_id).toBe(2);
    expect(heavy).not.toBe(2);
  });

  it("hãng lỗi mà không kèm lời nhắn thì nêu mã HTTP", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }))
    );
    await expect(new GhnCarrier(GHN).quoteFee(quoteRequest())).rejects.toThrow(
      /HTTP 503/
    );
  });

  it("tra theo mã của ta: hãng trả rỗng nghĩa là KHÔNG CÓ đơn", async () => {
    fakeGhn({});
    expect(await new GhnCarrier(GHN).findByClientCode("LIVE-X")).toBeNull();
  });

  it("tra theo mã của ta: lỗi MẠNG phải ném tiếp, không coi là không có", async () => {
    // Nuốt lỗi mạng ở đây là job dọn mồ côi sẽ bỏ một vận đơn đang
    // sống rồi cho tạo cái thứ hai cho cùng một đơn.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNRESET");
      })
    );
    await expect(new GhnCarrier(GHN).findByClientCode("LIVE-X")).rejects.toThrow(
      /ECONNRESET/
    );
  });

  it("tra hành trình: không có nhật ký thì dựng một mốc từ trạng thái", async () => {
    fakeGhn({ status: "delivering", log: [] });
    const checkpoints = await new GhnCarrier(GHN).getTracking("GHN123");
    expect(checkpoints).toHaveLength(1);
    expect(checkpoints[0].mappedStatus).toBe("OUT_FOR_DELIVERY");
  });

  it("tra hành trình: dòng nhật ký thiếu trạng thái/thời điểm vẫn đọc được", async () => {
    fakeGhn({ log: [{}, { status: "ma_la", updated_date: null }] });
    const checkpoints = await new GhnCarrier(GHN).getTracking("GHN123");
    expect(checkpoints[0].eventCode).toBe("unknown");
    expect(checkpoints[0].mappedStatus).toBeNull();
    expect(checkpoints[1].mappedStatus).toBeNull();
    expect(checkpoints[1].occurredAt).toBeInstanceOf(Date);
  });

  it("webhook rỗng vẫn đọc được, không nổ", () => {
    const sk = new GhnCarrier(GHN).parseWebhook(
      {},
      { "x-webhook-secret": "bi-mat-gia" }
    );
    expect(sk.eventCode).toBe("unknown");
    expect(sk.mappedStatus).toBeNull();
    expect(sk.trackingCode).toBeNull();
    expect(sk.clientOrderCode).toBeNull();
    expect(sk.codTransferred).toBeNull();
  });

  it("COD thiếu mã đơn và ngày chuyển: mã đối soát vẫn PHẢI ổn định", () => {
    // Đây là chỗ Date.now() từng nằm. Hãng gửi lại cùng một gói tin
    // mà sinh mã khác là tiền COD được cộng hai lần vào sổ.
    const carrier = new GhnCarrier(GHN);
    const h = { "x-webhook-secret": "bi-mat-gia" };
    const fetchMock = { Type: "cod", CODAmount: 150000, ClientOrderCode: "LIVE-9" };
    const lan1 = carrier.parseWebhook(fetchMock, h);
    const lan2 = carrier.parseWebhook(fetchMock, h);
    expect(lan1.codTransferred?.reference).toBe("LIVE-9");
    expect(lan2.codTransferred?.reference).toBe(lan1.codTransferred?.reference);
  });

  it("đổi cân/đổi cước chỉ ghi nhận khi ĐÚNG loại sự kiện", () => {
    // Gói tin giao hàng cũng kèm Weight; đọc bừa là ghi đè cân đã
    // chốt bằng con số của một sự kiện không nói về cân.
    const carrier = new GhnCarrier(GHN);
    const h = { "x-webhook-secret": "bi-mat-gia" };
    expect(
      carrier.parseWebhook({ Type: "delivered", Weight: 9999 }, h).weightGram
    ).toBeNull();
    expect(
      carrier.parseWebhook({ Type: "update_weight", Weight: 800 }, h).weightGram
    ).toBe(800);
    expect(
      carrier.parseWebhook({ Type: "delivered", TotalFee: 7 }, h).feeActual
    ).toBeNull();
    expect(
      carrier.parseWebhook({ Type: "update_fee", TotalFee: 31000 }, h).feeActual
    ).toBe("31000");
  });
});

// ── Goship ─────────────────────────────────────────────────────────

describe("Goship — hãng trả thiếu trường", () => {
  it("dòng cước thiếu tên hãng thì lấy id làm mã dịch vụ", async () => {
    fakeGoship([{ id: "rate-x", total_fee: 15700 }], {});
    const result = await new GoshipCarrier(GOSHIP).quoteFee(quoteRequest());
    expect(result.serviceCode).toBe("rate-x");
    expect(result.etaText).toBeNull();
  });

  it("dòng cước thiếu cước thì là 0, và vẫn xếp hạng được", async () => {
    fakeGoship(
      [
        { id: "a", carrier_short_name: "ahamove" },
        { id: "b", carrier_short_name: "jnt2", total_fee: 15700 },
      ],
      {}
    );
    // Thiếu cước bị coi là 0 nên nó rẻ nhất — đúng ý "lấy rẻ nhất",
    // dù con số đó chưa chắc thật. Điều quan trọng là KHÔNG nổ.
    const result = await new GoshipCarrier(GOSHIP).quoteFee(quoteRequest());
    expect(result.fee).toBe("0");
  });

  it("bày hết bảng giá cho shop so sánh, kể cả dòng khuyết trường", async () => {
    fakeGoship(
      [{ id: "a" }, { id: "b", carrier_short_name: "jnt2", total_fee: 15700 }],
      {}
    );
    const list = await new GoshipCarrier(GOSHIP).quoteAll(quoteRequest());
    expect(list.map((r) => r.serviceCode)).toEqual(["a", "jnt2"]);
    expect(list[0].fee).toBe("0");
  });

  it("nêu hãng không có trong bảng: báo lỗi kèm hãng đang nhận", async () => {
    fakeGoship([{ id: "a", carrier_name: "J&T Express" }], {});
    await expect(
      new GoshipCarrier(GOSHIP).quoteFee(quoteRequest({ serviceCode: "vtp" }))
    ).rejects.toThrow(/J&T Express/);
  });

  it("tạo đơn thiếu cước/hạn giao thì lấy theo dòng cước đã chọn", async () => {
    fakeGoship(
      [
        {
          id: "r1",
          carrier_short_name: "jnt2",
          total_fee: 15700,
          expected: "2 ngày",
        },
      ],
      { id: "GS123ABC" }
    );
    const result = await new GoshipCarrier(GOSHIP).createShipment(quoteRequest());
    expect(result.trackingCode).toBe("GS123ABC");
    expect(result.serviceCode).toBe("jnt2");
    expect(result.fee).toBe("15700");
    expect(result.expectedDeliveryText).toBe("2 ngày");
  });

  it("danh mục chỉ tra MỘT LẦN rồi dùng lại", async () => {
    // Mỗi lần hỏi giá là 5 lời gọi; không nhớ lại thì màn tạo vận
    // đơn gọi hàng chục lần và Goship chặn vì vượt hạn mức.
    const fetchMock = fakeGoship([{ id: "r1", total_fee: 1 }], {});
    const carrier = new GoshipCarrier(GOSHIP);
    await carrier.quoteFee(quoteRequest());
    await carrier.quoteFee(quoteRequest());
    expect(
      fetchMock.mock.calls.filter((c) => String(c[0]).endsWith("/cities"))
    ).toHaveLength(1);
  });

  it("hãng từ chối: nêu đúng lý do trong `data.errors`", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).endsWith("/login")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ access_token: "tok", expires_in: 86400 }),
          };
        }
        return {
          ok: false,
          status: 422,
          json: async () => ({
            data: { errors: { "address_to.city": ["Thành phố không hợp lệ"] } },
          }),
        };
      })
    );
    await expect(new GoshipCarrier(GOSHIP).quoteFee(quoteRequest())).rejects.toThrow(
      /Thành phố không hợp lệ/
    );
  });

  it("HTTP 200 mà `code` khác 200 vẫn là từ chối", async () => {
    // Goship trả mã nghiệp vụ trong thân gói tin; tin vào res.ok là
    // ghi nhận thành công cho một đơn chưa hề được tạo.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).endsWith("/login")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ access_token: "tok", expires_in: 86400 }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ code: 401, message: "Token hết hạn" }),
        };
      })
    );
    await expect(new GoshipCarrier(GOSHIP).quoteFee(quoteRequest())).rejects.toThrow(
      /Token hết hạn/
    );
  });
});

describe("Goship — webhook thiếu trường", () => {
  const carrier = new GoshipCarrier(GOSHIP);

  /** Gửi một gói tin đã ký đúng; `tho` là thân nguyên bản nếu có. */
  function replyWith(fetchMock: Record<string, unknown>, raw?: Buffer | string) {
    const body = raw ?? JSON.stringify(fetchMock);
    return carrier.parseWebhook(
      fetchMock,
      { "x-goship-hmac-sha256": carrier.signWebhook(body) },
      raw
    );
  }

  it("gói tin rỗng vẫn đọc được", () => {
    const sk = replyWith({});
    expect(sk.eventCode).toBe("unknown");
    expect(sk.mappedStatus).toBeNull();
    expect(sk.trackingCode).toBeNull();
    expect(sk.clientOrderCode).toBeNull();
    expect(sk.weightGram).toBeNull();
    expect(sk.feeActual).toBeNull();
  });

  it("mã trạng thái lạ thì để trống, KHÔNG đoán bừa", () => {
    // Goship có dải mã 909/910/915/916 cố ý chưa ánh xạ. Đoán bừa
    // một trong số đó thành "đã giao" là trừ tồn kho oan.
    expect(replyWith({ status: "909" }).mappedStatus).toBeNull();
    expect(replyWith({ status: "900" }).mappedStatus).not.toBeNull();
  });

  it("không có `metadata` thì lùi về `order_id` của Goship", () => {
    expect(
      replyWith({ status: "900", order_id: "GS-INTERNAL-1" }).clientOrderCode
    ).toBe("GS-INTERNAL-1");
    expect(
      replyWith({ status: "900", order_id: "GS-INTERNAL-1", metadata: "LIVE-7" })
        .clientOrderCode
    ).toBe("LIVE-7");
  });

  it("không có `gcode` thì lùi về `code` của hãng con", () => {
    expect(replyWith({ status: "900", code: "JT-999" }).trackingCode).toBe("JT-999");
    expect(
      replyWith({ status: "900", gcode: "GS1", code: "JT-999" }).trackingCode
    ).toBe("GS1");
  });

  it("thiếu `update_time` thì lấy giờ nhận gói tin", () => {
    expect(replyWith({ status: "900" }).occurredAt).toBeInstanceOf(Date);
    expect(
      replyWith({ status: "900", update_time: 1760000000 }).occurredAt
    ).toEqual(new Date(1760000000 * 1000));
  });

  it("mô tả lùi dần: status_text → message → mã", () => {
    expect(replyWith({ status: "900", status_text: "Đã lấy" }).description).toBe(
      "Đã lấy"
    );
    expect(replyWith({ status: "900", message: "Đã lấy" }).description).toBe(
      "Đã lấy"
    );
    expect(replyWith({ status: "900" }).description).toBe("900");
  });

  it("ký được trên cả Buffer lẫn chuỗi, hai cách cho cùng chữ ký", () => {
    // Thân có dấu tiếng Việt là chỗ hai cách ký dễ lệch nhất.
    const raw = Buffer.from(JSON.stringify({ status: "900", m: "Đã giao" }));
    expect(carrier.signWebhook(raw)).toBe(carrier.signWebhook(raw.toString()));
  });

  it("ký lại từ thân ĐÃ PARSE là sai khi thân gốc escape tiếng Việt", () => {
    // Goship chạy PHP: json_encode đổi "Đã" thành Đã. Node
    // giữ nguyên UTF-8, nên ký lại từ object cho chữ ký khác —
    // nguyên nhân của bốn lần 401 lúc đấu nối thật.
    const fetchMock = { status: "900", status_text: "Đã giao" };
    const raw = '{"status":"900","status_text":"\\u0110\\u00e3 giao"}';
    expect(carrier.signWebhook(raw)).not.toBe(carrier.signWebhook(fetchMock));
    // Có thân gốc thì đọc được; thiếu nó thì chữ ký không khớp.
    expect(replyWith(fetchMock, raw).eventCode).toBe("900");
    expect(() =>
      carrier.parseWebhook(fetchMock, { "x-goship-hmac-sha256": carrier.signWebhook(raw) })
    ).toThrow();
  });

  it("mã vận đơn nằm ở `id` — đọc mỗi `gcode` là KHÔNG khớp được gì", () => {
    // Hình dạng gói tin Goship dùng thật: mã ở `id`, không có
    // `gcode`, và `code` là MÃ HTTP. Trước khi sửa, hàm này trả
    // "200" nên mọi webhook rơi vào UNKNOWN_SHIPMENT trong im lặng
    // — vận đơn chỉ nhúc nhích nhờ job đồng bộ dự phòng.
    const sk = replyWith({ status: "900", id: "GS8KKMOYV8", code: 200 });
    expect(sk.trackingCode).toBe("GS8KKMOYV8");
  });

  it("KHÔNG bao giờ nhận mã HTTP làm mã vận đơn", () => {
    // Phong bì nào của Goship cũng có `code`. Nhận bừa là đi tìm
    // vận đơn mang mã "200" — không bao giờ thấy.
    expect(replyWith({ status: "900", code: 200 }).trackingCode).toBeNull();
    expect(replyWith({ status: "900", code: 404 }).trackingCode).toBeNull();
    // Mã thật của hãng con vẫn phải nhận.
    expect(replyWith({ status: "900", code: "JT-999" }).trackingCode).toBe("JT-999");
  });

  it("mã đối soát COD phải ỔN ĐỊNH, không lấy mã HTTP, không lấy giờ", () => {
    // Mã đổi theo từng lần hãng gửi lại là chống trùng vô tác dụng,
    // và tiền COD được cộng nhiều lần vào sổ.
    const fetchMock = { status: "911", id: "GS8KKMOYV8", code: 200, cod: 500000 };
    const lan1 = replyWith(fetchMock);
    const lan2 = replyWith(fetchMock);
    expect(lan1.codTransferred?.reference).toBe("GS8KKMOYV8");
    expect(lan2.codTransferred?.reference).toBe(lan1.codTransferred?.reference);
  });

  it("COD ghi tiền GỘP khách trả, không ghi tiền ròng hãng chuyển về", () => {
    // Goship gửi cả ba con số. `amount_return_shop` là tiền thực
    // chuyển sau khi cấn trừ cước; ghi số đó vào sổ thu là đơn hoá
    // thiếu nợ đúng bằng tiền ship, dù khách đã trả đủ.
    const sk = replyWith({
      status: "911",
      id: "GS1",
      cod: 500000,
      fee: 320200,
      amount_return_shop: 179800,
    });
    expect(sk.codTransferred?.amount).toBe("500000");
  });

  it("COD: tiền về là mốc RIÊNG, không phải mốc giao hàng", () => {
    const sk = replyWith({ status: "911", cod: 150000, gcode: "GS1" });
    expect(sk.mappedStatus).toBeNull();
    expect(sk.codTransferred).toEqual({ amount: "150000", reference: "GS1" });
  });

  it("COD không kèm số tiền thì KHÔNG ghi nhận gì", () => {
    expect(replyWith({ status: "911", gcode: "GS1" }).codTransferred).toBeNull();
  });
});
