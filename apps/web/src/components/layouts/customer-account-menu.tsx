"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, LogOut, MapPin, ReceiptText, UserRound } from "lucide-react";
import { AddressBookDialog } from "@/features/orders/address-book-dialog";
import { ProfileDialog } from "@/features/orders/profile-dialog";
import styles from "./customer-shell.module.css";

type Dialog = "profile" | "address" | null;

interface CustomerAccountMenuProps {
  /** Nội dung của nút mở menu: avatar + tên, mỗi header vẽ theo kiểu riêng. */
  children: ReactNode;
  /** Không truyền thì menu không có mục Đăng xuất. */
  onSignOut?: () => void;
  /** Lớp CSS thêm cho khối bọc và cho nút, để header nào giữ bố cục của header đó. */
  khoiClassName?: string;
  nutClassName?: string;
}

/**
 * Menu tài khoản của khách, dùng chung cho header thường (CustomerShell)
 * và header trang live. Gom một chỗ để hai header không lệch nhau về
 * mục, nhãn và cách đóng mở (bấm ra ngoài, Esc), như menu tài khoản
 * của Shopee/TikTok ở mọi trang.
 */
export function CustomerAccountMenu({
  children,
  onSignOut,
  khoiClassName: blockClassName = "",
  nutClassName: buttonClassName = "",
}: CustomerAccountMenuProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const blockRef = useRef<HTMLDivElement>(null);

  // Bấm ra ngoài hoặc Esc thì đóng menu — như mọi menu tài khoản.
  useEffect(() => {
    if (!menuOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (!blockRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onOutsideClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutsideClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  function pick(item: Dialog) {
    setMenuOpen(false);
    setDialog(item);
  }

  return (
    <>
      {dialog === "profile" && <ProfileDialog onClose={() => setDialog(null)} />}
      {dialog === "address" && <AddressBookDialog onClose={() => setDialog(null)} />}
      <div className={`${styles.accountBlock} ${blockClassName}`} ref={blockRef}>
        {/* Là <button> chứ không phải <div onClick>: bàn phím và trình đọc
            màn hình mới tới được, và không phải tự gắn role/tabIndex. */}
        <button
          type="button"
          className={`${styles.accountButton} ${buttonClassName}`}
          aria-label="Tài khoản của tôi"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          {children}
          <ChevronDown size={16} className={styles.arrow} aria-hidden="true" />
        </button>
        {menuOpen && (
          <ul className={styles.menu} role="menu" aria-label="Tài khoản của tôi">
            <li role="none">
              <button type="button" role="menuitem" className={styles.menuItem} onClick={() => pick("profile")}>
                <UserRound size={16} aria-hidden="true" /> Thông tin cá nhân
              </button>
            </li>
            <li role="none">
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => {
                  setMenuOpen(false);
                  router.push("/orders");
                }}
              >
                <ReceiptText size={16} aria-hidden="true" /> Đơn mua
              </button>
            </li>
            <li role="none">
              <button type="button" role="menuitem" className={styles.menuItem} onClick={() => pick("address")}>
                <MapPin size={16} aria-hidden="true" /> Địa chỉ nhận hàng
              </button>
            </li>
            {onSignOut && (
              <>
                <li role="separator" className={styles.menuDivider} />
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    className={`${styles.menuItem} ${styles.menuLogout}`}
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                  >
                    <LogOut size={16} aria-hidden="true" /> Đăng xuất
                  </button>
                </li>
              </>
            )}
          </ul>
        )}
      </div>
    </>
  );
}
