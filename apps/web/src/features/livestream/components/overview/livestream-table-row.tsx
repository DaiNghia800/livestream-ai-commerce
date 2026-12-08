import Link from "next/link";
import {
  Archive,
  BarChart3,
  Clapperboard,
  Eye,
  FileEdit,
  MoreVertical,
  Radio,
  RadioTower,
  Timer,
  Trash2,
  User,
} from "lucide-react";
import type { Livestream } from "../../types/livestream";

interface LivestreamTableRowProps {
  item: Livestream;
  onDelete?: (item: Livestream) => void;
  isDeleting?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (id: string) => void;
  isAdmin?: boolean;
}

export function LivestreamTableRow({
  item,
  onDelete,
  isDeleting = false,
  isSelected = false,
  onToggleSelect,
  isAdmin = false,
}: LivestreamTableRowProps) {
  const isLive = item.status === "LIVE";
  const isStarting = item.status === "STARTING";
  const isScheduled = item.status === "SCHEDULED";
  const isDraft = item.status === "DRAFT";
  const isEnded = item.status === "ENDED";
  const hasConfirmedOrders = Boolean(
    item.hasConfirmedOrders || (item.confirmedOrderCount && item.confirmedOrderCount > 0)
  );
  const isSelectable = !isLive && !isStarting;

  return (
    <tr
      className={`border-b border-outline-variant/50 transition-colors text-xs ${
        isSelected
          ? "bg-primary/10 hover:bg-primary/15"
          : isLive
          ? "bg-red-50/25 hover:bg-red-50/45"
          : isStarting
          ? "bg-amber-50/25 hover:bg-amber-50/45"
          : "hover:bg-surface-container-low/40"
      }`}
    >
      {/* 1. Checkbox */}
      <td className="py-3 px-3.5 text-center">
        <input
          type="checkbox"
          checked={isSelected}
          disabled={!isSelectable}
          onChange={() => onToggleSelect?.(item.id)}
          title={!isSelectable ? "Không thể chọn phiên đang phát sóng" : `Chọn phiên ${item.title}`}
          aria-label={`Chọn phiên ${item.title}`}
          className="h-4 w-4 rounded border-outline-variant text-primary focus:ring-1 focus:ring-primary/40 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
        />
      </td>

      {/* 2. Tên phiên & Mã phiên */}
      <td className="py-3 px-3.5 min-w-[280px]">
        <div className="flex items-center gap-3">
          {/* Thumbnail */}
          <div className="relative h-11 w-16 shrink-0 overflow-hidden rounded-lg border border-outline-variant bg-surface-container shadow-xs">
            {item.thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.thumbnail}
                alt={item.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center border border-dashed border-outline-variant text-outline">
                <Clapperboard className="h-4 w-4" aria-hidden="true" />
              </div>
            )}

            {isLive && (
              <span className="absolute top-1 left-1 flex items-center gap-0.5 rounded bg-red-600 px-1 py-0.5 text-[9px] font-bold text-white uppercase tracking-wider shadow-xs">
                <span className="h-1 w-1 rounded-full bg-white animate-pulse" />
                Live
              </span>
            )}
            {isStarting && (
              <span className="absolute top-1 left-1 flex items-center gap-0.5 rounded bg-amber-600 px-1 py-0.5 text-[9px] font-bold text-white uppercase tracking-wider shadow-xs">
                <span className="h-1 w-1 rounded-full bg-white animate-ping" />
                Init
              </span>
            )}
          </div>

          {/* Title & Host info */}
          <div className="flex min-w-0 flex-col">
            <Link
              href={`/shop/livestream/${item.id}`}
              className="truncate text-[13px] font-semibold text-on-surface transition-colors hover:text-primary"
              title={`Xem chi tiết: ${item.title}`}
            >
              {item.title}
            </Link>
            <div className="mt-0.5 flex items-center gap-2 flex-wrap">
              {isAdmin && item.shopName && (
                <span className="inline-flex items-center gap-1 rounded bg-secondary-container/80 px-1.5 py-0.5 text-[10px] font-medium text-on-secondary-container">
                  🏪 {item.shopName}
                </span>
              )}
              <span
                className={`flex items-center gap-1 text-[11px] truncate ${isLive ? "font-medium text-primary" : "text-on-surface-variant"
                  }`}
              >
                <User className="h-3 w-3 shrink-0 text-outline" aria-hidden="true" />
                <span className="truncate">{item.hostName || "--"}</span>
              </span>
            </div>
          </div>
        </div>
      </td>

      {/* 3. Thời gian phát */}
      <td className="py-3 px-3.5 min-w-[160px]">
        <div className="flex flex-col">
          <span
            className={`font-medium tabular-nums text-xs ${isDraft ? "text-outline" : "text-on-surface"
              }`}
          >
            {item.timeDisplay || "--"}
          </span>
          <span
            className={`mt-0.5 flex items-center gap-1 text-[11px] ${isLive
              ? "font-semibold text-red-600"
              : isStarting
                ? "font-semibold text-amber-600"
                : isScheduled
                  ? "font-medium text-blue-700"
                  : "text-outline"
              }`}
          >
            {isLive && <Timer className="h-3 w-3 shrink-0" aria-hidden="true" />}
          </span>
        </div>
      </td>

      {/* 4. Số sản phẩm */}
      <td className="py-3 px-3.5 text-center min-w-[90px]">
        <span
          className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-bold tabular-nums ${item.productCount > 0
            ? "bg-surface-container-low text-primary"
            : "bg-surface-container text-outline"
            }`}
        >
          {item.productCount} SP
        </span>
      </td>

      {/* 5. Doanh thu & Mắt xem */}
      <td className="py-3 px-3.5 text-right min-w-[150px]">
        {isLive ? (
          <div className="flex flex-col items-end">
            <span className="flex items-center gap-1 font-bold tabular-nums text-xs text-red-600">
              <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{(item.currentViewers ?? 0).toLocaleString("vi-VN")} xem</span>
            </span>
            <span className="text-[11px] font-medium tabular-nums text-on-surface-variant">
              {item.revenueDisplay || (item.revenue ? `${item.revenue.toLocaleString("vi-VN")} ₫` : "0 ₫")}
              {item.aiOrderCount ? ` • ${item.aiOrderCount} đơn` : ""}
            </span>
          </div>
        ) : isEnded ? (
          <div className="flex flex-col items-end">
            <span className="font-bold tabular-nums text-xs text-on-surface">
              {item.revenueDisplay || (item.revenue ? `${item.revenue.toLocaleString("vi-VN")} ₫` : "0 ₫")}
            </span>
            <span className="text-[11px] font-medium tabular-nums text-outline">
              {item.aiOrderCount ? `${item.aiOrderCount} đơn` : "0 đơn"}
              {item.peakViewers ? ` • Đỉnh ${item.peakViewers.toLocaleString("vi-VN")}` : ""}
            </span>
          </div>
        ) : isStarting ? (
          <div className="flex flex-col items-end">
            <span className="text-xs font-semibold text-amber-600">Đang khởi tạo</span>
            <span className="text-[11px] text-outline">Chờ mắt xem</span>
          </div>
        ) : (
          <span className="text-xs text-outline font-medium">--</span>
        )}
      </td>

      {/* 6. Trạng thái */}
      <td className="py-3 px-3.5 text-center min-w-[125px]">
        {isLive && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
            <span className="h-1.5 w-1.5 rounded-full bg-red-600 animate-pulse" />
            ĐANG PHÁT
          </span>
        )}

        {isStarting && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-600 animate-ping" />
            ĐANG KẾT NỐI
          </span>
        )}

        {isScheduled && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
            SẮP DIỄN RA
          </span>
        )}

        {isDraft && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
            BẢN NHÁP
          </span>
        )}

        {isEnded && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[11px] font-bold text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-secondary" />
            ĐÃ KẾT THÚC
          </span>
        )}
      </td>

      {/* 7. Thao tác chuẩn theo trạng thái phiên */}
      <td className="py-3 px-3.5 text-right min-w-[145px]">
        <div className="flex items-center justify-end gap-1.5">
          {/* Phân quyền thao tác: Quản trị viên sàn (Admin) chỉ Giám sát / Xem chi tiết | Chủ shop (Merchant) mới Vào Studio phát sóng */}
          {isAdmin ? (
            <>
              {isLive || isStarting ? (
                <Link
                  href={`/admin/livestream/${item.id}/monitoring`}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-600/30 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100"
                  title="Giám sát luồng phát sóng"
                >
                  <Eye className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                  <span>Giám sát</span>
                </Link>
              ) : null}

              {isEnded && (
                <Link
                  href={`/admin/livestream/${item.id}/report`}
                  className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-700 transition-colors hover:bg-purple-100"
                >
                  <BarChart3 className="h-3.5 w-3.5 text-purple-600" aria-hidden="true" />
                  <span>Báo cáo</span>
                </Link>
              )}

              <Link
                href={`/admin/livestream/${item.id}`}
                className="inline-flex items-center gap-1 rounded-lg border border-outline-variant bg-surface px-2.5 py-1 text-xs font-medium text-on-surface transition-colors hover:bg-surface-container-low"
              >
                <span>Chi tiết</span>
              </Link>
            </>
          ) : (
            <>
              {isLive && (
                <Link
                  href={`/admin/livestream/${item.id}/studio`}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-red-700"
                >
                  <RadioTower className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Vào Studio</span>
                </Link>
              )}

              {isScheduled && (
                <>
                  <Link
                    href={`/admin/livestream/${item.id}/studio`}
                    className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/10"
                  >
                    <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Vào Studio</span>
                  </Link>
                  <Link
                    href={`/admin/livestream/${item.id}/edit`}
                    title="Chỉnh sửa phiên"
                    aria-label={`Chỉnh sửa phiên ${item.title}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-outline-variant text-outline transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                  >
                    <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </>
              )}

              {isStarting && (
                <Link
                  href={`/admin/livestream/${item.id}/studio`}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-600/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-500 transition-colors hover:bg-amber-500/20"
                >
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Vào Studio</span>
                </Link>
              )}

              {isDraft && (
                <Link
                  href={`/admin/livestream/${item.id}/edit`}
                  className="inline-flex items-center gap-1 rounded-lg border border-outline-variant bg-surface px-2.5 py-1 text-xs font-medium text-on-surface transition-colors hover:bg-surface-container-low"
                >
                  <FileEdit className="h-3.5 w-3.5 text-outline" aria-hidden="true" />
                  <span>Chỉnh sửa</span>
                </Link>
              )}

              {isEnded && (
                <>
                  <Link
                    href={`/shop/livestream/${item.id}/report`}
                    className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-700 transition-colors hover:bg-purple-100"
                  >
                    <BarChart3 className="h-3.5 w-3.5 text-purple-600" aria-hidden="true" />
                    <span>Báo cáo</span>
                  </Link>
                  <Link
                    href={`/shop/livestream/${item.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-outline-variant bg-surface px-2.5 py-1 text-xs font-medium text-on-surface transition-colors hover:bg-surface-container-low"
                  >
                    <span>Chi tiết</span>
                  </Link>
                </>
              )}
            </>
          )}

          {/* Thao tác phụ: Xóa hoặc xem thông tin lưu trữ */}
          {!isLive && !isStarting ? (
            <button
              type="button"
              onClick={() => onDelete?.(item)}
              disabled={isDeleting}
              title={
                hasConfirmedOrders
                  ? "Phiên đã phát sinh đơn đặt hàng thực tế (Được lưu trữ để bảo vệ dữ liệu)"
                  : isDraft
                  ? "Xóa bản nháp"
                  : isScheduled
                  ? "Xóa phiên lên lịch"
                  : "Xóa phiên livestream"
              }
              aria-label={
                hasConfirmedOrders
                  ? "Phiên đã phát sinh đơn đặt hàng (Được lưu trữ để bảo vệ dữ liệu)"
                  : isDraft
                  ? "Xóa bản nháp"
                  : isScheduled
                  ? "Xóa phiên lên lịch"
                  : "Xóa phiên livestream"
              }
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors disabled:opacity-50 cursor-pointer ${
                hasConfirmedOrders
                  ? "text-outline/70 hover:bg-surface-container hover:text-on-surface"
                  : "text-outline hover:bg-red-50 hover:text-red-600"
              }`}
            >
              {hasConfirmedOrders ? (
                <Archive className="h-3.5 w-3.5 text-outline/80" aria-hidden="true" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          ) : (
            <button
              type="button"
              title="Tùy chọn khác"
              aria-label="Tùy chọn khác"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-outline transition-colors hover:bg-surface-container hover:text-on-surface"
            >
              <MoreVertical className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
