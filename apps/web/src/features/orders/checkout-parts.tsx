"use client";

/**
 * Mảnh dùng chung của bước xác nhận đơn — trang /confirm/[token] và
 * ngăn kéo giỏ hàng trong phiên live cùng dùng:
 *   - DiaChiNhanHang : một dòng địa chỉ + "Thay đổi", như các sàn lớn
 *   - ChonCachTra    : thẻ chọn COD / chuyển khoản
 *   - loiXacNhan     : câu báo lỗi khi xác nhận hỏng (hết hàng…)
 */

import { MapPin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError, type CustomerOrder, type ShippingOption, type UserAddress } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { LABEL_NAMES, readAddress } from "./address-book-dialog";
import styles from "./checkout-parts.module.css";

export type PaymentMethod = "COD" | "ONLINE";

export function PaymentMethodPicker({
  value,
  selected,
  onSelect,
  name,
  open,
}: {
  value: PaymentMethod;
  selected: PaymentMethod;
  onSelect: (v: PaymentMethod) => void;
  name: string;
  open: string;
}) {
  return (
    <label className={`${styles.paymentMethod} ${selected === value ? styles.paymentMethodActive : ""}`}>
      <input
        type="radio"
        name="payment-method"
        value={value}
        checked={selected === value}
        onChange={() => onSelect(value)}
      />
      <span>
        <strong>{name}</strong>
        <span className="muted">{open}</span>
      </span>
    </label>
  );
}

/**
 * Dòng "Địa chỉ nhận hàng" của khách đã đăng nhập — như các sàn lớn:
 * tên (SĐT) · địa chỉ · nhãn, và một chữ "Thay đổi". Không có ô để gõ
 * lại; muốn khác thì chọn hoặc thêm trong sổ.
 */
export function DeliveryAddress({
  loading,
  address,
  onChange,
  onAdd,
}: {
  loading: boolean;
  address: UserAddress | null;
  onChange: () => void;
  onAdd: () => void;
}) {
  if (loading) {
    return <p className="muted">Đang tải sổ địa chỉ…</p>;
  }
  if (!address) {
    return (
      <div className={styles.addressEmpty}>
        <p className="muted">Bạn chưa có địa chỉ nhận hàng.</p>
        <Button type="button" variant="secondary" onClick={onAdd}>
          <Plus size={16} aria-hidden="true" /> Thêm địa chỉ
        </Button>
      </div>
    );
  }
  return (
    <div className={styles.deliveryAddress} data-testid="delivery-address">
      <span className={styles.deliveryAddressHead}>
        <MapPin size={16} aria-hidden="true" /> Địa chỉ nhận hàng
      </span>
      <div className={styles.deliveryAddressBody}>
        <span className={styles.deliveryAddressPerson}>
          <strong>{address.recipientName}</strong> ({address.recipientPhone})
        </span>
        <span className={styles.deliveryAddressLine}>{readAddress(address)}</span>
        {(address.isDefault || address.label) && (
          <span className={styles.deliveryAddressLabel}>
            {address.isDefault && <span className={styles.defaultBadge}>Mặc định</span>}
            {address.label && <span className={styles.kindBadge}>{LABEL_NAMES[address.label]}</span>}
          </span>
        )}
        <button type="button" className={styles.changeAddress} onClick={onChange}>
          Thay đổi
        </button>
      </div>
    </div>
  );
}

/**
 * Câu báo lỗi khi xác nhận thất bại.
 *
 * Riêng 409 OutOfStock nói thẳng mã nào thiếu và còn bao nhiêu: đơn
 * nháp không giữ tồn, người khác vừa bấm trước. Khách cần biết để
 * liên hệ shop sửa đơn — bấm lại không giải quyết được gì.
 */
/** Khoá nhận diện một dòng bảng giá: hãng + dịch vụ. */
export function shippingKey(o: Pick<ShippingOption, "carrier" | "serviceCode">): string {
  return `${o.carrier}/${o.serviceCode}`;
}

/**
 * Bảng chọn dịch vụ vận chuyển, dùng chung thẻ radio với cách trả.
 * Mỗi dòng: tên hãng, thời gian dự kiến, phí — đủ để khách so, không
 * hơn. Miễn phí ghi chữ "Miễn phí" chứ không ghi "0 ₫".
 */
export function ShippingPicker({
  items,
  selected,
  onSelect,
}: {
  items: ShippingOption[];
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  return (
    <div className={styles.phuongThuc} role="radiogroup" aria-label="Phương thức vận chuyển">
      {items.map((o) => {
        const key = shippingKey(o);
        return (
          <label key={key} className={`${styles.paymentMethod} ${selected === key ? styles.paymentMethodActive : ""}`}>
            <input
              type="radio"
              name="shipping-method"
              value={key}
              checked={selected === key}
              onChange={() => onSelect(key)}
            />
            <span>
              <strong>{o.carrierLabel}</strong>
              <span className="muted">{o.etaText ?? "Thời gian giao do hãng báo"}</span>
            </span>
            <strong className={styles.shippingFee}>
              {Number(o.fee) > 0 ? formatMoney(Number(o.fee)) : "Miễn phí"}
            </strong>
          </label>
        );
      })}
    </div>
  );
}

/** 409 ShippingQuoteChanged: phí hãng vừa đổi, cần nạp lại bảng giá. */
export function isPriceChangedError(cause: unknown): boolean {
  return (
    cause instanceof ApiError &&
    cause.status === 409 &&
    (cause.body as { error?: string } | undefined)?.error === "ShippingQuoteChanged"
  );
}

export function confirmErrorMessage(cause: unknown, items: CustomerOrder["items"]): string {
  if (cause instanceof ApiError && cause.status === 409) {
    const body = cause.body as
      | {
          error?: string;
          rejected?: Array<{ skuId: string; requested: number; sellable: number }>;
          actualFee?: string;
        }
      | undefined;
    if (body?.error === "ShippingQuoteChanged") {
      const freshId = body.actualFee && /^\d+(\.\d+)?$/.test(body.actualFee)
        ? ` Phí mới: ${formatMoney(Number(body.actualFee))}.`
        : "";
      return `Phí vận chuyển vừa thay đổi.${freshId} Bảng giá đã được cập nhật, hãy chọn lại rồi xác nhận.`;
    }
    if (body?.error === "OutOfStock" && body.rejected?.length) {
      const close = body.rejected.map((r) => {
        const item = items.find((i) => i.skuId === r.skuId);
        const name = item?.productName || item?.skuCode || `Mã ${r.skuId}`;
        return r.sellable > 0
          ? `${name} chỉ còn ${r.sellable} (bạn chọn ${r.requested})`
          : `${name} đã hết hàng`;
      });
      return `Rất tiếc, ${close.join("; ")} — người khác vừa xác nhận trước. Liên hệ shop để sửa đơn.`;
    }
  }
  return cause instanceof Error ? cause.message : "Không xác nhận được đơn.";
}
