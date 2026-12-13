"use client";

import { useState, useEffect, useRef } from "react";
import { ShoppingBag, Sparkles } from "lucide-react";

export interface LiveOrderToastItem {
  id: string;
  customerName: string;
  productName?: string;
  productCode?: string;
  displayCode?: string;
  displayIndex?: string;
  quantity?: number;
}

export function LiveOrderTicker() {
  const [currentToast, setCurrentToast] = useState<LiveOrderToastItem | null>(null);
  const [isExiting, setIsExiting] = useState(false);
  const queueRef = useRef<LiveOrderToastItem[]>([]);
  const isDisplayingRef = useRef(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const processNextToast = () => {
      if (isDisplayingRef.current || queueRef.current.length === 0) return;

      const nextToast = queueRef.current.shift()!;
      isDisplayingRef.current = true;
      setIsExiting(false);
      setCurrentToast(nextToast);

      // Hiển thị trong 3 giây
      timerRef.current = setTimeout(() => {
        setIsExiting(true);
        // Chờ 350ms animation mờ dần/bay lên xong rồi chuyển sang toast tiếp theo
        timerRef.current = setTimeout(() => {
          setCurrentToast(null);
          setIsExiting(false);
          isDisplayingRef.current = false;
          // Nếu còn trong queue thì hiện tiếp
          if (queueRef.current.length > 0) {
            processNextToast();
          }
        }, 350);
      }, 3000);
    };

    const handleOrderDetected = (e: Event) => {
      const customEvent = e as CustomEvent<Record<string, string>>;
      const detail = customEvent.detail || {};

      const customerName =
        detail.customerName ||
        detail.username ||
        detail.userName ||
        "Khách hàng";

      const displayCode =
        detail.displayCode ||
        (detail.displayIndex ? `Mã ${detail.displayIndex}` : "") ||
        detail.productCode ||
        "Sản phẩm";

      const productName = detail.productName || "";
      const quantity = detail.quantity ? parseInt(detail.quantity, 10) : 1;

      const newItem: LiveOrderToastItem = {
        id: detail.orderId || detail.commentId || String(Date.now() + Math.random()),
        customerName,
        productName,
        displayCode,
        quantity,
      };

      // Thêm vào hàng đợi bong bóng
      queueRef.current.push(newItem);
      processNextToast();
    };

    window.addEventListener("liveorder:order_detected", handleOrderDetected);

    return () => {
      window.removeEventListener("liveorder:order_detected", handleOrderDetected);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!currentToast) return null;

  return (
    <div
      className={`absolute top-14 left-3 z-25 pointer-events-none select-none transition-all duration-300 ${
        isExiting
          ? "opacity-0 -translate-y-2 scale-95"
          : "opacity-100 translate-y-0 scale-100 animate-in fade-in slide-in-from-left-4 duration-300"
      }`}
    >
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-950/85 backdrop-blur-md border border-white/20 text-white shadow-xl shadow-black/40 max-w-[340px]">
        {/* Glow Icon */}
        <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 flex items-center justify-center text-white shrink-0 shadow-sm">
          <ShoppingBag className="w-3.5 h-3.5" />
        </div>

        {/* Content */}
        <div className="flex items-center gap-1.5 text-xs truncate">
          <span className="font-extrabold text-amber-300 truncate max-w-[120px]">
            {currentToast.customerName}
          </span>
          <span className="text-white/85 text-[11px] shrink-0">vừa chốt</span>
          <span className="font-bold text-white bg-white/20 px-1.5 py-0.5 rounded text-[11px] shrink-0 border border-white/10">
            {currentToast.displayCode}
          </span>
          <Sparkles className="w-3 h-3 text-amber-300 shrink-0 animate-pulse" />
        </div>
      </div>
    </div>
  );
}
