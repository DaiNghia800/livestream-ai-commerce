"use client";

import { Building2, DollarSign, Percent, ShieldCheck, Store, Wallet } from "lucide-react";
import type { OrderStatusSummaryData } from "../../types/report";

export interface ReportPlatformSettlementProps {
  shopName?: string;
  merchantId?: string;
  orderSummary?: OrderStatusSummaryData;
  totalRevenueRaw?: number;
}

export function ReportPlatformSettlement({
  shopName = "Bé heo",
  merchantId,
  orderSummary,
  totalRevenueRaw,
}: ReportPlatformSettlementProps) {
  // Tổng doanh thu GMV (ưu tiên confirmedRevenue từ orderSummary, sau đó đến totalRevenueRaw)
  const gmv = orderSummary?.confirmedRevenue ?? totalRevenueRaw ?? 0;

  // Tỷ lệ hoa hồng sàn chuẩn: 5.0%
  const commissionRate = 0.05;
  const platformFee = Math.round(gmv * commissionRate);
  const netPayout = Math.max(0, gmv - platformFee);

  const formatVnd = (amount: number) => {
    return `${amount.toLocaleString("vi-VN")} đ`;
  };

  return (
    <div className="bg-white rounded-2xl border border-indigo-100 shadow-sm overflow-hidden space-y-4">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-purple-900 text-white px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-indigo-300" aria-hidden="true" />
            <h3 className="text-sm sm:text-base font-bold font-headline-md tracking-tight text-white">
              Đối soát Doanh thu &amp; Hoa hồng Sàn (Platform Commission &amp; Settlement)
            </h3>
          </div>
          <p className="text-xs text-indigo-200">
            Phân bổ dòng tiền thanh toán và quyết toán hoa hồng giữa Sàn TMĐT và Chủ Shop
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-700/80 border border-indigo-400/40 text-[11px] font-bold text-indigo-100 shadow-xs">
            <Store className="h-3.5 w-3.5 text-purple-200" />
            <span>Shop: {shopName}</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-[10px] font-extrabold text-amber-200 uppercase tracking-wider">
            Admin View
          </span>
        </div>
      </div>

      {/* 4 Financial Grid Columns */}
      <div className="p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* Card 1: Tổng GMV */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold">Tổng doanh thu GMV</span>
              <DollarSign className="h-4 w-4 text-slate-400" />
            </div>
            <div className="text-lg sm:text-xl font-bold font-mono text-slate-900">
              {formatVnd(gmv)}
            </div>
            <p className="text-[11px] text-slate-500">
              Tổng giá trị các đơn hàng xác nhận trên live
            </p>
          </div>

          {/* Card 2: Hoa hồng sàn */}
          <div className="p-4 rounded-xl bg-purple-50/70 border border-purple-200 space-y-1.5">
            <div className="flex items-center justify-between text-purple-700">
              <span className="text-xs font-bold">Hoa hồng sàn (5%)</span>
              <Percent className="h-4 w-4 text-purple-600" />
            </div>
            <div className="text-lg sm:text-xl font-bold font-mono text-purple-900">
              {formatVnd(platformFee)}
            </div>
            <p className="text-[11px] text-purple-700">
              Doanh thu nền tảng thu từ phiên live
            </p>
          </div>

          {/* Card 3: Thực nhận ví Shop */}
          <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
            <div className="flex items-center justify-between text-emerald-700">
              <span className="text-xs font-bold">Thực nhận về ví Shop</span>
              <Wallet className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="text-lg sm:text-xl font-bold font-mono text-emerald-900">
              {formatVnd(netPayout)}
            </div>
            <p className="text-[11px] text-emerald-700">
              Số tiền Shop nhận sau khi trừ phí sàn (95%)
            </p>
          </div>

          {/* Card 4: Trạng thái đối soát */}
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
            <div className="flex items-center justify-between text-amber-800">
              <span className="text-xs font-bold">Trạng thái quyết toán</span>
              <ShieldCheck className="h-4 w-4 text-amber-600" />
            </div>
            <div className="text-sm font-bold text-amber-900 pt-0.5">
              Chờ đối soát T+3
            </div>
            <p className="text-[11px] text-amber-700">
              Quyết toán tự động sau khi giao hàng thành công
            </p>
          </div>
        </div>

        {/* Detailed Breakdown Footer */}
        <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2 min-w-0">
            <Store className="h-4 w-4 text-slate-400 shrink-0" />
            <span className="truncate">
              <strong>Chủ thể thụ hưởng:</strong> {shopName}{" "}
              {merchantId && (
                <span className="font-mono text-slate-400 text-[11px]">
                  ({merchantId})
                </span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="flex items-center gap-1.5 text-emerald-700 font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Tiêu chuẩn cộng đồng: Đạt chuẩn (0 vi phạm)</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
