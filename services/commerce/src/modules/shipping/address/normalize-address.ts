/**
 * Tách một dòng địa chỉ khách gõ thành các trường hãng vận chuyển cần.
 *
 * Khách bình luận trên live gõ địa chỉ thành MỘT dòng tự do, còn API
 * hãng đòi tỉnh và phường ở hai trường riêng, tên khớp đúng danh mục
 * của họ. Đây là chỗ bắc cầu giữa hai thứ đó.
 *
 * ── NGUYÊN TẮC: THÀ KHÔNG BIẾT CÒN HƠN ĐOÁN SAI ──
 *
 * Mọi trường hợp không chắc chắn đều trả `daChuanHoa: false` kèm lý
 * do, để màn đơn hàng cảnh báo và người sửa tay. Đoán bừa cho đẹp số
 * liệu là cách tạo ra lỗi tệ nhất trong cả hệ thống: hàng đi lạc
 * tỉnh, mà người gõ lẫn người giao đều thấy địa chỉ hợp lệ, nên chỉ
 * lộ ra khi khách gọi điện hỏi hàng đâu.
 *
 * Và chuẩn hoá phải chạy NGAY khi đơn được xác nhận, không đợi tới
 * lúc bấm tạo vận đơn — lúc đó shop đang vội đẩy 50 đơn cuối phiên,
 * phát hiện địa chỉ hỏng là quá muộn.
 */

import { lookupProvince, type ProvinceName } from "./vietnam-provinces.js";

/** Vì sao một địa chỉ chưa dùng được. Dùng làm nội dung cảnh báo. */
export type NormalizationIssue =
  | "MISSING_PROVINCE"
  | "UNKNOWN_PROVINCE"
  | "PROVINCE_MERGED"
  | "SUB_PROVINCE_NAME"
  | "MISSING_WARD"
  | "MISSING_STREET";

export const ISSUE_DESCRIPTIONS: Record<NormalizationIssue, string> = {
  MISSING_PROVINCE: "Không tìm thấy tỉnh/thành trong địa chỉ",
  UNKNOWN_PROVINCE: "Tỉnh/thành không nằm trong danh mục 34 đơn vị hiện hành",
  PROVINCE_MERGED: "Tỉnh/thành này đã sáp nhập, cần xác nhận tên mới",
  SUB_PROVINCE_NAME:
    "Đây là tên thành phố/thị xã, không phải tỉnh — cần xác nhận tỉnh",
  MISSING_WARD: "Không tìm thấy phường/xã trong địa chỉ",
  MISSING_STREET: "Không tìm thấy số nhà hoặc tên đường",
};

export interface ParsedAddress {
  normalized: boolean;
  provinceName: string;
  districtName: string | null;
  wardName: string;
  streetLine: string;
  /** false = địa chỉ 3 cấp kiểu cũ, còn tên quận/huyện. */
  isNewFormat: boolean;
  reason: NormalizationIssue[];
  /** Tên tỉnh mới đề nghị, khi khách gõ tên tỉnh đã sáp nhập. */
  provinceSuggestion: ProvinceName | null;
}

const WARD_PREFIX = /^(phuong|xa|thi tran|p|tt)\b/;
const DISTRICT_PREFIX = /^(quan|huyen|thi xa|q|h|tx)\b/;

/** Bỏ dấu để nhận dạng tiền tố, bản gốc vẫn giữ nguyên để lưu. */
function stripDiacritics(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseAddress(raw: string): ParsedAddress {
  const reason: NormalizationIssue[] = [];

  const segments = raw
    .split(",")
    .map((d) => d.trim())
    .filter(Boolean);

  // ── Tỉnh/thành: luôn là đoạn cuối cùng ───────────────────────────
  let provinceName = "";
  let provinceSuggestion: ProvinceName | null = null;
  let provinceIndex = -1;

  // Quét ngược: có người viết thừa "Việt Nam" ở cuối.
  for (let i = segments.length - 1; i >= 0 && i >= segments.length - 2; i -= 1) {
    const result = lookupProvince(segments[i]);
    if (result.province) {
      provinceName = result.province;
      provinceIndex = i;
      break;
    }
    if (result.suggestion) {
      provinceSuggestion = result.suggestion;
      provinceIndex = i;
      reason.push(
        result.suggestionKind === "SUB_PROVINCE"
          ? "SUB_PROVINCE_NAME"
          : "PROVINCE_MERGED"
      );
      break;
    }
  }

  if (!provinceName && !provinceSuggestion) {
    reason.push(segments.length < 2 ? "MISSING_PROVINCE" : "UNKNOWN_PROVINCE");
    provinceIndex = segments.length - 1;
  }

  // Các đoạn còn lại nằm trước tỉnh.
  const remaining = segments.slice(0, provinceIndex >= 0 ? provinceIndex : segments.length);

  // ── Quận/huyện: có mặt nghĩa là địa chỉ kiểu CŨ ba cấp ───────────
  //
  // Không tự xoá quận/huyện khỏi địa chỉ cũ. Hãng vẫn nhận cả hai
  // kiểu, và địa chỉ cũ thì bưu tá quen thuộc hơn. Việc của ta chỉ là
  // nhận ra đang ở kiểu nào để gửi đúng cờ.
  let districtName: string | null = null;
  const districtIndex = remaining.findIndex((d) => DISTRICT_PREFIX.test(stripDiacritics(d)));
  if (districtIndex >= 0) {
    districtName = remaining[districtIndex];
  }

  // ── Phường/xã ────────────────────────────────────────────────────
  let wardName = "";
  const wardIndex = remaining.findIndex((d) => WARD_PREFIX.test(stripDiacritics(d)));
  if (wardIndex >= 0) {
    wardName = remaining[wardIndex];
  } else {
    reason.push("MISSING_WARD");
  }

  // ── Số nhà và tên đường: mọi đoạn còn lại ────────────────────────
  const streetLine = remaining
    .filter((_, i) => i !== wardIndex && i !== districtIndex)
    .join(", ");

  if (!streetLine) {
    reason.push("MISSING_STREET");
  }

  return {
    normalized: reason.length === 0,
    provinceName,
    districtName,
    wardName,
    streetLine,
    // Không có quận/huyện = địa chỉ hai cấp sau sáp nhập.
    isNewFormat: districtName === null,
    reason,
    provinceSuggestion,
  };
}

/** Gộp lý do thành một câu để hiện lên giao diện. */
export function describeIssues(reason: NormalizationIssue[]): string {
  return reason.map((l) => ISSUE_DESCRIPTIONS[l]).join("; ");
}
