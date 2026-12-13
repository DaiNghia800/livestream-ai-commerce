/**
 * Truy vấn bảng orders / order_items / reservations / outbox_events.
 *
 * Giống inventory.repository: nhận `PoolClient`, không hàm nào tự COMMIT.
 */

import {
  SQL_DELIVERY_ADDRESS,
  SQL_RECIPIENT_PHONE,
  SQL_RECIPIENT_NAME,
} from "../../shipping/repositories/shipment.repository.js";
import crypto from "crypto";
import type { PoolClient } from "pg";
import type { Order, OrderSource } from "../types/order.types.js";

export interface InsertOrderDto {
  customerId: string;
  merchantId: string;
  livestreamId: string | null;
  source: OrderSource;
  idempotencyKey: string;
  /** BẪY-08: khách rủi ro cao thì module thanh toán không được cho COD. */
  codBlocked?: boolean;
}

/**
 * Tra khoá chống trùng.
 *
 * Đọc từ bảng order_idempotency_keys chứ không phải cột trên orders:
 * khi gộp đơn, nhiều khoá khác nhau cùng trỏ về một đơn, mà cột trên
 * orders chỉ giữ được khoá của request đầu tiên.
 */
export async function findOrderIdByIdempotencyKey(
  client: PoolClient,
  customerId: string,
  key: string
): Promise<string | null> {
  return (await findIdempotencyRecord(client, customerId, key))?.orderId ?? null;
}

/**
 * Như trên nhưng kèm vân tay nội dung — phục vụ ca #9.
 *
 * `requestHash` NULL với các dòng tạo trước migration 009. Coi như
 * hợp lệ thay vì chặn: khoá cũ không có gì để so, mà chặn chúng nghĩa
 * là mọi đơn đang chạy dở lúc deploy đều hỏng.
 */
export async function findIdempotencyRecord(
  client: PoolClient,
  customerId: string,
  key: string
): Promise<{ orderId: string; requestHash: string | null } | null> {
  const result = await client.query<{
    order_id: string;
    request_hash: string | null;
  }>(
    `SELECT order_id, request_hash FROM order_idempotency_keys
      WHERE customer_id = $1 AND idempotency_key = $2`,
    [customerId, key]
  );
  const row = result.rows[0];
  return row ? { orderId: row.order_id, requestHash: row.request_hash } : null;
}

/**
 * Vân tay của nội dung request.
 *
 * Chuẩn hoá trước khi băm, nếu không thì cùng một đơn gửi lại với các
 * dòng đảo thứ tự sẽ bị coi là nội dung khác và nhận 422 oan:
 *   - sắp dòng theo skuId
 *   - chỉ lấy những trường thật sự định nghĩa đơn hàng
 */
export function fingerprintDraftRequest(params: {
  customerId: string;
  merchantId: string;
  livestreamId: string | null;
  lines: Array<{ skuId: string; quantity: number }>;
}): string {
  const canonical = JSON.stringify({
    customerId: params.customerId,
    merchantId: params.merchantId,
    livestreamId: params.livestreamId,
    lines: [...params.lines]
      .map((l) => ({ skuId: l.skuId, quantity: l.quantity }))
      .sort((a, b) => a.skuId.localeCompare(b.skuId)),
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

/**
 * Ghi nhận request này đã được xử lý và góp vào đơn nào.
 *
 * ON CONFLICT DO NOTHING để hai request song song cùng khoá không làm
 * vỡ transaction — kẻ thua sẽ thấy bản ghi của kẻ thắng ở lần tra sau.
 */
export async function recordIdempotencyKey(
  client: PoolClient,
  params: {
    customerId: string;
    key: string;
    orderId: string;
    requestHash?: string | null;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO order_idempotency_keys
         (customer_id, idempotency_key, order_id, request_hash)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (customer_id, idempotency_key) DO NOTHING`,
    [params.customerId, params.key, params.orderId, params.requestHash ?? null]
  );
}

/**
 * Ca #22: phiên live có đang nhận đơn không.
 *
 * Bình luận đến muộn vài giây sau khi host tắt sóng là chuyện thường.
 * Nhận đơn vào phiên đã đóng thì shop không thấy nó ở đâu — màn hình
 * phiên đã chốt sổ — và hàng bị giam tới hết TTL.
 *
 * Trả null khi không có phiên nào mang id đó.
 */
export async function readLivestreamStatus(
  client: PoolClient,
  livestreamId: string
): Promise<string | null> {
  const result = await client.query<{ status: string }>(
    `SELECT status FROM livestreams WHERE id = $1`,
    [livestreamId]
  );
  return result.rows[0]?.status ?? null;
}

/**
 * Tìm đơn nháp đang mở của khách trong phiên, KHOÁ dòng lại.
 *
 * "Đang mở" = DRAFT hoặc PENDING_CONFIRMATION (đã mở link/giỏ nhưng
 * chưa xác nhận). Khách mở giỏ xem rồi chốt thêm mã thì mã đó phải vào
 * cùng giỏ, không đẻ đơn thứ hai.
 *
 * `FOR UPDATE` là bắt buộc: hai bình luận của cùng một khách đến gần
 * như đồng thời sẽ cùng tìm thấy đơn này: khoá dòng buộc chúng xếp hàng
 * để cộng dồn tuần tự, thay vì cùng ghi rồi mất một bên.
 *
 * Chỉ gộp trong phạm vi một phiên live. Đơn không gắn phiên
 * (livestreamId = null) thì mỗi request một đơn riêng — gộp các lần mua
 * rời rạc ngoài phiên lại với nhau là sai nghiệp vụ.
 */
export async function findOpenDraftForUpdate(
  client: PoolClient,
  params: { customerId: string; livestreamId: string }
): Promise<{ id: string } | null> {
  const result = await client.query<{ id: string }>(
    `SELECT id FROM orders
      WHERE customer_id = $1 AND livestream_id = $2
        AND status IN ('DRAFT', 'PENDING_CONFIRMATION')
      FOR UPDATE`,
    [params.customerId, params.livestreamId]
  );
  return result.rows[0] ?? null;
}

/**
 * Tạo đơn nháp mới, sinh mã đơn đọc được và token xác nhận.
 *
 * Mã đơn dạng LIVE-20261008-a1b2c3: phần ngày để shop đọc trên live,
 * phần đuôi lấy từ chính UUID nên không cần bộ đếm riêng và không bao
 * giờ đụng nhau giữa các request song song.
 *
 * KHÔNG có hạn giữ: đơn nháp không giữ tồn nên không có gì để hết hạn.
 *
 * `ON CONFLICT DO NOTHING` nhắm vào index riêng phần uq_orders_open_draft:
 * nếu khách đã có đơn nháp đang mở trong phiên này thì KHÔNG tạo thêm,
 * trả về null để người gọi chuyển sang gộp vào đơn cũ.
 *
 * Với đơn không gắn phiên (livestreamId = null) thì mệnh đề này không
 * bao giờ kích hoạt, vì Postgres coi các giá trị NULL là khác nhau.
 */
export async function insertOrder(
  client: PoolClient,
  dto: InsertOrderDto
): Promise<{ id: string; orderCode: string; confirmToken: string } | null> {
  const result = await client.query<{
    id: string;
    order_code: string;
    confirm_token: string;
  }>(
    `WITH new_order AS (SELECT gen_random_uuid() AS id)
     INSERT INTO orders (
         id, order_code, customer_id, merchant_id, livestream_id,
         source, idempotency_key, status, confirm_token, cod_blocked
     )
     SELECT
         id,
         'LIVE-' || to_char(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYYMMDD')
                 || '-' || substring(replace(id::text, '-', '') FROM 1 FOR 6),
         $1, $2, $3, $4, $5, 'DRAFT', $6, $7
     FROM new_order
     ON CONFLICT (livestream_id, customer_id)
         WHERE status IN ('DRAFT', 'PENDING_CONFIRMATION') DO NOTHING
     RETURNING id, order_code, confirm_token`,
    [
      dto.customerId,
      dto.merchantId,
      dto.livestreamId,
      dto.source,
      dto.idempotencyKey,
      crypto.randomBytes(32).toString("base64url"),
      dto.codBlocked ?? false,
    ]
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    orderCode: row.order_code,
    confirmToken: row.confirm_token,
  };
}

export async function findSellableSku(
  client: PoolClient,
  skuId: string
): Promise<{ id: string; price: string } | null> {
  const result = await client.query<{ id: string; price: string }>(
    `SELECT id, price FROM product_skus WHERE id = $1 AND status = 'active'`,
    [skuId]
  );
  return result.rows[0] ?? null;
}

/**
 * Thêm dòng hàng. Cùng SKU thì CỘNG DỒN chứ không tạo dòng mới.
 *
 * ON CONFLICT ở đây là nền cho tính năng gộp đơn: bình luận thứ hai
 * cùng mã sẽ cộng vào dòng cũ thay vì đẻ thêm dòng trùng.
 */
export async function upsertOrderItem(
  client: PoolClient,
  params: {
    orderId: string;
    skuId: string;
    quantity: number;
    requestedQty: number;
    unitPrice: string;
    sourceCommentId?: string | null;
  }
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO order_items (
         order_id, sku_id, quantity, requested_qty,
         is_partial, unit_price, source_comment_id
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (order_id, sku_id) DO UPDATE
        SET quantity      = order_items.quantity + EXCLUDED.quantity,
            requested_qty = order_items.requested_qty + EXCLUDED.requested_qty,
            is_partial    = order_items.is_partial OR EXCLUDED.is_partial
     RETURNING id`,
    [
      params.orderId,
      params.skuId,
      params.quantity,
      params.requestedQty,
      params.quantity < params.requestedQty,
      params.unitPrice,
      params.sourceCommentId ?? null,
    ]
  );
  return result.rows[0].id;
}

/**
 * Tạo hoặc cộng dồn lượt giữ hàng.
 *
 * Chỉ được gọi lúc khách XÁC NHẬN đơn — đơn nháp không có lượt giữ.
 *
 * Index uq_reservations_active_hold chỉ cho phép MỘT lượt giữ HOLDING
 * trên mỗi dòng hàng, nên nếu dòng này đã có lượt giữ đang sống thì
 * cộng vào chứ không chèn thêm — chèn mới là vi phạm index và vỡ
 * transaction.
 *
 * Mệnh đề ON CONFLICT phải chép ĐÚNG predicate của index, kể cả vế
 * `order_item_id IS NOT NULL`. Postgres chỉ suy ra được index khi điều
 * kiện ở đây bao hàm điều kiện của index; thiếu một vế là lỗi
 * "no unique or exclusion constraint matching the ON CONFLICT
 * specification" ngay lúc chạy, không phải lúc biên dịch.
 */
export async function upsertReservation(
  client: PoolClient,
  params: { orderId: string; orderItemId: string; skuId: string; quantity: number }
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO reservations (order_id, order_item_id, sku_id, quantity)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (order_item_id) WHERE status = 'HOLDING' AND order_item_id IS NOT NULL
     DO UPDATE SET quantity = reservations.quantity + EXCLUDED.quantity
     RETURNING id`,
    [params.orderId, params.orderItemId, params.skuId, params.quantity]
  );
  return result.rows[0].id;
}

/**
 * Ghi sự kiện CÙNG transaction với thay đổi nghiệp vụ.
 *
 * Đây là điểm mấu chốt của transactional outbox: đơn và sự kiện cùng
 * sống hoặc cùng chết, không bao giờ lệch nhau.
 */
export async function appendOutboxEvent(
  client: PoolClient,
  params: { aggregateId: string; eventType: string; payload: unknown }
): Promise<void> {
  await client.query(
    `INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload)
     VALUES ('order', $1, $2, $3::jsonb)`,
    [params.aggregateId, params.eventType, JSON.stringify(params.payload)]
  );
}

/**
 * Phát sự kiện tồn kho cho mọi SKU trong đơn.
 *
 * Màn hình shop cần biết "còn bán được bao nhiêu", mà con số đó chỉ
 * đổi khi held_quantity hoặc on_hand_quantity đổi — tức là ở các bước
 * giữ hàng, trả hàng và xuất kho. Sự kiện order.* không mang thông tin
 * này nên UI không thể tự suy ra.
 *
 * Gửi TRẠNG THÁI HIỆN TẠI chứ không gửi mức chênh. Publisher chỉ bảo
 * đảm at-least-once và không bảo đảm thứ tự, nên nếu gửi mức chênh thì
 * một gói trùng hay một gói đến muộn sẽ làm con số bên nhận sai vĩnh
 * viễn. Với trạng thái thì gói đến sau cùng luôn đúng.
 *
 * Gọi trong CÙNG transaction với thay đổi tồn, và gọi SAU khi đã thay
 * đổi xong — hàm đọc thẳng bảng inventory nên gọi sớm sẽ chụp nhầm số
 * cũ.
 */
export async function appendInventoryChangedEvents(
  client: PoolClient,
  params: { orderId: string; reason: string }
): Promise<void> {
  await client.query(
    `INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload)
     SELECT 'inventory', inv.sku_id, 'inventory.changed',
            jsonb_build_object(
                'skuId',    inv.sku_id::text,
                'onHand',   inv.on_hand_quantity,
                'held',     inv.held_quantity,
                'sellable', inv.on_hand_quantity - inv.held_quantity,
                'reason',   $2::text,
                'orderId',  $1::uuid
            )
       FROM inventory inv
      WHERE inv.sku_id IN (
            SELECT DISTINCT sku_id FROM order_items WHERE order_id = $1
      )`,
    [params.orderId, params.reason]
  );
}

/**
 * BẪY-07: áp lại giá tốt nhất lúc khách xác nhận.
 *
 * Giá trong phiên live hay đổi — flash sale 10 phút cuối là chuyện
 * thường. Khách chốt lúc đầu phiên rồi xác nhận lúc cuối phiên mà vẫn
 * phải trả giá cũ thì họ sẽ huỷ đơn rồi chốt lại, và lần chốt lại đó
 * có thể không còn hàng.
 *
 * LEAST chứ không phải lấy thẳng giá hiện tại: giá TĂNG giữa chừng thì
 * khách đã chốt phải được giữ giá cũ. Chính sách là "giá tốt nhất
 * trong phiên", không phải "giá tại thời điểm xác nhận".
 *
 * Trigger trg_order_items_recalc_total tự tính lại total_amount, nên ở
 * đây không đụng gì tới bảng orders.
 */
export async function applyBestPrice(
  client: PoolClient,
  orderId: string
): Promise<number> {
  const result = await client.query(
    `UPDATE order_items oi
        SET unit_price = LEAST(oi.unit_price, s.price)
       FROM product_skus s
      WHERE s.id = oi.sku_id
        AND oi.order_id = $1
        AND s.price < oi.unit_price`,
    [orderId]
  );
  return result.rowCount ?? 0;
}

/**
 * Số món và tiền hàng của đơn NẾU áp giá tốt nhất ngay bây giờ.
 *
 * Chỉ đọc, cùng công thức LEAST với applyBestPrice. Dùng để báo giá
 * vận chuyển TRƯỚC khi mở transaction xác nhận: gọi hãng mất tới vài
 * giây, không được ôm kết nối và khoá dòng đơn trong lúc chờ. Trong
 * transaction, applyBestPrice chạy thật rồi đối chiếu lại với số này.
 */
export async function previewGoodsAtBestPrice(
  client: PoolClient,
  orderId: string
): Promise<{ itemCount: number; goodsAmount: string }> {
  const result = await client.query<{ itemCount: number; goodsAmount: string }>(
    `SELECT COALESCE(SUM(oi.quantity), 0)::int AS "itemCount",
            COALESCE(SUM(oi.quantity * LEAST(oi.unit_price, COALESCE(s.price, oi.unit_price))), 0)::text
              AS "goodsAmount"
       FROM order_items oi
       LEFT JOIN product_skus s ON s.id = oi.sku_id
      WHERE oi.order_id = $1`,
    [orderId]
  );
  return result.rows[0];
}

/**
 * BẪY-10: tìm thứ khách đang chốt dở trong phiên để huỷ theo ý họ.
 *
 * Khách gõ "thôi k lấy nữa" thì đóng đơn nháp của họ ngay, và trả tồn
 * của đề nghị đang chờ duyệt (nhánh duy nhất còn giữ tồn trước khi
 * xác nhận). Trả cả hai loại: khách không biết bình luận trước của
 * mình rơi vào nhánh nào, và cũng không cần biết.
 *
 * Chỉ lấy đơn CHƯA xác nhận. Huỷ đơn đã xác nhận là việc của shop,
 * không phải của một câu bình luận mà AI có thể đọc sai.
 */
export async function findCancellableInSession(
  client: PoolClient,
  params: { customerId: string; livestreamId: string }
): Promise<{ orderIds: string[]; purchaseRequestIds: string[] }> {
  const orders = await client.query<{ id: string }>(
    `SELECT id FROM orders
      WHERE customer_id = $1 AND livestream_id = $2
        AND status IN ('DRAFT', 'PENDING_CONFIRMATION')
      ORDER BY created_at DESC`,
    [params.customerId, params.livestreamId]
  );

  const requests = await client.query<{ id: string }>(
    `SELECT id FROM purchase_requests
      WHERE customer_id = $1 AND livestream_id = $2 AND status = 'PENDING'
      ORDER BY created_at DESC`,
    [params.customerId, params.livestreamId]
  );

  return {
    orderIds: orders.rows.map((r) => r.id),
    purchaseRequestIds: requests.rows.map((r) => r.id),
  };
}

/** Đọc lại đơn sau khi ghi, để trả về đúng những gì database đang có. */
export async function loadOrder(
  client: PoolClient,
  orderId: string
): Promise<Order> {
  const orderResult = await client.query(
    `SELECT o.id,
            o.order_code    AS "orderCode",
            o.customer_id   AS "customerId",
            o.merchant_id   AS "merchantId",
            o.livestream_id AS "livestreamId",
            o.status,
            o.cancel_reason AS "cancelReason",
            o.source,
            o.total_amount  AS "totalAmount",
            o.shipping_carrier      AS "shippingCarrier",
            o.shipping_service_code AS "shippingServiceCode",
            o.shipping_fee::text    AS "shippingFee",
            o.held_until    AS "heldUntil",
            o.confirm_token AS "confirmToken",
            ${SQL_RECIPIENT_NAME}  AS "recipientName",
            ${SQL_RECIPIENT_PHONE}  AS "recipientPhone",
            ${SQL_DELIVERY_ADDRESS}    AS "shippingAddress",
            (a.normalized_at IS NOT NULL) AS "addressNormalized",
            l.title         AS "livestreamTitle",
            o.created_at    AS "createdAt"
       FROM orders o
       LEFT JOIN addresses a   ON a.id = o.address_id
       LEFT JOIN livestreams l ON l.id = o.livestream_id
      WHERE o.id = $1`,
    [orderId]
  );

  const itemsResult = await client.query(
    `SELECT oi.id,
            oi.sku_id        AS "skuId",
            s.sku_code      AS "skuCode",
            s.variant_name  AS "variantName",
            p.name          AS "productName",
            quantity,
            requested_qty AS "requestedQty",
            is_partial    AS "isPartial",
            unit_price    AS "unitPrice",
            -- Ảnh ĐẠI DIỆN của chính biến thể nếu có, không thì lùi
            -- về ảnh của sản phẩm. Khách chốt "áo trắng size M" mà
            -- màn xác nhận hiện ảnh áo đen là họ tưởng shop gửi nhầm.
            (SELECT img.url FROM product_images img
              WHERE img.sku_id = s.id OR img.product_id = p.id
              ORDER BY (img.sku_id = s.id) DESC, img.is_primary DESC,
                       img.sort_order
              LIMIT 1) AS "imageUrl",
            -- Bình luận gốc đã sinh ra dòng này. Đây là bằng chứng
            -- AI đọc đúng ý khách, và là thứ khách nhận ra ngay.
            c.content AS "sourceComment"
       FROM order_items oi
       JOIN product_skus s ON s.id = oi.sku_id
       JOIN products p ON p.id = s.product_id
       LEFT JOIN livestream_comments c ON c.id = oi.source_comment_id
      WHERE oi.order_id = $1
      ORDER BY oi.created_at`,
    [orderId]
  );

  return { ...orderResult.rows[0], items: itemsResult.rows } as Order;
}
