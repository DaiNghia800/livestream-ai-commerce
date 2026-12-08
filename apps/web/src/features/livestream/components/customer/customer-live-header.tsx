"use client";

import Link from "next/link";
import type { CustomerAuthUser } from "../../types/customer-auth";
import { CustomerAccountMenu } from "@/components/layouts/customer-account-menu";
import {
  Tv,
  CheckCircle2,
  ReceiptText,
  ShieldCheck,
  ShoppingCart,
  LogIn,
} from "lucide-react";

interface CustomerLiveHeaderProps {
  shopName?: string;
  isVerified?: boolean;
  latencyText?: string;
  onOpenOrderLookup?: () => void;
  cartCount?: number;
  onOpenCart?: () => void;
  currentUser?: CustomerAuthUser | null;
  onRequestLogin?: () => void;
  onSignOut?: () => void;
}

export function CustomerLiveHeader({
  shopName = "Thời Trang Hè ChicStyle Official",
  isVerified = true,
  onOpenOrderLookup,
  cartCount,
  onOpenCart,
  currentUser = null,
  onRequestLogin,
  onSignOut,
}: CustomerLiveHeaderProps) {
  return (
    <header className="h-13 sm:h-16 flex-none bg-surface-container-lowest border-b border-outline-variant/40 px-3 sm:px-4 lg:px-6 flex items-center justify-between z-30 shadow-xs">
      {/* Left: Brand + Official Shop Info */}
      <div className="flex items-center gap-2 sm:gap-3 lg:gap-5 min-w-0">
        <Link
          href="/"
          className="flex items-center gap-1.5 sm:gap-2 group transition-opacity hover:opacity-90 flex-none"
          title="Trang chủ LiveOrder AI"
        >
          <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-primary-container flex items-center justify-center text-white shadow-xs group-hover:scale-105 transition-transform">
            <Tv className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="flex flex-col">
            <span className="font-bold text-sm sm:text-base lg:text-lg text-primary tracking-tight leading-none">
              LiveOrder AI
            </span>
            <span className="text-[10px] sm:text-[11px] text-outline font-medium mt-0.5 hidden sm:inline">
              Chốt đơn Livestream tự động
            </span>
          </div>
        </Link>

        <div className="h-5 w-px bg-outline-variant/50 hidden md:block" />

        {/* Shop Identification & Trust Badge */}
        <div className="hidden md:flex items-center gap-2 bg-surface-container-low px-3 py-1.5 rounded-lg border border-outline-variant/30 max-w-[280px] lg:max-w-[360px]">
          <div className="w-6 h-6 rounded-full bg-secondary text-white flex items-center justify-center font-bold text-xs flex-none">
            {shopName.charAt(0).toUpperCase()}
          </div>
          <span className="text-xs font-semibold text-on-surface truncate">
            {shopName}
          </span>
          {isVerified && (
            <span title="Shop chính hãng đã xác thực" className="inline-flex">
              <CheckCircle2 className="w-4 h-4 text-primary flex-none" />
            </span>
          )}
        </div>

        {/* Low latency live stream badge */}
        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 text-xs font-semibold">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <span>Độ trễ thấp</span>
        </div>
      </div>

      {/* Right: Actions & Customer Profile */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 lg:gap-4 flex-none">
        {/* Personal Shopping Cart Button (Giỏ hàng cá nhân của bạn) */}
        <button
          type="button"
          onClick={onOpenCart}
          className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-900 dark:text-amber-300 font-bold text-[11px] sm:text-xs transition-all active:scale-95 cursor-pointer shadow-xs"
          title="Xem giỏ hàng cá nhân của bạn"
          aria-label="Giỏ hàng cá nhân"
        >
          <ShoppingCart className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-700 stroke-[2.2]" />
          <span className="hidden sm:inline">Giỏ hàng</span>
          {cartCount !== undefined && cartCount > 0 && (
            <span className="bg-amber-500 text-slate-950 text-[9px] sm:text-[10px] font-mono font-black px-1 sm:px-1.5 py-0.2 rounded-full">
              {cartCount}
            </span>
          )}
        </button>

        {/* Quick Order Lookup Button */}
        <Link
          href="/tracking"
          prefetch={false}
          onClick={(e) => {
            if (onOpenOrderLookup) {
              e.preventDefault();
              onOpenOrderLookup();
            }
          }}
          className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-container-high/40 rounded-lg transition-colors text-[11px] sm:text-xs font-medium"
          title="Tra cứu tình trạng đơn hàng đã chốt"
        >
          <ReceiptText className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary" />
          <span className="hidden sm:inline">Tra cứu</span>
        </Link>

        {/* Customer Profile Widget or 1-Touch Login Button */}
        {currentUser ? (
          <div className="flex items-center pl-1.5 sm:pl-2 border-l border-outline-variant/40">
            <CustomerAccountMenu nutClassName="flex items-center gap-1.5 sm:gap-2" onSignOut={onSignOut}>
              <div className="relative">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden bg-primary/10 text-primary border border-outline-variant/60 flex items-center justify-center font-bold text-[11px] sm:text-xs">
                  {currentUser.avatar ? (
                    <img
                      src={currentUser.avatar}
                      alt={currentUser.full_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    currentUser.full_name.charAt(0).toUpperCase()
                  )}
                </div>
                <div
                  className="absolute bottom-0 right-0 w-2 h-2 sm:w-2.5 sm:h-2.5 bg-emerald-500 border-2 border-white rounded-full"
                  title="Đang trực tuyến"
                />
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="text-xs font-semibold text-on-surface leading-tight truncate max-w-[120px]">
                  {currentUser.full_name}
                </span>
                <div className="flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-secondary" />
                  <span className="text-[10px] text-secondary font-semibold truncate max-w-[110px]" title={currentUser.email}>
                    {currentUser.email}
                  </span>
                </div>
              </div>
            </CustomerAccountMenu>
          </div>
        ) : (
          <div className="pl-1.5 sm:pl-2 border-l border-outline-variant/40">
            <button
              type="button"
              onClick={onRequestLogin}
              className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg bg-surface-container-lowest hover:bg-surface-container border border-outline-variant/60 hover:border-primary/60 text-[11px] sm:text-xs font-bold text-on-surface flex items-center gap-1.5 sm:gap-2 transition-all shadow-xs cursor-pointer active:scale-95"
              title="Đăng nhập tài khoản để bình luận và mua hàng"
            >
              <LogIn className="w-3.5 h-3.5 text-primary" />
              <span>Đăng nhập</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
