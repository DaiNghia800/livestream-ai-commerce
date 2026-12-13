"use client";

import Link from "next/link";
import { ArrowLeft, Clock, Eye, Radio, ShieldAlert, Store, Tv } from "lucide-react";
import type { LivestreamStatus } from "../../types/livestream";

export interface MonitoringSessionHeaderProps {
  sessionId: string;
  sessionTitle: string;
  status: LivestreamStatus;
  duration?: string;
  viewers?: number;
  channelName?: string;
  shopName?: string;
  isAdmin?: boolean;
  onEmergencyStop?: () => void;
  className?: string;
}

export function MonitoringSessionHeader({
  sessionId,
  sessionTitle,
  status,
  duration,
  viewers,
  channelName,
  shopName,
  isAdmin = false,
  onEmergencyStop,
  className = "",
}: MonitoringSessionHeaderProps) {
  const isLive = status === "LIVE";
  const isEnded = status === "ENDED";
  const isScheduled = status === "SCHEDULED";
  const isDraft = status === "DRAFT";

  const detailPath = `${isAdmin ? "/admin" : "/shop"}/livestream/${sessionId}`;

  return (
    <div
      className={`bg-white px-3 sm:px-5 lg:px-6 py-2 sm:py-2.5 border-b border-slate-200 shadow-2xs flex items-center justify-between gap-2 sm:gap-3 shrink-0 ${className}`}
    >
      {/* Left side: Back breadcrumb, Live Status, Title, Shop Badge & Session Code */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
        <Link
          href={detailPath}
          className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition shrink-0 text-xs font-semibold"
          title="Quay về trang chi tiết phiên"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden md:inline">Chi tiết</span>
        </Link>

        <div className="h-4 w-px bg-slate-200 shrink-0 hidden sm:block" aria-hidden="true" />

        {/* Live Status Badge */}
        {isLive && (
          <div className="flex items-center gap-1.5 bg-red-50 text-red-700 border border-red-200/90 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full shadow-2xs shrink-0">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-red-600" />
            </span>
            <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase whitespace-nowrap">
              <span className="hidden sm:inline">ĐANG PHÁT TRỰC TIẾP</span>
              <span className="sm:hidden">LIVE</span>
            </span>
          </div>
        )}

        {isScheduled && (
          <div className="flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-200 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full shrink-0">
            <Radio className="h-3 w-3 text-blue-600 shrink-0" aria-hidden="true" />
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">
              <span className="hidden sm:inline">CHUẨN BỊ PHÁT</span>
              <span className="sm:hidden">SẮP LIVE</span>
            </span>
          </div>
        )}

        {isEnded && (
          <div className="flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full shrink-0">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">
              ĐÃ KẾT THÚC
            </span>
          </div>
        )}

        {isDraft && (
          <div className="flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full shrink-0">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">
              BẢN NHÁP
            </span>
          </div>
        )}

        {/* Shop Badge (Admin & Multi-tenant) */}
        {shopName && (
          <div
            className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 text-xs font-semibold shrink-0"
            title={`Cửa hàng: ${shopName}`}
          >
            <Store className="h-3.5 w-3.5 text-purple-600 shrink-0" aria-hidden="true" />
            <span className="truncate max-w-[140px]">{shopName}</span>
          </div>
        )}

        {/* Session Title */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <h1
            className="m-0 text-xs sm:text-sm font-headline-md font-bold text-slate-900 tracking-tight truncate"
            title={sessionTitle}
          >
            {sessionTitle}
          </h1>
        </div>
      </div>

      {/* Right side: Live Duration, Viewers & Action Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {isLive && (
          <>
            {duration && (
              <div
                className="hidden md:flex items-center gap-1.5 px-2 xl:px-2.5 py-1 rounded-lg bg-slate-50 text-slate-600 border border-slate-200 text-xs shrink-0"
                title={`Thời gian: ${duration}`}
              >
                <Clock className="h-3.5 w-3.5 text-indigo-600 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">
                  <span className="hidden xl:inline">Thời gian: </span>
                  <strong className="text-slate-900 font-semibold">{duration}</strong>
                </span>
              </div>
            )}
            {typeof viewers === "number" && (
              <div
                className="hidden sm:flex items-center gap-1.5 px-2 xl:px-2.5 py-1 rounded-lg bg-slate-50 text-slate-600 border border-slate-200 text-xs shrink-0"
                title={`Mắt xem: ${viewers.toLocaleString("vi-VN")}`}
              >
                <Eye className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">
                  <span className="hidden xl:inline">Mắt xem: </span>
                  <strong className="text-slate-900 font-bold">{viewers.toLocaleString("vi-VN")}</strong>
                </span>
              </div>
            )}
          </>
        )}

        {/* Admin Moderation: Emergency Stop / Kill Switch button */}
        {isAdmin && isLive && onEmergencyStop && (
          <button
            type="button"
            onClick={onEmergencyStop}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-red-300 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition active:scale-95 shadow-2xs shrink-0 cursor-pointer"
            title="Cưỡng chế dừng phiên livestream nếu phát hiện vi phạm tiêu chuẩn cộng đồng"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-white shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline whitespace-nowrap">Dừng phiên vi phạm</span>
            <span className="sm:hidden whitespace-nowrap">Khóa live</span>
          </button>
        )}

        {/* Merchant Role: Link to Broadcast Studio */}
        {!isAdmin && (
          <Link
            href={`/shop/livestream/${sessionId}/studio`}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-300 hover:border-indigo-600 bg-white hover:bg-indigo-50/40 text-slate-800 hover:text-indigo-600 text-xs font-semibold transition active:scale-95 shadow-2xs shrink-0"
            title="Mở Broadcast Studio để điều khiển phát sóng"
          >
            <Tv className="h-3.5 w-3.5 text-indigo-600 shrink-0" aria-hidden="true" />
            <span className="hidden lg:inline whitespace-nowrap">Xem Broadcast Studio</span>
            <span className="lg:hidden whitespace-nowrap">Studio</span>
          </Link>
        )}
      </div>
    </div>
  );
}
