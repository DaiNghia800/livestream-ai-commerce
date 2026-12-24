"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Pencil,
  Radio,
  CheckCircle2,
  Activity,
  BarChart3,
  Play,
  Share2,
  Check,
  ShoppingBag,
  Store,
} from "lucide-react";
import type { Livestream } from "../../types/livestream";
import { ReplayVideoModal } from "./replay-video-modal";

interface DetailPageHeaderProps {
  session: Livestream;
  isAdmin?: boolean;
}

export function DetailPageHeader({ session, isAdmin = false }: DetailPageHeaderProps) {
  const [showReplayModal, setShowReplayModal] = useState(false);
  const [copiedWatchLink, setCopiedWatchLink] = useState(false);

  const handleCopyWatchLink = async () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      const url = `${window.location.origin}/live/${session.id}`;
      try {
        await navigator.clipboard.writeText(url);
        setCopiedWatchLink(true);
        setTimeout(() => setCopiedWatchLink(false), 2000);
      } catch (err) {
        console.warn("Failed to copy link:", err);
      }
    }
  };

  const getStatusBadge = () => {
    switch (session.status) {
      case "LIVE":
        return (
          <span className="inline-flex items-center gap-2 px-3 py-1 bg-red-50 text-red-700 border border-red-200 rounded-full text-xs font-semibold tracking-wide">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-red-600" />
            </span>
            <span>ĐANG DIỄN RA (LIVE)</span>
          </span>
        );
      case "STARTING":
        return (
          <span className="inline-flex items-center gap-2 px-3 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-full text-xs font-semibold tracking-wide">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-600" />
            </span>
            <span>ĐANG KHỞI TẠO</span>
          </span>
        );
      case "SCHEDULED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-full text-xs font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
            <span>SẮP DIỄN RA</span>
          </span>
        );
      case "DRAFT":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 text-slate-700 border border-slate-200 rounded-full text-xs font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
            <span>BẢN NHÁP</span>
          </span>
        );
      case "ENDED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-purple-50 text-purple-700 border border-purple-200 rounded-full text-xs font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-purple-600" />
            <span>ĐÃ KẾT THÚC</span>
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
      <div className="space-y-1.5">
        {/* Breadcrumb Hierarchy */}
        <nav aria-label="Đường dẫn trang" className="flex items-center gap-1.5 text-xs text-on-surface-variant font-medium">
          <Link href="/admin/livestream" className="hover:text-primary transition-colors">
            Livestream
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-outline" aria-hidden="true" />
          <span className="text-primary font-semibold">Chi tiết phiên</span>
        </nav>

        {/* Session Title, Shop Badge & Live Pulse Badge */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-on-surface font-headline-lg">
            {session.title}
          </h1>
          {session.shopName && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-purple-50 text-purple-700 border border-purple-200 rounded-full text-xs font-semibold">
              <Store className="h-3.5 w-3.5 text-purple-600" aria-hidden="true" />
              <span>Shop: {session.shopName}</span>
            </span>
          )}
          {getStatusBadge()}
        </div>
      </div>

      {/* Action Toolbar by Status & Role */}
      <div className="flex items-center gap-2.5 flex-wrap">
        {/* Nút Sao chép link xem Live cho khách */}
        <button
          type="button"
          onClick={handleCopyWatchLink}
          className={`inline-flex items-center gap-1.5 h-9 px-3 border rounded-lg text-xs font-semibold shadow-xs transition-all active:scale-[0.98] cursor-pointer ${
            copiedWatchLink
              ? "bg-emerald-50 text-emerald-700 border-emerald-300"
              : "bg-white border-outline-variant text-on-surface hover:bg-surface-container-low"
          }`}
          title={`Sao chép link xem live gửi khách hàng: /live/${session.id}`}
        >
          {copiedWatchLink ? (
            <>
              <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span>Đã chép link live</span>
            </>
          ) : (
            <>
              <Share2 className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Chia sẻ link live</span>
            </>
          )}
        </button>

        {/* Nút Xem đơn hàng của phiên (nếu phiên đã hoặc đang có đơn) */}
        {(session.status === "LIVE" || session.status === "ENDED" || (session.aiOrderCount ?? 0) > 0) && (
          <Link
            href={`/admin/orders?livestreamId=${session.id}`}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-all active:scale-[0.98]"
            title="Mở danh sách đơn hàng của phiên này"
          >
            <ShoppingBag className="h-4 w-4 text-white" aria-hidden="true" />
            <span>Xem đơn hàng</span>
          </Link>
        )}

        {/* DRAFT: Chủ shop chỉnh sửa & vào Studio (Admin chỉ xem) */}
        {session.status === "DRAFT" && !isAdmin && (
          <>
            <Link
              href={`/admin/livestream/${session.id}/edit`}
              className="inline-flex items-center gap-2 h-9 px-3.5 bg-white border border-outline-variant text-on-surface text-xs font-semibold rounded-lg hover:bg-surface-container-low transition-all active:scale-[0.98] shadow-xs"
            >
              <Pencil className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Chỉnh sửa phiên</span>
            </Link>
            <Link
              href={`/admin/livestream/${session.id}/studio`}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-primary/10 text-primary border border-primary/20 hover:bg-primary/15 text-xs font-semibold rounded-lg transition-all active:scale-[0.98]"
            >
              <Radio className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Vào Studio</span>
            </Link>
          </>
        )}

        {/* SCHEDULED: Chủ shop chỉnh sửa & vào Studio (Admin chỉ xem) */}
        {session.status === "SCHEDULED" && !isAdmin && (
          <>
            <Link
              href={`/admin/livestream/${session.id}/edit`}
              className="inline-flex items-center gap-2 h-9 px-3.5 bg-white border border-outline-variant text-on-surface text-xs font-semibold rounded-lg hover:bg-surface-container-low transition-all active:scale-[0.98] shadow-xs"
            >
              <Pencil className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Chỉnh sửa phiên</span>
            </Link>
            <Link
              href={`/admin/livestream/${session.id}/studio`}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-primary/10 text-primary border border-primary/20 hover:bg-primary/15 text-xs font-semibold rounded-lg transition-all active:scale-[0.98]"
            >
              <Radio className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Vào Studio</span>
            </Link>
          </>
        )}

        {/* STARTING or LIVE: Giám sát cho Admin / Vào Studio cho Chủ shop */}
        {(session.status === "LIVE" || session.status === "STARTING") && (
          <>
            <Link
              href={`/admin/livestream/${session.id}/monitoring`}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-white border border-outline-variant hover:bg-surface-container text-on-surface text-xs font-semibold rounded-lg shadow-xs transition-all active:scale-[0.98]"
            >
              <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Theo dõi Live</span>
            </Link>
            {!isAdmin && (
              <Link
                href={`/admin/livestream/${session.id}/studio`}
                className="inline-flex items-center gap-2 h-9 px-4 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg shadow-xs transition-all active:scale-[0.98]"
              >
                <Radio className="h-4 w-4 text-white animate-pulse" aria-hidden="true" />
                <span>Vào Studio (Đang phát)</span>
              </Link>
            )}
          </>
        )}

        {/* ENDED: Kết thúc & tổng kết */}
        {session.status === "ENDED" && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowReplayModal(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-all active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-white text-white" aria-hidden="true" />
              <span>Xem lại video (Replay)</span>
            </button>
            <Link
              href={`/admin/livestream/${session.id}/report`}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-primary text-white hover:bg-primary-container text-xs font-semibold rounded-lg shadow-xs transition-all active:scale-[0.98]"
            >
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              <span>Xem báo cáo tổng kết</span>
            </Link>
            <Link
              href={`/admin/livestream/${session.id}/monitoring`}
              className="inline-flex items-center gap-1.5 h-9 px-3 bg-white border border-outline-variant hover:bg-surface-container text-on-surface text-xs font-semibold rounded-lg shadow-xs transition-all active:scale-[0.98]"
            >
              <Activity className="h-4 w-4 text-purple-600" aria-hidden="true" />
              <span>Nhật ký giám sát</span>
            </Link>
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-medium">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span>Phiên đã hoàn tất phát sóng</span>
            </div>
          </div>
        )}
      </div>

      <ReplayVideoModal
        isOpen={showReplayModal}
        onClose={() => setShowReplayModal(false)}
        sessionTitle={session.title}
        replayUrl={session.replayUrl}
        livestreamId={session.id}
      />
    </header>
  );
}