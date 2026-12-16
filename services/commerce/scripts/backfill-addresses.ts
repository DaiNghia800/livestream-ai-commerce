/**
 * Dựng bản ghi `addresses` cho những đơn chỉ có chuỗi địa chỉ cũ.
 *
 * Đơn chốt trước khi có bảng `addresses` chỉ lưu một dòng tự do
 * trong `orders.shipping_address`. Không tách ra tỉnh/phường thì
 * không đẩy sang hãng được, và màn đơn hàng treo cảnh báo "địa chỉ
 * chưa chuẩn hoá" mãi mãi.
 *
 * ── CHẠY THỬ LÀ MẶC ĐỊNH ──
 *
 *   npm run backfill:addresses            → chỉ in ra, không ghi gì
 *   npm run backfill:addresses -- --apply → mới thật sự ghi
 *
 * Backfill ghi ngay từ lần chạy đầu là cách chắc chắn nhất để phát
 * hiện lỗi tách địa chỉ SAU KHI đã sửa hỏng vài chục đơn. Nhìn bảng
 * kết quả trước, thấy hợp lý rồi mới `--apply`.
 *
 * ── KHÔNG ĐOÁN ──
 *
 * Chỉ ghi những đơn mà bộ tách tự tin hoàn toàn. Đơn còn lại được
 * liệt kê kèm lý do để shop sửa tay trên giao diện — đoán bừa một
 * địa chỉ là hàng đi lạc tỉnh mà không ai biết, vì cả người gõ lẫn
 * người giao đều thấy địa chỉ hợp lệ.
 */

import pg from "pg";
import { config } from "../src/config.js";
import {
  describeIssues,
  parseAddress,
} from "../src/modules/shipping/address/normalize-address.js";
import {
  attachAddressToOrder,
  insertAddress,
} from "../src/modules/shipping/repositories/shipment.repository.js";

const APPLY = process.argv.includes("--apply");

interface OrderToFix {
  id: string;
  order_code: string;
  status: string;
  recipient_name: string | null;
  recipient_phone: string | null;
  shipping_address: string;
}

async function main(): Promise<void> {
  const pool = new pg.Pool({ connectionString: config.databaseUrl });

  const { rows } = await pool.query<OrderToFix>(
    `SELECT id, order_code, status, recipient_name, recipient_phone,
            shipping_address
       FROM orders
      WHERE address_id IS NULL
        AND shipping_address IS NOT NULL
        AND btrim(shipping_address) <> ''
      ORDER BY created_at`
  );

  console.log(
    `\n${APPLY ? "GHI THẬT" : "CHẠY THỬ (chưa ghi gì)"} — ${rows.length} đơn chưa có bản ghi địa chỉ\n`
  );

  const broken: Array<{ orderCode: string; address: string; reason: string }> = [];
  let done = 0;

  for (const order of rows) {
    const parsed = parseAddress(order.shipping_address);

    // Thiếu tên hoặc số điện thoại thì bản ghi địa chỉ vô dụng: hãng
    // nào cũng bắt buộc hai trường này để giao và để gọi khách.
    const missingRecipient = !order.recipient_name || !order.recipient_phone;

    if (!parsed.normalized || missingRecipient) {
      broken.push({
        orderCode: order.order_code,
        address: order.shipping_address,
        reason: missingRecipient
          ? "Thiếu tên hoặc số điện thoại người nhận"
          : describeIssues(parsed.reason) +
            (parsed.provinceSuggestion ? ` → có thể là "${parsed.provinceSuggestion}"` : ""),
      });
      continue;
    }

    done += 1;
    if (!APPLY) continue;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const addressId = await insertAddress(client, {
        recipientName: order.recipient_name!,
        recipientPhone: order.recipient_phone!,
        provinceName: parsed.provinceName,
        districtName: parsed.districtName,
        wardName: parsed.wardName,
        streetLine: parsed.streetLine,
        isNewFormat: parsed.isNewFormat,
        normalizedAt: new Date(),
      });
      await attachAddressToOrder(client, order.id, addressId);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      console.error(`  ✗ ${order.order_code}: ${(err as Error).message}`);
      done -= 1;
    } finally {
      client.release();
    }
  }

  console.log(`✓ Tách được      : ${done}`);
  console.log(`✗ Phải sửa tay   : ${broken.length}\n`);

  if (broken.length > 0) {
    // Gom theo lý do: mười đơn cùng một lý do là một việc cần sửa,
    // không phải mười việc.
    const byReason = new Map<string, typeof broken>();
    for (const h of broken) {
      const existing = byReason.get(h.reason) ?? [];
      existing.push(h);
      byReason.set(h.reason, existing);
    }

    for (const [reason, list] of [...byReason].sort((a, b) => b[1].length - a[1].length)) {
      console.log(`── ${reason} (${list.length} đơn)`);
      for (const d of list.slice(0, 5)) {
        console.log(`     ${d.orderCode}  ${d.address}`);
      }
      if (list.length > 5) console.log(`     … còn ${list.length - 5} đơn nữa`);
      console.log();
    }

    console.log(
      "Những đơn này shop sửa tay trên màn chi tiết đơn — nút \"Sửa địa chỉ giao\".\n"
    );
  }

  if (!APPLY && done > 0) {
    console.log("Chạy lại kèm --apply để ghi thật.\n");
  }

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
