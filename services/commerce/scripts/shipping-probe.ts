/**
 * Gọi thử API thật của hãng vận chuyển để kiểm chứng cấu hình.
 *
 * Dùng khi vừa khai khoá cho một hãng. Chỉ gọi endpoint CHỈ ĐỌC (hỏi
 * giá), không tạo vận đơn nào — chạy bao nhiêu lần cũng được.
 *
 *   npm run shipping:probe            # hãng mặc định
 *   npm run shipping:probe -- ghn     # một hãng cụ thể
 *
 * Thử CẢ HAI kiểu địa chỉ là có chủ đích. Danh mục hành chính của mỗi
 * hãng cập nhật theo nhịp riêng sau đợt sáp nhập 01/07/2025, và biết
 * hãng đang nhận kiểu nào là thông tin quan trọng nhất ở đây. Thông
 * báo lỗi của hai kiểu cũng khác nhau, nên chạy cả hai giúp tách bạch
 * "địa chỉ người nhận sai" với "kho gửi chưa khai địa chỉ" — hai thứ
 * rất dễ nhầm vì hãng hay trả về một câu trỏ nhầm hướng.
 */

import { config } from "../src/config.js";
import {
  CarrierNotConfiguredError,
  CarrierRejectedError,
  availableCarriers,
  getCarrier,
} from "../src/modules/shipping/carriers/index.js";

const RECIPIENT = {
  recipientName: "Khách thử",
  recipientPhone: "0900000000",
  provinceName: "Hồ Chí Minh",
  districtName: null as string | null,
  wardName: "Phường Bến Thành",
  streetLine: "1 Lê Duẩn",
  isNewFormat: true,
};

async function main() {
  console.log("\n── Hãng nào đang bấm được ──────────────────────────\n");
  for (const c of availableCarriers()) {
    const mark = c.ready ? "✓" : "✗";
    const missing = c.missing.length ? `  (thiếu: ${c.missing.join(", ")})` : "";
    console.log(`  ${mark} ${c.name.padEnd(9)} ${c.label}${missing}`);
  }

  const arg = process.argv[2] ?? config.defaultCarrier;

  // "all" kiểm MỌI hãng đã khai khoá. Hữu ích lúc vừa nhận khoá của
  // một hãng mới: biết ngay bảng endpoint dựng theo tài liệu có khớp
  // thực tế không, thay vì phát hiện lúc đang đẩy đơn thật.
  const carriers =
    arg === "all"
      ? availableCarriers()
          .filter((c) => c.ready)
          .map((c) => c.name)
      : [arg];

  let allPassed = true;
  for (const carrierToCheck of carriers) {
    if (!(await checkCarrier(carrierToCheck))) allPassed = false;
  }
  if (!allPassed) process.exitCode = 1;
}

async function checkCarrier(carrierToCheck: string): Promise<boolean> {
  console.log(`\n── Gọi thử hãng "${carrierToCheck}" ────────────────────────\n`);

  let carrier;
  try {
    carrier = getCarrier(carrierToCheck);
  } catch (err) {
    if (err instanceof CarrierNotConfiguredError) {
      console.log(`  ✗ Chưa khai khoá. Điền vào .env: ${err.missing.join(", ")}`);
      return false;
    }
    throw err;
  }

  if (!carrier.supportsApi) {
    console.log("  — Hãng này không có API để gọi (shop tự giao).\n");
    return;
  }

  const shapes = [
    { name: "2 cấp (sau sáp nhập)", to: RECIPIENT },
    {
      name: "3 cấp (kiểu cũ)   ",
      to: { ...RECIPIENT, districtName: "Quận 1", isNewFormat: false },
    },
  ];

  let anyRunning = false;

  for (const k of shapes) {
    try {
      const quote = await carrier.quoteFee({
        to: k.to,
        weightGram: 600,
        lengthCm: 20,
        widthCm: 15,
        heightCm: 10,
        codAmount: "0",
        insuranceValue: "0",
      });
      anyRunning = true;
      const fee = Number(quote.fee).toLocaleString("vi-VN");
      const eta = quote.etaText ? ` · ${quote.etaText}` : "";
      console.log(`  ✓ ${k.name}  cước ${fee} đ · dịch vụ ${quote.serviceCode}${eta}`);
    } catch (err) {
      const reasonText =
        err instanceof CarrierRejectedError ? err.reason : (err as Error).message;
      console.log(`  ✗ ${k.name}  ${reasonText}`);
    }
  }

  if (anyRunning) {
    console.log(
      `\n  Cấu hình đạt. Đổi SHIPPING_CARRIER=${carrierToCheck} trong .env để dùng thật.\n`
    );
    return true;
  } else {
    console.log(
      "\n  Chưa gọi được. Đọc kỹ câu lỗi của kiểu 3 cấp — nó thường nói\n" +
        "  đúng vấn đề hơn kiểu 2 cấp, vì danh mục 2 cấp nhiều hãng chưa\n" +
        "  cập nhật nên báo lỗi trỏ nhầm hướng.\n"
    );
    return false;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
