"use client";

/**
 * "Đơn mua" của khách — bố cục theo các sàn lớn.
 *
 * Tab theo nhóm trạng thái ở trên; mỗi đơn một thẻ: tên phiên + mã
 * đơn và nhãn trạng thái ở đầu, từng dòng hàng ở giữa, "Thành tiền"
 * và nút hành động ở chân. Đơn chờ xác nhận có nút "Xác nhận đơn" đưa
 * thẳng tới link xác nhận — khách không cần lục lại tin nhắn.
 */

import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";
import { layTokenKhach, myOrdersApi, type MyOrder } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { useDaGan } from "@/lib/use-da-gan";
import { orderStatuses, paymentStatuses, type OrderStatusKey } from "./labels";
import styles from "./customer-my-orders.module.css";

const TABS: Array<{ key: string; label: string }> = [
  { key: "", label: "Tất cả" },
  { key: "AWAITING_CONFIRMATION", label: "Chờ xác nhận" },
  { key: "AWAITING_PAYMENT", label: "Chờ thanh toán" },
  { key: "PROCESSING", label: "Đang xử lý" },
  { key: "SHIPPING", label: "Đang giao" },
  { key: "COMPLETED", label: "Hoàn thành" },
  { key: "CANCELLED", label: "Đã huỷ" },
];

const AWAITING_CONFIRMATION = new Set(["DRAFT", "PENDING_CONFIRMATION"]);

export function CustomerMyOrders() {
  const [tab, setTab] = useState("");
  const linked = useDaGan();
  const loggedIn = linked && Boolean(layTokenKhach());
  const { data, loading, error, reload } = useApi(
    () => (loggedIn ? myOrdersApi.list(tab || undefined) : Promise.resolve([] as MyOrder[])),
    [tab, loggedIn],
  );

  if (!linked) return <LoadingState />;
  if (!loggedIn) {
    return (
      <div className="state">
        <h2>Đăng nhập để xem đơn mua</h2>
        <p>Đơn mua gắn với tài khoản bạn dùng khi chốt trên phiên live.</p>
        <Link className="button button-primary" href="/login">Đăng nhập</Link>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Đơn mua</h1>

      <div className={styles.tabs} role="tablist" aria-label="Trạng thái đơn">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={styles.tab}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && !data && <LoadingState />}
      {error && (
        error.status === 401 ? (
          <div className="state">
            <h2>Phiên đăng nhập đã hết</h2>
            <p>Đăng nhập lại để xem đơn mua.</p>
            <Link className="button button-primary" href="/login">Đăng nhập</Link>
          </div>
        ) : (
          <ErrorState action={<Button onClick={reload}>Thử lại</Button>} />
        )
      )}

      {data && data.length === 0 && (
        <EmptyState
          title="Chưa có đơn hàng"
          description={tab ? "Không có đơn nào ở trạng thái này." : "Chốt đơn trên phiên live rồi quay lại đây để theo dõi."}
        />
      )}

      {data && data.length > 0 && (
        <ul className={styles.list}>
          {data.map((order) => <OrderCard key={order.id} order={order} />)}
        </ul>
      )}
    </div>
  );
}

function OrderCard({ order }: { order: MyOrder }) {
  // Với khách, "nháp" hay "chờ xác nhận" đều là một việc: bấm xác nhận.
  // "Đơn nháp" là chữ của shop, khách đọc sẽ tưởng đơn chưa được ghi.
  const label = order.status === "DRAFT"
    ? orderStatuses.PENDING_CONFIRMATION
    : orderStatuses[order.status as OrderStatusKey] ?? { label: order.status, tone: "neutral" as const };
  const awaitingConfirmation = AWAITING_CONFIRMATION.has(order.status);
  const orderLink = order.confirmToken ? `/confirm/${encodeURIComponent(order.confirmToken)}` : null;
  const itemCount = order.items.reduce((t, i) => t + i.quantity, 0);

  return (
    <li className={styles.the} data-testid="my-order-card">
      <div className={styles.cardHead}>
        <span className={styles.session}>
          {order.livestreamTitle ? `Phiên “${order.livestreamTitle}”` : "Đơn chốt live"}
          <span className={styles.orderCode}>{order.orderCode}</span>
        </span>
        <Badge tone={label.tone}>{label.label}</Badge>
      </div>

      <ul className={styles.items}>
        {order.items.map((item, i) => (
          <li key={`${order.id}-${i}`}>
            {item.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.image} src={item.imageUrl} alt="" loading="lazy" />
            ) : (
              <span className={styles.imagePlaceholder} aria-hidden="true" />
            )}
            <div className={styles.itemThan}>
              <strong>{item.productName}</strong>
              <span className="muted">
                {item.variantName ? `Phân loại: ${item.variantName} · ` : ""}{item.skuCode}
              </span>
              <span className="muted">x{item.quantity}</span>
            </div>
            <span className={styles.price}>{formatMoney(Number(item.unitPrice))}</span>
          </li>
        ))}
      </ul>

      <div className={styles.cardFooter}>
        <span className={styles.payment}>
          {order.payment
            ? `${order.payment.method === "COD" ? "Thanh toán khi nhận hàng" : "Chuyển khoản / ví"} · ${
                paymentStatuses[order.payment.status as keyof typeof paymentStatuses]?.label ?? order.payment.status
              }`
            : awaitingConfirmation ? "Chưa chọn cách thanh toán" : ""}
        </span>
        <span className={styles.total}>
          Thành tiền ({itemCount} sản phẩm): <strong>{formatMoney(Number(order.totalAmount))}</strong>
        </span>
      </div>

      <div className={styles.actions}>
        {order.shipment?.trackingToken && (
          <Link className="button button-secondary" href={`/tracking/${encodeURIComponent(order.shipment.trackingToken)}`}>
            Theo dõi vận đơn
          </Link>
        )}
        {orderLink && (
          <Link className={`button ${awaitingConfirmation ? "button-primary" : "button-secondary"}`} href={orderLink}>
            {awaitingConfirmation ? "Xác nhận đơn" : "Xem đơn"}
          </Link>
        )}
      </div>
    </li>
  );
}
