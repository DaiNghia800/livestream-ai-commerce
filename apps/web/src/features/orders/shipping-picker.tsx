"use client";

/**
 * Khối "Phương thức vận chuyển" dùng chung cho ba chỗ khách chốt đơn:
 * trang /confirm/[token], màn "Thanh toán" trên trang live và ngăn kéo
 * giỏ hàng. Mỗi chỗ chỉ khác nhau ở CÁCH lấy bảng giá (có token hay
 * chưa), còn trạng thái hiển thị, dòng được chọn sẵn và phí đưa vào
 * tổng thì giống hệt — nên gom về một hook + một component.
 */

import { useState } from "react";
import type { ShippingOption } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { ShippingPicker, shippingKey } from "./checkout-parts";

export interface ShippingRates {
  weightGram: number;
  items: ShippingOption[];
}

/**
 * `lay` là null khi chưa đủ địa chỉ (chưa có gì để hỏi). `deps` là các
 * giá trị mà đổi thì phải hỏi lại bảng giá (địa chỉ, cách trả, số món).
 *
 * Dòng được chọn suy ra lúc render: khách chưa chọn, hay bảng giá vừa
 * đổi làm dòng cũ biến mất, thì lấy dòng rẻ nhất (server đã xếp theo phí).
 */
export function useShippingPicker(
  fetchQuotes: (() => Promise<ShippingRates>) | null,
  deps: readonly unknown[],
) {
  const withAddress = fetchQuotes !== null;
  const quotes = useApi<ShippingRates | null>(
    () => (fetchQuotes ? fetchQuotes() : Promise.resolve(null)),
    [withAddress, ...deps],
  );
  const [selectedShipping, setSelectedShipping] = useState<string | null>(null);
  const shippingOptions = withAddress ? quotes.data?.items ?? [] : [];
  const selectedOption =
    shippingOptions.find((o) => shippingKey(o) === selectedShipping) ?? shippingOptions[0] ?? null;
  const loadingFee = withAddress && (quotes.loading || quotes.refreshing);
  return {
    withAddress,
    shippingOptions,
    selectedOption,
    /** Phí của dòng đang chọn, 0 khi chưa có bảng giá. */
    shippingFee: Number(selectedOption?.fee ?? 0),
    /** Gửi kèm lúc xác nhận: đúng giá khách đã thấy để server đối chiếu. */
    choice: selectedOption
      ? { carrier: selectedOption.carrier, serviceCode: selectedOption.serviceCode, fee: selectedOption.fee }
      : undefined,
    loadingFee,
    error: withAddress ? quotes.error : null,
    selected: setSelectedShipping,
    reload: quotes.reload,
  };
}

export type ShippingPickerState = ReturnType<typeof useShippingPicker>;

/** Nội dung khối vận chuyển theo trạng thái; tiêu đề do chỗ gọi tự đặt. */
export function ShippingPickerBlock({ ship }: { ship: ShippingPickerState }) {
  if (!ship.withAddress) {
    return <p className="muted">Chọn địa chỉ nhận hàng để xem phí vận chuyển.</p>;
  }
  if (ship.loadingFee && ship.shippingOptions.length === 0) {
    return <p className="muted" role="status">Đang lấy bảng giá từ các hãng…</p>;
  }
  if (ship.error) {
    return (
      <div className="notice notice-warning" role="status">
        Chưa lấy được bảng giá vận chuyển. Bạn vẫn có thể xác nhận, shop sẽ báo phí sau.
      </div>
    );
  }
  if (ship.shippingOptions.length === 0) {
    return <p className="muted">Shop chưa mở dịch vụ vận chuyển nào. Shop sẽ báo phí sau khi chốt.</p>;
  }
  return (
    <ShippingPicker
      items={ship.shippingOptions}
      selected={ship.selectedOption ? shippingKey(ship.selectedOption) : null}
      onSelect={ship.selected}
    />
  );
}

/** Chữ hiện ở dòng "Phí vận chuyển" của bảng chi tiết trước khi xác nhận. */
export function shippingFeeText(ship: ShippingPickerState, formatMoney: (n: number) => string): string {
  if (ship.selectedOption) return ship.shippingFee > 0 ? formatMoney(ship.shippingFee) : "Miễn phí";
  if (!ship.withAddress) return "chọn địa chỉ để tính";
  return ship.loadingFee ? "đang tính…" : "shop báo sau";
}
