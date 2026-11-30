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
  UserCheck,
} from "lucide-react";
import type { CustomerAuthUser } from "../../types/customer-auth";
import { COMMERCE_API_BASE_URL } from "../../api/create-livestream";

interface CustomerLiveAuthDialogProps {
  open: boolean;
  onClose: () => void;
  onLoginSuccess: (user: CustomerAuthUser) => void;
  actionReason?: string;
}

function generateAccessToken(): string {
  return `livestream_token_${Date.now()}`;
}

export function CustomerLiveAuthDialog({
  open,
  onClose,
  onLoginSuccess,
  actionReason = "Bắt buộc đăng nhập để bình luận & chốt đơn livestream",
}: CustomerLiveAuthDialogProps) {
  const [activeTab, setActiveTab] = useState<"account" | "custom">("account");
  const [accountEmail, setAccountEmail] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [customName, setCustomName] = useState("");
  const [customEmail, setCustomEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleRealAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountEmail.trim() || !accountPassword) return;

    setIsLoading(true);
    setLoginError(null);

    try {
      const res = await fetch(`${COMMERCE_API_BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: accountEmail.trim().toLowerCase(),
          password: accountPassword,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setLoginError(
          body?.detail || body?.message || "Email hoặc mật khẩu không chính xác."
        );
        return;
      }

      const data = await res.json();
      const realUser: CustomerAuthUser = {
        id: String(data.user?.id ?? ""),
        full_name: data.user?.full_name || data.user?.fullName || accountEmail.split("@")[0],
        email: data.user?.email || accountEmail.trim().toLowerCase(),
        role: data.user?.role || "customer",
      };

      try {
        localStorage.setItem("auth_user", JSON.stringify(realUser));
        localStorage.setItem("access_token", data.access_token);
        if (data.refresh_token) {
          localStorage.setItem("refresh_token", data.refresh_token);
        }
        if (realUser.role) {
          localStorage.setItem("user_role", realUser.role);
        }
        window.dispatchEvent(new Event("storage"));
      } catch {
        // localStorage error fallback
      }

      onLoginSuccess(realUser);
      onClose();
    } catch {
      setLoginError("Không thể kết nối đến máy chủ. Vui lòng thử lại.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveAndFinish = (user: CustomerAuthUser) => {
    try {
      localStorage.setItem("auth_user", JSON.stringify(user));
      localStorage.setItem("access_token", generateAccessToken());
      window.dispatchEvent(new Event("storage"));
    } catch {
      // Storage error fallback
    }
    onLoginSuccess(user);
    onClose();
  };

  const handleCustomGuestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customEmail.trim()) return;
    setIsLoading(true);
    setTimeout(() => {
      handleSaveAndFinish({
        id: `usr-${Date.now()}`,
        full_name: customName.trim(),
        email: customEmail.trim().toLowerCase(),
      });
      setIsLoading(false);
    }, 400);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Đăng nhập để chốt đơn & bình luận"
      footer={null}
    >
      <div className="pt-1 w-full space-y-4">
        {/* Banner header quy chuẩn sàn */}
        <div className="p-3 rounded-xl bg-gradient-to-r from-amber-500/10 via-primary/10 to-indigo-500/10 border border-primary/25 flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary text-white flex items-center justify-center flex-none shadow-xs">
            <Zap className="w-5 h-5 fill-current" />
          </div>
          <div className="flex-1 min-w-0 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-on-surface">
              <span>Quy chuẩn sàn TMĐT LiveOrder AI</span>
              <span className="bg-emerald-100 text-emerald-800 text-[10px] px-1.5 py-0.2 rounded font-semibold">
                Xác thực tài khoản
              </span>
            </div>
            <p className="text-on-surface-variant text-[11px] mt-0.5 leading-relaxed">
              {actionReason}. Hệ thống tự động lưu giỏ hàng và gửi email xác nhận đơn về Gmail của bạn ngay khi chốt!
            </p>
          </div>
        </div>

        {/* Tab switchers: Đăng nhập tài khoản thật vs Khách vãng lai */}
        <div className="flex p-1 bg-surface-container-low rounded-xl border border-outline-variant/40 text-xs gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab("account");
              setLoginError(null);
            }}
            className={`flex-1 py-2 px-3 rounded-lg font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer text-xs ${
              activeTab === "account"
                ? "bg-surface-container-lowest text-primary shadow-xs"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <LogIn className="w-4 h-4" />
            <span>Đăng nhập tài khoản</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("custom");
              setLoginError(null);
            }}
            className={`flex-1 py-2 px-3 rounded-lg font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer text-xs ${
              activeTab === "custom"
                ? "bg-surface-container-lowest text-primary shadow-xs"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>Khách vãng lai</span>
          </button>
        </div>

        {activeTab === "account" ? (
          <form onSubmit={handleRealAccountLogin} className="space-y-3">
            {loginError && (
              <div
                className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2"
                role="alert"
              >
                <AlertCircle className="w-4 h-4 flex-none text-rose-600" />
                <span>{loginError}</span>
              </div>
            )}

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
                <a
                  href="/login"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-primary hover:underline font-medium"
                >
                  Chưa có tài khoản? Đăng ký
                </a>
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
          <form onSubmit={handleCustomGuestSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="auth-custom-name"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                Họ và tên hiển thị trong Live <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="auth-custom-name"
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="VD: Nguyễn Văn A"
                  className="dialog-input has-left-icon !pl-10"
                />
                <User className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-custom-email"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                Địa chỉ Gmail nhận hóa đơn &amp; chốt đơn <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="auth-custom-email"
                  type="email"
                  required
                  value={customEmail}
                  onChange={(e) => setCustomEmail(e.target.value)}
                  placeholder="VD: ban@gmail.com"
                  className="dialog-input has-left-icon !pl-10"
                />
                <Mail className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <p className="text-[11px] text-outline mt-1">
                Khi AI nhận diện cú pháp comment, hệ thống sẽ gửi ngay email xác nhận về hộp thư này.
              </p>
            </div>

            <Button
              type="submit"
              disabled={!customName.trim() || !customEmail.trim() || isLoading}
              className="w-full mt-2"
            >
              {isLoading ? "Đang lưu..." : "Xác nhận & Bắt đầu bình luận"}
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
