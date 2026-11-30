"use client";

import { useState, useRef, useEffect, useCallback, type FormEvent } from "react";
import {
  Send,
  Smile,
  Truck,
  ArrowRight,
  Clock,
  Lock,
  Sparkles,
  X,
  RotateCcw,
} from "lucide-react";
import type { StudioChatMessage } from "../../types/studio";
import type { CustomerAuthUser } from "../../types/customer-auth";
import type { CustomerLiveProductItem } from "./customer-live-products";
import { isCommentSentInThisTab } from "../../api/livestream-comments";

export interface DetectedOrder {
  id: string;
  code: string;
  productName?: string;
  variantName?: string;
  color?: string;
  size?: string;
  quantity?: number;
  totalAmount?: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  customerAddress?: string;
  timeStr: string;
  confirmToken: string;
  /** Seconds remaining before reservation expires */
  secondsLeft: number;
  /** True when the 2-minute hold has elapsed */
  isExpired?: boolean;
}

interface CustomerLiveChatProps {
  messages: StudioChatMessage[];
  onSendMessage: (content: string) => Promise<void> | void;
  inputText: string;
  onInputChange: (val: string) => void;
  availableCodes?: string[];
  currentCustomerName?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  highlightFlash?: boolean;
  currentUser?: CustomerAuthUser | null;
  onRequestLogin?: () => void;
  onOpenOrderModal?: (productCode: string, order?: DetectedOrder) => void;
  onEditVariant?: (productCode: string, order: DetectedOrder) => void;
  onOrderDetected?: (code: string) => void;
  products?: CustomerLiveProductItem[];
}

const RESERVATION_SECS = 120; // 2 phút (demo / flash sale)

function removeDiacritics(str: string): string {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

function GoogleIconMini({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
        fill="#EA4335"
      />
    </svg>
  );
}

function formatCountdown(secs: number): string {
  const safeSecs = Math.max(0, secs);
  const m = Math.floor(safeSecs / 60);
  const s = safeSecs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Web Audio API chime when AI locks stock for the customer */
function playOrderAudioChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => { });
    }
    const now = ctx.currentTime;

    // First tone (D5 ~587Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0.12, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.22);

    // Second tone (A5 ~880Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880, now + 0.1);
    gain2.gain.setValueAtTime(0.16, now + 0.1);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.1);
    osc2.stop(now + 0.42);
  } catch {
    // Autoplay or audio context permission restricted - silent fallback
  }
}

export function CustomerLiveChat({
  messages,
  onSendMessage,
  inputText,
  onInputChange,
  availableCodes = ["A001", "DM02", "QJ02"],
  currentCustomerName = "Minh Hằng",
  inputRef,
  highlightFlash = false,
  currentUser = null,
  onRequestLogin,
  onOpenOrderModal,
  onEditVariant,
  onOrderDetected,
  products = [],
}: CustomerLiveChatProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [detectedOrders, setDetectedOrders] = useState<DetectedOrder[]>([]);
  const [selectedHoldIndex, setSelectedHoldIndex] = useState<number | null>(null);
  // AI clarification / warning banner right above chat input
  const [aiNotice, setAiNotice] = useState<{
    id: string;
    message: string;
    isInvalidCode?: boolean;
  } | null>(null);
  // #9 Input highlight flash
  const [inputFlash, setInputFlash] = useState(false);
  const isFlashing = inputFlash || highlightFlash;

  const chatFeedRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef<boolean>(true);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const effectiveInputRef = inputRef || internalInputRef;
  const lastSentCommentRef = useRef<{ text: string; time: number } | null>(null);
  const shownClarificationCommentIdsRef = useRef<Set<string>>(new Set());

  const getOrderDisplayCode = useCallback(
    (code: string, productName?: string) => {
      if (!code) return "Mã SP";
      if (code.startsWith("Mã ") || code.startsWith("#Mã ")) {
        return code.replace(/^#/, "");
      }
      if (code.startsWith("Ma ") || code.startsWith("#Ma ")) {
        return code.replace(/^#?Ma\s+/i, "Mã ");
      }
      const numMatch = code.match(/(?:sp|mã|ma\s*(?:số|so)?|số|so|#)?\s*0*(\d+)/i);
      if (numMatch) {
        return `Mã ${parseInt(numMatch[1], 10)}`;
      }
      if (products && products.length > 0) {
        const pIdx = products.findIndex(
          (p) =>
            p.code.toUpperCase() === code.toUpperCase() ||
            p.id === code ||
            (productName && p.name.toLowerCase().includes(productName.toLowerCase()))
        );
        if (pIdx > -1) {
          return `Mã ${pIdx + 1}`;
        }
      }
      return code.startsWith("#") ? code : `#${code}`;
    },
    [products]
  );

  // Auto-scroll chat feed to bottom on new message ONLY if user is already near bottom.
  // DO NOT depend on detectedOrders to avoid jerky scroll on every countdown second!
  useEffect(() => {
    if (shouldAutoScrollRef.current && chatFeedRef.current) {
      chatFeedRef.current.scrollTop = chatFeedRef.current.scrollHeight;
    }
  }, [messages]);

  const handleChatScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const isNearBottom = target.scrollHeight - target.scrollTop - target.clientHeight < 80;
    shouldAutoScrollRef.current = isNearBottom;
  }, []);

  // #4 Countdown timer: tick every second for all active orders, keep expired orders for 15s
  useEffect(() => {
    if (detectedOrders.length === 0) return;
    const tick = setInterval(() => {
      setDetectedOrders((prev) =>
        prev
          .map((o) => {
            const nextSecs = o.secondsLeft - 1;
            return {
              ...o,
              secondsLeft: nextSecs,
              isExpired: nextSecs <= 0,
            };
          })
          .filter((o) => o.secondsLeft > -15),
      );
    }, 1000);
    return () => clearInterval(tick);
  }, [detectedOrders.length]);

  // Lắng nghe sự kiện chốt đơn AI và làm rõ đơn từ IVS Chat realtime
  useEffect(() => {
    const handleOrderDetected = (e: Event) => {
      const customEvt = e as CustomEvent<Record<string, string>>;
      const attr = customEvt.detail;
      if (!attr) return;

      let secondsLeft = RESERVATION_SECS;
      if (attr.holdExpiresAt) {
        const diff = Math.floor(
          (new Date(attr.holdExpiresAt).getTime() - Date.now()) / 1000
        );
        if (diff > 0) secondsLeft = diff;
      }

      const customerNameClean = (attr.customerName || "").trim().toLowerCase();
      const currentUserNameClean = (currentUser?.full_name || currentCustomerName || "").trim().toLowerCase();
      const customerNorm = removeDiacritics(customerNameClean);
      const userNorm = removeDiacritics(currentUserNameClean);

      const eventTargetId = attr.rawCustomerId || attr.userId;
      const eventCustomerId = attr.customerId;
      const currentUserId = currentUser?.id ? String(currentUser.id) : undefined;
      const isMySentComment = isCommentSentInThisTab(attr.commentId);

      let isCurrentCustomer = false;

      if (currentUserId) {
        // 1. TÀI KHOẢN ĐÃ ĐĂNG NHẬP:
        // Tuyệt đối không nhận đơn của tài khoản khác.
        // Chỉ nhận khi targetId/customerId khớp chính xác ID tài khoản của mình HOẶC chính tab này vừa gửi commentId đó.
        if (eventTargetId && eventTargetId !== "guest-buyer") {
          isCurrentCustomer = String(eventTargetId) === currentUserId || isMySentComment;
        } else if (
          eventCustomerId &&
          eventCustomerId !== "guest-buyer" &&
          eventCustomerId !== "c0000000-0000-0000-0000-000000000001"
        ) {
          isCurrentCustomer = String(eventCustomerId) === currentUserId || isMySentComment;
        } else {
          isCurrentCustomer = isMySentComment;
        }
      } else {
        // 2. KHÁCH VÃNG LAI (CHƯA ĐĂNG NHẬP):
        // Tuyệt đối không cướp đơn của tài khoản đăng nhập (có numeric user ID).
        const isRegisteredOrder = Boolean(
          eventTargetId &&
          eventTargetId !== "guest-buyer" &&
          eventTargetId !== "c0000000-0000-0000-0000-000000000001"
        );

        if (!isRegisteredOrder) {
          if (isMySentComment) {
            isCurrentCustomer = true;
          } else {
            const guestName = currentUserNameClean;
            const isNameExact =
              Boolean(customerNameClean) &&
              !["khách", "bạn", "khách chốt đơn", "khách hàng"].includes(customerNameClean) &&
              (customerNameClean === guestName || (Boolean(customerNorm && userNorm) && customerNorm === userNorm));

            if (isNameExact && lastSentCommentRef.current) {
              const text = lastSentCommentRef.current.text;
              const code = (attr.displayCode || attr.productCode || "").toLowerCase();
              const idx = attr.displayIndex;
              if ((code && text.includes(code)) || (idx && text.includes(`mã ${idx}`))) {
                isCurrentCustomer = true;
              }
            }
          }
        }
      }

      if (isCurrentCustomer) {
        // Play pleasant chime so user notices stock hold even when watching video
        playOrderAudioChime();

        const newOrder: DetectedOrder = {
          id: attr.commentId
            ? `comment-${attr.commentId}`
            : `${attr.orderId || "ord"}-${attr.productCode || ""}-${attr.size || ""}-${attr.color || ""}`,
          code: attr.displayCode || attr.productCode || attr.orderCode || "SP",
          productName: attr.productName,
          variantName: attr.variantName,
          color: attr.color,
          size: attr.size,
          quantity: attr.quantity ? Number(attr.quantity) : 1,
          totalAmount: attr.totalAmount,
          customerName: attr.customerName || currentUser?.full_name || currentCustomerName,
          customerEmail: currentUser?.email || "khach_live@gmail.com",
          customerPhone: attr.customerPhone || attr.phone,
          customerAddress: attr.customerAddress || attr.address,
          timeStr: new Date().toLocaleTimeString("vi-VN", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
          confirmToken: attr.confirmToken || attr.orderId || "",
          secondsLeft,
        };

        setDetectedOrders((prev) => {
          const existingIdx = prev.findIndex(
            (o) =>
              o.id === newOrder.id ||
              (o.confirmToken &&
                newOrder.confirmToken &&
                o.confirmToken === newOrder.confirmToken &&
                (o.code === newOrder.code || o.productName === newOrder.productName) &&
                (o.color || "") === (newOrder.color || "") &&
                (o.size || "") === (newOrder.size || "")) ||
              (o.code === newOrder.code &&
                (o.color || "") === (newOrder.color || "") &&
                (o.size || "") === (newOrder.size || "")) ||
              // Cùng mã sản phẩm (ví dụ "Mã 1") và một trong hai bên thiếu thông tin màu/size chi tiết
              (o.code === newOrder.code &&
                (!newOrder.color || !o.color || o.color === newOrder.color) &&
                (!newOrder.size || !o.size || o.size === newOrder.size))
          );
          if (existingIdx > -1) {
            const next = [...prev];
            const updatedQty = Math.max(
              next[existingIdx].quantity || 1,
              newOrder.quantity || 1
            );
            next[existingIdx] = {
              ...next[existingIdx],
              ...newOrder,
              id: next[existingIdx].id,
              quantity: updatedQty,
              secondsLeft: Math.max(next[existingIdx].secondsLeft, newOrder.secondsLeft),
            };
            return next;
          }
          return [...prev, newOrder];
        });
      }
    };

    const handleNeedsClarification = (e: Event) => {
      const customEvt = e as CustomEvent<Record<string, string>>;
      const attr = customEvt.detail;
      if (!attr) return;

      const customerNameClean = (attr.customerName || "").trim().toLowerCase();
      const currentUserNameClean = (currentUser?.full_name || currentCustomerName || "").trim().toLowerCase();
      const customerNorm = removeDiacritics(customerNameClean);
      const userNorm = removeDiacritics(currentUserNameClean);

      const eventTargetId = attr.rawCustomerId || attr.userId;
      const eventCustomerId = attr.customerId;
      const currentUserId = currentUser?.id ? String(currentUser.id) : undefined;
      const isMySentComment = isCommentSentInThisTab(attr.commentId);

      let isCurrentCustomer = false;

      if (currentUserId) {
        // 1. TÀI KHOẢN ĐÃ ĐĂNG NHẬP:
        // Tuyệt đối không nhận đơn của tài khoản khác.
        // Chỉ nhận khi targetId/customerId khớp chính xác ID tài khoản của mình HOẶC chính tab này vừa gửi commentId đó.
        if (eventTargetId && eventTargetId !== "guest-buyer") {
          isCurrentCustomer = String(eventTargetId) === currentUserId || isMySentComment;
        } else if (
          eventCustomerId &&
          eventCustomerId !== "guest-buyer" &&
          eventCustomerId !== "c0000000-0000-0000-0000-000000000001"
        ) {
          isCurrentCustomer = String(eventCustomerId) === currentUserId || isMySentComment;
        } else {
          isCurrentCustomer = isMySentComment;
        }
      } else {
        // 2. KHÁCH VÃNG LAI (CHƯA ĐĂNG NHẬP):
        // Tuyệt đối không cướp đơn của tài khoản đăng nhập (có numeric user ID).
        const isRegisteredOrder = Boolean(
          eventTargetId &&
          eventTargetId !== "guest-buyer" &&
          eventTargetId !== "c0000000-0000-0000-0000-000000000001"
        );

        if (!isRegisteredOrder) {
          if (isMySentComment) {
            isCurrentCustomer = true;
          } else {
            const guestName = currentUserNameClean;
            const isNameExact =
              Boolean(customerNameClean) &&
              !["khách", "bạn", "khách chốt đơn", "khách hàng"].includes(customerNameClean) &&
              (customerNameClean === guestName || (Boolean(customerNorm && userNorm) && customerNorm === userNorm));

            if (isNameExact && lastSentCommentRef.current) {
              const text = lastSentCommentRef.current.text;
              const code = (attr.displayCode || attr.productCode || "").toLowerCase();
              const idx = attr.displayIndex;
              if ((code && text.includes(code)) || (idx && text.includes(`mã ${idx}`))) {
                isCurrentCustomer = true;
              }
            }
          }
        }
      }

      if (isCurrentCustomer) {
        // Chống lặp thông báo: Nếu commentId này đã từng được hiển thị thông báo rồi, bỏ qua
        if (attr.commentId) {
          if (shownClarificationCommentIdsRef.current.has(attr.commentId)) {
            return;
          }
          shownClarificationCommentIdsRef.current.add(attr.commentId);
        }

        // Tuyệt đối không xóa đơn hàng đang giữ trong kho (detectedOrders) khi có bình luận cần làm rõ.
        // Đơn hàng chỉ bị xóa khi hết hạn đếm ngược (countdown <= 0) hoặc người dùng bấm nút 'X'.
        const noticeId = `notice-${Date.now()}`;
        setAiNotice({
          id: noticeId,
          message: attr.message || "Vui lòng bình luận thêm thông tin để shop chốt đơn nhé!",
          isInvalidCode: attr.isInvalidCode === "true" || attr.isInvalidProduct === "true",
        });
        setTimeout(() => {
          setAiNotice((cur) => (cur?.id === noticeId ? null : cur));
        }, 12000);
      }
    };

    window.addEventListener("liveorder:order_detected", handleOrderDetected);
    window.addEventListener(
      "liveorder:order_needs_clarification",
      handleNeedsClarification
    );

    return () => {
      window.removeEventListener("liveorder:order_detected", handleOrderDetected);
      window.removeEventListener(
        "liveorder:order_needs_clarification",
        handleNeedsClarification
      );
    };
  }, [currentUser, currentCustomerName, onOrderDetected]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequestLogin?.();
      return;
    }

    const cleanText = inputText.trim();
    if (!cleanText || isSubmitting) return;

    const now = Date.now();
    const isRapidDuplicate =
      lastSentCommentRef.current &&
      lastSentCommentRef.current.text === cleanText.toLowerCase() &&
      now - lastSentCommentRef.current.time < 2000;

    if (isRapidDuplicate) {
      const noticeId = `notice-${now}`;
      setAiNotice({
        id: noticeId,
        message: `@${currentCustomerName || "Bạn"} ơi, bạn gửi bình luận trùng lặp quá nhanh! Vui lòng chờ 2 giây để hệ thống hoàn tất lượt chốt trước đó nhé!`,
        isInvalidCode: false,
      });
      setTimeout(() => {
        setAiNotice((cur) => (cur?.id === noticeId ? null : cur));
      }, 8000);
    } else {
      // Chỉ xoá notice nếu nội dung gửi khác với bình luận trước
      if (lastSentCommentRef.current?.text !== cleanText.toLowerCase()) {
        setAiNotice(null);
      }
    }
    lastSentCommentRef.current = { text: cleanText.toLowerCase(), time: now };

    setIsSubmitting(true);
    try {
      await onSendMessage(cleanText);
      onInputChange("");
      shouldAutoScrollRef.current = true;
      if (chatFeedRef.current) {
        chatFeedRef.current.scrollTop = chatFeedRef.current.scrollHeight;
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // #9 Input highlight: flash ring when syntax pill is clicked
  const handlePillClick = (syntax: string) => {
    if (!currentUser) {
      onRequestLogin?.();
      return;
    }
    onInputChange(syntax);
    effectiveInputRef.current?.focus();
    // Trigger highlight flash
    setInputFlash(true);
    setTimeout(() => setInputFlash(false), 700);
  };

  const activeOrders = detectedOrders.filter((o) => o.secondsLeft > 0);
  const activeHoldOrder =
    activeOrders.length > 0
      ? activeOrders[
          selectedHoldIndex !== null && selectedHoldIndex >= 0 && selectedHoldIndex < activeOrders.length
            ? selectedHoldIndex
            : activeOrders.length - 1
        ]
      : null;
  const expiredHoldOrder =
    !activeHoldOrder && detectedOrders.length > 0
      ? detectedOrders[detectedOrders.length - 1]
      : null;

  useEffect(() => {
    if (activeOrders.length > 0) {
      queueMicrotask(() => {
        setSelectedHoldIndex(activeOrders.length - 1);
      });
    }
  }, [activeOrders.length]);

  return (
    <aside className="w-full h-full flex flex-col bg-surface-container-lowest border-l-0 lg:border-l border-outline-variant/40 shadow-lg z-20 min-h-0 overflow-hidden">
      {/* Chat Header */}
      <div className="h-9 sm:h-11 flex-none px-3 sm:px-3.5 border-b border-outline-variant/40 flex items-center justify-between bg-surface-container-low/40">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-emerald-500" />
          </span>
          <span className="font-bold text-[11px] sm:text-xs text-on-surface">
            Bình luận Trực tiếp
          </span>
        </div>
      </div>

      {/* Realtime Comments Stream (Giao diện sạch sẽ, tin nhắn không bị che hoặc đẩy trôi) */}
      <div
        ref={chatFeedRef}
        id="chatFeed"
        onScroll={handleChatScroll}
        className="flex-1 min-h-0 overflow-y-auto px-2.5 sm:px-3 py-1.5 sm:py-2 space-y-1 sm:space-y-1.5 custom-scrollbar bg-surface/30 text-xs overscroll-contain"
      >
        {/* Render Live Messages: Chỉ hiển thị tin nhắn của người xem thật, thông báo AI trợ lý hiển thị ở khung banner riêng */}
        {messages
          .filter((msg) => msg.userId !== "ai-system")
          .map((msg) => (
            <div key={msg.id} className="flex items-start gap-1 sm:gap-1.5 text-xs">
              <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-surface-container-high text-primary flex items-center justify-center font-bold text-[9px] sm:text-[10px] flex-none border border-outline-variant/40 mt-0.5">
                {msg.userName ? msg.userName.charAt(0).toUpperCase() : "K"}
              </div>
              <div className="flex-1 min-w-0 bg-surface-container-low/80 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg sm:rounded-xl rounded-tl-none border border-outline-variant/30">
                <div className="flex items-center justify-between gap-1 mb-0.5 leading-tight">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="font-semibold text-[10px] sm:text-[11px] text-on-surface truncate">
                      {msg.userName || "Khách hàng"}
                    </span>
                  </div>
                  <span className="text-[8.5px] sm:text-[9px] text-outline shrink-0 ml-1">
                    {msg.timestamp || "Vừa xong"}
                  </span>
                </div>
                <p className="text-on-surface text-[11px] sm:text-xs leading-snug break-words">{msg.content}</p>
              </div>
            </div>
          ))}
      </div>

      {/* ======================================================== */}
      {/* GOLDEN UX: PINNED AI HOLD ORDER BAR (CỐ ĐỊNH TRÊN Ô NHẬP CHAT, KHÔNG BỊ TRÔI) */}
      {/* ======================================================== */}
      {activeHoldOrder ? (
        <div className="mx-3 my-1.5 p-3 rounded-xl bg-white border border-primary/25 border-l-4 border-l-primary shadow-md shadow-primary/10 flex flex-col gap-2.5 animate-in slide-in-from-bottom-2 fade-in duration-200 flex-none">
          {/* Top Row: AI Status + Countdown + Close 'X' */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs text-on-surface font-semibold min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-primary flex-none" />
              <span className="truncate">
                Đã giữ hàng cho bạn
                {activeOrders.length > 1 ? ` (${activeOrders.length} món)` : ""}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-none">
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 bg-rose-50 border border-rose-200/80 px-2.5 py-0.5 rounded-full">
                <Clock className="w-3 h-3 text-rose-500 animate-pulse" />
                <span>Còn</span>
                <span className="font-mono font-bold tracking-tight">
                  {formatCountdown(activeHoldOrder.secondsLeft)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDetectedOrders((prev) => prev.filter((o) => o.id !== activeHoldOrder.id));
                }}
                aria-label="Đóng thông báo giữ kho"
                className="p-1 -mr-1 rounded-md text-outline hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Multiple items switcher tabs when user holds more than 1 item */}
          {activeOrders.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {activeOrders.map((ord, idx) => {
                const codeLabel = getOrderDisplayCode(ord.code, ord.productName);
                const isSelected = activeHoldOrder?.id === ord.id;
                return (
                  <button
                    key={ord.id || idx}
                    type="button"
                    onClick={() => setSelectedHoldIndex(idx)}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1 shrink-0 ${
                      isSelected
                        ? "bg-primary text-white shadow-xs"
                        : "bg-surface-container hover:bg-surface-container-high text-on-surface-variant border border-outline-variant/50"
                    }`}
                  >
                    <span>{codeLabel}</span>
                    <span className="opacity-80 text-[10px]">x{ord.quantity || 1}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Middle Row: Product info (Rõ ràng, không bị ép cắt chữ 2x ...) */}
          {(() => {
            const displayCode = getOrderDisplayCode(
              activeHoldOrder.code,
              activeHoldOrder.productName
            );
            return (
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[10px] font-mono font-bold text-primary bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20 flex-none">
                    {displayCode}
                  </span>
                  <span className="font-bold text-xs text-on-surface truncate">
                    {activeHoldOrder.productName || displayCode}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-outline font-medium truncate pl-0.5 flex-wrap">
                  <span>
                    Số lượng:{" "}
                    <strong className="text-primary font-bold">
                      {activeHoldOrder.quantity || 1} cái
                    </strong>
                  </span>
                  {activeHoldOrder.variantName && (
                    <>
                      <span>•</span>
                      <span>
                        Phân loại:{" "}
                        <strong className="text-on-surface-variant font-semibold">
                          {activeHoldOrder.variantName}
                        </strong>
                      </span>
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Bottom Row: Action Buttons (Rộng rãi, dễ bấm) */}
          <div className="flex items-center gap-2 pt-1 border-t border-outline-variant/30">
            {onEditVariant && (
              <button
                type="button"
                onClick={() => onEditVariant(activeHoldOrder.code, activeHoldOrder)}
                className="flex-1 py-1.5 px-2.5 rounded-lg border border-outline-variant/70 bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors cursor-pointer text-center"
                title="Thay đổi màu sắc, size hoặc số lượng"
              >
                Đổi màu/size
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (onOpenOrderModal) {
                  onOpenOrderModal(activeHoldOrder.code, activeHoldOrder);
                }
              }}
              className="flex-1 py-1.5 px-3 rounded-lg bg-primary hover:bg-primary-container text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <span>Điền địa chỉ</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>
        </div>
      ) : expiredHoldOrder ? (
        <div className="mx-3 my-1.5 p-3 rounded-xl bg-white border border-rose-200 border-l-4 border-l-rose-500 shadow-md shadow-rose-500/10 flex flex-col gap-2 animate-in slide-in-from-bottom-2 fade-in duration-200 flex-none">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs text-rose-600 font-semibold min-w-0">
              <Clock className="w-3.5 h-3.5 flex-none" />
              <span className="truncate">Hết hạn giữ chỗ</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setDetectedOrders((prev) => prev.filter((o) => o.id !== expiredHoldOrder.id));
              }}
              aria-label="Đóng thông báo hết hạn"
              className="p-1 -mr-1 rounded-md text-outline hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-xs text-on-surface truncate">
                  {expiredHoldOrder.productName || expiredHoldOrder.code} (SL: {expiredHoldOrder.quantity || 1} cái)
                </span>
                <span className="text-[10px] font-mono font-medium text-outline bg-surface-container px-1.5 py-0.5 rounded border border-outline-variant/40 flex-none">
                  {getOrderDisplayCode(expiredHoldOrder.code, expiredHoldOrder.productName)}
                </span>
              </div>
              <p className="text-[10.5px] text-outline mt-0.5 truncate">
                Tồn kho đã hoàn trả. Bấm <strong className="text-on-surface">Chốt lại</strong> để đặt lại.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                const syntax = `Chốt ${expiredHoldOrder.code} x${expiredHoldOrder.quantity || 1}${expiredHoldOrder.variantName ? ` ${expiredHoldOrder.variantName}` : ""}`;
                handlePillClick(syntax);
                setDetectedOrders((prev) => prev.filter((o) => o.id !== expiredHoldOrder.id));
              }}
              className="py-1.5 px-3 rounded-lg bg-surface-container-highest hover:bg-surface-container-high text-on-surface text-xs font-semibold border border-outline-variant/50 flex items-center gap-1 shadow-xs transition-colors cursor-pointer flex-none"
              title="Điền lại cú pháp chốt đơn vào ô bình luận"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Chốt lại</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* ======================================================== */}
      {/* AI CLARIFICATION / WARNING BANNER (NỔI BẬT TRÊN Ô CHAT) */}
      {/* ======================================================== */}
      {aiNotice && (
        <div className="mx-3 my-1.5 p-3 rounded-xl bg-amber-50 border border-amber-300/80 text-amber-950 shadow-sm flex flex-col gap-2 animate-in slide-in-from-bottom-2 fade-in duration-200 flex-none">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <Sparkles className="w-4 h-4 text-amber-600 flex-none mt-0.5 animate-pulse" />
              <div className="text-xs leading-relaxed">
                <span className="font-bold text-amber-800 mr-1.5">Trợ lý AI:</span>
                <span className="font-medium text-amber-950">{aiNotice.message}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAiNotice(null)}
              aria-label="Đóng thông báo AI"
              className="p-1 -mr-1 -mt-0.5 rounded text-amber-700/70 hover:text-amber-950 hover:bg-amber-200/50 transition-colors cursor-pointer flex-none"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {aiNotice.isInvalidCode && availableCodes.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-amber-200/70">
              <span className="text-[10.5px] font-semibold text-amber-900 flex-none">
                Gợi ý chốt nhanh:
              </span>
              {availableCodes.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    handlePillClick(`Chốt ${c} x1`);
                    setAiNotice(null);
                  }}
                  className="px-2 py-0.5 rounded-md bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-mono font-bold text-amber-900 shadow-2xs transition-all active:scale-95 cursor-pointer"
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quick Purchase Syntax Chip Pills */}
      <div className="px-2.5 sm:px-3.5 pt-1.5 pb-1 sm:pt-2 sm:pb-1.5 border-t border-outline-variant/30 bg-surface-container-low/50 flex items-center gap-1 sm:gap-1.5 overflow-x-auto custom-scrollbar flex-none">
        <span className="text-[10px] sm:text-[11px] font-semibold text-outline-variant flex-none">
          Mẫu:
        </span>
        {availableCodes.map((code, idx) => {
          const displayLabel = code.startsWith("Mã ") ? code : `Mã ${idx + 1}`;
          return (
            <button
              key={code}
              onClick={() => handlePillClick(`Chốt ${displayLabel} x1`)}
              className="px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-full bg-surface-container-lowest hover:bg-primary-container hover:text-white border border-outline-variant/50 text-[10px] sm:text-[11px] font-mono font-medium text-on-surface transition-colors flex-none cursor-pointer"
              type="button"
              title={`Bấm để điền Chốt ${displayLabel} x1`}
            >
              Chốt {displayLabel} x1
            </button>
          );
        })}
        <button
          onClick={() => handlePillClick("Freeship")}
          className="px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200 text-[10px] sm:text-[11px] font-medium transition-colors flex-none flex items-center gap-1 cursor-pointer"
          type="button"
        >
          <Truck className="w-3 h-3" />
          <span>Freeship</span>
        </button>
      </div>

      {/* Banner nhắc nhở đăng nhập chuẩn sàn nếu chưa đăng nhập */}
      {!currentUser && (
        <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-primary/10 border-t border-primary/20 flex items-center justify-between text-xs flex-none">
          <div className="flex items-center gap-1 sm:gap-1.5 text-on-surface font-semibold text-[10.5px] sm:text-[11px]">
            <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-primary flex-none" />
            <span className="truncate">Đăng nhập Google để chốt đơn</span>
          </div>
          <button
            type="button"
            onClick={onRequestLogin}
            className="px-2 sm:px-2.5 py-0.5 sm:py-1 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-md sm:rounded-lg text-[10px] sm:text-[11px] font-bold shadow-xs transition-transform active:scale-95 cursor-pointer flex items-center gap-1 flex-none"
          >
            <GoogleIconMini />
            <span>Đăng nhập</span>
          </button>
        </div>
      )}

      {/* Chat Input Box */}
      <div className="p-2 sm:p-3 bg-surface-container-lowest border-t border-outline-variant/40 flex-none">
        <form onSubmit={handleSend} className="relative flex items-center gap-1.5 sm:gap-2">
          <div
            className="relative flex-1"
            onClick={() => {
              if (!currentUser) {
                onRequestLogin?.();
              }
            }}
          >
            {/* #9 Input highlight ring flashes when syntax auto-filled */}
            <input
              ref={effectiveInputRef}
              type="text"
              value={inputText}
              onChange={(e) => onInputChange(e.target.value)}
              placeholder={
                currentUser
                  ? "Cú pháp: Chốt Mã 1 x1..."
                  : "🔒 Đăng nhập để chốt đơn..."
              }
              autoComplete="off"
              className={[
                "w-full bg-surface-container-low border rounded-lg sm:rounded-xl pl-3 pr-8 sm:pl-3.5 sm:pr-10 py-1.5 sm:py-2.5 text-[11px] sm:text-xs text-on-surface placeholder:text-outline focus:outline-hidden transition-all",
                !currentUser ? "cursor-pointer select-none bg-surface-container/40" : "",
                isFlashing
                  ? "border-primary ring-2 ring-primary/40 bg-primary/5"
                  : "border-outline-variant/60 focus:border-primary focus:ring-2 focus:ring-primary/20",
              ].join(" ")}
              style={{ paddingRight: "36px" }}
            />
            <button
              type="button"
              className="absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2 w-5 h-5 sm:w-6 sm:h-6 text-outline hover:text-on-surface hover:bg-surface-container rounded-full flex items-center justify-center transition-colors z-10"
              title="Thêm biểu cảm"
              aria-label="Thêm biểu cảm"
              onClick={() => handlePillClick("❤️ Shop tư vấn size giúp em")}
            >
              <Smile className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !inputText.trim()}
            aria-label="Thử gửi bình luận"
            className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-lg sm:rounded-xl bg-primary hover:bg-primary-container disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] sm:text-xs font-semibold flex items-center gap-1 shadow-xs transition-all active:scale-95 flex-none cursor-pointer"
          >
            {/* #9 Placeholder changes when isFlashing */}
            {isFlashing ? (
              <span className="font-bold">Gửi ✓</span>
            ) : (
              <>
                <span>Gửi</span>
                <Send className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              </>
            )}
          </button>
        </form>

        <div className="flex items-center justify-between mt-1 px-1 text-[9.5px] sm:text-[10px] text-outline">
          <span>{currentUser ? "Nhấn Enter để gửi" : "Cần đăng nhập trước khi bình luận"}</span>
        </div>
      </div>
    </aside>
  );
}

