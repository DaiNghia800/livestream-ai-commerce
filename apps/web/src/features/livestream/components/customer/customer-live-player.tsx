/* eslint-disable @next/next/no-img-element */
"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  Eye,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Heart,
  Share2,
  Check,
  Radio,
  Zap,
  ShoppingBag,
  ShoppingCart,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  MessageSquare,
  MessageSquareOff,
  X,
  Send,
  FlipHorizontal,
  Sparkles,
  Clock,
  RotateCcw,
  GripHorizontal,
} from "lucide-react";
import { formatMoney } from "@/lib/format";
import { AnimatedCounter } from "@/components/ui/animated-counter";
import { LiveOrderTicker } from "./live-order-ticker";
import type { CustomerLiveProductItem } from "./customer-live-products";
import type { StudioChatMessage } from "../../types/studio";
import type { CustomerAuthUser } from "../../types/customer-auth";
import { isCommentSentInThisTab } from "../../api/livestream-comments";

function removeDiacritics(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

export interface AiClarificationNotice {
  id: string;
  message: string;
  reviewReason?: string;
  displayCode?: string;
  isInvalidCode?: boolean;
}

export interface AiHoldOrderData {
  orderId?: string;
  orderCode?: string;
  confirmToken?: string;
  productCode: string;
  productName: string;
  variantName?: string;
  color?: string;
  size?: string;
  quantity: number;
  price: number;
  totalAmount?: number;
  holdExpiresAt?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
}

interface CustomerLivePlayerProps {
  title?: string;
  playbackUrl?: string | null;
  viewerCount?: number;
  likesCount?: number;
  onSendLike?: (count?: number) => void;
  hostName?: string;
  hostSubtitle?: string;
  hostAvatarUrl?: string;
  initialLikes?: number;
  pinnedProduct?: CustomerLiveProductItem | null;
  onBuyPinnedProduct?: (code: string) => void;
  onViewPinnedProductDetails?: (product: CustomerLiveProductItem) => void;
  onQuickOrder?: (product: CustomerLiveProductItem) => void;
  onAddToCart?: (product: CustomerLiveProductItem) => void;
  isRealLiveSession?: boolean;
  sessionStatus?: "draft" | "scheduled" | "live" | "ended" | "cancelled" | "starting" | string;
  replayUrl?: string | null;
  products?: CustomerLiveProductItem[];
  chatMessages?: StudioChatMessage[];
  onSendMessage?: (content: string) => Promise<void> | void;
  availableCodes?: string[];
  defaultMirrored?: boolean;
  currentUser?: CustomerAuthUser | null;
  onRequestLogin?: () => void;
  onFullscreenChange?: (isFullscreen: boolean) => void;
  aiHoldOrder?: AiHoldOrderData | null;
  aiCountdownSeconds?: number;
  onCloseAiHoldOrder?: () => void;
  onOpenCheckoutFromHold?: () => void;
  onOpenCartFromHold?: () => void;
}

interface FloatingHeartItem {
  id: number;
  color: string;
  xOffset: number; // in pixels (-30 to 30)
  size: number;
  rotation: number;
}

const HEART_COLORS = [
  "#f43f5e", // rose-500
  "#ec4899", // pink-500
  "#ef4444", // red-500
  "#a855f7", // purple-500
  "#f59e0b", // amber-500
];

const IVS_PLAYER_CDN = "https://player.live-video.net/1.34.0/amazon-ivs-player.min.js";
const HLS_JS_CDN = "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js";

function isAmazonIvsUrl(url?: string | null): boolean {
  if (!url) return false;
  return /live-video\.net/i.test(url) || /ivs/i.test(url);
}

function loadExternalScript(src: string, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined") {
      resolve();
      return;
    }
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if ((existing as any).loaded || (existing as any).readyState === "complete") {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", (e) => reject(e), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.id = id;
    script.src = src;
    script.async = true;
    script.onload = () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (script as any).loaded = true;
      resolve();
    };
    script.onerror = (e) => reject(e);
    document.head.appendChild(script);
  });
}

export function CustomerLivePlayer({
  title = "Đại tiệc Flash Sale BST Linen Hè 2025 - Giảm sốc đến 50%",
  playbackUrl,
  viewerCount = 2845,
  likesCount,
  onSendLike,
  hostName = "ChicStyle Official Live",
  hostSubtitle = "Bộ sưu tập Linen Mùa Hè 2025 • Mở bán độc quyền",
  hostAvatarUrl,
  initialLikes = 14200,
  pinnedProduct,
  onBuyPinnedProduct,
  onViewPinnedProductDetails,
  onQuickOrder,
  onAddToCart,
  sessionStatus = "live",
  products = [],
  chatMessages = [],
  onSendMessage,
  availableCodes = [],
  defaultMirrored = false,
  currentUser = null,
  onRequestLogin,
  onFullscreenChange,
  aiHoldOrder,
  aiCountdownSeconds,
  onCloseAiHoldOrder,
  onOpenCheckoutFromHold,
  onOpenCartFromHold,
}: CustomerLivePlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fsChatScrollRef = useRef<HTMLDivElement>(null);
  const isFsNearBottomRef = useRef(true);

  // In-video Live Cart & Chat Overlay State
  const [showCartDrawer, setShowCartDrawer] = useState(false);
  const [isChatVisible, setIsChatVisible] = useState(true);
  const [fsChatInput, setFsChatInput] = useState("");
  const [fsOrderToast, setFsOrderToast] = useState<string | null>(null);
  const [aiClarificationNotice, setAiClarificationNotice] = useState<AiClarificationNotice | null>(null);
  const lastSentFsCommentRef = useRef<{ text: string; time: number } | null>(null);
  const shownClarificationCommentIdsRef = useRef<Set<string>>(new Set());

  // Playback state & active URL
  const activeUrl = playbackUrl || null;
  const [streamState, setStreamState] = useState<"idle" | "loading" | "playing" | "standby" | "error">(
    playbackUrl ? "loading" : "idle"
  );

  const [isMuted, setIsMuted] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    onFullscreenChange?.(isFullscreen);
  }, [isFullscreen, onFullscreenChange]);
  const [likes, setLikes] = useState(initialLikes);
  const displayLikes = typeof likesCount === "number" ? likesCount : likes;
  const [hasLiked, setHasLiked] = useState(false);
  const [isFollowed, setIsFollowed] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [isHoveringVideo, setIsHoveringVideo] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [isCardMinimized, setIsCardMinimized] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 640) {
      queueMicrotask(() => {
        setIsCardMinimized(true);
      });
    }
  }, []);

  // Horizontal Mirror / Flip state (Sửa lỗi camera/chữ trên áo bị lật ngược)
  const [isMirrored, setIsMirrored] = useState(defaultMirrored);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("liveorder_customer_mirror");
      if (saved !== null) {
        queueMicrotask(() => {
          setIsMirrored(saved === "true");
        });
      }
    }
  }, []);

  const toggleMirror = useCallback(() => {
    setIsMirrored((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("liveorder_customer_mirror", String(next));
      }
      return next;
    });
  }, []);

  // Aspect ratio auto-detection & switcher (16:9 widescreen vs 9:16 mobile vertical)
  const [aspectRatioMode, setAspectRatioMode] = useState<"auto" | "16:9" | "9:16">("auto");
  const [isDetectedVertical, setIsDetectedVertical] = useState(false);
  const isEffectiveVertical =
    aspectRatioMode === "9:16" || (aspectRatioMode === "auto" && isDetectedVertical);

  const [retryTrigger, setRetryTrigger] = useState(0);

  // Handle user scrolling in fullscreen floating chat: track if user scrolled up
  const handleFsChatScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const isNearBottom = target.scrollHeight - target.scrollTop - target.clientHeight < 80;
    isFsNearBottomRef.current = isNearBottom;
  }, []);

  // Draggable state for Fullscreen AI Hold Order Banner
  const [holdCardOffset, setHoldCardOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const isDraggingHoldRef = useRef(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; startOffsetX: number; startOffsetY: number }>({
    clientX: 0,
    clientY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
  });
  const holdCardElRef = useRef<HTMLDivElement>(null);

  // Reset offset when hold order changes or when exiting fullscreen
  useEffect(() => {
    if (!aiHoldOrder || !isFullscreen) {
      queueMicrotask(() => {
        setHoldCardOffset({ x: 0, y: 0 });
      });
    }
  }, [aiHoldOrder, isFullscreen]);

  const handleHoldCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) {
      return;
    }
    isDraggingHoldRef.current = true;
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startOffsetX: holdCardOffset.x,
      startOffsetY: holdCardOffset.y,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleHoldCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingHoldRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;

    let nextX = dragStartRef.current.startOffsetX + dx;
    let nextY = dragStartRef.current.startOffsetY + dy;

    if (containerRef.current && holdCardElRef.current) {
      const containerRect = containerRef.current.getBoundingClientRect();
      const cardRect = holdCardElRef.current.getBoundingClientRect();

      const curLeft = cardRect.left - holdCardOffset.x;
      const curTop = cardRect.top - holdCardOffset.y;

      const minX = containerRect.left + 8 - curLeft;
      const maxX = containerRect.right - 8 - (curLeft + cardRect.width);
      const minY = containerRect.top + 8 - curTop;
      const maxY = containerRect.bottom - 60 - (curTop + cardRect.height);

      nextX = Math.max(minX, Math.min(maxX, nextX));
      nextY = Math.max(minY, Math.min(maxY, nextY));
    }

    setHoldCardOffset({ x: nextX, y: nextY });
  };

  const handleHoldCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingHoldRef.current) {
      isDraggingHoldRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  // Auto-scroll fullscreen chat to bottom when messages update ONLY if user is near bottom
  useEffect(() => {
    if (fsChatScrollRef.current && isFsNearBottomRef.current) {
      fsChatScrollRef.current.scrollTop = fsChatScrollRef.current.scrollHeight;
    }
  }, [chatMessages.length, isFullscreen]);

  // Lắng nghe sự kiện AI yêu cầu làm rõ đơn hàng (thiếu màu/size, sai mã sản phẩm, sai cú pháp) trong Fullscreen
  useEffect(() => {
    const handleNeedsClarification = (e: Event) => {
      const customEvt = e as CustomEvent<Record<string, string>>;
      const attr = customEvt.detail;
      if (!attr) return;

      const customerNameClean = (attr.customerName || "").trim().toLowerCase();
      const currentUserNameClean = (currentUser?.full_name || "").trim().toLowerCase();
      const customerNorm = removeDiacritics(customerNameClean);
      const userNorm = removeDiacritics(currentUserNameClean);

      const eventTargetId = attr.rawCustomerId || attr.userId;
      const eventCustomerId = attr.customerId;
      const currentUserId = currentUser?.id ? String(currentUser.id) : undefined;
      const isMySentComment = isCommentSentInThisTab(attr.commentId);

      let isCurrentCustomer = false;

      // 1. So khớp theo User ID tài khoản đăng nhập
      if (currentUserId) {
        if (eventTargetId && eventTargetId !== "guest-buyer" && String(eventTargetId) === currentUserId) {
          isCurrentCustomer = true;
        } else if (eventCustomerId && eventCustomerId !== "guest-buyer" && String(eventCustomerId) === currentUserId) {
          isCurrentCustomer = true;
        } else if (isMySentComment) {
          isCurrentCustomer = true;
        }
      }

      // 2. So khớp theo tên hiển thị
      if (!isCurrentCustomer && Boolean(customerNameClean) && !["khách", "bạn", "khách chốt đơn", "khách hàng"].includes(customerNameClean)) {
        if (
          customerNameClean === currentUserNameClean ||
          (Boolean(customerNorm && userNorm) && (customerNorm === userNorm || customerNorm.includes(userNorm) || userNorm.includes(customerNorm)))
        ) {
          isCurrentCustomer = true;
        }
      }

      // 3. Fallback: Nếu tab này vừa gửi bình luận trong vòng 15 giây gần nhất
      if (!isCurrentCustomer && lastSentFsCommentRef.current && Date.now() - lastSentFsCommentRef.current.time < 15000) {
        if (!eventTargetId || eventTargetId === "guest-buyer" || (currentUserId && String(eventTargetId) === currentUserId)) {
          isCurrentCustomer = true;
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

        const noticeId = `notice-fs-${Date.now()}`;
        setFsOrderToast(null); // Tắt toast thông thường để ưu tiên hiển thị hướng dẫn AI
        setAiClarificationNotice({
          id: noticeId,
          message: attr.message || "Vui lòng bình luận thêm thông tin để shop chốt đơn nhé!",
          reviewReason: attr.reviewReason,
          displayCode: attr.displayCode,
          isInvalidCode: attr.isInvalidCode === "true" || attr.isInvalidProduct === "true",
        });

        // Tự động tắt thông báo sau 10 giây
        setTimeout(() => {
          setAiClarificationNotice((cur) => (cur?.id === noticeId ? null : cur));
        }, 10000);
      }
    };

    window.addEventListener("liveorder:order_needs_clarification", handleNeedsClarification);
    return () => {
      window.removeEventListener("liveorder:order_needs_clarification", handleNeedsClarification);
    };
  }, [currentUser]);

  // Xử lý khi bấm nút "Chốt" nhanh trên thẻ ghim hoặc trong giỏ hàng Fullscreen (Gửi thẳng bình luận lên livestream)
  const handleQuickBuySyntax = async (syntax: string) => {
    if (!currentUser) {
      if (typeof document !== "undefined" && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      onRequestLogin?.();
      setFsOrderToast("Vui lòng đăng nhập tài khoản để bình luận và chốt đơn!");
      setTimeout(() => setFsOrderToast(null), 3500);
      return;
    }

    lastSentFsCommentRef.current = { text: syntax, time: Date.now() };

    try {
      // 1. Gửi bình luận chốt đơn trực tiếp lên livestream chat
      await onSendMessage?.(syntax);
      setFsChatInput("");

      // 2. Cuộn chat xuống dưới
      isFsNearBottomRef.current = true;
      if (fsChatScrollRef.current) {
        fsChatScrollRef.current.scrollTop = fsChatScrollRef.current.scrollHeight;
      }

      // 3. Đồng bộ vào chatInput ngoài (nếu có)
      onBuyPinnedProduct?.(syntax);
    } catch {
      // Ignore send errors
    }
  };

  // Thoát Fullscreen HTML5 trước khi mở modal đặt hàng để modal không bị che khuất
  const handleQuickOrderFs = (product: CustomerLiveProductItem) => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (!currentUser) {
      onRequestLogin?.();
      return;
    }
    onQuickOrder?.(product);
  };

  // Thoát Fullscreen HTML5 trước khi mở modal chi tiết sản phẩm
  const handleViewDetailsFs = (product: CustomerLiveProductItem) => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    onViewPinnedProductDetails?.(product);
  };

  // Thêm vào giỏ hàng và hiện toast thông báo trong Fullscreen
  const handleAddToCartFs = (product: CustomerLiveProductItem) => {
    if (!currentUser) {
      if (typeof document !== "undefined" && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      onRequestLogin?.();
      return;
    }
    onAddToCart?.(product);
    setFsOrderToast(`Đã thêm "${product.name}" vào giỏ hàng!`);
    setTimeout(() => setFsOrderToast(null), 3000);
  };

  // Handle Fullscreen Chat submit
  const handleSendFsChat = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentUser) {
      if (typeof document !== "undefined" && document.fullscreenElement) {
        document.exitFullscreen().catch(() => { });
      }
      onRequestLogin?.();
      setFsOrderToast("Vui lòng đăng nhập tài khoản để bình luận và chốt đơn!");
      setTimeout(() => setFsOrderToast(null), 3500);
      return;
    }
    const text = fsChatInput.trim();
    if (!text) return;
    lastSentFsCommentRef.current = { text, time: Date.now() };

    try {
      await onSendMessage?.(text);
      isFsNearBottomRef.current = true;
      if (fsChatScrollRef.current) {
        fsChatScrollRef.current.scrollTop = fsChatScrollRef.current.scrollHeight;
      }
      const upper = text.toUpperCase();
      const lower = text.toLowerCase();
      const hasOrderKeyword = /\b(chốt|chot|lấy|lay|mua|order|nhận|nhan)\b/i.test(lower);
      const matched = availableCodes.find((c) => upper.includes(c.toUpperCase()));

      if (hasOrderKeyword && matched) {
        onBuyPinnedProduct?.(matched);
      }
      setFsChatInput("");
    } catch {
      // Ignore send errors
    }
  };


  // Auto-polling: When in standby, ping activeUrl every 3.5s with GET to auto-detect when stream starts
  useEffect(() => {
    if (streamState !== "standby" || !activeUrl) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(activeUrl, { method: "GET", cache: "no-store" });
        if (res.ok) {
          console.info("[CustomerLivePlayer] Stream is now LIVE on AWS IVS! Connecting video...");
          setRetryTrigger((c) => c + 1);
        }
      } catch {
        // Stream still offline/waiting
      }
    }, 3500);

    return () => clearInterval(timer);
  }, [streamState, activeUrl]);

  // #8 Floating hearts animation state
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeartItem[]>([]);

  // Spawn floating hearts helper
  const spawnHearts = (count = 1) => {
    const newHearts: FloatingHeartItem[] = [];
    for (let i = 0; i < count; i++) {
      newHearts.push({
        id: Date.now() + Math.random(),
        color: HEART_COLORS[Math.floor(Math.random() * HEART_COLORS.length)],
        xOffset: (Math.random() - 0.5) * 60,
        size: Math.floor(Math.random() * 8) + 18, // 18-26px
        rotation: (Math.random() - 0.5) * 40,
      });
    }
    setFloatingHearts((prev) => [...prev, ...newHearts]);

    // Cleanup after animation completes (1.6s)
    setTimeout(() => {
      setFloatingHearts((prev) =>
        prev.filter((h) => !newHearts.some((nh) => nh.id === h.id)),
      );
    }, 1600);
  };

  // Ambient stream hearts (every 5-8s) to feel alive
  useEffect(() => {
    const interval = setInterval(() => {
      spawnHearts(1);
    }, 6000);
    return () => clearInterval(interval);
  }, []);

  // Multi-engine streaming lifecycle (Amazon IVS Player SDK priority -> Safari native -> HLS.js fallback)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeUrl) {
      setStreamState("idle");
      return;
    }

    setStreamState("loading");
    let isCancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let ivsPlayerInstance: any = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let hlsInstance: any = null;

    // Listen to native video element events directly as ground truth
    const onVideoPlaying = () => {
      if (!isCancelled) setStreamState("playing");
    };
    const onVideoTimeUpdate = () => {
      if (!isCancelled && video.currentTime > 0) setStreamState("playing");
    };
    video.addEventListener("playing", onVideoPlaying);
    video.addEventListener("timeupdate", onVideoTimeUpdate);

    async function initStreamingEngine() {
      if (!video || !activeUrl) return;
      const isIvs = isAmazonIvsUrl(activeUrl);

      // 1. Primary Engine: Official Amazon IVS Player Web SDK for AWS IVS streams
      if (isIvs) {
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          if (!(window as any).IVSPlayer) {
            await loadExternalScript(IVS_PLAYER_CDN, "amazon-ivs-player-script");
          }

          if (isCancelled) return;

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const IVSPlayer = (window as any).IVSPlayer;
          if (IVSPlayer && IVSPlayer.isPlayerSupported) {
            console.info("[CustomerLivePlayer] Initializing Amazon IVS Player SDK for:", activeUrl);
            const player = IVSPlayer.create();
            ivsPlayerInstance = player;
            player.attachHTMLVideoElement(video);
            player.load(activeUrl);
            player.play();

            const { PlayerEventType, PlayerState } = IVSPlayer;

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            player.addEventListener(PlayerEventType.STATE_CHANGED, (state: any) => {
              console.info("[CustomerLivePlayer] IVS Player state:", state);
              if (isCancelled) return;
              if (state === PlayerState.PLAYING) {
                setStreamState("playing");
              } else if (state === PlayerState.IDLE || state === PlayerState.ENDED) {
                setStreamState("standby");
              }
            });

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            player.addEventListener(PlayerEventType.ERROR, (err: any) => {
              console.warn("[CustomerLivePlayer] IVS Player error/standby:", err);
              if (isCancelled) return;
              setStreamState("standby");
            });

            return;
          }
        } catch (ivsErr) {
          console.warn("[CustomerLivePlayer] Amazon IVS Player SDK setup failed, falling back:", ivsErr);
        }
      }

      if (isCancelled) return;

      // 2. Secondary Engine: Native HLS for Safari WebKit & iOS
      if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = activeUrl;
        const onError = () => {
          if (!isCancelled) setStreamState("standby");
        };
        video.addEventListener("error", onError);
        video.play().catch(() => { });
        return;
      }

      // 3. Fallback Engine: Hls.js for desktop browsers on non-IVS streams or fallback
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (!(window as any).Hls) {
          await loadExternalScript(HLS_JS_CDN, "hls-js-cdn-script");
        }

        if (isCancelled) return;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const Hls = (window as any).Hls;
        if (Hls && Hls.isSupported()) {
          hlsInstance = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
            liveSyncDurationCount: 3,
            liveMaxLatencyDurationCount: 6,
            maxBufferLength: 10,
            backBufferLength: 0,
          });

          hlsInstance.loadSource(activeUrl);
          hlsInstance.attachMedia(video);

          hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
            if (!isCancelled) setStreamState("playing");
            video.play().catch(() => { });
          });

          hlsInstance.on(Hls.Events.LEVEL_LOADED, () => {
            if (!isCancelled) setStreamState("playing");
          });

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          hlsInstance.on(Hls.Events.ERROR, (_event: any, data: any) => {
            if (data?.fatal && !isCancelled) {
              if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                console.info("[CustomerLivePlayer] Stream network offline/standby:", data.details);
                setStreamState("standby");
              } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                hlsInstance.recoverMediaError();
              } else {
                setStreamState("standby");
              }
            }
          });
          return;
        }
      } catch (hlsErr) {
        console.warn("[CustomerLivePlayer] HLS.js initialization failed:", hlsErr);
        if (!isCancelled) setStreamState("standby");
      }
    }

    initStreamingEngine();

    return () => {
      isCancelled = true;
      video.removeEventListener("playing", onVideoPlaying);
      video.removeEventListener("timeupdate", onVideoTimeUpdate);
      if (ivsPlayerInstance) {
        try {
          ivsPlayerInstance.delete();
        } catch { }
      }
      if (hlsInstance) {
        try {
          hlsInstance.destroy();
        } catch { }
      }
    };
  }, [activeUrl, retryTrigger]);

  // Retry playback manually
  const handleRetry = useCallback(() => {
    setStreamState("loading");
    setRetryTrigger((c) => c + 1);
  }, []);



  // Toggle Mute
  const toggleMute = () => {
    if (videoRef.current) {
      videoRef.current.muted = !isMuted;
    }
    setIsMuted(!isMuted);
  };

  // Toggle Fullscreen
  const toggleFullscreen = async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      if (typeof document !== "undefined" && !document.fullscreenElement && containerRef.current?.requestFullscreen) {
        try {
          await containerRef.current.requestFullscreen();
        } catch {
          // Fallback in-app fullscreen is active via isFullscreen state
        }
      }
    } else {
      setIsFullscreen(false);
      if (typeof document !== "undefined" && document.fullscreenElement && document.exitFullscreen) {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignore
        }
      }
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, []);

  // Handle Like (#8: spawns 3 hearts when clicked)
  const handleLike = () => {
    if (onSendLike) {
      onSendLike(1);
    } else {
      setLikes((prev) => prev + (hasLiked ? -1 : 1));
    }
    setHasLiked(true);
    spawnHearts(3);
  };

  // Handle Share
  const handleShare = async () => {
    try {
      if (typeof window !== "undefined") {
        await navigator.clipboard.writeText(window.location.href);
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2000);
      }
    } catch {
      // Fallback
    }
  };

  return (
    <div className="p-0 sm:p-4 lg:p-5 flex-none">
      {/* Video Canvas Container */}
      <div
        ref={containerRef}
        onMouseEnter={() => setIsHoveringVideo(true)}
        onMouseLeave={() => setIsHoveringVideo(false)}
        className={[
          isFullscreen
            ? "fixed inset-0 z-50 w-full h-full h-[100dvh] bg-black rounded-none flex items-center justify-center select-none"
            : [
                "relative w-full overflow-hidden shadow-md flex items-center justify-center group select-none transition-all duration-300 rounded-none sm:rounded-xl",
                isEffectiveVertical
                  ? "aspect-[9/16] max-h-[80vh] max-w-[440px] mx-auto bg-slate-950 ring-1 ring-white/10"
                  : "aspect-video bg-inverse-surface",
              ].join(" "),
        ].join(" ")}
      >
        {activeUrl ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={isMuted}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight) {
                setIsDetectedVertical(v.videoHeight > v.videoWidth);
              }
            }}
            className={[
              isEffectiveVertical
                ? "w-full h-full object-contain"
                : "w-full h-full object-cover",
              isMirrored ? "-scale-x-100" : "",
              "transition-transform duration-300",
            ].join(" ")}
          />
        ) : (
          /* Simulated Livestream Video Visual Background */
          <div className="relative w-full h-full bg-slate-950 flex items-center justify-center overflow-hidden">
            <img
              src="https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?q=80&w=1200&auto=format&fit=crop"
              alt="Khung hình phát trực tiếp ChicStyle Official"
              className="w-full h-full object-cover object-center brightness-90 group-hover:scale-[1.02] transition-transform duration-700"
            />
            {/* Ambient Subtle Scanlines & Vignette */}
            <div className="absolute inset-0 bg-radial from-transparent via-black/20 to-black/60 pointer-events-none" />
          </div>
        )}

        {/* Loading Spinner Overlay when video is buffering */}
        {streamState === "loading" && activeUrl && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-2xs flex flex-col items-center justify-center z-15 pointer-events-none animate-in fade-in duration-200">
            <RefreshCw className="w-8 h-8 text-rose-500 animate-spin mb-2" />
            <span className="text-white text-xs font-medium">Đang tải luồng video HLS...</span>
          </div>
        )}

        {/* Standby / Offline Screen when Streamer is not broadcasting yet */}
        {streamState === "standby" && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center z-15 animate-in fade-in duration-300">
            <div className="relative mb-3 flex items-center justify-center">
              <div className="w-14 h-14 rounded-full bg-rose-500/10 border border-rose-500/25 flex items-center justify-center animate-pulse">
                <Radio className="w-7 h-7 text-rose-500" />
              </div>
              <span className="absolute -top-1 -right-1 flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500" />
              </span>
            </div>

            <h3 className="text-white text-base sm:text-lg font-bold tracking-tight mb-1">
              {sessionStatus === "ended" && !activeUrl
                ? "Phiên phát sóng đã kết thúc"
                : "Tín hiệu đang chờ từ Studio phát sóng"}
            </h3>
            <p className="text-white/65 text-xs sm:text-sm max-w-md leading-relaxed mb-4">
              {sessionStatus === "ended" && !activeUrl
                ? "Chủ shop đã kết thúc phiên phát sóng này. Bạn vẫn có thể xem và đặt mua các sản phẩm trong danh mục bên dưới."
                : "Chủ shop đang chuẩn bị lên hình hoặc tín hiệu đang kết nối. Vui lòng chờ trong giây lát hoặc nhấn thử lại."}
            </p>

            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleRetry}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Thử kết nối lại</span>
              </button>
            </div>
          </div>
        )}

        {/* Top Overlay: Live Status, Viewers, Quality & Controls */}
        <div className="absolute top-2.5 sm:top-3 left-2.5 sm:left-3 right-2.5 sm:right-3 flex items-center justify-between pointer-events-none z-10 gap-1.5">
          {/* Top Left: Badges */}
          <div className="flex items-center gap-1 sm:gap-2 pointer-events-auto min-w-0">
            {/* Radiant LIVE or ENDED Badge */}
            {sessionStatus === "ended" ? (
              <div className="flex items-center gap-1 sm:gap-1.5 bg-slate-800/90 text-white px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md shadow-sm text-[10px] sm:text-xs font-bold tracking-wider uppercase border border-white/15 shrink-0">
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-slate-400" />
                <span>HẾT LIVE</span>
              </div>
            ) : (
              <div className="flex items-center gap-1 sm:gap-1.5 bg-rose-600 text-white px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md shadow-sm text-[10px] sm:text-xs font-bold tracking-wider uppercase shrink-0">
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-white animate-pulse" />
                <span className="hidden xs:inline">TRỰC TIẾP</span>
                <span className="xs:hidden">LIVE</span>
              </div>
            )}

            {/* Realtime Viewers Counter (Animated TikTok-style) */}
            <div className="flex items-center gap-1 sm:gap-1.5 bg-black/60 backdrop-blur-md text-white px-1.5 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10px] sm:text-xs font-medium shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-400" />
              <AnimatedCounter
                value={viewerCount}
                className="font-bold tracking-normal tabular-nums"
              />
              <span className="text-white/80 font-normal hidden sm:inline">
                người xem
              </span>
            </div>

            {/* TikTok-style Host Pill (Avatar + Shop Name + Follow) */}
            <div className="flex items-center gap-1 sm:gap-2 bg-black/50 backdrop-blur-md text-white p-0.5 pr-1.5 sm:p-1 sm:pr-3 rounded-full border border-white/15 shadow-md pointer-events-auto min-w-0 shrink">
              <div className="w-5 h-5 sm:w-7 sm:h-7 rounded-full overflow-hidden bg-gradient-to-tr from-amber-400 to-rose-500 text-slate-950 flex items-center justify-center text-[9px] sm:text-xs font-black ring-1 ring-white/60 flex-none shadow-xs">
                {hostAvatarUrl && !avatarError ? (
                  <img
                    src={hostAvatarUrl}
                    alt={hostName}
                    onError={() => setAvatarError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>
                    {hostName
                      .trim()
                      .split(/\s+/)
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase() || "S"}
                  </span>
                )}
              </div>
              <div className="flex flex-col min-w-0 pr-0.5">
                <span className="text-[10px] sm:text-xs font-bold leading-tight truncate max-w-[60px] xs:max-w-[85px] sm:max-w-[140px]">
                  {hostName}
                </span>
                <span className="text-[9px] sm:text-[10px] text-white/70 leading-none truncate max-w-[140px] hidden sm:inline-block">
                  {hostSubtitle}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsFollowed(!isFollowed)}
                className={`hidden xs:inline-flex text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full transition-all shrink-0 cursor-pointer ${isFollowed ? "bg-white/25 text-white" : "bg-rose-600 hover:bg-rose-500 text-white"
                  }`}
              >
                {isFollowed ? "Đã theo dõi" : "+ Theo dõi"}
              </button>
            </div>
          </div>

          {/* Top Right: Player Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto shrink-0">
            {/* Toggle In-Video Live Chat (Only visible in fullscreen mode) */}
            {isFullscreen && (
              <button
                onClick={() => setIsChatVisible((v) => !v)}
                className={`p-1.5 backdrop-blur-md rounded-md transition-colors shadow-xs ${isChatVisible
                  ? "bg-black/50 text-amber-300 hover:bg-black/75"
                  : "bg-black/75 text-white/50 hover:text-white"
                  }`}
                title={isChatVisible ? "Ẩn bình luận trực tiếp" : "Hiện bình luận trực tiếp"}
                type="button"
              >
                {isChatVisible ? (
                  <MessageSquare className="w-4 h-4" />
                ) : (
                  <MessageSquareOff className="w-4 h-4" />
                )}
              </button>
            )}

            {/* Aspect Ratio Switcher: Hidden on mobile (<sm) to prevent top bar crowding */}
            <button
              onClick={() => {
                setAspectRatioMode((prev) =>
                  prev === "auto" ? "16:9" : prev === "16:9" ? "9:16" : "auto"
                );
              }}
              className="hidden sm:flex px-2 py-0.5 bg-black/50 hover:bg-black/75 backdrop-blur-md text-white rounded text-[11px] font-mono font-bold items-center gap-1 cursor-pointer transition-colors shadow-xs"
              title={`Tỉ lệ khung hình: ${aspectRatioMode === "auto" ? "Tự động" : aspectRatioMode}. Nhấn để chuyển đổi giữa 16:9 và 9:16.`}
              type="button"
            >
              <span>
                {aspectRatioMode === "auto"
                  ? isDetectedVertical
                    ? "9:16 (Auto)"
                    : "16:9 (Auto)"
                  : aspectRatioMode}
              </span>
            </button>

            {/* Mirror / Flip Horizontal Toggle Button: Hidden on mobile (<sm) */}
            <button
              onClick={toggleMirror}
              className={`hidden sm:flex px-2 py-0.5 backdrop-blur-md rounded text-[11px] font-medium items-center gap-1 cursor-pointer transition-colors shadow-xs ${isMirrored
                ? "bg-amber-400 text-slate-950 hover:bg-amber-300 font-bold"
                : "bg-black/50 hover:bg-black/75 text-white"
                }`}
              title={
                isMirrored
                  ? "Đang bật lật gương ngang. Nhấn để trở về góc quay gốc."
                  : "Lật gương ngang. Nhấn để đảo chiều nếu chữ/sản phẩm đang bị ngược."
              }
              type="button"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
              <span>{isMirrored ? "Đã lật" : "Lật gương"}</span>
            </button>

            <span className="px-2 py-0.5 bg-black/50 backdrop-blur-md text-white rounded text-[11px] font-medium tracking-wide hidden sm:inline">
              1080p60 FHD
            </span>
            <button
              onClick={toggleMute}
              className="p-1 sm:p-1.5 bg-black/50 hover:bg-black/75 backdrop-blur-md text-white rounded-md transition-colors shadow-xs"
              title={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
              type="button"
            >
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-300" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              )}
            </button>
            <button
              onClick={toggleFullscreen}
              className="p-1 sm:p-1.5 bg-black/50 hover:bg-black/75 backdrop-blur-md text-white rounded-md transition-colors shadow-xs"
              title={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
              type="button"
            >
              {isFullscreen ? (
                <Minimize className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              ) : (
                <Maximize className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Floating In-Video Realtime Order Ticker (Only in Fullscreen) */}
        {isFullscreen && <LiveOrderTicker />}

        {/* Floating In-Video Pinned Product Card (Nằm ở phía trên đầu khung chat Fullscreen) */}
        {isFullscreen && pinnedProduct && (
          <div className="absolute left-2.5 sm:left-4 bottom-[138px] xs:bottom-[150px] sm:bottom-16 z-25 pointer-events-auto transition-all animate-in fade-in duration-200">
            {isCardMinimized ? (
              <button
                type="button"
                onClick={() => setIsCardMinimized(false)}
                className="group bg-slate-950/90 hover:bg-slate-900/95 backdrop-blur-md border border-white/25 text-white rounded-full px-2.5 py-1 sm:px-3 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 shadow-2xl transition-all active:scale-95 animate-in fade-in zoom-in-95 duration-200 text-[10px] sm:text-xs max-w-[155px] xs:max-w-[170px] sm:max-w-none cursor-pointer"
                title="Mở rộng sản phẩm đang ghim"
                aria-label="Mở rộng sản phẩm đang ghim"
              >
                <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-rose-500" />
                </span>
                <ShoppingCart className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300 shrink-0" />
                <span className="text-[10px] sm:text-xs font-mono font-bold text-amber-300 shrink-0">
                  Mã {products.findIndex((p) => p.id === pinnedProduct.id) >= 0 ? products.findIndex((p) => p.id === pinnedProduct.id) + 1 : 1}
                </span>
                <span className="text-[10px] sm:text-xs font-bold text-white truncate max-w-[55px] xs:max-w-[70px] sm:max-w-none">
                  {formatMoney(pinnedProduct.price)}
                </span>
                <ChevronUp className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white/70 group-hover:text-white shrink-0" />
              </button>
            ) : (
              <div className="bg-slate-950/95 hover:bg-slate-900/95 backdrop-blur-md border border-white/25 text-white rounded-xl p-2 sm:p-2.5 shadow-2xl transition-all w-[275px] xs:w-[295px] sm:w-[330px] overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-200">
                {/* Header row inside floating card */}
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="bg-rose-600 text-white text-[9px] sm:text-[10px] font-extrabold px-1.5 py-0.5 rounded-xs flex items-center gap-1 uppercase tracking-wider shadow-2xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                      <span>Đang ghim</span>
                    </span>
                    <span className="bg-white/15 text-white text-[9px] sm:text-[10px] font-mono font-bold px-1.5 py-0.5 rounded">
                      {pinnedProduct.displayIndex || (pinnedProduct.displayCode ? pinnedProduct.displayCode.replace(/^mã\s*/i, "") : "1")}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {pinnedProduct.stock <= 10 && (
                      <span className="text-[9px] sm:text-[10px] font-bold text-rose-300">
                        🔥 Còn {pinnedProduct.stock}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsCardMinimized(true)}
                      className="text-white/60 hover:text-white p-1 rounded hover:bg-white/10 transition-colors cursor-pointer"
                      title="Thu nhỏ thẻ sản phẩm"
                      aria-label="Thu nhỏ thẻ sản phẩm"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Card Body */}
                <div className="flex gap-2 sm:gap-2.5 items-center">
                  <div
                    onClick={() => handleViewDetailsFs(pinnedProduct)}
                    className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-lg overflow-hidden bg-white/10 flex-none border border-white/20 cursor-pointer hover:opacity-90 transition-opacity"
                    title="Bấm xem chi tiết sản phẩm"
                  >
                    {pinnedProduct.imageUrl ? (
                      <img
                        src={pinnedProduct.imageUrl}
                        alt={pinnedProduct.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <ShoppingCart className="w-4 h-4 sm:w-5 sm:h-5 text-white/50" />
                      </div>
                    )}
                    {pinnedProduct.discountPercent && (
                      <span className="absolute bottom-0 inset-x-0 bg-rose-600/95 text-white text-[8px] sm:text-[9px] font-extrabold text-center py-0.2">
                        -{pinnedProduct.discountPercent}%
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <h4
                      onClick={() => handleViewDetailsFs(pinnedProduct)}
                      className="text-[11px] sm:text-xs font-bold text-white truncate hover:text-amber-300 cursor-pointer transition-colors leading-tight"
                      title={pinnedProduct.name}
                    >
                      {pinnedProduct.name}
                    </h4>

                    <div className="flex items-baseline gap-1.5 mt-0.5">
                      <span className="text-xs sm:text-sm font-extrabold text-amber-300">
                        {formatMoney(pinnedProduct.price)}
                      </span>
                      {pinnedProduct.originalPrice &&
                        pinnedProduct.originalPrice > pinnedProduct.price && (
                          <span className="text-[9px] sm:text-[10px] text-white/50 line-through">
                            {formatMoney(pinnedProduct.originalPrice)}
                          </span>
                        )}
                    </div>

                    <div className="mt-1.5 flex items-center gap-1 sm:gap-1.5 w-full">
                      {onAddToCart && (
                        <button
                          type="button"
                          onClick={() => handleAddToCartFs(pinnedProduct)}
                          className="p-1 sm:p-1.5 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-lg flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
                          title={`Thêm ${pinnedProduct.name} vào giỏ hàng`}
                          aria-label={`Thêm vào giỏ ${pinnedProduct.code}`}
                        >
                          <ShoppingCart className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleQuickOrderFs(pinnedProduct)}
                        className="flex-1 min-w-0 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 active:scale-95 text-slate-950 text-[10px] sm:text-[11px] font-extrabold py-1 px-1.5 sm:px-2 rounded-lg flex items-center justify-center shadow-md transition-all cursor-pointer truncate"
                        title={`Đặt mua ngay ${pinnedProduct.name}`}
                      >
                        <span className="truncate">Đặt mua</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const buyCode = pinnedProduct.displayCode || pinnedProduct.code || "Mã 1";
                          handleQuickBuySyntax(`Chốt ${buyCode} x1`);
                        }}
                        className="shrink-0 bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-300 text-[10px] sm:text-[11px] font-bold py-1 px-1.5 sm:px-2 rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer active:scale-95"
                        title={`Chốt ${pinnedProduct.displayCode || pinnedProduct.code || "Mã 1"}`}
                        aria-label={`Chốt ${pinnedProduct.displayCode || pinnedProduct.code || "Mã 1"}`}
                      >
                        <Zap className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-amber-300 text-amber-300 shrink-0" />
                        <span className="whitespace-nowrap">Chốt {pinnedProduct.displayCode || pinnedProduct.code || "Mã 1"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* AI Clarification / Guidance Banner (Mobile: ngay trên ô chat; Desktop: top-center hoặc top-right nếu đang hiện card giữ đơn) */}
        {isFullscreen && aiClarificationNotice && (
          <div
            className={[
              "absolute bottom-12 left-2.5 right-2.5 sm:bottom-auto sm:top-14 w-auto sm:w-full z-45 sm:z-50 bg-slate-950/95 border border-amber-400/90 text-white rounded-xl sm:rounded-2xl p-2 sm:p-2.5 shadow-2xl backdrop-blur-md flex flex-col gap-1.5 animate-in fade-in slide-in-from-bottom-2 sm:slide-in-from-top-3 duration-200 pointer-events-auto",
              aiHoldOrder
                ? "sm:right-4 sm:left-auto sm:translate-x-0 sm:max-w-sm"
                : "sm:left-1/2 sm:-translate-x-1/2 sm:right-auto sm:max-w-md",
            ].join(" ")}
          >
            {/* Top row: Icon + Reason / Title + Close button */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <div className="w-5 h-5 rounded-md bg-gradient-to-tr from-amber-400 to-amber-500 text-slate-950 flex items-center justify-center flex-none font-bold shadow-xs">
                  <Sparkles className="w-3 h-3 animate-pulse" />
                </div>
                <div className="flex items-center gap-1.5 min-w-0 truncate">
                  <span className="font-extrabold text-[11px] sm:text-xs text-amber-300 truncate">
                    Trợ lý AI hướng dẫn
                  </span>
                  {aiClarificationNotice.reviewReason && (
                    <span className="text-[9px] font-bold bg-amber-400/20 text-amber-200 border border-amber-400/30 px-1.5 py-0.2 rounded truncate max-w-[140px]">
                      {aiClarificationNotice.reviewReason}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAiClarificationNotice(null)}
                aria-label="Đóng hướng dẫn"
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors flex-none cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-[10px] sm:text-[10.5px] text-slate-200 leading-snug line-clamp-2">
              {aiClarificationNotice.message}
            </p>

            {/* Quick Suggestion Chips for Fast Click (Hàng cuộn ngang 1 dòng gọn gàng) */}
            {availableCodes && availableCodes.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 pt-1 border-t border-white/10">
                <span className="text-[9.5px] text-amber-200/80 font-semibold flex-none mr-0.5">
                  Chốt nhanh:
                </span>
                {availableCodes.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      handleQuickBuySyntax(`Chốt ${code} x1`);
                      setAiClarificationNotice(null);
                    }}
                    className="px-2 py-0.5 rounded-md bg-amber-400/15 hover:bg-amber-400 text-amber-300 hover:text-slate-950 border border-amber-400/40 text-[9.5px] sm:text-[10px] font-mono font-bold transition-all active:scale-95 cursor-pointer whitespace-nowrap flex-none"
                  >
                    Chốt {code}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Floating In-Video AI Hold Order Banner (Draggable in Fullscreen - Compact TikTok Style) */}
        {isFullscreen && aiHoldOrder && (
          <div
            ref={holdCardElRef}
            onPointerDown={handleHoldCardPointerDown}
            onPointerMove={handleHoldCardPointerMove}
            onPointerUp={handleHoldCardPointerUp}
            onPointerCancel={handleHoldCardPointerUp}
            role="status"
            aria-live="polite"
            style={{
              transform: `translate3d(${holdCardOffset.x}px, ${holdCardOffset.y}px, 0)`,
              touchAction: "none",
            }}
            className={[
              "absolute top-14 left-2.5 sm:left-4 z-45 text-white rounded-xl sm:rounded-2xl p-2 sm:p-2.5 shadow-2xl backdrop-blur-md flex flex-col gap-1.5 sm:gap-2 pointer-events-auto cursor-grab active:cursor-grabbing select-none transition-shadow w-[275px] xs:w-[295px] sm:w-[340px] max-w-[calc(100vw-20px)]",
              (aiCountdownSeconds ?? 1) > 0
                ? "bg-slate-950/95 border border-amber-400/50 hover:border-amber-400/80 hover:shadow-amber-500/10"
                : "bg-slate-950/95 border border-rose-500/50 hover:border-rose-500/80 hover:shadow-rose-500/10",
            ].join(" ")}
          >
            {/* Subtle drag handle pill at top */}
            <div className="flex items-center justify-center -mt-0.5 -mb-0.5 opacity-40 hover:opacity-80 transition-opacity">
              <div className="w-8 h-1 rounded-full bg-white/40" />
            </div>

            {(aiCountdownSeconds ?? 1) > 0 ? (
              <>
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-gradient-to-tr from-amber-400 to-amber-500 text-slate-950 flex items-center justify-center flex-none font-bold shadow-xs">
                      <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 animate-pulse" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="font-bold text-[11px] sm:text-xs text-white truncate max-w-[150px] xs:max-w-[170px] sm:max-w-[210px]">
                          AI giữ kho: {aiHoldOrder.quantity}x {aiHoldOrder.productName}
                        </span>
                        <span className="text-[9px] font-mono font-bold text-amber-300 bg-amber-400/20 px-1 py-0.2 rounded border border-amber-400/30 shrink-0">
                          #{aiHoldOrder.orderCode || "DRAFT"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-300 mt-0.2">
                        {aiHoldOrder.variantName && (
                          <span className="truncate text-amber-200 font-medium max-w-[70px] xs:max-w-[90px]">
                            {aiHoldOrder.variantName}
                          </span>
                        )}
                        <span className="text-slate-500">•</span>
                        <span className="font-mono text-rose-400 font-extrabold flex items-center gap-0.5 shrink-0">
                          <Clock className="w-2.5 h-2.5 text-rose-400 animate-pulse" />
                          Giữ kho: {Math.floor((aiCountdownSeconds ?? 120) / 60)}:
                          {String((aiCountdownSeconds ?? 120) % 60).padStart(2, "0")}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onCloseAiHoldOrder}
                    aria-label="Đóng thông báo giữ kho"
                    className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors flex-none cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof document !== "undefined" && document.fullscreenElement) {
                        document.exitFullscreen().catch(() => {});
                      }
                      onOpenCartFromHold?.();
                    }}
                    className="flex-1 py-1 px-2 text-[10px] sm:text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white rounded-lg border border-white/15 h-7 sm:h-7.5 flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <ShoppingCart className="w-3 h-3" />
                    <span>Xem giỏ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (typeof document !== "undefined" && document.fullscreenElement) {
                        document.exitFullscreen().catch(() => {});
                      }
                      onOpenCheckoutFromHold?.();
                    }}
                    className="flex-1 py-1 px-2 text-[10px] sm:text-[11px] font-extrabold bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 rounded-lg h-7 sm:h-7.5 flex items-center justify-center gap-1 shadow-md active:scale-95 cursor-pointer transition-all whitespace-nowrap"
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                    <span>Chốt đơn ngay</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* Expired state in Fullscreen */}
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center flex-none font-bold border border-rose-500/30">
                      <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="font-bold text-[11px] sm:text-xs text-rose-300 truncate max-w-[170px] sm:max-w-[210px]">
                          Hết 2p giữ kho: {aiHoldOrder.productName}
                        </span>
                      </div>
                      <p className="text-[9.5px] sm:text-[10px] text-slate-400 truncate">
                        Tồn kho đã hoàn lại. Bạn có thể nhấn Chốt lại.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onCloseAiHoldOrder}
                    aria-label="Đóng thông báo"
                    className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors flex-none cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof document !== "undefined" && document.fullscreenElement) {
                        document.exitFullscreen().catch(() => {});
                      }
                      onOpenCartFromHold?.();
                    }}
                    className="flex-1 py-1 px-2 text-[10px] sm:text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white rounded-lg border border-white/15 h-7 sm:h-7.5 flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <ShoppingCart className="w-3 h-3" />
                    <span>Xem giỏ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (typeof document !== "undefined" && document.fullscreenElement) {
                        document.exitFullscreen().catch(() => {});
                      }
                      onOpenCheckoutFromHold?.();
                    }}
                    className="flex-1 py-1 px-2 text-[10px] sm:text-[11px] font-extrabold bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-400 hover:to-amber-400 text-white rounded-lg h-7 sm:h-7.5 flex items-center justify-center gap-1 shadow-md active:scale-95 cursor-pointer transition-all whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3 stroke-[2.5]" />
                    <span>Chốt lại ngay</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Realtime Floating Comments Stream (Nằm sát trên thanh input chat: Trái trên mobile chuẩn TikTok, Phải trên máy tính) */}
        {isFullscreen && isChatVisible && !showCartDrawer && (
          <div
            ref={fsChatScrollRef}
            onScroll={handleFsChatScroll}
            className="absolute left-2.5 sm:left-auto sm:right-4 bottom-13 sm:bottom-16 z-20 w-[220px] xs:w-[250px] sm:w-[300px] md:w-[350px] max-h-[110px] xs:max-h-[125px] sm:max-h-[240px] md:max-h-[300px] overflow-y-auto custom-scrollbar flex flex-col items-stretch gap-1 sm:gap-1.5 pointer-events-auto transition-all duration-200 overscroll-contain pr-1 [mask-image:linear-gradient(to_bottom,transparent_0%,black_15%,black_100%)] [-webkit-mask-image:linear-gradient(to_bottom,transparent_0%,black_15%,black_100%)]"
          >
            {chatMessages && chatMessages.length > 0 ? (
              chatMessages.slice(-50).map((msg) => {
                const upperContent = msg.content.toUpperCase();
                const hasOrderCode = availableCodes.some((c) =>
                  upperContent.includes(c.toUpperCase())
                );
                return (
                  <div
                    key={msg.id}
                    className={`pointer-events-auto rounded-lg sm:rounded-xl px-2 py-1 sm:px-2.5 sm:py-1.5 text-white shadow-md border backdrop-blur-md w-full flex items-start gap-1 sm:gap-1.5 animate-in fade-in slide-in-from-bottom-2 duration-150 shrink-0 text-left ${hasOrderCode
                      ? "bg-amber-950/85 border-amber-500/60 text-amber-100"
                      : "bg-black/60 hover:bg-black/75 border-white/10"
                      }`}
                  >
                    <span className="font-bold text-amber-300 shrink-0 text-[10px] sm:text-[11px] select-none text-left">
                      {msg.userName || "Khách"}:
                    </span>
                    <span className="leading-snug text-white/95 text-[10px] sm:text-[11px] break-words flex-1 text-left">
                      {msg.content}
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="pointer-events-none rounded-lg px-2.5 py-1 text-white/50 text-[10px] sm:text-[11px] italic bg-black/40 backdrop-blur-md border border-white/10 text-left">
                Chưa có bình luận nào
              </div>
            )}
          </div>
        )}

        {/* Floating Hearts Canvas Overlay (Only visible in Fullscreen) */}
        {isFullscreen && (
          <div className="absolute right-1 sm:right-3 bottom-14 pointer-events-none z-30 w-12 sm:w-16 h-36 sm:h-48 overflow-hidden flex flex-col items-center justify-end">
            {floatingHearts.map((h) => (
              <div
                key={h.id}
                className="absolute animate-float-heart will-change-transform"
                style={
                  {
                    "--tx": `${h.xOffset}px`,
                    "--rot": `${h.rotation}deg`,
                    color: h.color,
                    bottom: 0,
                  } as React.CSSProperties
                }
              >
                <Heart
                  style={{ width: h.size, height: h.size, fill: h.color }}
                />
              </div>
            ))}
          </div>
        )}

        {/* Bottom Interactive Bar (Only visible in Fullscreen: Dàn đều trên mobile, dồn góc phải trên máy tính) */}
        {isFullscreen && (
          <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-2 sm:p-2.5 md:p-3 flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 z-30 pointer-events-auto transition-opacity duration-200">
            {/* Live Shopping Cart Button */}
            <button
              type="button"
              onClick={() => setShowCartDrawer(true)}
              className="relative flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 active:scale-95 text-slate-950 shadow-lg transition-all shrink-0 cursor-pointer"
              title="Mở giỏ hàng sản phẩm trong Live"
            >
              <ShoppingCart className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-slate-950 stroke-[2.2]" />
              {products.length > 0 && (
                <span className="absolute -top-1 -right-1 bg-rose-600 text-white text-[8px] sm:text-[9px] font-mono font-extrabold px-1 sm:px-1.5 py-0.2 rounded-full border border-black shadow-xs">
                  {products.length}
                </span>
              )}
            </button>

            {/* Chat / Quick Comment Input Pill */}
            <form
              onSubmit={handleSendFsChat}
              className="flex-1 sm:flex-initial sm:w-[280px] md:w-[330px] flex items-center bg-black/60 hover:bg-black/75 focus-within:bg-black/90 backdrop-blur-md border border-white/20 focus-within:border-amber-400 rounded-full pl-2 sm:pl-3 pr-1 py-0.5 sm:py-1 transition-all"
            >
              <input
                type="text"
                value={fsChatInput}
                onChange={(e) => setFsChatInput(e.target.value)}
                onClick={() => {
                  if (!currentUser) {
                    if (typeof document !== "undefined" && document.fullscreenElement) {
                      document.exitFullscreen().catch(() => { });
                    }
                    onRequestLogin?.();
                  }
                }}
                placeholder={currentUser ? "Bình luận..." : "Đăng nhập..."}
                className="live-player-chat-input flex-1 min-w-0 !bg-transparent !text-white placeholder-white/50 text-[11px] sm:text-xs !outline-none !border-none !shadow-none !h-6 sm:!h-7 !min-h-0 !p-0"
                style={{
                  background: "transparent",
                  backgroundColor: "transparent",
                  border: "none",
                  outline: "none",
                  boxShadow: "none",
                  color: "#ffffff",
                  minHeight: "unset",
                }}
              />
              <button
                type="submit"
                disabled={!fsChatInput.trim()}
                className="h-6 sm:h-7 px-2 sm:px-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:opacity-30 disabled:scale-95 text-slate-950 font-bold text-[10px] sm:text-xs rounded-full transition-all flex items-center gap-0.5 sm:gap-1 shrink-0 ml-1 cursor-pointer"
              >
                <span>Gửi</span>
                <Send className="w-2 h-2 sm:w-2.5 sm:h-2.5 fill-slate-950" />
              </button>
            </form>

            {/* Like Heart Button with Floating Hearts (Nằm ở góc phải chuẩn TikTok) */}
            <button
              type="button"
              onClick={handleLike}
              className="relative flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-black/50 hover:bg-black/75 backdrop-blur-md border border-white/20 text-rose-500 active:scale-125 transition-transform shrink-0 cursor-pointer"
              title="Thả tim cho phiên Live"
            >
              <Heart className={`w-3.5 h-3.5 sm:w-5 sm:h-5 ${hasLiked ? "fill-rose-500 text-rose-500" : "fill-rose-500/30 text-rose-500"}`} />
              {displayLikes > 0 && (
                <span className="absolute -top-1 -right-1 bg-slate-900/90 text-rose-400 font-mono font-bold text-[7px] sm:text-[8px] px-0.5 sm:px-1 rounded-full border border-rose-500/30">
                  {displayLikes > 999 ? `${(displayLikes / 1000).toFixed(1)}k` : displayLikes}
                </span>
              )}
            </button>
          </div>
        )}

        {/* SLIDE-OVER / BOTTOM SHEET LIVE CART DRAWER */}
        {showCartDrawer && (
          <>
            {/* Backdrop */}
            <div
              className="absolute inset-0 bg-black/60 backdrop-blur-2xs z-35 animate-in fade-in duration-200"
              onClick={() => setShowCartDrawer(false)}
            />

            {/* Drawer Panel: Bottom Sheet on mobile (<sm), Right slide-over on desktop (sm+) */}
            <div className="absolute inset-x-0 bottom-0 max-h-[78vh] w-full rounded-t-2xl border-t border-white/20 sm:inset-x-auto sm:top-0 sm:right-0 sm:bottom-0 sm:max-h-none sm:w-96 sm:rounded-none sm:border-t-0 sm:border-l bg-slate-950/95 backdrop-blur-xl z-40 flex flex-col p-3.5 sm:p-4 shadow-2xl animate-in slide-in-from-bottom sm:slide-in-from-right duration-200 pointer-events-auto">
              {/* Mobile Drag Indicator */}
              <div className="w-10 h-1 bg-white/30 rounded-full mx-auto mb-2 sm:hidden flex-none" />

              {/* Drawer Header */}
              <div className="flex items-center justify-between pb-3 border-b border-white/15 flex-none">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
                    <ShoppingCart className="w-4 h-4 fill-amber-400" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Giỏ hàng Livestream</h3>
                    <span className="text-[11px] text-white/60">
                      {products.length} sản phẩm đang mở bán
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCartDrawer(false)}
                  className="p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title="Đóng giỏ hàng"
                  aria-label="Đóng giỏ hàng"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Product List */}
              <div className="flex-1 overflow-y-auto py-3 space-y-2.5 custom-scrollbar pr-1">
                {products.length === 0 ? (
                  <div className="py-12 text-center text-white/50 text-xs">
                    Chưa có sản phẩm nào trong giỏ hàng live
                  </div>
                ) : (
                  products.map((p, idx) => (
                    <div
                      key={p.id || idx}
                      className="bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl p-2.5 flex gap-2.5 items-center transition-colors"
                    >
                      {/* Thumbnail */}
                      <div className="relative w-16 h-16 rounded-lg overflow-hidden bg-white/10 flex-none border border-white/15">
                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-white/40">
                            <ShoppingCart className="w-6 h-6" />
                          </div>
                        )}
                        {p.discountPercent && (
                          <span className="absolute bottom-0 inset-x-0 bg-rose-600 text-white text-[9px] font-extrabold text-center py-0.2">
                            -{p.discountPercent}%
                          </span>
                        )}
                      </div>

                      {/* Info & Action */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="bg-amber-400/25 text-amber-300 font-mono font-bold text-[10px] px-1.5 py-0.2 rounded">
                            Mã {idx + 1}
                          </span>
                          {p.isPinned && (
                            <span className="bg-rose-600 text-white text-[9px] font-bold px-1.5 py-0.2 rounded">
                              Đang ghim
                            </span>
                          )}
                        </div>
                        <h4
                          onClick={() => onViewPinnedProductDetails?.(p)}
                          className="text-xs font-bold text-white truncate cursor-pointer hover:text-amber-300 transition-colors"
                          title={p.name}
                        >
                          {p.name}
                        </h4>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                          <span className="text-xs font-extrabold text-amber-300">
                            {formatMoney(p.price)}
                          </span>
                          {p.originalPrice && p.originalPrice > p.price && (
                            <span className="text-[10px] text-white/50 line-through">
                              {formatMoney(p.originalPrice)}
                            </span>
                          )}
                        </div>

                        {/* Order & Quick Buy Actions */}
                        <div className="mt-2 flex items-center gap-1.5">
                          {onAddToCart && (
                            <button
                              type="button"
                              onClick={() => {
                                handleAddToCartFs(p);
                                setShowCartDrawer(false);
                              }}
                              className="p-1.5 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-lg transition-colors cursor-pointer active:scale-95"
                              title={`Thêm ${p.name} vào giỏ hàng`}
                              aria-label={`Thêm vào giỏ ${p.name}`}
                            >
                              <ShoppingCart className="w-3.5 h-3.5 text-white" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setShowCartDrawer(false);
                              handleQuickOrderFs(p);
                            }}
                            className="flex-1 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 active:scale-95 text-slate-950 text-xs font-extrabold py-1.5 px-2.5 rounded-lg flex items-center justify-center gap-1.5 transition-all shadow-md cursor-pointer"
                            title={`Đặt mua ngay ${p.name}`}
                          >
                            <ShoppingCart className="w-3.5 h-3.5 text-slate-950 stroke-[2.2]" />
                            <span>Đặt mua</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowCartDrawer(false);
                              handleQuickBuySyntax(`Chốt Mã ${idx + 1} x1`);
                            }}
                            className="px-2.5 py-1.5 bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-300 text-[11px] font-bold rounded-lg transition-colors flex items-center gap-1 cursor-pointer active:scale-95"
                            title={`Gửi cú pháp Chốt Mã ${idx + 1} x1 qua chat`}
                          >
                            <Zap className="w-3 h-3 fill-amber-300 text-amber-300" />
                            <span>Chốt</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowCartDrawer(false);
                              handleViewDetailsFs(p);
                            }}
                            className="p-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors border border-white/15 cursor-pointer"
                            title="Xem chi tiết"
                            aria-label="Xem chi tiết"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Drawer Footer Tip */}
              <div className="pt-2.5 border-t border-white/15 text-center text-[11px] text-white/60 flex-none">
                Bấm <strong>Đặt mua</strong> để điền địa chỉ giao hàng, hoặc <strong>Chốt</strong> để AI giữ kho qua chat.
              </div>
            </div>
          </>
        )}
      </div>

      {/* Stream Title and Headline Bar (Hidden in Fullscreen) */}
      {!isFullscreen && (
        <div className="mt-2 sm:mt-3 px-3 sm:px-0 flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 sm:gap-2.5">
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base lg:text-lg font-bold text-on-surface tracking-tight leading-snug truncate sm:whitespace-normal">
              {title}
            </h1>
            <p className="text-[11px] sm:text-xs text-on-surface-variant mt-0.5 sm:mt-1 leading-normal sm:leading-relaxed line-clamp-1 sm:line-clamp-2">
              Bấm <strong className="text-primary font-bold">Đặt Mua</strong> trực tiếp trên sản phẩm để đặt hàng nhanh, hoặc bình luận cú pháp{" "}
              <span className="font-semibold text-primary bg-primary/10 px-1 py-0.2 sm:px-1.5 sm:py-0.5 rounded-xs font-mono text-[10px] sm:text-[11px]">
                [Chốt Mã 1 x1]
              </span>{" "}
              để trợ lý AI tự động giữ hàng ưu đãi Flash Sale.
            </p>
          </div>

          {/* Share & Likes Interaction Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 self-start md:self-auto flex-none">
            <button
              onClick={handleLike}
              className={`flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border text-[11px] sm:text-xs font-semibold transition-all active:scale-95 ${hasLiked
                ? "border-rose-300 bg-rose-50 text-rose-600"
                : "border-outline-variant/60 bg-surface-container-lowest hover:bg-surface-container text-on-surface"
                }`}
              type="button"
              title="Thả tim cho livestream"
              aria-label="Thả tim cho livestream"
            >
              <Heart
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-500 ${hasLiked ? "fill-rose-500" : ""
                  }`}
              />
              <AnimatedCounter
                value={displayLikes}
                className="font-bold tabular-nums"
              />
            </button>

            <button
              onClick={handleShare}
              className="flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-outline-variant/60 bg-surface-container-lowest hover:bg-surface-container text-on-surface text-[11px] sm:text-xs font-medium transition-colors"
              type="button"
              title="Chia sẻ liên kết phiên live"
            >
              {copiedShare ? (
                <>
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600" />
                  <span className="text-emerald-700 font-semibold">Đã chép</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  <span>Chia sẻ</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* #8 Keyframes style for Floating Hearts */}
      <style jsx global>{`
        @keyframes floatHeart {
          0% {
            transform: translate3d(0, 0, 0) scale(0.6);
            opacity: 0.9;
          }
          40% {
            opacity: 1;
          }
          100% {
            transform: translate3d(var(--tx, 0px), -150px, 0) scale(1.25) rotate(var(--rot, 0deg));
            opacity: 0;
          }
        }
        .animate-float-heart {
          animation: floatHeart 1.6s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
      `}</style>
    </div>
  );
}
