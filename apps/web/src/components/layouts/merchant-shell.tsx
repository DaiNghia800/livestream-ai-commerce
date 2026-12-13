"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  type LucideIcon,
  ClipboardCheck,
  CircleHelp,
  CircleUserRound,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Radio,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
  UsersRound,
  Warehouse,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useEffect, useId, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { silentRefreshToken } from "../../features/login/api/refresh-token";
import { Brand } from "./brand";
import styles from "./merchant-shell.module.css";

interface NavItem {
  label: string;
  href?: string;
  icon: LucideIcon;
  exact?: boolean;
  permission?: string;
}

const navigation: NavItem[] = [
  { label: "Tổng quan", href: "/admin", icon: LayoutDashboard, exact: true },
  { label: "Livestream", href: "/admin/livestream", icon: Radio, permission: "livestream:view" },
  { label: "Đơn hàng", href: "/admin/orders", icon: ShoppingCart, permission: "orders:view" },
  { label: "Hàng đợi duyệt", href: "/admin/review-queue", icon: ClipboardCheck, permission: "review_queue:view" },
  { label: "Sản phẩm", href: "/admin/products", icon: Package, permission: "products:view" },
  { label: "Tồn kho", href: "/admin/inventory", icon: Warehouse, permission: "inventory:view" },
  { label: "Thanh toán", href: "/admin/payments", icon: CreditCard, permission: "payments:view" },
  { label: "Vận chuyển", href: "/admin/shipping", icon: Truck, permission: "shipping:view" },
  { label: "Mời shop", href: "/admin/invitations", icon: Store, permission: "invitations:manage" },
  { label: "Quản lý người dùng", href: "/admin/users", icon: UsersRound, permission: "users:view" },
  { label: "Phân quyền vai trò", href: "/admin/roles", icon: ShieldCheck, permission: "roles:manage" },
];

function isActivePath(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function subscribeToStorage(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

function getUserRole(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("user_role") || "";
}

function getUserPermissionsString(): string {
  if (typeof window === "undefined") return "";
  const role = getUserRole();
  if (role === "admin") {
    return [
      "livestream:view", "livestream:manage",
      "orders:view", "orders:manage",
      "review_queue:view", "review_queue:manage",
      "products:view", "products:manage",
      "inventory:view", "inventory:adjust",
      "payments:view", "payments:manage",
      "shipping:view", "shipping:manage",
      "users:view", "users:manage",
      "invitations:manage",
      "roles:manage",
    ].join(",");
  }

  try {
    const raw = localStorage.getItem("user_permissions");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.join(",");
      }
    }
  } catch {
    // ignore
  }

  if (role === "shop_owner") {
    return [
      "livestream:view", "livestream:manage",
      "orders:view", "orders:manage",
      "review_queue:view", "review_queue:manage",
      "products:view", "products:manage",
      "inventory:view", "inventory:adjust",
      "payments:view", "payments:manage",
      "shipping:view", "shipping:manage",
    ].join(",");
  }

  if (role === "warehouse") {
    return [
      "inventory:view", "inventory:adjust",
      "shipping:view", "shipping:manage",
      "orders:view", "products:view",
    ].join(",");
  }

  if (role === "staff") {
    return [
      "livestream:view",
      "orders:view", "orders:manage",
      "review_queue:view", "review_queue:manage",
      "products:view",
    ].join(",");
  }

  return "";
}

/**
 * Extract JWT expiration timestamp in milliseconds.
 * Returns null for non-JWT test tokens or tokens without an `exp` claim, and -1 for malformed JWTs.
 */
function getJwtExpiryMs(token: string | null | undefined): number | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    const parsed = JSON.parse(jsonPayload);
    if (parsed && typeof parsed.exp === "number") {
      return parsed.exp * 1000;
    }
    return null;
  } catch {
    return -1;
  }
}

/**
 * Kiểm tra xem JWT access token có hết hạn hay chưa.
 * Hỗ trợ tự động giải mã payload mà không cần gọi API backend.
 * Với các mock token trong môi trường test (không phải định dạng 3 phần JWT), không coi là hết hạn.
 */
function isJwtExpired(token: string | null | undefined): boolean {
  if (!token) return true;
  const expiryMs = getJwtExpiryMs(token);
  if (expiryMs === null) return false;
  return expiryMs <= Date.now();
}

function clearAuthStorage() {
  localStorage.removeItem("admin_access_token");
  localStorage.removeItem("admin_refresh_token");
  localStorage.removeItem("admin_auth_user");
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
  localStorage.removeItem("auth_user");
  localStorage.removeItem("user_role");
}

function getAdminSession() {
  if (typeof window === "undefined") return false;
  const role = localStorage.getItem("user_role");
  const token =
    localStorage.getItem("admin_access_token") ||
    localStorage.getItem("access_token");
  return (
    role === "admin" &&
    Boolean(token) &&
    !isJwtExpired(token)
  );
}

function getIsAuthenticated(): boolean {
  if (typeof window === "undefined") return false;
  const token =
    localStorage.getItem("admin_access_token") ||
    localStorage.getItem("access_token");
  if (!token || isJwtExpired(token)) {
    return false;
  }
  const role = localStorage.getItem("user_role");
  return role === "admin" || role === "shop_owner";
}

function getProfileSnapshot(): string | null {
  return (
    localStorage.getItem("admin_auth_user") ||
    localStorage.getItem("auth_user") ||
    null
  );
}

function parseProfile(snapshot: string | null): { full_name: string; shop_name?: string } | null {
  if (!snapshot) return null;
  try {
    const value: unknown = JSON.parse(snapshot);
    if (
      typeof value === "object" &&
      value !== null &&
      "full_name" in value &&
      typeof value.full_name === "string"
    ) {
      const record = value as Record<string, unknown>;
      return {
        full_name: value.full_name,
        shop_name: typeof record.shop_name === "string" ? record.shop_name : undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const isAuthenticated = useSyncExternalStore(
    subscribeToStorage,
    getIsAuthenticated,
    () => null
  );

  const isAdminSession = useSyncExternalStore(
    subscribeToStorage,
    getAdminSession,
    () => false
  );
  const userRole = useSyncExternalStore(subscribeToStorage, getUserRole, () => "");
  const userPermissionsStr = useSyncExternalStore(
    subscribeToStorage,
    getUserPermissionsString,
    () => ""
  );

  const activePermissions = useMemo(() => {
    return new Set(userPermissionsStr ? userPermissionsStr.split(",") : []);
  }, [userPermissionsStr]);

  function hasAccess(item: NavItem): boolean {
    if (!item.permission) return true;
    if (userRole === "admin") return true;
    return activePermissions.has(item.permission);
  }
  const profileSnapshot = useSyncExternalStore(
    subscribeToStorage,
    getProfileSnapshot,
    () => null
  );
  const profile = parseProfile(profileSnapshot);
  const profileName = profile?.full_name || (isAdminSession ? "Quản trị viên" : "Quản trị viên");
  const profileRole = profile?.shop_name
    ? `Shop: ${profile.shop_name}`
    : isAdminSession
      ? "Quản trị viên"
      : "Chủ shop / Quản lý";
  const navigationId = useId();

  const isMonitoring = pathname ? /\/monitoring\/?$/.test(pathname) : false;
  const isProductsPage = pathname === "/admin/products" || pathname === "/shop/products";

  // Auth Guard: verify presence of valid non-expired token and valid role
  useEffect(() => {
    let isCancelled = false;

    async function checkAndRefreshAuth() {
      // 1. Only skip redirect when BOTH token and role are valid
      if (getIsAuthenticated()) {
        return;
      }

      const token =
        localStorage.getItem("admin_access_token") ||
        localStorage.getItem("access_token");
      const refreshToken =
        localStorage.getItem("admin_refresh_token") ||
        localStorage.getItem("refresh_token");
      const role = localStorage.getItem("user_role");
      const hasAdminOrShopRole = role === "admin" || role === "shop_owner";

      // 2. If token is missing/expired, try silent refresh only for admin/shop sessions
      if ((!token || isJwtExpired(token)) && refreshToken && (!role || hasAdminOrShopRole)) {
        const refreshed = await silentRefreshToken();
        if (refreshed && !isCancelled && getIsAuthenticated()) {
          return;
        }
      }

      // 3. Refresh failed, no refresh token, or insufficient role -> redirect to login
      if (!isCancelled) {
        clearAuthStorage();
        window.dispatchEvent(new Event("storage"));
        const returnUrl = encodeURIComponent(pathname || "/admin");
        router.replace(`/admin/login?returnUrl=${returnUrl}`);
      }
    }

    if (isAuthenticated === false) {
      void checkAndRefreshAuth();
    }

    return () => {
      isCancelled = true;
    };
  }, [isAuthenticated, pathname, router]);

  // Re-evaluate auth when returning to the tab or when the current JWT expires
  useEffect(() => {
    if (!isAuthenticated) return;

    const notifyAuthChange = () => {
      window.dispatchEvent(new Event("storage"));
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        notifyAuthChange();
      }
    };

    window.addEventListener("focus", notifyAuthChange);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const token =
      localStorage.getItem("admin_access_token") ||
      localStorage.getItem("access_token");
    const expiryMs = getJwtExpiryMs(token);
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    if (expiryMs !== null && expiryMs > 0) {
      const delay = Math.max(0, expiryMs - Date.now());
      // Clamp to signed 32-bit max (~24.8 days) to prevent immediate timer firing
      if (delay <= 2_147_483_647) {
        expiryTimer = setTimeout(notifyAuthChange, delay + 50);
      }
    }

    return () => {
      window.removeEventListener("focus", notifyAuthChange);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (expiryTimer) {
        clearTimeout(expiryTimer);
      }
    };
  }, [isAuthenticated]);

  function signOut() {
    clearAuthStorage();
    window.dispatchEvent(new Event("storage"));
    router.replace("/admin/login");
  }

  // Render a clean fallback while auth check completes
  if (isAuthenticated === null || isAuthenticated === false) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          backgroundColor: "var(--color-surface, #f8fafc)",
          fontFamily: "var(--font-sans, system-ui, sans-serif)",
          color: "var(--color-muted, #64748b)",
        }}
      >
        <p>Đang kiểm tra quyền truy cập…</p>
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      {/* Mobile Top Bar */}
      <div className={styles.mobileBar}>
        <Link className={styles.brandLink} href="/admin" onClick={() => setMenuOpen(false)}>
          <Brand />
        </Link>
        <button
          className={styles.menuButton}
          type="button"
          aria-label={menuOpen ? "Đóng menu quản lý" : "Mở menu quản lý"}
          aria-expanded={menuOpen}
          aria-controls={navigationId}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>

      {/* Mobile Overlay */}
      {menuOpen && (
        <button
          className={styles.backdrop}
          type="button"
          aria-label="Đóng menu quản lý"
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* Floating edge tab to re-open sidebar when collapsed on desktop */}
      {sidebarCollapsed && (
        <button
          type="button"
          onClick={() => setSidebarCollapsed(false)}
          className={styles.floatingExpandTab}
          title="Mở menu quản lý"
          aria-label="Mở menu quản lý"
        >
          <PanelLeftOpen size={16} aria-hidden="true" />
        </button>
      )}

      {/* Sidebar */}
      <aside
        id={navigationId}
        className={`${styles.sidebar} ${menuOpen ? styles.sidebarOpen : ""} ${
          sidebarCollapsed ? styles.sidebarCollapsed : ""
        }`}
      >
        <div className={styles.sidebarHeader}>
          <div className={styles.brandRow}>
            <Link className={styles.brandLink} href="/admin" onClick={() => setMenuOpen(false)}>
              <Brand />
            </Link>
            <button
              type="button"
              className={styles.collapseButton}
              onClick={() => setSidebarCollapsed(true)}
              title="Thu gọn menu điều hướng"
              aria-label="Thu gọn menu điều hướng"
            >
              <PanelLeftClose size={18} aria-hidden="true" />
            </button>
          </div>
          {/* Nút Bắt đầu Live chỉ hiển thị cho Chủ Shop (Merchant). Quản trị viên sàn chỉ giám sát, không live thay shop */}
          {!isAdminSession && (
            <Link
              className={styles.primaryAction}
              href="/admin/livestream"
              title="Lối tắt truy cập quản lý livestream và Studio"
              onClick={() => setMenuOpen(false)}
            >
              <Radio size={18} aria-hidden="true" />
              <span>Bắt đầu Live</span>
            </Link>
          )}
        </div>

        {/* Scrollable Navigation */}
        <nav className={`${styles.navigation} custom-scrollbar`} aria-label="Điều hướng chủ shop">
          {navigation
            .filter(hasAccess)
            .map((item) => {
              if (!item.href) return null;
              const Icon = item.icon;
              const active = isActivePath(pathname, item.href, item.exact);
              return (
                <Link
                  className={`${styles.navLink} ${active ? styles.active : ""}`}
                  href={item.href}
                  key={item.label}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
        </nav>

        {/* Fixed Footer */}
        <p className={styles.support}>
          <CircleHelp size={16} aria-hidden="true" /> Hỗ trợ kỹ thuật
          <br />
          <span>LiveOrder AI Commerce Platform</span>
        </p>
      </aside>

      {/* Content wrapper */}
      <div
        className={`${styles.content} ${isMonitoring ? styles.contentMonitoring : ""} ${
          sidebarCollapsed ? styles.contentExpanded : ""
        }`}
      >
        <header className={styles.header}>
          <label className={styles.search}>
            <span className="sr-only">Tìm kiếm trong khu vực quản trị</span>
            <Search size={18} aria-hidden="true" />
            <input
              placeholder="Tìm theo mã SKU, tên sản phẩm, vị trí kho..."
              disabled
            />
          </label>
          <div className={styles.headerActions}>
            <Link
              aria-label="Xem đơn hàng"
              className={styles.checkoutButton}
              href="/admin/orders"
            >
              <ShoppingCart size={16} aria-hidden="true" />
              <span>Đơn hàng</span>
            </Link>
            <button
              aria-label="Đăng xuất quản trị"
              className={styles.iconButton}
              title="Đăng xuất quản trị"
              type="button"
              onClick={signOut}
            >
              <LogOut size={17} aria-hidden="true" />
            </button>
            <div className={styles.profile} aria-label="Tài khoản đang xem">
              <span className={styles.avatar} aria-hidden="true">
                <CircleUserRound size={21} aria-hidden="true" />
              </span>
              <span className={styles.profileCopy}>
                <strong>{profileName}</strong>
                <small>{profileRole}</small>
              </span>
            </div>
          </div>
        </header>
        <main
          id="main-content"
          className={`${styles.main} ${isMonitoring ? styles.mainMonitoring : ""} ${
            isProductsPage ? styles.mainProduct : ""
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

// Export both names for 100% backward compatibility
export const MerchantShell = AdminShell;
