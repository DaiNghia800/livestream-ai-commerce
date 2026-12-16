"use client";

/**
 * Giỏ hàng trong phiên live — ngăn kéo trượt từ mép phải, không rời
 * trang (video và chat vẫn chạy phía sau).
 *
 * Giỏ = đơn nháp đang mở của khách trong phiên. AI chốt từ bình luận
 * thì món rơi vào đây; khách sửa số lượng / bỏ món thoải mái vì nháp
 * không giữ tồn. Ba bước trong cùng ngăn kéo:
 *   1. Giỏ        — món, số lượng, tạm tính, nút "Xác nhận mua hàng"
 *   2. Xác nhận   — địa chỉ (sổ), ghi chú, COD / chuyển khoản
 *   3. Xong       — COD: đã chốt; online: khối chọn cổng / QR ngay tại chỗ
 *
 * Tồn chỉ được giữ ở bước 2 khi bấm "Xác nhận đơn hàng" — hết hàng thì
 * báo đúng món, giỏ vẫn còn để khách sửa.
 */

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ChevronLeft, Minus, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  addressBookApi,
  cartApi,
  ordersApi,
  type CartOrder,
  type UserAddress,
} from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { AddressFormDialog, AddressPickerDialog } from "./address-book-dialog";
import { PaymentMethodPicker, DeliveryAddress, isPriceChangedError, confirmErrorMessage, type PaymentMethod } from "./checkout-parts";
import { ShippingPickerBlock, shippingFeeText, useShippingPicker } from "./shipping-picker";
import { CustomerBankTransfer } from "./customer-bank-transfer";
import { CustomerOnlinePayment } from "./customer-online-payment";
import styles from "./cart-drawer.module.css";

/** Giỏ của tài khoản trong phiên; null khi chưa chốt gì hoặc chưa đăng nhập. */
export function useCart(livestreamId: string | null, loggedIn: boolean) {
  const { data, loading, error, reload } = useApi(
    () => (livestreamId && loggedIn ? cartApi.get(livestreamId) : Promise.resolve(null)),
    [livestreamId, loggedIn],
  );
  const cart: CartOrder | null = data ?? null;
  const itemCount = (cart?.items ?? []).reduce((t, i) => t + i.quantity, 0);
  return { cart, loading, error, reload, itemCount };
}

/** Món vừa được thêm, so giỏ trước và sau — để toast nói đúng tên. */
export function justAddedItem(before: CartOrder | null, after: CartOrder | null): string[] {
  if (!after) return [];
  const previous = new Map((before?.items ?? []).map((i) => [i.skuId, i.quantity]));
  return after.items
    .filter((i) => i.quantity > (previous.get(i.skuId) ?? 0))
    .map((i) => `${i.quantity - (previous.get(i.skuId) ?? 0)} × ${i.productName || i.skuCode || "sản phẩm"}`);
}

type Step = "cart" | "confirm" | "done";

export function CartDrawer({
  open,
  onClose,
  cart,
  loading,
  reload,
}: {
  open: boolean;
  onClose: () => void;
  cart: CartOrder | null;
  loading: boolean;
  reload: () => void;
}) {
  const [step, setStep] = useState<Step>("cart");
  const [result, setResult] = useState<{ token: string; amount: string; method: PaymentMethod } | null>(null);

  // Mọi đường đóng đều đi qua đây để lần mở sau bắt đầu lại từ giỏ.
  function close() {
    setStep("cart");
    setResult(null);
    onClose();
  }

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <div className={styles.layer}>
      <button type="button" className={styles.scrim} aria-label="Đóng giỏ hàng" onClick={close} />
      <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label="Giỏ hàng" data-testid="cart-drawer">
        <header className={styles.header}>
          {step === "confirm" ? (
            <button type="button" className={styles.backButton} onClick={() => setStep("cart")} aria-label="Quay lại giỏ">
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
          ) : (
            <ShoppingCart size={18} aria-hidden="true" className={styles.headerIcon} />
          )}
          <h2>{step === "cart" ? "Giỏ hàng" : step === "confirm" ? "Xác nhận mua hàng" : "Đã chốt đơn"}</h2>
          <button type="button" className={styles.closeButton} onClick={close} aria-label="Đóng giỏ hàng" autoFocus>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {step === "cart" && (
          <CartStep cart={cart} loading={loading} reload={reload} onBuy={() => setStep("confirm")} />
        )}
        {step === "confirm" && cart && (
          <ConfirmStep
            cart={cart}
            onDone={(result) => {
              setResult(result);
              setStep("done");
              reload();
            }}
          />
        )}
        {step === "done" && result && <DoneStep result={result} onClose={close} />}
      </aside>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────
// Bước 1 — giỏ
// ───────────────────────────────────────────────────────────────────

function CartStep({
  cart,
  loading,
  reload,
  onBuy,
}: {
  cart: CartOrder | null;
  loading: boolean;
  reload: () => void;
  onBuy: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function change(itemId: string, task: () => Promise<unknown>) {
    setBusyId(itemId);
    setError("");
    try {
      await task();
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không cập nhật được giỏ.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading && !cart) {
    return <p className={`muted ${styles.than}`}>Đang tải giỏ…</p>;
  }
  if (!cart || cart.items.length === 0) {
    return (
      <div className={styles.empty}>
        <ShoppingCart size={40} strokeWidth={1.25} aria-hidden="true" />
        <p>Giỏ hàng trống.</p>
        <p className="muted">Bình luận mã sản phẩm trong phiên, AI sẽ bỏ vào giỏ cho bạn.</p>
      </div>
    );
  }

  const itemCount = cart.items.reduce((t, i) => t + i.quantity, 0);

  return (
    <>
      <ul className={styles.list}>
        {cart.items.map((item) => (
          <li key={item.id} className={styles.lineItem} data-testid="cart-item">
            {item.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.image} src={item.imageUrl} alt="" loading="lazy" />
            ) : (
              <span className={styles.imagePlaceholder} aria-hidden="true" />
            )}
            <div className={styles.lineItemBody}>
              <strong>{item.productName || item.skuCode || `Mã ${item.skuId}`}</strong>
              <span className="muted">
                {item.variantName ? `${item.variantName} · ` : ""}{item.skuCode}
              </span>
              <span className={styles.price}>{formatMoney(Number(item.unitPrice))}</span>
              <div className={styles.quantity} role="group" aria-label={`Số lượng ${item.productName ?? item.skuCode ?? ""}`}>
                <button
                  type="button"
                  aria-label="Giảm số lượng"
                  disabled={busyId !== null || item.quantity <= 1}
                  onClick={() => change(item.id, () => cartApi.setQuantity(item.id, item.quantity - 1))}
                >
                  <Minus size={14} aria-hidden="true" />
                </button>
                <span aria-live="polite">{item.quantity}</span>
                <button
                  type="button"
                  aria-label="Tăng số lượng"
                  disabled={busyId !== null || item.quantity >= 100}
                  onClick={() => change(item.id, () => cartApi.setQuantity(item.id, item.quantity + 1))}
                >
                  <Plus size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles.removeButton}
                  aria-label={`Bỏ ${item.productName ?? item.skuCode ?? "món"} khỏi giỏ`}
                  disabled={busyId !== null}
                  onClick={() => change(item.id, () => cartApi.remove(item.id))}
                >
                  <Trash2 size={14} aria-hidden="true" /> Xoá
                </button>
              </div>
            </div>
            <strong className={styles.lineTotal}>{formatMoney(item.quantity * Number(item.unitPrice))}</strong>
          </li>
        ))}
      </ul>
      {error && <p className="notice notice-danger" role="alert">{error}</p>}
      <footer className={styles.footer}>
        <div className={styles.total}>
          <span>Tạm tính ({itemCount} sản phẩm)</span>
          <strong>{formatMoney(Number(cart.totalAmount))}</strong>
        </div>
        <p className="muted">Hàng chỉ được trừ kho khi bạn xác nhận; phí ship shop báo sau khi chốt địa chỉ.</p>
        <Button onClick={onBuy} disabled={busyId !== null} className={styles.primaryButton}>
          Xác nhận mua hàng
        </Button>
      </footer>
    </>
  );
}

// ───────────────────────────────────────────────────────────────────
// Bước 2 — địa chỉ + cách trả + xác nhận (giữ tồn ở đây)
// ───────────────────────────────────────────────────────────────────

function ConfirmStep({
  cart,
  onDone,
}: {
  cart: CartOrder;
  onDone: (result: { token: string; amount: string; method: PaymentMethod }) => void;
}) {
  const addressBook = useApi(() => addressBookApi.list(), []);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"pick" | "add" | null>(null);
  const [note, setNote] = useState("");
  const [payment, setPayment] = useState<PaymentMethod>("COD");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const addresses = addressBook.data ?? null;
  const selectedAddress: UserAddress | null = addresses
    ? addresses.find((d) => d.id === selectedAddressId) ?? addresses.find((d) => d.isDefault) ?? addresses[0] ?? null
    : null;

  // Giỏ đã là đơn nháp trên server nên hỏi bảng giá theo token.
  const token = cart.confirmToken;
  const ship = useShippingPicker(
    token && selectedAddress
      ? () =>
          ordersApi.shippingOptions(token, {
            provinceName: selectedAddress.provinceName,
            wardCode: selectedAddress.wardCode,
            streetLine: selectedAddress.streetLine,
            paymentMethod: payment,
          })
      : null,
    [token, selectedAddress?.provinceName, selectedAddress?.wardCode, selectedAddress?.streetLine, payment],
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !selectedAddress || !token) return;
    setBusy(true);
    setError("");
    try {
      const order = await ordersApi.confirm(token, {
        recipientName: selectedAddress.recipientName,
        recipientPhone: selectedAddress.recipientPhone,
        provinceName: selectedAddress.provinceName,
        wardCode: selectedAddress.wardCode,
        streetLine: selectedAddress.streetLine,
        note: note.trim(),
        paymentMethod: payment,
        shippingOption: ship.choice,
      });
      // Số tiền phải trả đọc từ server: đã gồm phí ship khách chọn.
      onDone({ token, amount: order.totalAmount, method: payment });
    } catch (err) {
      setError(confirmErrorMessage(err, cart.items));
      if (isPriceChangedError(err)) ship.reload();
    } finally {
      setBusy(false);
    }
  }

  const itemCount = cart.items.reduce((t, i) => t + i.quantity, 0);

  return (
    <>
      <form id="cart-confirm-form" className={styles.confirmForm} onSubmit={submit}>
        <section className={styles.block}>
          <DeliveryAddress
            loading={!addresses && !addressBook.error}
            address={selectedAddress}
            onChange={() => setDialog("pick")}
            onAdd={() => setDialog("add")}
          />
        </section>

        <section className={styles.block}>
          <h3>Phương thức vận chuyển</h3>
          <ShippingPickerBlock ship={ship} />
        </section>

        <section className={styles.block}>
          <h3>Phương thức thanh toán</h3>
          <div className={styles.paymentMethodList}>
            <PaymentMethodPicker value="COD" selected={payment} onSelect={setPayment} name="COD – Thanh toán khi nhận hàng" open="Kiểm tra hàng rồi trả tiền mặt." />
            <PaymentMethodPicker value="ONLINE" selected={payment} onSelect={setPayment} name="Chuyển khoản / ví điện tử" open="Quét QR hoặc chọn cổng ngay sau khi xác nhận." />
          </div>
        </section>

        <section className={styles.block}>
          <label htmlFor="cart-note">Ghi chú cho shipper (không bắt buộc)</label>
          <textarea id="cart-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Giao giờ hành chính, gọi trước khi giao." />
        </section>

        <section className={styles.block}>
          <h3>Đơn hàng ({itemCount} sản phẩm)</h3>
          <ul className={styles.summary}>
            {cart.items.map((i) => (
              <li key={i.id}>
                <span>{i.quantity} × {i.productName || i.skuCode}</span>
                <span>{formatMoney(i.quantity * Number(i.unitPrice))}</span>
              </li>
            ))}
          </ul>
        </section>

        {error && <p className="notice notice-danger" role="alert">{error}</p>}
      </form>

      <footer className={styles.footer}>
        <div className={styles.total}>
          <span>Tổng thanh toán</span>
          <strong data-testid="grand-total">{formatMoney(Number(cart.totalAmount) + ship.shippingFee)}</strong>
          <span className="muted" data-testid="shipping-fee">Phí ship: {shippingFeeText(ship, formatMoney)}</span>
        </div>
        <Button
          type="submit"
          form="cart-confirm-form"
          disabled={busy || !selectedAddress || ship.loadingFee}
          className={styles.primaryButton}
        >
          {busy ? "Đang xác nhận…" : ship.loadingFee ? "Đang lấy phí vận chuyển…" : "Xác nhận đơn hàng"}
        </Button>
      </footer>

      {dialog === "pick" && addresses && (
        <AddressPickerDialog
          items={addresses}
          selectedId={selectedAddress?.id ?? null}
          onSelect={setSelectedAddressId}
          onClose={() => setDialog(null)}
          onChange={() => addressBook.reload()}
        />
      )}
      {dialog === "add" && (
        <AddressFormDialog
          initial={null}
          isFirst={(addresses?.length ?? 0) === 0}
          onClose={() => setDialog(null)}
          onSaved={(d) => {
            setSelectedAddressId(d.id);
            setDialog(null);
            addressBook.reload();
          }}
        />
      )}
    </>
  );
}

// ───────────────────────────────────────────────────────────────────
// Bước 3 — đã chốt
// ───────────────────────────────────────────────────────────────────

function DoneStep({
  result,
  onClose,
}: {
  result: { token: string; amount: string; method: PaymentMethod };
  onClose: () => void;
}) {
  return (
    <>
      <div className={styles.than}>
        {result.method === "COD" ? (
          <div className="notice notice-info" role="status">
            <strong>Đã chốt đơn.</strong> Bạn thanh toán bằng tiền mặt khi nhận hàng. Shop sẽ đóng gói và bàn giao cho đơn vị vận chuyển.
          </div>
        ) : (
          <>
            <div className="notice notice-info" role="status">
              <strong>Đã chốt đơn.</strong> Chọn cổng hoặc quét QR để thanh toán ngay.
            </div>
            <CustomerOnlinePayment token={result.token} amount={result.amount} />
            <CustomerBankTransfer token={result.token} />
          </>
        )}
      </div>
      <footer className={styles.footer}>
        <Link className="button button-secondary" href="/orders" onClick={onClose}>Xem đơn mua</Link>
        <Button onClick={onClose}>Tiếp tục xem live</Button>
      </footer>
    </>
  );
}
