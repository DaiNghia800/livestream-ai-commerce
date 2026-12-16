/**
 * Chuẩn hoá địa chỉ — chỗ dễ làm hàng đi lạc tỉnh nhất.
 *
 * Ca test ở đây chia làm hai nhóm, và nhóm thứ hai mới là nhóm quan
 * trọng:
 *
 *   1. Tách đúng những địa chỉ viết chuẩn.
 *   2. KHÔNG đoán bừa những địa chỉ viết thiếu hoặc viết theo tên cũ.
 *
 * Nhóm 2 là thứ bảo vệ khách hàng thật: một dòng đoán sai trong bảng
 * tên tỉnh cũ là kiện hàng đi nhầm tỉnh, mà cả người gõ lẫn người
 * giao đều thấy địa chỉ hợp lệ.
 */

import { describe, expect, it } from "vitest";
import {
  describeIssues,
  parseAddress,
} from "../../../src/modules/shipping/address/normalize-address.js";
import {
  PROVINCES,
  normalizeForMatch,
  lookupProvince,
} from "../../../src/modules/shipping/address/vietnam-provinces.js";

describe("Danh mục tỉnh/thành", () => {
  it("đúng 34 đơn vị sau sáp nhập", () => {
    expect(PROVINCES).toHaveLength(34);
    expect(new Set(PROVINCES).size).toBe(34);
  });

  it("bỏ dấu và bỏ tiền tố hành chính khi so khớp", () => {
    expect(normalizeForMatch("TP. Hồ Chí Minh")).toBe("ho chi minh");
    expect(normalizeForMatch("Tỉnh Đắk Lắk")).toBe("dak lak");
    expect(normalizeForMatch("  Thành phố   Hà Nội ")).toBe("ha noi");
  });

  it("nhận mọi cách khách hay gõ cho cùng một tỉnh", () => {
    for (const spelling of ["TPHCM", "tp hcm", "Sài Gòn", "Hồ Chí Minh", "sg"]) {
      expect(lookupProvince(spelling).province).toBe("TP. Hồ Chí Minh");
    }
    expect(lookupProvince("hn").province).toBe("Hà Nội");
    expect(lookupProvince("Thừa Thiên Huế").province).toBe("Huế");
  });

  it("tên tỉnh đã sáp nhập CHỈ được gợi ý, không tự áp", () => {
    const result = lookupProvince("Bình Dương");
    // Không tự đổi: đây là ranh giới giữa gợi ý và quyết định thay
    // người dùng.
    expect(result.province).toBeNull();
    expect(result.suggestion).toBe("TP. Hồ Chí Minh");

    expect(lookupProvince("Hải Dương").suggestion).toBe("Hải Phòng");
    expect(lookupProvince("Quảng Nam").suggestion).toBe("Đà Nẵng");
  });

  it("tên hoàn toàn lạ thì không khớp và cũng không gợi ý", () => {
    expect(lookupProvince("Tỉnh Không Có Thật")).toEqual({
      province: null,
      suggestion: null,
      suggestionKind: null,
    });
  });

  it("tên thành phố thuộc tỉnh được gợi ý về tỉnh đang quản lý", () => {
    // Khách gõ tên thành phố mình ở, vì ngoài đời đó mới là địa danh
    // người ta dùng. Sau 01/07/2025 cấp huyện bị bỏ nên những tên
    // này không còn là đơn vị hành chính nào, hãng tra không ra.
    const result = lookupProvince("Nha Trang");
    expect(result.province).toBeNull();
    expect(result.suggestion).toBe("Khánh Hòa");
    expect(result.suggestionKind).toBe("SUB_PROVINCE");

    // Thành phố của một tỉnh ĐÃ SÁP NHẬP phải nhảy thẳng tới tỉnh
    // MỚI, không dừng ở tỉnh cũ: Thủ Dầu Một thuộc Bình Dương cũ,
    // mà Bình Dương nay là TP. Hồ Chí Minh.
    expect(lookupProvince("Thủ Dầu Một").suggestion).toBe("TP. Hồ Chí Minh");
    expect(lookupProvince("Quy Nhơn").suggestion).toBe("Gia Lai");
    expect(lookupProvince("Hội An").suggestion).toBe("Đà Nẵng");
  });

  it("phân biệt tỉnh sáp nhập với tên cấp dưới tỉnh", () => {
    // Hai chuyện khác nhau nên lời nhắc phải khác. Nói với người gõ
    // "Nha Trang" rằng tỉnh của họ đã sáp nhập là sai sự thật.
    expect(lookupProvince("Bình Dương").suggestionKind).toBe("MERGED_PROVINCE");
    expect(lookupProvince("Biên Hòa").suggestionKind).toBe("SUB_PROVINCE");
  });

  it("tên vừa là tỉnh cũ vừa là thành phố thì ưu tiên nghĩa TỈNH", () => {
    // "Nam Định" là tỉnh cũ, đồng thời là tên thành phố tỉnh lỵ.
    // Người gõ nó gần như luôn có ý nói tỉnh.
    expect(lookupProvince("Nam Định").suggestionKind).toBe("MERGED_PROVINCE");
    expect(lookupProvince("Nam Định").suggestion).toBe("Ninh Bình");
  });

  it("tên đang là tỉnh hiện hành thì khớp thẳng, không gợi ý", () => {
    // Thanh Hóa vừa là tỉnh vừa là tên thành phố tỉnh lỵ. Bảng thành
    // phố không được phép cướp mất trường hợp này.
    expect(lookupProvince("Thanh Hóa").province).toBe("Thanh Hóa");
    expect(lookupProvince("Cà Mau").province).toBe("Cà Mau");
  });
});

describe("Tách địa chỉ hai cấp (sau sáp nhập)", () => {
  it("tách đủ ba phần và nhận ra là địa chỉ kiểu mới", () => {
    const result = parseAddress(
      "128/4 Nguyễn Thị Minh Khai, Phường Bến Thành, TP. Hồ Chí Minh"
    );
    expect(result.normalized).toBe(true);
    expect(result.provinceName).toBe("TP. Hồ Chí Minh");
    expect(result.wardName).toBe("Phường Bến Thành");
    expect(result.streetLine).toBe("128/4 Nguyễn Thị Minh Khai");
    expect(result.districtName).toBeNull();
    expect(result.isNewFormat).toBe(true);
  });

  it("nhận cả xã và thị trấn, không chỉ phường", () => {
    expect(parseAddress("12 Đường Lớn, Xã Tân Phú, Đồng Nai").wardName).toBe(
      "Xã Tân Phú"
    );
    expect(
      parseAddress("5 Ngõ Nhỏ, Thị trấn Chúc Sơn, Hà Nội").wardName
    ).toBe("Thị trấn Chúc Sơn");
  });

  it("bỏ qua phần 'Việt Nam' thừa ở cuối", () => {
    const result = parseAddress(
      "1 Lê Duẩn, Phường Bến Nghé, TP. Hồ Chí Minh, Việt Nam"
    );
    expect(result.provinceName).toBe("TP. Hồ Chí Minh");
    expect(result.normalized).toBe(true);
  });
});

describe("Tách địa chỉ ba cấp (kiểu cũ)", () => {
  it("giữ nguyên quận/huyện và đánh dấu là kiểu cũ", () => {
    const result = parseAddress(
      "128/4 Nguyễn Thị Minh Khai, Phường Bến Thành, Quận 1, TP. Hồ Chí Minh"
    );
    expect(result.normalized).toBe(true);
    expect(result.districtName).toBe("Quận 1");
    // Cờ này quyết định payload gửi hãng có kèm huyện hay không
    expect(result.isNewFormat).toBe(false);
    expect(result.streetLine).toBe("128/4 Nguyễn Thị Minh Khai");
  });

  it("nhận cả huyện và thị xã", () => {
    expect(
      parseAddress("1 Đường A, Xã B, Huyện Củ Chi, TP. Hồ Chí Minh").districtName
    ).toBe("Huyện Củ Chi");
    expect(
      parseAddress("1 Đường A, Phường B, Thị xã Dĩ An, TP. Hồ Chí Minh")
        .districtName
    ).toBe("Thị xã Dĩ An");
  });
});

describe("Không đoán bừa khi địa chỉ thiếu", () => {
  it("thiếu phường/xã thì báo rõ, không tự bịa", () => {
    const result = parseAddress("128/4 Nguyễn Thị Minh Khai, TP. Hồ Chí Minh");
    expect(result.normalized).toBe(false);
    expect(result.reason).toContain("MISSING_WARD");
    expect(result.wardName).toBe("");
  });

  it("không có tỉnh thì báo thiếu", () => {
    const result = parseAddress("128/4 Nguyễn Thị Minh Khai");
    expect(result.normalized).toBe(false);
    expect(result.reason).toContain("MISSING_PROVINCE");
  });

  it("tỉnh lạ thì nói là lạ, khác với nói là thiếu", () => {
    const result = parseAddress("1 Đường A, Phường B, Tỉnh Bịa Đặt");
    expect(result.reason).toContain("UNKNOWN_PROVINCE");
  });

  it("tỉnh đã sáp nhập thì CHƯA chuẩn, kèm gợi ý tên mới", () => {
    const result = parseAddress("12 Lê Lợi, Phường Phú Hòa, Bình Dương");
    // Có đủ thông tin nhưng vẫn không tự lưu — chờ người xác nhận
    expect(result.normalized).toBe(false);
    expect(result.reason).toContain("PROVINCE_MERGED");
    expect(result.provinceSuggestion).toBe("TP. Hồ Chí Minh");
    expect(result.wardName).toBe("Phường Phú Hòa");
  });

  it("chỉ có mỗi tên phường và tỉnh thì thiếu số nhà", () => {
    const result = parseAddress("Phường Bến Thành, TP. Hồ Chí Minh");
    expect(result.normalized).toBe(false);
    expect(result.reason).toContain("MISSING_STREET");
  });

  it("chuỗi rỗng không làm nổ", () => {
    const result = parseAddress("");
    expect(result.normalized).toBe(false);
    expect(result.reason.length).toBeGreaterThan(0);
  });

  it("gộp được nhiều lý do thành một câu đọc được", () => {
    const result = parseAddress("abc");
    const sentence = describeIssues(result.reason);
    expect(sentence).toContain("tỉnh/thành");
    expect(sentence.length).toBeGreaterThan(10);
  });
});
