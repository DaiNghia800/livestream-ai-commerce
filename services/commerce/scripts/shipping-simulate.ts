/**
 * Đẩy một vận đơn đi hết hành trình, bằng cách tự bắn webhook.
 *
 *   npm run shipping:simulate -- L8MDMR
 *   npm run shipping:simulate -- L8MDMR picked delivered
 *   npm run shipping:simulate -- GS8KKMOYV8 --cod
 *
 * ── VÌ SAO CẦN ──
 *
 * Sandbox của hãng KHÔNG tự chạy. Đã đo trên GHN: token của shop chỉ
 * được cấp hai lệnh đổi trạng thái là `storing` và `cancel`; `picked`,
 * `delivering`, `delivered` đều trả "Không tìm thấy permission command".
 * Nghĩa là ngồi chờ sandbox giao hàng thì chờ mãi mãi.
 *
 * Nên muốn xem trọn chuỗi — trừ tồn lúc lấy hàng, hoàn tất lúc giao,
 * ghi tiền COD lúc hãng chuyển về — thì phải tự đóng vai hãng.
 *
 * ── ĐÂY KHÔNG PHẢI ĐƯỜNG TẮT ──
 *
 * Script gọi vào ĐÚNG endpoint webhook mà hãng thật gọi, ký đúng cách
 * hãng ký, nên đi qua đủ ba lớp bảo vệ: xác thực nguồn, chống trùng,
 * và chặn lùi trạng thái. Không có cửa sau nào được mở thêm cho nó.
 */

import crypto from "crypto";
import pg from "pg";
import { config } from "../src/config.js";

/** Chặng mặc định của một đơn giao thành công, theo mã của từng hãng. */
const JOURNEYS: Record<string, string[]> = {
  ghn: ["picked", "delivering", "delivered"],
  // 903 lấy hàng → 904 đang giao → 905 giao xong.
  // KHÔNG phải 906: đó là giao THẤT BẠI.
  goship: ["903", "904", "905"],
};

/** Mốc "hãng đã chuyển tiền thu hộ về tài khoản shop". */
const COD_CHECKPOINT: Record<string, string> = { ghn: "cod", goship: "911" };

interface Shipment {
  carrier: string;
  tracking_code: string;
  client_order_code: string;
  cod_amount: string;
  order_code: string;
  order_status: string;
}

function payloadBody(
  carrier: string,
  shipment: Shipment,
  status: string,
  order: number
): Record<string, unknown> {
  const at = new Date(Date.now() + order * 1000);

  if (carrier === "ghn") {
    const isCod = status === COD_CHECKPOINT.ghn;
    return {
      Type: status,
      Status: isCod ? "delivered" : status,
      OrderCode: shipment.tracking_code,
      ClientOrderCode: shipment.client_order_code,
      Time: at.toISOString(),
      Description: `Giả lập mốc ${status}`,
      ...(isCod
        ? {
            CODAmount: Number(shipment.cod_amount),
            // Ngày chuyển tiền tham gia mã đối soát, nên phải CỐ ĐỊNH
            // theo vận đơn chứ không theo lúc chạy script — nếu không
            // chạy hai lần là ghi nhận tiền hai lần.
            CODTransferDate: "2026-01-01",
          }
        : {}),
    };
  }

  // Goship: mã của họ nằm ở `id`, còn `code` là mã HTTP.
  return {
    id: shipment.tracking_code,
    code: 200,
    status: Number(status),
    shipment_status: Number(status),
    metadata: shipment.client_order_code,
    update_time: Math.floor(at.getTime() / 1000),
    status_text: `Giả lập mốc ${status}`,
    ...(status === COD_CHECKPOINT.goship ? { cod: Number(shipment.cod_amount) } : {}),
  };
}

function authHeaders(carrier: string, body: string): Record<string, string> {
  if (carrier === "ghn") {
    // GHN không ký gói tin; bí mật nằm ở header khai lúc đăng ký.
    return { "x-webhook-secret": config.ghn.webhookSecret };
  }
  // Goship ký HMAC-SHA256 trên thân NGUYÊN BẢN, mã hoá base64.
  const secret = config.goship.webhookSecret || config.goship.clientSecret;
  return {
    "x-goship-hmac-sha256": crypto
      .createHmac("sha256", secret)
      .update(body)
      .digest("base64"),
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const trackingCode = args.find((x) => !x.startsWith("--"));
  const withCod = args.includes("--cod");
  const legs = args.filter((x) => x !== trackingCode && !x.startsWith("--"));

  if (!trackingCode) {
    console.error(
      "Thiếu mã vận đơn.\n" +
        "  npm run shipping:simulate -- <mã> [chặng...] [--cod]"
    );
    process.exit(1);
  }

  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  const { rows } = await pool.query<Shipment>(
    `SELECT s.carrier, s.tracking_code, s.client_order_code, s.cod_amount,
            o.order_code, o.status AS order_status
       FROM shipments s JOIN orders o ON o.id = s.order_id
      WHERE s.tracking_code = $1`,
    [trackingCode]
  );

  const shipment = rows[0];
  if (!shipment) {
    console.error(`Không có vận đơn nào mang mã "${trackingCode}".`);
    await pool.end();
    process.exit(1);
  }

  if (!JOURNEYS[shipment.carrier]) {
    console.error(
      `Hãng "${shipment.carrier}" không nhận webhook.\n` +
        `  - "self" (shop tự giao): bấm tay trên màn chi tiết vận đơn.\n` +
        `  - "mock": hãng giả tự chạy, không cần giả lập.`
    );
    await pool.end();
    process.exit(1);
  }

  const step = legs.length > 0 ? legs : [...JOURNEYS[shipment.carrier]];
  if (withCod) step.push(COD_CHECKPOINT[shipment.carrier]);

  console.log(
    `\n${shipment.tracking_code} (${shipment.carrier}) — đơn ${shipment.order_code}` +
      ` đang ${shipment.order_status}\n`
  );

  for (const [i, status] of step.entries()) {
    const body = JSON.stringify(payloadBody(shipment.carrier, shipment, status, i));
    const res = await fetch(
      `${config.publicBaseUrl}/api/webhooks/shipping/${shipment.carrier}`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...authHeaders(shipment.carrier, body),
        },
        body,
      }
    );
    const reply = (await res.json().catch(() => ({}))) as {
      result?: string;
      status?: string;
    };
    const place = res.status < 300;
    console.log(
      `  ${place ? "✓" : "✗"} ${status.padEnd(12)} HTTP ${res.status}` +
        `  ${reply.result ?? ""} ${reply.status ?? ""}`
    );
  }

  const after = await pool.query<{ order_status: string; shipment_status: string }>(
    `SELECT o.status AS order_status, s.status AS shipment_status
       FROM shipments s JOIN orders o ON o.id = s.order_id
      WHERE s.tracking_code = $1`,
    [trackingCode]
  );
  console.log(
    `\nKết quả: vận đơn ${after.rows[0].shipment_status}, đơn hàng ${after.rows[0].order_status}\n`
  );

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
