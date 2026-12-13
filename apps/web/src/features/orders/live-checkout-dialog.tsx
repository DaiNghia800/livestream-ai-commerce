"use client";

/**
 * Màn "Thanh toán" trong phiên live, theo đúng nhịp của TikTok Shop:
 *
 *   Chọn phân loại (sheet của trang live) → "Mua ngay" → MÀN NÀY
 *     1. Địa chỉ nhận hàng (từ sổ của tài khoản, "Thay đổi")
 *     2. Sản phẩm (ảnh, tên, phân loại, số lượng, giá)
 *     3. Vận chuyển (bảng giá theo địa chỉ, khách chọn hãng, phí vào tổng)
 *     4. Phương thức thanh toán (COD / thanh toán online)
 *     5. Lời nhắn cho shop
 *     6. Chi tiết thanh toán + thanh dưới "Tổng cộng · Đặt hàng"
 *   → Kết quả: COD = đặt hàng thành công; online = bước thanh toán.
 *
 * Đơn là đơn THẬT: từng món vào giỏ server (POST /me/cart/items, nguồn
 * BUTTON, gộp vào giỏ đang mở), rồi xác nhận một lần — tồn chỉ được giữ
 * lúc xác nhận, hết hàng thì báo rõ mã nào thiếu.
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, Package, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/format";
import {
  ApiError,
  cartApi,
  layTokenKhach,
  ordersApi,
  type CartOrder,
  type CustomerOrder,
  type UserAddress,
} from "@/lib/api";
import { useDaGan } from "@/lib/use-da-gan";
import { carrierName } from "@/features/shipping/labels";
import { readAddress } from "./address-book-dialog";
import { PaymentMethodPicker, isPriceChangedError, confirmErrorMessage, type PaymentMethod } from "./checkout-parts";
import { DeliveryAddressPicker } from "./delivery-address-picker";
import { ShippingPickerBlock, shippingFeeText, useShippingPicker } from "./shipping-picker";
import { CustomerBankTransfer } from "./customer-bank-transfer";
import { CustomerOnlinePayment } from "./customer-online-payment";
import styles from "./live-checkout-dialog.module.css";

export interface LiveCheckoutLine {
  skuId?: string;
  skuCode?: string;
  serverItemId?: string;
  serverSyncedQty?: number;
  name: string;
  variantLabel?: string | null;
  quantity: number;
  price: number;
  imageUrl?: string | null;
}

export interface LiveCheckoutResult {
  orderCode: string;
  method: PaymentMethod;
  /** Khách muốn bắn thông báo chốt đơn lên chat của phiên. */
  thongBaoChat: boolean;
  order: CustomerOrder;
}

export function LiveCheckoutDialog({
  open,
  livestreamId,
  shopName,
  lines,
  onClose,
  onPlaced,
}: {
  open: boolean;
  /** UUID phiên thật; null = phiên demo, không đặt hàng thật được. */
  livestreamId: string | null;
  shopName?: string;
  lines: LiveCheckoutLine[];
  onClose: () => void;
  onPlaced?: (result: LiveCheckoutResult) => void;
}) {
  const linked = useDaGan();
  const loggedIn = linked && Boolean(layTokenKhach());

  const [address, setAddress] = useState<UserAddress | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("COD");
  const [messageError, setMessageError] = useState("");
  const [notifyInChat, setNotifyInChat] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Giỏ server đã tạo ở lần bấm Đặt hàng trước mà xác nhận hỏng (phí đổi,
  // hết hàng…): lần sau dùng lại token, không thêm món vào giỏ lần nữa.
  const [cartToken, setCartToken] = useState<string | null>(null);
  const [result, setResult] = useState<{
    order: CustomerOrder;
    token: string;
    method: PaymentMethod;
  } | null>(null);

  // Đơn online nằm ở AWAITING_PAYMENT cho tới khi tiền về: hỏi lại server
  // để tiêu đề và nội dung chỉ nói "thành công" khi thật sự thành công.
  const currentOrder = useOrderStatus(
    result?.token ?? "",
    result?.method === "ONLINE",
    result?.order ?? null
  );

  // Đóng là xoá kết quả/lỗi, để lần mở sau (món khác) bắt đầu từ bước thanh toán.
  function close() {
    setResult(null);
    setError("");
    setBusy(false);
    setCartToken(null);
    onClose();
  }

  const goodsTotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const itemCount = lines.reduce((s, l) => s + l.quantity, 0);

  // Bảng giá vận chuyển theo địa chỉ đang chọn. Đơn chưa có trên server
  // (món chỉ vào giỏ lúc bấm Đặt hàng) nên hỏi bằng số món + tiền hàng;
  // lúc xác nhận server báo giá lại trên đơn thật và từ chối nếu lệch.
  const ship = useShippingPicker(
    open && address && livestreamId && lines.length > 0
      ? () =>
          ordersApi.shippingOptionsForCart({
            provinceName: address.provinceName,
            wardCode: address.wardCode,
            streetLine: address.streetLine,
            paymentMethod: method,
            itemCount,
            goodsAmount: String(goodsTotal),
          })
      : null,
    [open, livestreamId, address?.provinceName, address?.wardCode, address?.streetLine, method, itemCount, goodsTotal],
  );
  const grandTotal = goodsTotal + ship.shippingFee;
  const canPlace =
    loggedIn && Boolean(livestreamId) && Boolean(address) && lines.length > 0 && !busy && !ship.loadingFee;

  async function placeOrder() {
    if (!canPlace || !livestreamId || !address) return;
    setBusy(true);
    setError("");
    let cart: CartOrder | null = null;
    try {
      let token = cartToken;
      if (!token) {
        for (const line of lines) {
          const syncedQty = line.serverSyncedQty ?? 0;
          if (syncedQty > 0) {
            if (line.quantity > syncedQty) {
              cart = await cartApi.addItem({
                livestreamId,
                skuId: line.skuId,
                skuCode: line.skuCode,
                quantity: line.quantity - syncedQty,
              });
            } else if (line.quantity < syncedQty && line.serverItemId) {
              cart = await cartApi.setQuantity(line.serverItemId, line.quantity);
            }
          } else {
            cart = await cartApi.addItem({
              livestreamId,
              skuId: line.skuId,
              skuCode: line.skuCode,
              quantity: line.quantity,
            });
          }
        }
        let nextToken = cart?.confirmToken ?? null;
        if (!nextToken) {
          cart = await cartApi.get(livestreamId);
          nextToken = cart?.confirmToken ?? null;
        }
        token = nextToken;
        if (!cart || !token) throw new Error("Không tạo được giỏ hàng.");
        setCartToken(token);
      }
      const order = await ordersApi.confirm(token, {
        recipientName: address.recipientName,
        recipientPhone: address.recipientPhone,
        provinceName: address.provinceName,
        wardCode: address.wardCode,
        streetLine: address.streetLine,
        note: messageError.trim() || undefined,
        paymentMethod: method,
        // Đúng giá khách đang thấy; server đối chiếu, lệch thì 409.
        shippingOption: ship.choice,
      });
      setResult({ order, token, method });
      onPlaced?.({ orderCode: order.orderCode, method, thongBaoChat: notifyInChat, order });
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "Phiên đăng nhập đã hết hạn. Đăng nhập lại rồi đặt hàng tiếp."
          : confirmErrorMessage(err, cart?.items ?? [])
      );
      // Phí hãng vừa đổi: nạp bảng giá mới để khách chọn lại rồi bấm tiếp.
      if (isPriceChangedError(err)) ship.reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={result && currentOrder ? resultTitle(currentOrder, result.method) : "Thanh toán"}
      size="lg"
      footer={null}
    >
      <div className={styles.frame} data-testid="live-checkout">
        {result && currentOrder ? (
          <ResultView order={currentOrder} method={result.method} token={result.token} address={address} onClose={close} />
        ) : (
          <>
            <div className={styles.than}>
              {!loggedIn && (
                <div className="notice notice-warning" role="status">
                  <p>Đăng nhập để đặt hàng và dùng sổ địa chỉ của bạn.</p>
                  <Link className="button button-primary" href="/login">Đăng nhập</Link>
                </div>
              )}
              {loggedIn && !livestreamId && (
                <div className="notice notice-warning" role="status">
                  <p>Phiên này là phiên demo, chưa nối với shop thật nên không đặt hàng được.</p>
                </div>
              )}

              {/* 1. Địa chỉ nhận hàng */}
              {loggedIn && (
                <section className={styles.block}>
                  <DeliveryAddressPicker onChange={setAddress} />
                </section>
              )}

              {/* 2. Sản phẩm */}
              <section className={styles.block}>
                {shopName && <h3 className={styles.title}>{shopName}</h3>}
                <ul className={styles.list}>
                  {lines.map((l, i) => (
                    <li key={`${l.skuId ?? l.skuCode ?? l.name}-${i}`} className={styles.lineItem}>
                      {l.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className={styles.image} src={l.imageUrl} alt="" />
                      ) : (
                        <span className={styles.imagePlaceholder} aria-hidden="true"><Package size={22} /></span>
                      )}
                      <div className={styles.lineItemBody}>
                        <strong>{l.name}</strong>
                        {l.variantLabel && <span className="muted">{l.variantLabel}</span>}
                        <span className={styles.priceNumber}>
                          <span>{formatMoney(l.price)}</span>
                          <span>×{l.quantity}</span>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              {/* 3. Vận chuyển: khách chọn hãng, phí vào tổng ngay */}
              <section className={styles.block}>
                <h3 className={styles.title}><Truck size={16} aria-hidden="true" /> Vận chuyển</h3>
                {loggedIn && livestreamId ? (
                  <ShippingPickerBlock ship={ship} />
                ) : (
                  <p className="muted">Đăng nhập và chọn địa chỉ để xem phí vận chuyển.</p>
                )}
              </section>

              {/* 4. Phương thức thanh toán */}
              <section className={styles.block}>
                <h3 className={styles.title}>Phương thức thanh toán</h3>
                <div className={styles.paymentMethod}>
                  <PaymentMethodPicker value="COD" selected={method} onSelect={setMethod} name="Thanh toán khi nhận hàng" open="Trả tiền mặt cho người giao" />
                  <PaymentMethodPicker value="ONLINE" selected={method} onSelect={setMethod} name="Thanh toán online" open="VNPay, MoMo, ZaloPay hoặc chuyển khoản QR — môi trường thử" />
                </div>
              </section>

              {/* 5. Lời nhắn cho shop */}
              <section className={styles.block}>
                <label className={styles.label} htmlFor="live-checkout-note">Lời nhắn cho shop</label>
                <input
                  id="live-checkout-note"
                  className="dialog-input"
                  value={messageError}
                  onChange={(e) => setMessageError(e.target.value)}
                  maxLength={500}
                  placeholder="VD: Giao giờ hành chính, gọi trước khi giao…"
                />
                <label className={styles.checkbox}>
                  <input type="checkbox" checked={notifyInChat} onChange={(e) => setNotifyInChat(e.target.checked)} />
                  <span>Bắn thông báo chốt đơn lên livestream</span>
                </label>
              </section>

              {/* 6. Chi tiết thanh toán */}
              <section className={styles.block}>
                <h3 className={styles.title}>Chi tiết thanh toán</h3>
                <div className={styles.row}><span>Tổng tiền hàng ({itemCount} món)</span><span>{formatMoney(goodsTotal)}</span></div>
                <div className={styles.row} data-testid="shipping-fee">
                  <span>Phí vận chuyển</span>
                  <span className={ship.selectedOption ? undefined : "muted"}>{shippingFeeText(ship, formatMoney)}</span>
                </div>
                <div className={`${styles.row} ${styles.total}`}>
                  <span>Tổng thanh toán</span>
                  <strong data-testid="grand-total">{formatMoney(grandTotal)}</strong>
                </div>
              </section>

              {error && <div className="notice notice-danger" role="alert">{error}</div>}
            </div>

            <div className={styles.footer}>
              <div className={styles.footerTotal}>
                <span className="muted">Tổng cộng</span>
                <strong>{formatMoney(grandTotal)}</strong>
              </div>
              <Button type="button" className={styles.placeButton} disabled={!canPlace} onClick={() => void placeOrder()}>
                {busy ? "Đang đặt hàng…" : "Đặt hàng"}
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

/**
 * Đơn chọn online nằm ở AWAITING_PAYMENT cho tới khi tiền về: server giữ
 * hàng rồi chuyển CONFIRMED (hay huỷ nếu hết hàng). Hỏi lại trạng thái
 * mỗi 5 giây để màn hình chỉ nói "thành công" khi thật sự thành công.
 */
function useOrderStatus(token: string, watching: boolean, initial: CustomerOrder | null) {
  // Bản mới nhất đọc từ server; null = chưa hỏi lần nào, dùng bản lúc đặt.
  const [newOrder, setNewOrder] = useState<CustomerOrder | null>(null);
  const order = newOrder && newOrder.id === initial?.id ? newOrder : initial;
  const waiting = watching && order?.status === "AWAITING_PAYMENT";
  useEffect(() => {
    if (!waiting || !token) return;
    let cancelled = false;
    const ask = async () => {
      try {
        const result = await ordersApi.confirmPreview(token);
        if (!cancelled) setNewOrder(result);
      } catch {
        // Mạng chập một nhịp: lần hỏi sau vẫn chạy.
      }
    };
    const id = setInterval(ask, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [token, waiting]);
  return order;
}

function resultTitle(order: CustomerOrder, method: PaymentMethod): string {
  if (method === "COD") return "Đặt hàng thành công";
  if (order.status === "AWAITING_PAYMENT") return "Chờ thanh toán";
  if (order.status === "CANCELLED") return "Đơn đã huỷ";
  return "Đặt hàng thành công";
}

function ResultView({
  order,
  method,
  token,
  address,
  onClose,
}: {
  order: CustomerOrder;
  method: PaymentMethod;
  token: string;
  address: UserAddress | null;
  onClose: () => void;
}) {
  const awaitingMoney = method === "ONLINE" && order.status === "AWAITING_PAYMENT";
  const soldOutSku = order.status === "CANCELLED" && order.cancelReason === "OUT_OF_STOCK_AT_PAYMENT";
  const stockHeld = order.status !== "AWAITING_PAYMENT" && order.status !== "CANCELLED";
  return (
    <div className={styles.result} data-testid="live-checkout-result" data-status={order.status}>
      <div className={`${styles.resultHead} ${soldOutSku ? styles.resultError : ""}`}>
        <CheckCircle2 size={40} aria-hidden="true" />
        <h4>
          {soldOutSku
            ? "Hết hàng đúng lúc tiền về"
            : awaitingMoney
              ? "Đơn đã ghi nhận, mời bạn thanh toán"
              : method === "ONLINE"
                ? "Thanh toán thành công, hàng đã được giữ!"
                : "Đặt hàng thành công!"}
        </h4>
        <p className="muted">Mã đơn hàng: <strong>{order.orderCode}</strong></p>
        {awaitingMoney && (
          <p className="muted">
            Hàng <strong>chưa được giữ</strong> cho tới khi tiền về. Trang sẽ tự báo khi
            cổng xác nhận đã thu.
          </p>
        )}
        {soldOutSku && (
          <p className="muted">Đơn đã bị huỷ; shop sẽ hoàn lại số tiền bạn đã chuyển.</p>
        )}
      </div>

      <dl className={`kv ${styles.summary}`}>
        {order.items.map((it) => (
          <div key={it.id}>
            <dt>{it.productName ?? it.skuCode}{it.variantName ? ` · ${it.variantName}` : ""}</dt>
            <dd>×{it.quantity} · {formatMoney(Number(it.unitPrice) * it.quantity)}</dd>
          </div>
        ))}
        {address && (
          <>
            <div><dt>Người nhận</dt><dd>{address.recipientName} ({address.recipientPhone})</dd></div>
            {/* Địa chỉ phải đọc được trọn vẹn, không cắt ba chấm. */}
            <div><dt>Giao tới</dt><dd className={styles.addressFull}>{readAddress(address)}</dd></div>
          </>
        )}
        {order.shippingCarrier && (
          <div>
            <dt>Vận chuyển</dt>
            <dd>
              {carrierName(order.shippingCarrier, order.shippingServiceCode)}
              {Number(order.shippingFee ?? 0) > 0 ? ` · ${formatMoney(Number(order.shippingFee))}` : " · miễn phí"}
            </dd>
          </div>
        )}
        {/* Tổng đọc từ server: đã gồm phí ship khách chọn. */}
        <div><dt>Tổng thanh toán</dt><dd><strong>{formatMoney(Number(order.totalAmount))}</strong></dd></div>
      </dl>

      {awaitingMoney && (
        <div className={styles.payment} data-testid="payment-step">
          <CustomerOnlinePayment token={token} amount={order.totalAmount} />
          <CustomerBankTransfer token={token} />
        </div>
      )}

      <div className={styles.resultButton}>
        <Link className="button button-secondary" href="/orders">Xem đơn hàng</Link>
        <Button type="button" onClick={onClose}>
          {awaitingMoney ? "Thanh toán sau, tiếp tục xem live" : "Tiếp tục xem live"}
        </Button>
        {stockHeld && method === "ONLINE" && (
          <p className="muted">Shop sẽ đóng gói và bàn giao cho đơn vị vận chuyển.</p>
        )}
      </div>
    </div>
  );
}
