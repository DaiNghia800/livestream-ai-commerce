"use client";

/**
 * Sổ địa chỉ nhận hàng của tài khoản — bố cục theo các sàn lớn.
 *
 * Ba hộp thoại dùng chung một bộ thẻ địa chỉ:
 *   - AddressBookDialog : "Địa chỉ của tôi" từ menu tài khoản — xem,
 *     thêm, cập nhật, xoá, đặt mặc định.
 *   - ChonDiaChiDialog  : popup CHỌN trên trang xác nhận đơn — radio
 *     từng địa chỉ, có "Cập nhật" và "+ Thêm địa chỉ mới" ngay trong đó.
 *   - AddressFormDialog : form "Địa chỉ mới / Cập nhật địa chỉ".
 *
 * Tỉnh và phường chọn từ danh mục hai cấp chính thức qua popup tìm
 * kiếm — gõ tay là sai chính tả rồi hỏng ở bước tạo vận đơn. Khi thêm
 * địa chỉ đầu tiên, họ tên và số điện thoại điền sẵn từ hồ sơ.
 */

import { useState, type FormEvent } from "react";
import { Briefcase, Home, MapPin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  addressBookApi,
  profileApi,
  shippingApi,
  type AddressLabel,
  type UserAddress,
  type UserAddressInput,
} from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { AddressPicker } from "./address-picker";
import styles from "./address-book-dialog.module.css";

export const LABEL_NAMES: Record<AddressLabel, string> = {
  HOME: "Nhà riêng",
  OFFICE: "Văn phòng",
};

/** Dòng địa chỉ đầy đủ, đúng thứ tự người Việt đọc. */
export function readAddress(d: UserAddress): string {
  return `${d.streetLine}, ${d.wardName}, ${d.provinceName}`;
}

/** Thẻ địa chỉ: tên | SĐT, hai dòng địa chỉ, nhãn. Dùng chung cho sổ và popup chọn. */
function AddressCard({ d, actions }: { d: UserAddress; actions?: React.ReactNode }) {
  return (
    <div className={styles.the}>
      <div className={styles.cardHead}>
        <strong className={styles.name}>{d.recipientName}</strong>
        <span className={styles.sdt}>{d.recipientPhone}</span>
        {actions && <span className={styles.actions}>{actions}</span>}
      </div>
      <p className={styles.address}>
        <span>{d.streetLine}</span>
        <span>{d.wardName}, {d.provinceName}</span>
      </p>
      <div className={styles.label}>
        {d.isDefault && <span className={styles.defaultBadge}>Mặc định</span>}
        {d.label && (
          <span className={styles.kindBadge}>
            {d.label === "HOME" ? <Home size={12} aria-hidden="true" /> : <Briefcase size={12} aria-hidden="true" />}
            {LABEL_NAMES[d.label]}
          </span>
        )}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className={styles.empty}>
      <MapPin size={40} strokeWidth={1.25} aria-hidden="true" />
      <p>Bạn chưa có địa chỉ.</p>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────
// 1. Sổ địa chỉ từ menu tài khoản
// ───────────────────────────────────────────────────────────────────

export function AddressBookDialog({ onClose }: { onClose: () => void }) {
  const { data, loading, error, reload } = useApi(() => addressBookApi.list(), []);
  const [editing, setEditing] = useState<UserAddress | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  async function runTask(task: () => Promise<unknown>) {
    setBusy(true);
    setFormError("");
    try {
      await task();
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  }

  if (editing !== null) {
    return (
      <AddressFormDialog
        initial={editing === "new" ? null : editing}
        isFirst={(data?.length ?? 0) === 0}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reload();
        }}
      />
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Địa chỉ của tôi"
      size="lg"
      footer={
        <div className="dialog-footer">
          <Button variant="secondary" onClick={onClose} disabled={busy}>Đóng</Button>
        </div>
      }
    >
      <div className={styles.toolbar}>
        <span className="muted">Dùng khi xác nhận đơn: chọn một cái là xong, không phải gõ lại.</span>
        <Button onClick={() => setEditing("new")} disabled={busy}>
          <Plus size={16} aria-hidden="true" /> Thêm địa chỉ
        </Button>
      </div>

      {loading && <p className="muted">Đang tải…</p>}
      {error && (
        <p className="notice notice-danger" role="alert">
          {error.status === 401
            ? "Phiên đăng nhập đã hết. Đăng nhập lại để xem sổ địa chỉ."
            : error.message}
        </p>
      )}
      {formError && <p className="notice notice-danger" role="alert">{formError}</p>}

      {data && data.length === 0 && <EmptyState />}

      {data && data.length > 0 && (
        <ul className={styles.list}>
          {data.map((d) => (
            <li key={d.id} className={`${styles.entry} ${d.isDefault ? styles.mucMacDinh : ""}`}>
              <AddressCard
                d={d}
                actions={
                  <>
                    <button type="button" className={styles.link} disabled={busy} onClick={() => setEditing(d)}>
                      Cập nhật
                    </button>
                    {!d.isDefault && (
                      <button
                        type="button"
                        className={`${styles.link} ${styles.deleteLink}`}
                        disabled={busy}
                        onClick={() => runTask(() => addressBookApi.remove(d.id))}
                      >
                        Xoá
                      </button>
                    )}
                  </>
                }
              />
              {!d.isDefault && (
                <button
                  type="button"
                  className={styles.outlineButton}
                  disabled={busy}
                  onClick={() => runTask(() => addressBookApi.setDefault(d.id))}
                >
                  Thiết lập mặc định
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

// ───────────────────────────────────────────────────────────────────
// 2. Popup chọn địa chỉ trên trang xác nhận
// ───────────────────────────────────────────────────────────────────

export function AddressPickerDialog({
  items,
  selectedId,
  onSelect,
  onClose,
  onChange,
}: {
  items: UserAddress[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
  /** Sổ vừa đổi (thêm/sửa) — người gọi tải lại danh sách. */
  onChange: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(selectedId);
  const [editing, setEditing] = useState<UserAddress | "new" | null>(null);

  if (editing !== null) {
    return (
      <AddressFormDialog
        initial={editing === "new" ? null : editing}
        isFirst={items.length === 0}
        onClose={() => setEditing(null)}
        onSaved={(d) => {
          setEditing(null);
          // Vừa thêm/sửa cái nào thì chọn luôn cái đó — đó là lý do
          // khách mở form từ trong popup chọn.
          setDraft(d.id);
          onChange();
        }}
      />
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Địa chỉ của tôi"
      footer={
        <div className={styles.pickerFooter}>
          <button type="button" className={styles.outlineButton} onClick={() => setEditing("new")}>
            <Plus size={16} aria-hidden="true" /> Thêm địa chỉ mới
          </button>
          <span className={styles.footerRight}>
            <Button variant="secondary" onClick={onClose}>Huỷ</Button>
            <Button
              disabled={!draft}
              onClick={() => {
                if (draft) onSelect(draft);
                onClose();
              }}
            >
              Xác nhận
            </Button>
          </span>
        </div>
      }
    >
      {items.length === 0 ? (
        <EmptyState />
      ) : (
        <ul className={styles.list} role="radiogroup" aria-label="Chọn địa chỉ nhận hàng">
          {items.map((d) => (
            <li key={d.id} className={`${styles.entry} ${styles.pickEntry} ${draft === d.id ? styles.pickEntryActive : ""}`}>
              <label className={styles.pickRow}>
                <input
                  type="radio"
                  name="delivery-address-choice"
                  value={d.id}
                  checked={draft === d.id}
                  onChange={() => setDraft(d.id)}
                  aria-label={`${d.recipientName} — ${readAddress(d)}`}
                />
                <AddressCard
                  d={d}
                  actions={
                    <button type="button" className={styles.link} onClick={() => setEditing(d)}>
                      Cập nhật
                    </button>
                  }
                />
              </label>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

// ───────────────────────────────────────────────────────────────────
// 3. Form "Địa chỉ mới" / "Cập nhật địa chỉ"
// ───────────────────────────────────────────────────────────────────

export function AddressFormDialog({
  initial,
  isFirst = false,
  onClose,
  onSaved,
}: {
  initial: UserAddress | null;
  /** Địa chỉ đầu tiên của sổ: điền sẵn tên + SĐT từ hồ sơ. */
  isFirst?: boolean;
  onClose: () => void;
  onSaved: (d: UserAddress) => void;
}) {
  const [recipientName, setRecipientName] = useState(initial?.recipientName ?? "");
  const [phone, setPhone] = useState(initial?.recipientPhone ?? "");
  const [province, setProvince] = useState(initial?.provinceName ?? "");
  const [ward, setWard] = useState(initial?.wardCode ?? "");
  const [street, setStreet] = useState(initial?.streetLine ?? "");
  const [addressLabel, setAddressLabel] = useState<AddressLabel | null>(initial?.label ?? null);
  const [isDefault, setIsDefault] = useState(initial?.isDefault ?? false);
  const [picker, setPicker] = useState<"tinh" | "phuong" | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const provinces = useApi(() => shippingApi.provinces(), []);
  const wards = useApi(
    () => (province ? shippingApi.currentWards(province) : Promise.resolve([])),
    [province],
  );
  // Điền sẵn từ hồ sơ CHỈ khi thêm mới và ô còn trống — không ghi đè
  // thứ khách đã gõ, không đụng vào địa chỉ đang sửa.
  useApi(
    async () => {
      if (initial) return null;
      const profile = await profileApi.get();
      setRecipientName((previous) => previous || profile.fullName);
      setPhone((previous) => previous || profile.phone || "");
      return profile;
    },
    [initial?.id],
  );

  const selectedWard = wards.refreshing ? undefined : wards.data?.find((w) => w.code === ward);
  const footer =
    busy || recipientName.trim().length < 2 || phone.trim() === "" || !province || !selectedWard || street.trim().length < 3;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (footer) return;
    setBusy(true);
    setFormError("");
    const input: UserAddressInput = {
      recipientName: recipientName.trim(),
      recipientPhone: phone.trim(),
      provinceName: province,
      wardCode: ward,
      streetLine: street.trim(),
      label: addressLabel,
      isDefault: isDefault || isFirst,
    };
    try {
      const result = initial
        ? await addressBookApi.update(initial.id, input)
        : await addressBookApi.create(input);
      onSaved(result);
    } catch (err) {
      // Nguyên văn lời backend: khi phường không thuộc tỉnh, câu đó
      // nói đúng chuyện cần sửa.
      setFormError(err instanceof Error ? err.message : "Không lưu được địa chỉ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        title={initial ? "Cập nhật địa chỉ" : "Địa chỉ mới"}
        footer={
          <div className="dialog-footer">
            <Button variant="secondary" onClick={onClose} disabled={busy}>Trở lại</Button>
            <Button onClick={submit} disabled={footer}>{busy ? "Đang lưu…" : "Hoàn thành"}</Button>
          </div>
        }
      >
        <form onSubmit={submit} className={styles.form}>
          <div className={styles.row}>
            <div className="field">
              <label htmlFor="address-name">Họ và tên</label>
              <input id="address-name" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} autoComplete="name" />
            </div>
            <div className="field">
              <label htmlFor="sdc-sdt">Số điện thoại</label>
              <input id="sdc-sdt" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
            </div>
          </div>
          <div className={styles.row}>
            <div className="field">
              <label htmlFor="address-province">Tỉnh / Thành phố</label>
              <button id="address-province" type="button" className={styles.pickBox} onClick={() => setPicker("tinh")} aria-label="Chọn tỉnh/thành">
                {province || "Chọn tỉnh/thành"}
              </button>
            </div>
            <div className="field">
              <label htmlFor="address-ward">Phường / Xã / Đặc khu</label>
              <button id="address-ward" type="button" className={styles.pickBox} disabled={!province} onClick={() => setPicker("phuong")} aria-label="Chọn phường/xã">
                {selectedWard?.name ?? (province ? "Chọn phường/xã" : "Chọn tỉnh/thành trước")}
              </button>
            </div>
          </div>
          <div className="field">
            <label htmlFor="address-street">Địa chỉ cụ thể</label>
            <input
              id="address-street"
              value={street}
              onChange={(e) => setStreet(e.target.value)}
              placeholder="Số nhà, tên đường, toà nhà…"
              autoComplete="off"
            />
          </div>
          <div className="field">
            <span className={styles.titleLabel}>Loại địa chỉ</span>
            <div className={styles.kind} role="group" aria-label="Loại địa chỉ">
              {(["HOME", "OFFICE"] as AddressLabel[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  className="chip"
                  aria-pressed={addressLabel === l}
                  onClick={() => setAddressLabel(addressLabel === l ? null : l)}
                >
                  {l === "HOME" ? <Home size={14} aria-hidden="true" /> : <Briefcase size={14} aria-hidden="true" />}
                  {LABEL_NAMES[l]}
                </button>
              ))}
            </div>
          </div>
          <label className={styles.defaultToggle}>
            <input
              type="checkbox"
              checked={isDefault || isFirst}
              disabled={isFirst || Boolean(initial?.isDefault)}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            Đặt làm địa chỉ mặc định
            {isFirst && <span className="muted"> (địa chỉ đầu tiên luôn là mặc định)</span>}
          </label>
          {formError && <p className="notice notice-danger" role="alert">{formError}</p>}
        </form>
      </Dialog>

      {picker === "tinh" && (
        <AddressPicker
          title="Chọn tỉnh/thành"
          items={(provinces.data ?? []).map((name) => ({ code: name, name }))}
          loading={provinces.loading || provinces.refreshing}
          error={Boolean(provinces.error)}
          onClose={() => setPicker(null)}
          onSelect={(code) => {
            if (code !== province) {
              setProvince(code);
              // Đổi tỉnh thì phường cũ không còn thuộc về đâu nữa.
              setWard("");
            }
            setPicker(null);
          }}
        />
      )}
      {picker === "phuong" && (
        <AddressPicker
          title={`Chọn phường/xã · ${province}`}
          items={wards.refreshing ? [] : wards.data ?? []}
          loading={wards.loading || wards.refreshing}
          error={Boolean(wards.error)}
          onClose={() => setPicker(null)}
          onSelect={(code) => {
            setWard(code);
            setPicker(null);
          }}
        />
      )}
    </>
  );
}
