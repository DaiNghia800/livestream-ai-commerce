"use client";

/**
 * Khối "Địa chỉ nhận hàng" tự quản cho khách ĐÃ đăng nhập — dùng trong
 * mọi form đặt hàng (modal mua nhanh và thanh toán giỏ trên trang live).
 *
 * Giống trang /confirm/[token]: không có ô gõ tay; hiện một dòng địa chỉ
 * đang chọn (mặc định của sổ, hay cái đầu tiên) + "Thay đổi" mở popup
 * chọn/thêm trong sổ. Địa chỉ đang chọn được báo ra ngoài qua onChange
 * để form cha điền tên / SĐT / địa chỉ như khách vừa gõ.
 */

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { addressBookApi, type UserAddress } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { AddressFormDialog, AddressPickerDialog } from "./address-book-dialog";
import { DeliveryAddress } from "./checkout-parts";

export function DeliveryAddressPicker({
  onChange,
}: {
  /** Địa chỉ đang chọn; null khi sổ trống hoặc chưa tải xong. */
  onChange: (address: UserAddress | null) => void;
}) {
  const addressBook = useApi(() => addressBookApi.list(), []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"pick" | "add" | null>(null);

  const list = addressBook.data ?? null;
  const address = list
    ? list.find((d) => d.id === selectedId) ?? list.find((d) => d.isDefault) ?? list[0] ?? null
    : null;

  // Giữ onChange trong ref: form cha thường truyền arrow mới mỗi lần render,
  // không để điều đó kích hoạt lại effect.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  useEffect(() => {
    onChangeRef.current(address);
  }, [address]);

  if (addressBook.error) {
    return (
      <div className="notice notice-warning" role="status">
        <p>Không tải được sổ địa chỉ của bạn.</p>
        <Button type="button" variant="secondary" onClick={() => addressBook.reload()}>
          Thử lại
        </Button>
      </div>
    );
  }

  return (
    <>
      <DeliveryAddress
        loading={!list}
        address={address}
        onChange={() => setDialog("pick")}
        onAdd={() => setDialog("add")}
      />
      {dialog === "pick" && list && (
        <AddressPickerDialog
          items={list}
          selectedId={address?.id ?? null}
          onSelect={setSelectedId}
          onClose={() => setDialog(null)}
          onChange={() => addressBook.reload()}
        />
      )}
      {dialog === "add" && (
        <AddressFormDialog
          initial={null}
          isFirst={(list?.length ?? 0) === 0}
          onClose={() => setDialog(null)}
          onSaved={(d) => {
            setSelectedId(d.id);
            setDialog(null);
            addressBook.reload();
          }}
        />
      )}
    </>
  );
}
