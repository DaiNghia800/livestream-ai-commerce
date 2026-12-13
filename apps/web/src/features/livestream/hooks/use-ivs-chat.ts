"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import type { ChatRoom, ChatMessage, ChatEvent } from "amazon-ivs-chat-messaging";
import { getIvsChatToken, isValidUuid } from "../api/get-livestreams";
import { postLivestreamComment, getLivestreamComments, trackSentCommentId } from "../api/livestream-comments";
import type { StudioChatMessage } from "../types/studio";

export type IvsChatConnectionState =
  | "DISCONNECTED"
  | "CONNECTING"
  | "CONNECTED"
  | "ERROR";

export interface UseIvsChatOptions {
  livestreamId: string;
  userId?: string;
  username?: string;
  role?: "HOST" | "MODERATOR" | "VIEWER";
  autoConnect?: boolean;
  onMessageReceived?: (message: StudioChatMessage) => void;
}

export interface SendMessageParams {
  content: string;
  attributes?: Record<string, string>;
}

const LOCAL_CACHE_KEY_PREFIX = "liveorder_chat_cache_";
const MAX_LOCAL_CACHE = 100;

function getCachedChatMessages(livestreamId: string): StudioChatMessage[] {
  if (typeof window === "undefined" || !livestreamId) return [];
  try {
    const raw = localStorage.getItem(`${LOCAL_CACHE_KEY_PREFIX}${livestreamId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Với phiên thật có UUID, loại bỏ các tin nhắn tạm local-* còn sót lại trong cache
    if (isValidUuid(livestreamId)) {
      return parsed.filter((m) => m && m.id && !m.id.startsWith("local-") && !m.id.startsWith("msg-"));
    }
    return parsed;
  } catch {
    return [];
  }
}

function saveCachedChatMessages(livestreamId: string, messages: StudioChatMessage[]): void {
  if (typeof window === "undefined" || !livestreamId) return;
  try {
    // Keep most recent messages up to MAX_LOCAL_CACHE (tail of chronological list)
    const trimmed = messages.slice(-MAX_LOCAL_CACHE);
    localStorage.setItem(`${LOCAL_CACHE_KEY_PREFIX}${livestreamId}`, JSON.stringify(trimmed));
  } catch {
    // Ignore quota errors
  }
}

function removeDiacritics(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

/**
 * Kiểm tra xem nội dung bình luận có phù hợp với sản phẩm được chốt hay không,
 * tránh việc gắn nhãn [Đã chốt đơn] bừa bãi vào bình luận của sản phẩm khác.
 */
function isCommentMatchingProduct(
  content: string,
  productCode?: string,
  productName?: string,
  displayCode?: string,
  displayIndex?: number | string
): boolean {
  if (!content) return false;
  const lower = content.toLowerCase();

  // 1. Khớp trực tiếp mã kho nếu có trong nội dung (VD: "TUI-XACH-DA", "QUAN-JEAN-WIDE", "SM-LUA", "A001")
  if (productCode && productCode.length >= 3 && lower.includes(productCode.toLowerCase())) {
    return true;
  }

  // 2. Trích xuất số thứ tự mục tiêu (Target Index): từ displayIndex, displayCode, hoặc productCode
  let targetNum: number | null = null;
  if (displayIndex !== undefined && displayIndex !== null && String(displayIndex).trim() !== "") {
    const parsedIdx = parseInt(String(displayIndex), 10);
    if (!isNaN(parsedIdx) && parsedIdx > 0) {
      targetNum = parsedIdx;
    }
  }

  if (targetNum === null && displayCode) {
    const dispMatch = displayCode.match(/(?:mã|ma\s*(?:số|so)?|sp|#)?\s*0*(\d+)/i);
    if (dispMatch) {
      targetNum = parseInt(dispMatch[1], 10);
    }
  }

  if (targetNum === null && productCode) {
    const numMatch = productCode.match(/(?:sp|mã|ma\s*(?:số|so)?|số|so|#)?\s*0*(\d+)/i);
    if (numMatch) {
      targetNum = parseInt(numMatch[1], 10);
    }
  }

  // 3. Trích xuất số thứ tự mà khách bình luận nhắc tới (VD: "Chốt Mã 1", "Lấy sp 2", "Mã 3", "Ma 1", "Chốt 1")
  const commentNumMatch =
    content.match(/(?:mã|ma\s*(?:số|so)?|sp|#|số|so)\s*0*(\d+)/i) ||
    content.match(/(?:chot|cho|chốt|mua|lay|lấy|order)\s+0*(\d+)\b/i);
  const commentNum = commentNumMatch ? parseInt(commentNumMatch[1], 10) : null;

  if (commentNum !== null) {
    if (targetNum !== null) {
      // Bắt buộc phải trùng số thứ tự: Nếu comment nói "Mã 2" mà đơn duyệt là "Mã 1", TUYỆT ĐỐI KHÔNG MATCH!
      return commentNum === targetNum;
    }
    // Nếu khách nhắc cụ thể số thứ tự "Mã X" nhưng mục tiêu không có số thứ tự:
    // Chỉ match nếu tên sản phẩm khớp rõ ràng
    if (productName) {
      const cleanWords = productName
        .toLowerCase()
        .split(/\s+/)
        .filter(
          (w) =>
            w.length >= 3 &&
            !["cho", "các", "nhung", "loai", "hang", "dáng", "cao", "cấp", "thời", "trang", "bản"].includes(w)
        );
      const matchedCount = cleanWords.filter((w) => lower.includes(w)).length;
      return matchedCount >= 2;
    }
    return false;
  }

  // 4. Khớp theo từ khóa có nghĩa trong tên sản phẩm (VD: "quần jean", "túi xách", "sơ mi", "blazer")
  if (productName) {
    const cleanWords = productName
      .toLowerCase()
      .split(/\s+/)
      .filter(
        (w) =>
          w.length >= 3 &&
          !["cho", "các", "nhung", "loai", "hang", "dáng", "cao", "cấp", "thời", "trang", "bản"].includes(w)
      );
    const matchedCount = cleanWords.filter((w) => lower.includes(w)).length;
    if (matchedCount >= 2 || (cleanWords.length === 1 && matchedCount === 1)) {
      return true;
    }
  }

  // Nếu comment không có số thứ tự và cũng không khớp tên sản phẩm: KHÔNG MATCH!
  return false;
}

const dispatchedOrderIds = new Set<string>();

/**
 * Phát sự kiện chốt đơn AI lên trình duyệt khi phát hiện bình luận được chuyển đổi thành đơn hàng
 */
function dispatchOrderDetectedFromMsg(serverMsg: StudioChatMessage) {
  if (typeof window === "undefined") return;

  // Tránh phát lặp lại sự kiện cho cùng một bình luận
  if (dispatchedOrderIds.has(serverMsg.id)) return;
  dispatchedOrderIds.add(serverMsg.id);
  setTimeout(() => {
    dispatchedOrderIds.delete(serverMsg.id);
  }, 120_000);

  // Trích xuất mã sản phẩm từ nội dung bình luận (ví dụ "Chốt Mã 2 x1" -> displayIndex: 2)
  const codeMatch = serverMsg.content.match(/(?:mã\s*(?:số)?|ma|#|sp)\s*0*(\d+)/i);
  const displayIndex = codeMatch ? codeMatch[1] : "";
  const qtyMatch = serverMsg.content.match(/[x×*]\s*(\d+)/i);
  const quantity = serverMsg.extractedQuantity
    ? String(serverMsg.extractedQuantity)
    : qtyMatch
      ? qtyMatch[1]
      : "1";

  // Trích xuất màu và size nếu khách có chỉ định trong bình luận
  const cleanContent = serverMsg.content
    .replace(/(?:mã\s*(?:số)?|ma\s*(?:so)?|sp|#)\s*\d+/gi, " ")
    .replace(/\b(?:mã|ma)\b/gi, " ");

  let detectedSize: string | undefined = undefined;
  const sizeMatch = cleanContent.match(/(?:size|sz|cỡ)\s*([a-zA-Z0-9]+)\b/i);
  if (sizeMatch) {
    detectedSize = sizeMatch[1].toUpperCase();
  } else {
    const stdSizeMatch = cleanContent.match(
      /(?:^|[^\p{L}\p{N}])(xs|s|m|l|xl|xxl|2xl|3xl|freesize|fs)(?=$|[^\p{L}\p{N}])/iu
    );
    if (stdSizeMatch) {
      detectedSize = stdSizeMatch[1].toUpperCase();
    }
  }

  let detectedColor: string | undefined = undefined;
  const colorMatch = serverMsg.content.match(/(?:màu|mau)\s+([a-zA-Z\u00C0-\u1EF9]+)/i);
  if (colorMatch) {
    detectedColor = colorMatch[1].trim();
  }

  window.dispatchEvent(
    new CustomEvent("liveorder:order_detected", {
      detail: {
        commentId: serverMsg.id,
        orderId: serverMsg.orderId || `ord-${serverMsg.id}`,
        customerId: serverMsg.userId,
        rawCustomerId: serverMsg.userId,
        userId: serverMsg.userId,
        customerName: serverMsg.userName,
        displayIndex: displayIndex,
        displayCode: displayIndex ? `Mã ${displayIndex}` : "",
        productCode: serverMsg.extractedSku || (displayIndex ? `Mã ${displayIndex}` : ""),
        productName: serverMsg.extractedProductName || "",
        color: detectedColor,
        size: detectedSize,
        quantity: quantity,
        holdExpiresAt: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
      },
    })
  );
}

export function useIvsChat({
  livestreamId,
  userId = "merchant-host",
  username = "Chủ Shop LiveOrder",
  role = "HOST",
  autoConnect = true,
  onMessageReceived,
}: UseIvsChatOptions) {
  const [connectionState, setConnectionState] =
    useState<IvsChatConnectionState>("DISCONNECTED");
  // Khởi tạo mảng rỗng an toàn cho SSR; nạp cache qua useEffect sau khi mount trên Client
  const [chatMessages, setChatMessages] = useState<StudioChatMessage[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isLoadingEarlier, setIsLoadingEarlier] = useState(false);
  const [hasMoreEarlier, setHasMoreEarlier] = useState(true);

  // Nạp tin nhắn cache an toàn trên Client sau khi mount
  useEffect(() => {
    if (typeof window === "undefined" || !livestreamId) return;
    const cached = getCachedChatMessages(livestreamId);
    if (cached && cached.length > 0) {
      queueMicrotask(() => {
        setChatMessages((prev) => (prev.length === 0 ? cached : prev));
      });
    }
  }, [livestreamId]);

  const roomRef = useRef<ChatRoom | null>(null);
  const isConnectingRef = useRef(false);
  const connectionStateRef = useRef<IvsChatConnectionState>(connectionState);
  const onMessageReceivedRef = useRef(onMessageReceived);
  const recentSeenRef = useRef<Map<string, number>>(new Map());
  const isManuallyDisconnectedRef = useRef(false);
  const reconnectTimerRef = useRef<NodeJS.Timeout | null>(null);
  const connectRef = useRef<(() => Promise<void>) | null>(null);

  // Lưu trữ thông tin định danh bằng ref để tránh việc effect kết nối bị teardown/reconnect
  // mỗi khi currentUser tải xong từ localStorage hoặc cập nhật thông tin người xem
  const userIdRef = useRef(userId);
  const usernameRef = useRef(username);
  const roleRef = useRef(role);

  useEffect(() => {
    userIdRef.current = userId;
    usernameRef.current = username;
    roleRef.current = role;
  }, [userId, username, role]);

  // Đổi phiên live thì nạp cache của phiên mới ngay trong lượt render này
  // (mẫu "adjust state when a prop changes" của React) thay vì trong
  // effect, để không có một lượt render chen vào với tin của phiên cũ.
  const [livestreamIdTruoc, setLivestreamIdTruoc] = useState(livestreamId);
  if (livestreamIdTruoc !== livestreamId) {
    setLivestreamIdTruoc(livestreamId);
    setChatMessages(getCachedChatMessages(livestreamId));
  }
  useEffect(() => {
    recentSeenRef.current.clear();
  }, [livestreamId]);

  useEffect(() => {
    connectionStateRef.current = connectionState;
  }, [connectionState]);

  useEffect(() => {
    onMessageReceivedRef.current = onMessageReceived;
  }, [onMessageReceived]);

  /**
   * 2. Đồng bộ lịch sử bình luận từ Redis Cache / Backend khi load lại trang
   * Host lấy 100 tin gần nhất; Viewer lấy 50 tin gần nhất (chuẩn TikTok).
   * Lịch sử được trả về theo thứ tự thời gian tăng dần [cũ nhất -> mới nhất].
   */
  useEffect(() => {
    if (!livestreamId || !isValidUuid(livestreamId)) return;

    let isMounted = true;
    const fetchLimit = role === "HOST" ? 100 : 50;

    getLivestreamComments(livestreamId, { limit: fetchLimit })
      .then((historicalMsgs) => {
        if (!isMounted) return;
        if (historicalMsgs.length < fetchLimit) {
          setHasMoreEarlier(false);
        }

        // historicalMsgs đã ở thứ tự thời gian [cũ nhất -> mới nhất]
        const chronological = historicalMsgs;

        setChatMessages((prev) => {
          // Xây dựng map các tin nhắn đã có trong cache CHỈ THEO ID DUY NHẤT
          const prevMapById = new Map<string, StudioChatMessage>();
          prev.forEach((m) => {
            prevMapById.set(m.id, m);
          });

          const mapById = new Map<string, StudioChatMessage>();

          // 1. Dữ liệu từ Server kết hợp với metadata đã lưu trong cache theo đúng ID duy nhất của tin nhắn
          chronological.forEach((serverMsg) => {
            const cachedMsg = prevMapById.get(serverMsg.id);

            const isOrder = Boolean(serverMsg.orderCreated || cachedMsg?.orderCreated);
            const isReview = (cachedMsg?.status === "NEEDS_REVIEW" || serverMsg.status === "NEEDS_REVIEW") && !isOrder;

            const mergedMsg: StudioChatMessage = {
              ...serverMsg,
              orderCreated: isOrder,
              badge: isOrder
                ? "AI Chốt Đơn"
                : isReview
                  ? "Cần xử lý"
                  : (cachedMsg?.badge ?? serverMsg.badge),
              status: isOrder
                ? "PENDING_CONFIRMATION"
                : isReview
                  ? "NEEDS_REVIEW"
                  : (cachedMsg?.status ?? serverMsg.status),
              reviewReason: cachedMsg?.reviewReason ?? serverMsg.reviewReason,
              orderId: cachedMsg?.orderId ?? serverMsg.orderId,
              extractedSku: cachedMsg?.extractedSku ?? serverMsg.extractedSku,
              extractedProductName: cachedMsg?.extractedProductName ?? serverMsg.extractedProductName,
              extractedQuantity: cachedMsg?.extractedQuantity ?? serverMsg.extractedQuantity,
            };

            mapById.set(serverMsg.id, mergedMsg);
          });

          // 2. Giữ lại tin nhắn tạm optimistic (local-*) chưa kịp nhận ID từ server
          prev.forEach((localMsg) => {
            if (localMsg.id.startsWith("local-") && !mapById.has(localMsg.id)) {
              mapById.set(localMsg.id, localMsg);
            }
          });

          const merged = Array.from(mapById.values());
          saveCachedChatMessages(livestreamId, merged);
          return merged;
        });

        // Đánh dấu vào cache recentSeen để tránh hiển thị trùng nếu IVS phát lại
        const now = Date.now();
        chronological.forEach((msg) => {
          const key = `${msg.userId || "anon"}:${msg.content.trim().toLowerCase()}`;
          recentSeenRef.current.set(key, now);
        });
      })
      .catch((err) => {
        console.warn("[useIvsChat] Failed to load initial comment history:", err);
      });

    return () => {
      isMounted = false;
    };
  }, [livestreamId, role]);

  /**
   * 2b. Định kỳ đồng bộ bình luận từ Backend mỗi 3 giây
   * Đảm bảo mọi bình luận lưu DB (từ khách xem, app di động, test) đều xuất hiện bên Shop Studio
   * ngay cả khi AWS IVS WebSocket chưa kích hoạt hoặc bị ngắt kết nối.
   */
  useEffect(() => {
    if (!livestreamId || !isValidUuid(livestreamId)) return;

    let isMounted = true;
    const interval = setInterval(() => {
      const fetchLimit = role === "HOST" ? 50 : 20;
      getLivestreamComments(livestreamId, { limit: fetchLimit })
        .then((latestMsgs) => {
          if (!isMounted || !latestMsgs || latestMsgs.length === 0) return;

          setChatMessages((prev) => {
            const prevMapById = new Map<string, StudioChatMessage>();
            prev.forEach((m) => {
              prevMapById.set(m.id, m);
            });

            let hasNew = false;
            const updated = [...prev];

            latestMsgs.forEach((serverMsg) => {
              const cached = prevMapById.get(serverMsg.id);

              if (!cached) {
                // Kiểm tra xem có tin nhắn local nào tương ứng đang chờ cập nhật ID không
                const localIdx = updated.findIndex(
                  (m) =>
                    (m.id.startsWith("local-") || m.id === serverMsg.id) &&
                    (String(m.userId) === String(serverMsg.userId) ||
                      (m.userName && serverMsg.userName && m.userName.toLowerCase().trim() === serverMsg.userName.toLowerCase().trim())) &&
                    m.content.trim().toLowerCase() === serverMsg.content.trim().toLowerCase()
                );
                if (localIdx > -1) {
                  const wasOrder = Boolean(updated[localIdx].orderCreated);
                  const isOrder = Boolean(serverMsg.orderCreated || wasOrder);
                  const isReview =
                    (updated[localIdx].status === "NEEDS_REVIEW" || serverMsg.status === "NEEDS_REVIEW") && !isOrder;

                  updated[localIdx] = {
                    ...updated[localIdx],
                    ...serverMsg,
                    id: serverMsg.id,
                    orderCreated: isOrder,
                    badge: isOrder
                      ? "AI Chốt Đơn"
                      : isReview
                        ? "Cần xử lý"
                        : (serverMsg.badge || updated[localIdx].badge),
                    status: isOrder
                      ? "PENDING_CONFIRMATION"
                      : isReview
                        ? "NEEDS_REVIEW"
                        : (serverMsg.status || updated[localIdx].status),
                    orderId: updated[localIdx].orderId || serverMsg.orderId,
                    extractedSku: updated[localIdx].extractedSku || serverMsg.extractedSku,
                    extractedProductName: updated[localIdx].extractedProductName || serverMsg.extractedProductName,
                    extractedQuantity: updated[localIdx].extractedQuantity || serverMsg.extractedQuantity,
                  };
                  prevMapById.set(serverMsg.id, updated[localIdx]);
                  hasNew = true;
                  // Khi Server / AI Worker xác nhận chốt đơn thành công trong DB, phát sự kiện chốt đơn
                  if (serverMsg.orderCreated && !wasOrder) {
                    dispatchOrderDetectedFromMsg(serverMsg);
                  }
                } else {
                  updated.push(serverMsg);
                  prevMapById.set(serverMsg.id, serverMsg);
                  hasNew = true;
                  onMessageReceivedRef.current?.(serverMsg);
                  // Chỉ phát sự kiện chốt đơn với tin nhắn mới phát sinh trong 30 giây gần nhất,
                  // tránh nạp lại các đơn cũ từ phiên trước hoặc từ các phút trước.
                  const msgAgeMs = serverMsg.createdAt
                    ? Date.now() - new Date(serverMsg.createdAt).getTime()
                    : 0;
                  const isRecentMsg = !serverMsg.createdAt || msgAgeMs < 30_000;
                  if (serverMsg.orderCreated && isRecentMsg) {
                    dispatchOrderDetectedFromMsg(serverMsg);
                  }
                }
              } else {
                // ĐÃ CÓ TRONG CACHE: Kiểm tra xem server có cập nhật trạng thái mới không (ví dụ: AI vừa chốt đơn)
                const wasOrder = Boolean(cached.orderCreated);
                const isNowOrder = Boolean(serverMsg.orderCreated && !wasOrder);
                const isStatusChanged = serverMsg.status && serverMsg.status !== cached.status;
                const isBadgeChanged = serverMsg.badge && serverMsg.badge !== cached.badge;

                if (isNowOrder || isStatusChanged || isBadgeChanged) {
                  const targetIdx = updated.findIndex((m) => m.id === serverMsg.id);
                  if (targetIdx > -1) {
                    const isOrder = Boolean(wasOrder || serverMsg.orderCreated);
                    const isReview =
                      (cached.status === "NEEDS_REVIEW" || serverMsg.status === "NEEDS_REVIEW") && !isOrder;

                    updated[targetIdx] = {
                      ...cached,
                      ...serverMsg,
                      orderCreated: isOrder,
                      badge: isOrder
                        ? "AI Chốt Đơn"
                        : isReview
                          ? "Cần xử lý"
                          : (serverMsg.badge || cached.badge),
                      status: isOrder
                        ? "PENDING_CONFIRMATION"
                        : isReview
                          ? "NEEDS_REVIEW"
                          : (serverMsg.status || cached.status),
                      orderId: cached.orderId || serverMsg.orderId,
                      extractedSku: cached.extractedSku || serverMsg.extractedSku,
                      extractedProductName: cached.extractedProductName || serverMsg.extractedProductName,
                      extractedQuantity: cached.extractedQuantity || serverMsg.extractedQuantity,
                    };
                    prevMapById.set(serverMsg.id, updated[targetIdx]);
                    hasNew = true;

                    if (isNowOrder) {
                      const msgAgeMs = serverMsg.createdAt
                        ? Date.now() - new Date(serverMsg.createdAt).getTime()
                        : 0;
                      const isRecentMsg = !serverMsg.createdAt || msgAgeMs < 30_000;
                      if (isRecentMsg) {
                        dispatchOrderDetectedFromMsg(serverMsg);
                      }
                    }
                  }
                }
              }
            });

            if (hasNew) {
              saveCachedChatMessages(livestreamId, updated);
              return updated;
            }
            return prev;
          });
        })
        .catch(() => {});
    }, 3000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [livestreamId, role]);

  /**
   * 2c. Đồng bộ thời gian thực đa tab trên cùng trình duyệt (Shop Studio tab <-> Khách xem live tab)
   * Sử dụng BroadcastChannel để tin nhắn xuất hiện tức thì giữa các tab cùng origin
   */
  useEffect(() => {
    if (typeof window === "undefined" || !livestreamId) return;
    // Với phiên thật (có UUID hợp lệ), AWS IVS Chat WebSocket là kênh truyền tin duy nhất.
    // Tuyệt đối không dùng BroadcastChannel cho phiên thật để tránh nhân đôi tin nhắn giữa các tab mở cùng máy.
    if (isValidUuid(livestreamId)) return;

    let channel: BroadcastChannel | null = null;
    try {
      if ("BroadcastChannel" in window) {
        channel = new BroadcastChannel(`liveorder_chat_channel_${livestreamId}`);
        channel.onmessage = (event: MessageEvent<StudioChatMessage>) => {
          const msg = event.data;
          if (msg && msg.id && msg.content) {
            setChatMessages((prev) => {
              // Khớp chính xác theo ID tin nhắn (tránh ghi đè nhầm bình luận trùng nội dung)
              const existingIdx = prev.findIndex((m) => m.id === msg.id);
              if (existingIdx > -1) {
                if (
                  msg.orderCreated ||
                  (msg.badge && msg.badge !== prev[existingIdx].badge) ||
                  (msg.status && msg.status !== prev[existingIdx].status)
                ) {
                  const updated = [...prev];
                  const isOrder = updated[existingIdx].orderCreated || msg.orderCreated;
                  updated[existingIdx] = {
                    ...updated[existingIdx],
                    ...msg,
                    orderCreated: isOrder,
                    badge: isOrder
                      ? "AI Chốt Đơn"
                      : (msg.badge || updated[existingIdx].badge),
                    status: isOrder
                      ? "PENDING_CONFIRMATION"
                      : (msg.status || updated[existingIdx].status),
                  };
                  saveCachedChatMessages(livestreamId, updated);
                  return updated;
                }
                return prev;
              }
              const next = [...prev, msg];
              saveCachedChatMessages(livestreamId, next);
              return next;
            });
            onMessageReceivedRef.current?.(msg);
          }
        };
      }
    } catch {
      // Ignore BroadcastChannel fallback
    }

    const handleOrderDetectedWindow = (e: Event) => {
      const customEvt = e as CustomEvent<Record<string, string>>;
      const attr = customEvt.detail;
      if (!attr) return;

      // Nếu sự kiện được phát ra từ WebSocket onEventReceived của chính hook này, bỏ qua để tránh gán nhãn lần 2
      if (attr.__fromWebSocket === "true") return;

      setChatMessages((prev) => {
        const customerNameLower = (attr.customerName || "").toLowerCase().trim();
        let matchedIndex = -1;
        if (attr.commentId) {
          matchedIndex = prev.findIndex((m) => m.id === attr.commentId);
        }
        if (matchedIndex === -1) {
          const isGenericCustomer =
            !customerNameLower ||
            customerNameLower === "khách chốt đơn" ||
            customerNameLower === "khách" ||
            customerNameLower === "bạn" ||
            customerNameLower === "khách hàng";

          // Tìm theo thứ tự gửi (FIFO - từ cũ đến mới): Ưu tiên khớp bình luận sớm nhất của khách mà chưa được chốt đơn
          for (let i = 0; i < prev.length; i++) {
            const m = prev[i];
            const targetUserId = attr.rawCustomerId || attr.userId;
            const mUserId = m.userId;

            let isUserMatch = false;
            if (
              targetUserId &&
              mUserId &&
              !mUserId.startsWith("local-") &&
              mUserId !== "guest-buyer" &&
              targetUserId !== "guest-buyer"
            ) {
              // 1. Khi có ID tài khoản: BẮT BUỘC khớp chính xác ID, không fallback sang tên
              isUserMatch =
                String(mUserId) === String(targetUserId) ||
                (Boolean(attr.customerId) && String(mUserId) === String(attr.customerId));
            } else if (isGenericCustomer) {
              isUserMatch = true;
            } else if (m.userName) {
              // 2. So khớp tên CHÍNH XÁC, tuyệt đối không dùng substring includes()
              const mName = m.userName.toLowerCase().trim();
              const mNorm = removeDiacritics(mName);
              const cNorm = removeDiacritics(customerNameLower);
              isUserMatch =
                mName === customerNameLower ||
                (Boolean(mNorm && cNorm) && mNorm === cNorm);
            }

            if (
              m.userId !== "ai-system" &&
              !m.orderCreated &&
              isUserMatch &&
              !/(?:không|đừng|chưa|chẳng)/i.test(m.content) &&
              isCommentMatchingProduct(
                m.content,
                attr.productCode,
                attr.productName,
                attr.displayCode,
                attr.displayIndex
              )
            ) {
              matchedIndex = i;
              break;
            }
          }
        }

        if (matchedIndex === -1) return prev;

        const updated = prev.map((m, idx) => {
          if (idx === matchedIndex) {
            return {
              ...m,
              status: "PENDING_CONFIRMATION" as const,
              badge: "AI Chốt Đơn" as const,
              orderCreated: true,
              extractedSku: attr.productCode,
              extractedProductName: attr.productName,
              extractedQuantity: Number(attr.quantity) || 1,
              orderId: attr.orderCode || attr.orderId,
            };
          }
          return m;
        });

        saveCachedChatMessages(livestreamId, updated);

        // Broadcast sang tab khác (ví dụ Shop Studio)
        try {
          if (channel) {
            channel.postMessage(updated[matchedIndex]);
          }
        } catch {
          // ignore
        }

        return updated;
      });
    };

    window.addEventListener("liveorder:order_detected", handleOrderDetectedWindow);

    return () => {
      channel?.close();
      window.removeEventListener("liveorder:order_detected", handleOrderDetectedWindow);
    };
  }, [livestreamId]);

  /**
   * Tải tiếp các tin nhắn cũ hơn khi người dùng cuộn lên trên xem lịch sử
   */
  const loadEarlierMessages = useCallback(async () => {
    if (!livestreamId || !isValidUuid(livestreamId)) return;
    if (isLoadingEarlier || !hasMoreEarlier) return;

    // Tin nhắn cũ nhất hiện tại nằm ở đầu mảng (index 0)
    const oldestMsg = chatMessages[0];
    if (!oldestMsg || !oldestMsg.createdAt) {
      setHasMoreEarlier(false);
      return;
    }

    setIsLoadingEarlier(true);
    try {
      const olderMsgs = await getLivestreamComments(livestreamId, {
        limit: 20,
        before: oldestMsg.createdAt,
      });

      if (olderMsgs.length < 20) {
        setHasMoreEarlier(false);
      }

      if (olderMsgs.length > 0) {
        setChatMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const uniqueOlder = olderMsgs.filter((m) => !existingIds.has(m.id));
          // Chèn các tin cũ hơn lên đầu danh sách
          const updated = [...uniqueOlder, ...prev];
          saveCachedChatMessages(livestreamId, updated);
          return updated;
        });
      }
    } catch (err) {
      console.warn("[useIvsChat] Failed to load earlier comments:", err);
    } finally {
      setIsLoadingEarlier(false);
    }
  }, [livestreamId, isLoadingEarlier, hasMoreEarlier, chatMessages]);

  /**
   * Kiểm tra tin nhắn trùng lặp
   * Ngăn hiện tượng nhân đôi tin nhắn giữa WebSocket message và REST event broadcast
   */
  const isDuplicateMessage = useCallback((msg: StudioChatMessage): boolean => {
    const now = Date.now();
    const map = recentSeenRef.current;

    // Dọn dẹp cache cũ hơn 10 giây
    for (const [key, timestamp] of map.entries()) {
      if (now - timestamp > 10000) {
        map.delete(key);
      }
    }

    // 1. Chống trùng theo ID duy nhất
    if (msg.id && map.has(`id:${msg.id}`)) {
      return true;
    }
    if (msg.id) {
      map.set(`id:${msg.id}`, now);
    }

    // 2. Chống hiện tượng nhân đôi giữa WebSocket message và REST event broadcast (trong vòng 1.5s)
    const contentKey = `text:${msg.content.trim().toLowerCase()}`;
    const lastContentTime = map.get(contentKey);
    if (lastContentTime && now - lastContentTime < 1500) {
      return true;
    }
    map.set(contentKey, now);

    return false;
  }, []);

  /**
   * Kết nối vào IVS Chat Room qua WebSocket
   */
  const connect = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (!livestreamId) return;
    if (isConnectingRef.current || connectionStateRef.current === "CONNECTED") return;

    isManuallyDisconnectedRef.current = false;
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    // Nếu ID không phải UUID hợp lệ (mock session như LIVE-2025-08 hoặc preview demo):
    // Hoạt động ở chế độ Local Mock Chat để không phát sinh ngoại lệ console
    if (!isValidUuid(livestreamId)) {
      setConnectionState("CONNECTED");
      return;
    }

    try {
      isConnectingRef.current = true;
      setConnectionState("CONNECTING");
      setChatError(null);

      // Thử lấy token trước để kiểm tra kết nối tới commerce service
      let initialToken;
      try {
        initialToken = await getIvsChatToken(livestreamId, {
          userId: userIdRef.current,
          username: usernameRef.current,
          role: roleRef.current,
        });
      } catch {
        // Backend offline hoặc chưa có phòng chat -> fallback sang local chat
        setConnectionState("CONNECTED");
        isConnectingRef.current = false;
        return;
      }

      // 1. Dynamic import amazon-ivs-chat-messaging để tránh SSR error
      const { ChatRoom } = await import("amazon-ivs-chat-messaging");

      // 2. Khởi tạo ChatRoom instance với tokenProvider
      const room = new ChatRoom({
        maxReconnectAttempts: 3,
        regionOrUrl: process.env.NEXT_PUBLIC_AWS_IVS_REGION || "ap-northeast-1",
        tokenProvider: async () => {
          try {
            const res = await getIvsChatToken(livestreamId, {
              userId: userIdRef.current,
              username: usernameRef.current,
              role: roleRef.current,
            });

            return {
              token: res.token,
              sessionExpirationTime: res.sessionExpirationTime
                ? new Date(res.sessionExpirationTime)
                : undefined,
              tokenExpirationTime: res.tokenExpirationTime
                ? new Date(res.tokenExpirationTime)
                : undefined,
            };
          } catch {
            return {
              token: initialToken.token,
            };
          }
        },
      });

      // 3. Đăng ký các listeners
      room.addListener("connect", () => {
        setConnectionState("CONNECTED");
        isConnectingRef.current = false;
      });

      room.addListener("connecting", () => {
        setConnectionState("CONNECTING");
      });

      room.addListener("disconnect", () => {
        setConnectionState("DISCONNECTED");
        isConnectingRef.current = false;

        // Tự động kết nối lại sau 3s nếu autoConnect bật và không phải do unmount/ngắt thủ công
        if (autoConnect && !isManuallyDisconnectedRef.current) {
          if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = setTimeout(() => {
            if (!isManuallyDisconnectedRef.current && connectionStateRef.current !== "CONNECTED") {
              console.log("[useIvsChat] Tự động thử kết nối lại IVS Chat sau ngắt kết nối...");
              void connectRef.current?.();
            }
          }, 3000);
        }
      });

      room.addListener("message", (msg: ChatMessage) => {
        const timestamp = msg.sendTime
          ? new Date(msg.sendTime).toLocaleTimeString("vi-VN", {
            hour: "2-digit",
            minute: "2-digit",
          })
          : new Date().toLocaleTimeString("vi-VN", {
            hour: "2-digit",
            minute: "2-digit",
          });

        const studioMsg: StudioChatMessage = {
          id: msg.id || `msg-${Date.now()}-${Math.random()}`,
          userId: msg.sender?.userId || "anonymous",
          userName:
            msg.sender?.attributes?.username ||
            msg.sender?.userId ||
            "Người xem",
          userAvatar: msg.sender?.attributes?.avatarUrl,
          content: msg.content || "",
          timestamp,
          status: msg.attributes?.orderStatus as StudioChatMessage["status"],
        };

        if (isDuplicateMessage(studioMsg)) {
          return;
        }

        setChatMessages((prev) => {
          if (prev.some((m) => m.id === studioMsg.id)) {
            return prev;
          }

          // Thay thế duy nhất 1 tin nhắn tạm local (nếu có) bằng tin nhắn thực từ IVS
          const localIdx = prev.findIndex(
            (m) =>
              (m.id.startsWith("local-") || m.id.startsWith("msg-")) &&
              m.content.trim().toLowerCase() === studioMsg.content.trim().toLowerCase()
          );

          let updated: StudioChatMessage[];
          if (localIdx > -1) {
            updated = [...prev];
            const prevMsg = prev[localIdx];
            const isOrder = Boolean(prevMsg.orderCreated || studioMsg.orderCreated);
            const isReview =
              (prevMsg.status === "NEEDS_REVIEW" || studioMsg.status === "NEEDS_REVIEW") && !isOrder;

            updated[localIdx] = {
              ...studioMsg,
              orderCreated: isOrder,
              badge: isOrder
                ? "AI Chốt Đơn"
                : isReview
                  ? "Cần xử lý"
                  : (studioMsg.badge || prevMsg.badge),
              status: isOrder
                ? "PENDING_CONFIRMATION"
                : isReview
                  ? "NEEDS_REVIEW"
                  : (studioMsg.status || prevMsg.status),
              reviewReason: prevMsg.reviewReason || studioMsg.reviewReason,
              orderId: prevMsg.orderId || studioMsg.orderId,
              extractedSku: prevMsg.extractedSku || studioMsg.extractedSku,
              extractedProductName: prevMsg.extractedProductName || studioMsg.extractedProductName,
              extractedQuantity: prevMsg.extractedQuantity || studioMsg.extractedQuantity,
            };
          } else {
            // Thứ tự tự nhiên: tin nhắn mới được THÊM VÀO CUỐI MẢNG
            updated = [...prev, studioMsg];
          }

          saveCachedChatMessages(livestreamId, updated);
          return updated;
        });
        onMessageReceivedRef.current?.(studioMsg);
      });

      // Bắt custom event "app:comment" được broadcast từ REST API (ví dụ: Postman hoặc API khách xem)
      room.addListener("event", (evt: ChatEvent) => {
        if (evt.eventName === "app:comment" && evt.attributes) {
          const timestamp = evt.sendTime
            ? new Date(evt.sendTime).toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
            })
            : new Date().toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
            });

          const studioMsg: StudioChatMessage = {
            id: evt.attributes.id || evt.id || `evt-${Date.now()}`,
            userId: evt.attributes.userId || "anonymous",
            userName:
              evt.attributes.username ||
              evt.attributes.userName ||
              "Người xem",
            userAvatar: evt.attributes.avatarUrl || undefined,
            content: evt.attributes.content || "",
            timestamp,
            badge:
              evt.attributes.role === "host"
                ? "Chủ shop"
                : evt.attributes.role === "moderator"
                  ? "Quản trị viên"
                  : undefined,
            status: evt.attributes.orderStatus as StudioChatMessage["status"],
          };

          if (isDuplicateMessage(studioMsg)) {
            return;
          }

          setChatMessages((prev) => {
            if (prev.some((m) => m.id === studioMsg.id)) {
              return prev;
            }

            // Thay thế duy nhất 1 tin nhắn tạm local (nếu có) bằng tin nhắn thực từ server
            const localIdx = prev.findIndex(
              (m) =>
                (m.id.startsWith("local-") || m.id.startsWith("msg-")) &&
                m.content.trim().toLowerCase() === studioMsg.content.trim().toLowerCase()
            );

            let updated: StudioChatMessage[];
            if (localIdx > -1) {
              updated = [...prev];
              const prevMsg = prev[localIdx];
              const isOrder = Boolean(prevMsg.orderCreated || studioMsg.orderCreated);
              const isReview =
                (prevMsg.status === "NEEDS_REVIEW" || studioMsg.status === "NEEDS_REVIEW") && !isOrder;

              updated[localIdx] = {
                ...studioMsg,
                orderCreated: isOrder,
                badge: isOrder
                  ? "AI Chốt Đơn"
                  : isReview
                    ? "Cần xử lý"
                    : (studioMsg.badge || prevMsg.badge),
                status: isOrder
                  ? "PENDING_CONFIRMATION"
                  : isReview
                    ? "NEEDS_REVIEW"
                    : (studioMsg.status || prevMsg.status),
                reviewReason: prevMsg.reviewReason || studioMsg.reviewReason,
                orderId: prevMsg.orderId || studioMsg.orderId,
                extractedSku: prevMsg.extractedSku || studioMsg.extractedSku,
                extractedProductName: prevMsg.extractedProductName || studioMsg.extractedProductName,
                extractedQuantity: prevMsg.extractedQuantity || studioMsg.extractedQuantity,
              };
            } else {
              // Thứ tự tự nhiên: tin nhắn mới được THÊM VÀO CUỐI MẢNG
              updated = [...prev, studioMsg];
            }

            saveCachedChatMessages(livestreamId, updated);
            return updated;
          });
          onMessageReceivedRef.current?.(studioMsg);
        }

        // Bắt sự kiện đơn hàng được AI nhận diện & giữ kho thành công
        if (evt.eventName === "app:order_detected" && evt.attributes) {
          const attr = evt.attributes;
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("liveorder:order_detected", {
                detail: { ...attr, __fromWebSocket: "true" },
              })
            );
          }

          const timestamp = evt.sendTime
            ? new Date(evt.sendTime).toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
            })
            : new Date().toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
            });

          setChatMessages((prev) => {
            const customerNameLower = (attr.customerName || "").toLowerCase().trim();
            // Chỉ gắn nhãn [Đã chốt đơn] cho DUY NHẤT 1 bình luận vừa chốt đơn tương ứng
            let matchedIndex = -1;
            if (attr.commentId) {
              matchedIndex = prev.findIndex((m) => m.id === attr.commentId);
            }
            if (matchedIndex === -1) {
              const customerNameLower = (attr.customerName || "").toLowerCase().trim();
              matchedIndex = prev.findIndex(
                (m) =>
                  (m.id.startsWith("local-") || m.id.startsWith("msg-")) &&
                  !m.orderCreated &&
                  (String(m.userId) === String(attr.rawCustomerId || attr.userId) ||
                    (m.userName && m.userName.toLowerCase().trim() === customerNameLower)) &&
                  isCommentMatchingProduct(
                    m.content,
                    attr.productCode,
                    attr.productName,
                    attr.displayCode,
                    attr.displayIndex
                  )
              );
            }
            if (matchedIndex === -1) {
              const isGenericCustomer =
                !customerNameLower ||
                customerNameLower === "khách chốt đơn" ||
                customerNameLower === "khách" ||
                customerNameLower === "bạn" ||
                customerNameLower === "khách hàng";

              // Tìm theo thứ tự gửi (FIFO - từ cũ đến mới): Ưu tiên khớp bình luận sớm nhất của khách mà chưa được chốt đơn
              for (let i = 0; i < prev.length; i++) {
                const m = prev[i];
                const targetUserId = attr.rawCustomerId || attr.userId;
                const mUserId = m.userId;

                let isUserMatch = false;
                if (
                  targetUserId &&
                  mUserId &&
                  !mUserId.startsWith("local-") &&
                  mUserId !== "guest-buyer" &&
                  targetUserId !== "guest-buyer"
                ) {
                  // 1. Khi có ID tài khoản: So khớp ID
                  isUserMatch =
                    String(mUserId) === String(targetUserId) ||
                    (Boolean(attr.customerId) && String(mUserId) === String(attr.customerId));

                  // Dự phòng: nếu targetUserId là UUID còn mUserId là số thô, khớp thêm tên chính xác
                  if (!isUserMatch && m.userName && !isGenericCustomer) {
                    const mName = m.userName.toLowerCase().trim();
                    const mNorm = removeDiacritics(mName);
                    const cNorm = removeDiacritics(customerNameLower);
                    isUserMatch =
                      mName === customerNameLower ||
                      (Boolean(mNorm && cNorm) && mNorm === cNorm);
                  }
                } else if (isGenericCustomer) {
                  isUserMatch = true;
                } else if (m.userName) {
                  // 2. So khớp tên CHÍNH XÁC, tuyệt đối không dùng substring includes()
                  const mName = m.userName.toLowerCase().trim();
                  const mNorm = removeDiacritics(mName);
                  const cNorm = removeDiacritics(customerNameLower);
                  isUserMatch =
                    mName === customerNameLower ||
                    (Boolean(mNorm && cNorm) && mNorm === cNorm);
                }

                if (
                  m.userId !== "ai-system" &&
                  !m.orderCreated &&
                  isUserMatch &&
                  !/(?:không|đừng|chưa|chẳng)/i.test(m.content) &&
                  isCommentMatchingProduct(
                    m.content,
                    attr.productCode,
                    attr.productName,
                    attr.displayCode,
                    attr.displayIndex
                  )
                ) {
                  matchedIndex = i;
                  break;
                }
              }
            }

            const updated = prev.map((m, idx) => {
              if (idx === matchedIndex) {
                return {
                  ...m,
                  id: attr.commentId || m.id,
                  status: "PENDING_CONFIRMATION" as const,
                  badge: "AI Chốt Đơn" as const,
                  orderCreated: true,
                  extractedSku: attr.productCode,
                  extractedProductName: attr.productName,
                  extractedQuantity: Number(attr.quantity) || 1,
                  orderId: attr.orderCode || attr.orderId,
                };
              }
              return m;
            });

            saveCachedChatMessages(livestreamId, updated);

            // Đồng bộ sang tab khác qua BroadcastChannel (Shop Studio, Customer Tab)
            if (matchedIndex > -1 && typeof window !== "undefined" && "BroadcastChannel" in window) {
              try {
                const ch = new BroadcastChannel(`liveorder_chat_channel_${livestreamId}`);
                ch.postMessage(updated[matchedIndex]);
                ch.close();
              } catch {
                // ignore
              }
            }

            return updated;
          });
        }

        // Bắt sự kiện AI yêu cầu khách làm rõ thông tin chốt đơn
        if (evt.eventName === "app:order_needs_clarification" && evt.attributes) {
          const attr = evt.attributes;
          const timestamp = evt.sendTime
            ? new Date(evt.sendTime).toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
            })
            : new Date().toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
            });

          const clarifyId =
            attr.commentId
              ? `clarify-${attr.commentId}`
              : attr.id
                ? `clarify-${attr.id}`
                : `clarify-sys-${Date.now()}`;

          const systemClarifyMsg: StudioChatMessage = {
            id: clarifyId,
            userId: "ai-system",
            userName: "🤖 Trợ lý AI",
            content:
              attr.message ||
              `@${attr.customerName || "Khách"} vui lòng bình luận thêm màu sắc hoặc kích thước để shop giữ hàng nhé!`,
            timestamp,
            badge: "AI Hỗ Trợ",
            status: "NEEDS_REVIEW",
            reviewReason: attr.reviewReason || "Cần bổ sung chi tiết",
            targetUserName: attr.customerName,
          };

          // Chống trùng lặp tin nhắn nếu sự kiện nhận qua cả WebSocket và REST event broadcast
          const eventDedupKey = `clarify:${attr.commentId || clarifyId}`;
          if (recentSeenRef.current.has(eventDedupKey)) {
            return;
          }
          recentSeenRef.current.set(eventDedupKey, Date.now());

          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("liveorder:order_needs_clarification", {
                detail: attr,
              })
            );
          }

          setChatMessages((prev) => {
            const customerNameLower = (attr.customerName || "").toLowerCase().trim();
            let matchedIndex = -1;
            if (attr.commentId) {
              matchedIndex = prev.findIndex((m) => m.id === attr.commentId);
            }
            if (matchedIndex === -1) {
              const isCooldown =
                attr.reviewReason?.includes("Cooldown") ||
                attr.reviewReason?.includes("quá nhanh") ||
                attr.reasonCodes?.includes("order_cooldown") ||
                attr.reasonCodes?.includes("duplicate_flood");

              // Ưu tiên tìm tin nhắn tạm local-... của người gửi khớp sản phẩm
              matchedIndex = prev.findIndex(
                (m) =>
                  (m.id.startsWith("local-") || m.id.startsWith("msg-")) &&
                  !m.orderCreated &&
                  (String(m.userId) === String(attr.rawCustomerId || attr.userId) ||
                    (m.userName && m.userName.toLowerCase().trim() === customerNameLower)) &&
                  (isCooldown ||
                    isCommentMatchingProduct(
                      m.content,
                      attr.productCode,
                      undefined,
                      attr.displayCode,
                      attr.displayIndex
                    ))
              );
            }
            if (matchedIndex === -1) {
              const isGenericCustomer =
                !customerNameLower ||
                customerNameLower === "khách chốt đơn" ||
                customerNameLower === "khách" ||
                customerNameLower === "bạn" ||
                customerNameLower === "khách hàng";

              const isCooldown =
                attr.reviewReason?.includes("Cooldown") ||
                attr.reviewReason?.includes("quá nhanh") ||
                attr.reasonCodes?.includes("order_cooldown") ||
                attr.reasonCodes?.includes("duplicate_flood");

              for (let i = prev.length - 1; i >= 0; i--) {
                const m = prev[i];
                const targetUserId = attr.rawCustomerId || attr.userId;
                const mUserId = m.userId;

                let isUserMatch = false;
                if (
                  targetUserId &&
                  mUserId &&
                  !mUserId.startsWith("local-") &&
                  mUserId !== "guest-buyer" &&
                  targetUserId !== "guest-buyer"
                ) {
                  // 1. Khi có ID tài khoản: So khớp ID
                  isUserMatch =
                    String(mUserId) === String(targetUserId) ||
                    (Boolean(attr.customerId) && String(mUserId) === String(attr.customerId));

                  // Dự phòng: nếu targetUserId là UUID còn mUserId là số thô, khớp thêm tên chính xác
                  if (!isUserMatch && m.userName && !isGenericCustomer) {
                    const mName = m.userName.toLowerCase().trim();
                    const mNorm = removeDiacritics(mName);
                    const cNorm = removeDiacritics(customerNameLower);
                    isUserMatch =
                      mName === customerNameLower ||
                      (Boolean(mNorm && cNorm) && mNorm === cNorm);
                  }
                } else if (isGenericCustomer) {
                  isUserMatch = true;
                } else if (m.userName) {
                  // 2. So khớp tên CHÍNH XÁC, tuyệt đối không dùng substring includes()
                  const mName = m.userName.toLowerCase().trim();
                  const mNorm = removeDiacritics(mName);
                  const cNorm = removeDiacritics(customerNameLower);
                  isUserMatch =
                    mName === customerNameLower ||
                    (Boolean(mNorm && cNorm) && mNorm === cNorm);
                }

                if (m.userId !== "ai-system" && !m.orderCreated && isUserMatch) {
                  if (isCooldown) {
                    matchedIndex = i;
                    break;
                  }
                  if (
                    isCommentMatchingProduct(
                      m.content,
                      attr.productCode,
                      undefined,
                      attr.displayCode,
                      attr.displayIndex
                    )
                  ) {
                    matchedIndex = i;
                    break;
                  }
                }
              }
            }

            const updated = prev.map((m, idx) => {
              if (idx === matchedIndex) {
                return {
                  ...m,
                  id: attr.commentId || m.id,
                  status: "NEEDS_REVIEW" as const,
                  badge: "Cần xử lý" as const,
                  reviewReason: attr.reviewReason || attr.message || "Cần bổ sung chi tiết",
                };
              }
              return m;
            });

            saveCachedChatMessages(livestreamId, updated);
            return updated;
          });
        }
      });

      roomRef.current = room;

      // 4. Bắt đầu kết nối
      await room.connect();
    } catch {
      // Fallback về trạng thái CONNECTED cục bộ nếu kết nối websocket AWS thất bại
      setConnectionState("CONNECTED");
      isConnectingRef.current = false;
    }
  }, [livestreamId, isDuplicateMessage, autoConnect]);

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  /**
   * Ngắt kết nối phòng chat
   */
  const disconnect = useCallback(() => {
    isManuallyDisconnectedRef.current = true;
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (roomRef.current) {
      try {
        roomRef.current.disconnect();
      } catch (err) {
        console.warn("[useIvsChat] Error disconnecting:", err);
      }
      roomRef.current = null;
    }
    setConnectionState("DISCONNECTED");
    isConnectingRef.current = false;
  }, []);

  /**
   * Gửi tin nhắn vào IVS Chat Room & đồng bộ Redis Cache
   * TikTok-style: comments are ephemeral, cached in Redis and only persisted via SQS if AI purchase intent is detected.
   */
  const sendMessage = useCallback(
    async (content: string, attributes?: Record<string, string>) => {
      const cleanContent = content.trim();
      if (!cleanContent) return;

      const currentUserId = userIdRef.current || userId;
      const currentUsername = usernameRef.current || username;
      const currentRole = roleRef.current || role;

      const now = Date.now();
      const fp = `${currentUserId || "anon"}:${cleanContent.toLowerCase()}`;
      const lastSentTime = recentSeenRef.current.get(fp);
      const isDuplicateFlood =
        currentRole !== "HOST" &&
        currentRole !== "MODERATOR" &&
        lastSentTime !== undefined &&
        now - lastSentTime < 2000;

      // 1. Hiển thị lạc quan (Optimistic UI) ngay lập tức trên tab người gửi
      const localMsg: StudioChatMessage = {
        id: `local-${now}`,
        userId: currentUserId,
        userName: currentUsername,
        badge: currentRole === "HOST" ? "Chủ shop" : isDuplicateFlood ? "Cần xử lý" : undefined,
        status: isDuplicateFlood ? "NEEDS_REVIEW" : undefined,
        reviewReason: isDuplicateFlood ? "Thao tác quá nhanh" : undefined,
        content: cleanContent,
        timestamp: new Date().toLocaleTimeString("vi-VN", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      // Đánh dấu ID bình luận được gửi từ tab này
      trackSentCommentId(localMsg.id);

      setChatMessages((prev) => {
        const updated = [...prev, localMsg];
        saveCachedChatMessages(livestreamId, updated);
        return updated;
      });
      onMessageReceivedRef.current?.(localMsg);

      // Chỉ phát sóng tức thì sang tab khác qua BroadcastChannel khi là phiên mock/demo (không có WebSocket thật)
      if (!isValidUuid(livestreamId)) {
        try {
          if (typeof window !== "undefined" && "BroadcastChannel" in window) {
            const ch = new BroadcastChannel(`liveorder_chat_channel_${livestreamId}`);
            ch.postMessage(localMsg);
            ch.close();
          }
        } catch {
          // Ignore BroadcastChannel error
        }
      }

      // Đánh dấu fingerprint để tránh hiển thị duplicate khi event app:comment dội về chính tab này
      recentSeenRef.current.set(fp, now);

      if (isDuplicateFlood && typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("liveorder:order_needs_clarification", {
            detail: {
              commentId: localMsg.id,
              customerId: currentUserId,
              customerName: currentUsername,
              message: `@${currentUsername || "Bạn"} ơi, bạn gửi bình luận trùng lặp quá nhanh! Vui lòng chờ 2 giây để hệ thống hoàn tất lượt chốt trước đó nhé!`,
              reviewReason: "Thao tác quá nhanh (Trùng lặp 2s)",
              reasonCodes: "duplicate_flood,order_cooldown",
              isInvalidCode: "false",
            },
          })
        );
      }

      // 2. Gửi lên Commerce Backend để lưu DB/Redis, đẩy SQS và Backend broadcast app:comment tới tất cả người xem khác
      if (isValidUuid(livestreamId)) {
        void postLivestreamComment(livestreamId, {
          userId: String(currentUserId || "guest-buyer"),
          username: String(currentUsername || "Khách hàng"),
          content: cleanContent,
          role: currentRole === "HOST" ? "host" : currentRole === "MODERATOR" ? "moderator" : "buyer",
          skipIvsBroadcast: false,
        }).then((res: unknown) => {
          const savedMsg = (res && typeof res === "object" && "comment" in res ? res.comment : res) as StudioChatMessage | null;
          if (savedMsg?.id) {
            trackSentCommentId(savedMsg.id);
            setChatMessages((prev) =>
              prev.map((m) => {
                if (m.id === localMsg.id || m.id === savedMsg.id) {
                  const isOrder = Boolean(m.orderCreated || savedMsg.orderCreated);
                  return {
                    ...m,
                    id: savedMsg.id,
                    orderCreated: isOrder,
                    status: isOrder
                      ? "PENDING_CONFIRMATION"
                      : (savedMsg.status || m.status),
                    badge: isOrder
                      ? "AI Chốt Đơn"
                      : (savedMsg.badge || m.badge),
                    reviewReason: savedMsg.reviewReason || m.reviewReason,
                    orderId: m.orderId || savedMsg.orderId,
                    extractedSku: m.extractedSku || savedMsg.extractedSku,
                    extractedProductName: m.extractedProductName || savedMsg.extractedProductName,
                    extractedQuantity: m.extractedQuantity || savedMsg.extractedQuantity,
                  };
                }
                return m;
              })
            );

            if (savedMsg.status === "NEEDS_REVIEW" || savedMsg.reviewReason) {
              if (typeof window !== "undefined") {
                window.dispatchEvent(
                  new CustomEvent("liveorder:order_needs_clarification", {
                    detail: {
                      commentId: savedMsg.id,
                      customerId: currentUserId,
                      customerName: currentUsername,
                      message: savedMsg.reviewReason?.includes("ơi")
                        ? savedMsg.reviewReason
                        : `@${currentUsername || "Bạn"} ơi, bạn gửi bình luận trùng lặp quá nhanh! Vui lòng chờ 2 giây nhé!`,
                      reviewReason: savedMsg.reviewReason || "Thao tác quá nhanh",
                      reasonCodes: "duplicate_flood,order_cooldown",
                      isInvalidCode: "false",
                    },
                  })
                );
              }
            }
          }
        });
      }

      // Lưu ý: Bình luận đã được gửi tới Commerce Backend qua postLivestreamComment ở trên,
      // Backend sẽ lưu DB, đẩy SQS cho AI và broadcast app:comment qua AWS IVS Chat.
      // Không gọi thêm room.sendMessage song song ở đây để tránh bị nhận 2 tin nhắn trùng lặp.
    },
    [livestreamId]
  );

  useEffect(() => {
    let isCancelled = false;

    if (autoConnect && livestreamId) {
      const timer = setTimeout(() => {
        if (!isCancelled) {
          void connectRef.current?.();
        }
      }, 0);

      return () => {
        isCancelled = true;
        clearTimeout(timer);
        disconnect();
      };
    }

    return () => {
      disconnect();
    };
  }, [autoConnect, livestreamId, disconnect]);

  // Tự động hồi sinh kết nối khi trình duyệt phát hiện có mạng Internet trở lại
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOnline = () => {
      console.log("[useIvsChat] Trình duyệt có mạng trở lại (Online event)");
      if (autoConnect && livestreamId && connectionStateRef.current !== "CONNECTED") {
        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
        isManuallyDisconnectedRef.current = false;
        void connect();
      }
    };

    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("online", handleOnline);
    };
  }, [autoConnect, livestreamId, connect]);

  return {
    connectionState,
    chatMessages,
    chatError,
    isLoadingEarlier,
    hasMoreEarlier,
    loadEarlierMessages,
    connect,
    disconnect,
    sendMessage,
  };
}
