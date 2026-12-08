"use client";

import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  ShieldCheck,
  Mail,
  User,
  Zap,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  AlertCircle,
  UserPlus,
} from "lucide-react";
import type { CustomerAuthUser } from "../../types/customer-auth";
import { COMMERCE_API_BASE_URL } from "../../api/create-livestream";

interface CustomerLiveAuthDialogProps {
  open: boolean;
  onClose: () => void;
  onLoginSuccess: (user: CustomerAuthUser) => void;
  actionReason?: string;
}

function persistCustomerAuthSession(
  data: {
    access_token?: string;
    refresh_token?: string;
    user?: {
      id?: number | string;
      full_name?: string;
      fullName?: string;
      email?: string;
      role?: string;
    };
  },
  fallbackEmail: string,
  fallbackName?: string
): CustomerAuthUser {
  const role = data.user?.role || "customer";
  const realUser: CustomerAuthUser = {
    id: String(data.user?.id ?? ""),
    full_name:
      data.user?.full_name ||
      data.user?.fullName ||
      fallbackName?.trim() ||
      fallbackEmail.split("@")[0],
    email: data.user?.email || fallbackEmail.trim().toLowerCase(),
    role,
  };

  try {
    localStorage.setItem("auth_user", JSON.stringify(realUser));
    if (data.access_token) {
      localStorage.setItem("access_token", data.access_token);
    }
    if (data.refresh_token) {
      localStorage.setItem("refresh_token", data.refresh_token);
    }
    localStorage.setItem("user_role", role);

    const isStaffOrAdmin = role === "admin" || role === "shop_owner";
    if (!isStaffOrAdmin) {
      localStorage.removeItem("admin_access_token");
      localStorage.removeItem("admin_refresh_token");
      localStorage.removeItem("admin_auth_user");
    }

    window.dispatchEvent(new Event("storage"));
  } catch {
    // localStorage error fallback
  }

  return realUser;
}

export function CustomerLiveAuthDialog({
  open,
  onClose,
  onLoginSuccess,
  actionReason = "Bắt buộc đăng nhập để bình luận, thêm giỏ & chốt đơn livestream",
}: CustomerLiveAuthDialogProps) {
  const [activeTab, setActiveTab] = useState<"login" | "register">("login");
  const [accountEmail, setAccountEmail] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [registerName, setRegisterName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [registerConfirmPassword, setRegisterConfirmPassword] = useState("");
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);

  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleRealAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountEmail.trim() || !accountPassword) return;

    setIsLoading(true);
    setAuthError(null);

    try {
      const res = await fetch(`${COMMERCE_API_BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: accountEmail.trim().toLowerCase(),
          password: accountPassword,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setAuthError(
          data?.detail || data?.message || "Email hoặc mật khẩu không chính xác."
        );
        return;
      }

      if (!data?.access_token) {
        setAuthError("Phiên đăng nhập không hợp lệ từ máy chủ.");
        return;
      }

      const realUser = persistCustomerAuthSession(data, accountEmail);
      onLoginSuccess(realUser);
      onClose();
    } catch {
      setAuthError("Không thể kết nối đến máy chủ. Vui lòng thử lại.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = registerName.trim();
    const cleanEmail = registerEmail.trim().toLowerCase();

    if (cleanName.length < 2) {
      setAuthError("Họ tên tối thiểu 2 ký tự.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthError("Email không hợp lệ.");
      return;
    }
    if (registerPassword.length < 8) {
      setAuthError("Mật khẩu tối thiểu 8 ký tự.");
      return;
    }
    if (registerPassword !== registerConfirmPassword) {
      setAuthError("Mật khẩu xác nhận không khớp.");
      return;
    }

    setIsLoading(true);
    setAuthError(null);

    try {
      const res = await fetch(`${COMMERCE_API_BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: cleanName,
          email: cleanEmail,
          password: registerPassword,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setAuthError(
          data?.detail || data?.message || "Không thể đăng ký tài khoản."
        );
        return;
      }

      if (!data?.access_token) {
        setAuthError("Đăng ký xong nhưng không nhận được phiên đăng nhập.");
        return;
      }

      const realUser = persistCustomerAuthSession(data, cleanEmail, cleanName);
      onLoginSuccess(realUser);
      onClose();
    } catch {
      setAuthError("Không thể kết nối đến máy chủ. Vui lòng thử lại.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Đăng nhập để chốt đơn & bình luận"
      footer={null}
    >
      <div className="pt-1 w-full space-y-4">
        {/* Banner header */}
        <div className="p-3 rounded-xl bg-gradient-to-r from-amber-500/10 via-primary/10 to-indigo-500/10 border border-primary/25 flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary text-white flex items-center justify-center flex-none shadow-xs">
            <Zap className="w-5 h-5 fill-current" />
          </div>
          <div className="flex-1 min-w-0 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-on-surface">
              <span>Tài khoản mua hàng LiveOrder AI</span>
              <span className="bg-emerald-100 text-emerald-800 text-[10px] px-1.5 py-0.2 rounded font-semibold">
                Xác thực bảo mật
              </span>
            </div>
            <p className="text-on-surface-variant text-[11px] mt-0.5 leading-relaxed">
              {actionReason}. Đơn hàng, sổ địa chỉ và giỏ hàng được đồng bộ trực tiếp vào tài khoản của bạn.
            </p>
          </div>
        </div>

        {/* Tab switchers: Đăng nhập vs Đăng ký nhanh */}
        <div
          className="flex p-1 bg-surface-container-low rounded-xl border border-outline-variant/40 text-xs gap-1"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "login"}
            onClick={() => {
              setActiveTab("login");
              setAuthError(null);
            }}
            className={`flex-1 py-2 px-3 rounded-lg font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer text-xs ${
              activeTab === "login"
                ? "bg-surface-container-lowest text-primary shadow-xs"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <LogIn className="w-4 h-4" />
            <span>Đăng nhập tài khoản</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "register"}
            onClick={() => {
              setActiveTab("register");
              setAuthError(null);
            }}
            className={`flex-1 py-2 px-3 rounded-lg font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer text-xs ${
              activeTab === "register"
                ? "bg-surface-container-lowest text-primary shadow-xs"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>Đăng ký nhanh</span>
          </button>
        </div>

        {authError && (
          <div
            className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2"
            role="alert"
          >
            <AlertCircle className="w-4 h-4 flex-none text-rose-600" />
            <span>{authError}</span>
          </div>
        )}

        {activeTab === "login" ? (
          <form onSubmit={handleRealAccountLogin} className="space-y-3">
            <div>
              <label
                htmlFor="auth-account-email"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                Email đăng ký <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="auth-account-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={accountEmail}
                  onChange={(e) => setAccountEmail(e.target.value)}
                  placeholder="VD: khachhang@gmail.com"
                  className="dialog-input has-left-icon !pl-10"
                />
                <Mail className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="auth-account-password"
                  className="block text-xs font-semibold text-on-surface"
                >
                  Mật khẩu <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("register");
                    setAuthError(null);
                  }}
                  className="text-[11px] text-primary hover:underline font-medium cursor-pointer"
                >
                  Chưa có tài khoản? Đăng ký ngay
                </button>
              </div>
              <div className="relative">
                <input
                  id="auth-account-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={accountPassword}
                  onChange={(e) => setAccountPassword(e.target.value)}
                  placeholder="••••••••"
                  className="dialog-input has-left-icon has-right-icon !pl-10 !pr-10"
                />
                <Lock className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer p-0.5"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={!accountEmail.trim() || !accountPassword || isLoading}
              className="w-full mt-2"
            >
              {isLoading ? "Đang xác thực..." : "Đăng nhập & Bắt đầu bình luận"}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleQuickRegister} className="space-y-3">
            <div>
              <label
                htmlFor="auth-register-name"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                Họ và tên <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="auth-register-name"
                  type="text"
                  required
                  minLength={2}
                  value={registerName}
                  onChange={(e) => setRegisterName(e.target.value)}
                  placeholder="VD: Nguyễn Văn A"
                  className="dialog-input has-left-icon !pl-10"
                />
                <User className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-register-email"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                Email <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="auth-register-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={registerEmail}
                  onChange={(e) => setRegisterEmail(e.target.value)}
                  placeholder="VD: khachhang@gmail.com"
                  className="dialog-input has-left-icon !pl-10"
                />
                <Mail className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="auth-register-password"
                  className="block text-xs font-semibold text-on-surface mb-1"
                >
                  Mật khẩu (từ 8 ký tự) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    id="auth-register-password"
                    type={showRegisterPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={registerPassword}
                    onChange={(e) => setRegisterPassword(e.target.value)}
                    placeholder="••••••••"
                    className="dialog-input has-left-icon has-right-icon !pl-10 !pr-9"
                  />
                  <Lock className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowRegisterPassword(!showRegisterPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer p-0.5"
                    aria-label={showRegisterPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showRegisterPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-register-confirm-password"
                  className="block text-xs font-semibold text-on-surface mb-1"
                >
                  Xác nhận mật khẩu <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    id="auth-register-confirm-password"
                    type={showRegisterPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={registerConfirmPassword}
                    onChange={(e) => setRegisterConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="dialog-input has-left-icon !pl-10"
                  />
                  <Lock className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>

            <Button
              type="submit"
              disabled={
                !registerName.trim() ||
                !registerEmail.trim() ||
                !registerPassword ||
                !registerConfirmPassword ||
                isLoading
              }
              className="w-full mt-2"
            >
              {isLoading ? "Đang tạo tài khoản..." : "Đăng ký & Bắt đầu bình luận"}
            </Button>
          </form>
        )}

        {/* Security Trust Footer */}
        <div className="pt-2 border-t border-outline-variant/30 flex items-center justify-center gap-1.5 text-[11px] text-outline">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>Bảo mật 100% • Xác thực an toàn chuẩn SSL/TLS</span>
        </div>
      </div>
    </Dialog>
  );
}
