import crypto from "crypto";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(val?: string | null): boolean {
  if (!val || typeof val !== "string") return false;
  return UUID_REGEX.test(val);
}

/**
 * Chuyển đổi một chuỗi bất kỳ (ví dụ ID integer của User như "15", "16", hoặc mã khách vãng lai)
 * thành UUID chuẩn v5/sha256 hợp lệ và tất định (deterministic).
 * Cùng một input luôn trả về cùng một UUID, khác input luôn trả về khác UUID.
 */
export function toDeterministicUuid(val?: string | null): string {
  if (!val || typeof val !== "string" || !val.trim()) {
    return "c0000000-0000-0000-0000-000000000001";
  }
  const clean = val.trim();
  if (isValidUuid(clean)) {
    return clean.toLowerCase();
  }
  const hash = crypto.createHash("sha256").update(`liveorder:user:${clean}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function isValidProductId(val: string): boolean {
  if (typeof val !== "string") return false;
  if (isValidUuid(val)) return true;
  // Support numeric catalog product IDs (BIGINT represented as positive integer)
  return /^[1-9]\d*$/.test(val.trim());
}

export function isValidVariantId(val: string): boolean {
  if (typeof val !== "string") return false;
  if (isValidUuid(val)) return true;
  return /^[1-9]\d*$/.test(val.trim());
}
