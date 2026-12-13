import { COMMERCE_API_BASE_URL } from "./create-livestream";
import { isValidUuid } from "./get-livestreams";
import { silentRefreshToken } from "../../login/api/refresh-token";
import type { StudioChatMessage } from "../types/studio";

export interface BackendCommentItem {
  id: string;
  livestreamId: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  content: string;
  role: "host" | "moderator" | "buyer";
  createdAt: string;
  orderCreated?: boolean;
  warning?: string | null;
  filterReason?: string | null;
}

export interface PostCommentPayload {
  userId: string;
  username: string;
  avatarUrl?: string | null;
  content: string;
  role?: "host" | "moderator" | "buyer";
  skipIvsBroadcast?: boolean;
}

export function mapBackendCommentToStudioChatMessage(
  item: BackendCommentItem
): StudioChatMessage {
  const timestamp = item.createdAt
    ? new Date(item.createdAt).toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : new Date().toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      });

  const isOrder = Boolean(item.orderCreated);
  const isFlood = item.filterReason === "duplicate_flood" || Boolean(item.warning);
  return {
    id: item.id,
    userId: item.userId,
    userName: item.username,
    userAvatar: item.avatarUrl || undefined,
    content: item.content,
    timestamp,
    createdAt: item.createdAt,
    badge: isOrder ? "AI Chốt Đơn" : isFlood ? "Cần xử lý" : item.role === "host" ? "Chủ shop" : undefined,
    orderCreated: isOrder,
    status: isOrder ? "PENDING_CONFIRMATION" : isFlood ? "NEEDS_REVIEW" : undefined,
    reviewReason: isFlood ? (item.warning || "Thao tác quá nhanh") : undefined,
  };
}

export interface GetCommentsOptions {
  limit?: number;
  before?: string;
}

/**
 * Lấy lịch sử bình luận của phiên livestream từ Commerce Backend (PostgreSQL)
 */
export async function getLivestreamComments(
  livestreamId: string,
  options: GetCommentsOptions = {}
): Promise<StudioChatMessage[]> {
  if (!isValidUuid(livestreamId)) {
    return [];
  }

  const limit = options.limit ?? 50;
  const beforeParam = options.before ? `&before=${encodeURIComponent(options.before)}` : "";

  try {
    const res = await fetch(
      `${COMMERCE_API_BASE_URL}/api/livestreams/${livestreamId}/comments?limit=${limit}${beforeParam}`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    if (!res.ok) {
      return [];
    }

    const data = await res.json();
    const items: BackendCommentItem[] = data.data || [];
    return items.map(mapBackendCommentToStudioChatMessage);
  } catch (err) {
    console.warn("[getLivestreamComments] Failed to fetch comments:", err);
    return [];
  }
}

/**
 * Gửi bình luận vào Commerce Backend (lưu vào PostgreSQL và đẩy vào hàng đợi Amazon SQS)
 */
export async function postLivestreamComment(
  livestreamId: string,
  payload: PostCommentPayload
): Promise<StudioChatMessage | null> {
  const result = await postLivestreamCommentWithReceipt(livestreamId, payload);
  return result?.comment ?? null;
}

export async function postLivestreamCommentWithReceipt(
  livestreamId: string,
  payload: PostCommentPayload
): Promise<{
  comment: StudioChatMessage;
  confirmationReceipt: string | null;
  warning?: string | null;
  filterReason?: string | null;
} | null> {
  if (!isValidUuid(livestreamId)) {
    return null;
  }

  try {
    const sanitizedPayload = {
      ...payload,
      userId: String(payload.userId || ""),
      username: String(payload.username || "Khách hàng"),
    };

    const buildHeaders = (): Record<string, string> => {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (typeof window !== "undefined") {
        const isHostRole = payload.role === "host" || payload.role === "moderator";
        const token = isHostRole
          ? localStorage.getItem("admin_access_token") || localStorage.getItem("access_token")
          : localStorage.getItem("access_token") || localStorage.getItem("admin_access_token");
        if (token && !token.startsWith("livestream_token_")) {
          headers["Authorization"] = `Bearer ${token}`;
        }
      }
      return headers;
    };

    const postUrl = `${COMMERCE_API_BASE_URL}/api/livestreams/${livestreamId}/comments`;
    let res = await fetch(postUrl, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify(sanitizedPayload),
    });

    if (res.status === 401 && typeof window !== "undefined") {
      const refreshed = await silentRefreshToken();
      if (refreshed) {
        res = await fetch(postUrl, {
          method: "POST",
          headers: buildHeaders(),
          body: JSON.stringify(sanitizedPayload),
        });
      }
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      console.warn(`[postLivestreamComment] Server responded with HTTP ${res.status}:`, errData);
      return null;
    }

    const data = await res.json();
    const rawComment = (data.data || {}) as BackendCommentItem;
    if (data.warning && !rawComment.warning) {
      rawComment.warning = data.warning;
    }
    if (data.filterReason && !rawComment.filterReason) {
      rawComment.filterReason = data.filterReason;
    }

    return {
      comment: mapBackendCommentToStudioChatMessage(rawComment),
      warning: data.warning || rawComment.warning || null,
      filterReason: data.filterReason || rawComment.filterReason || null,
      confirmationReceipt: typeof data.confirmationReceipt === "string"
        ? data.confirmationReceipt
        : null,
    };
  } catch (err) {
    console.warn("[postLivestreamComment] Failed to post comment:", err);
    return null;
  }
}

export async function getCommentConfirmation(
  commentId: string,
  receipt: string
): Promise<{
  status: "processing" | "needs_review" | "ready" | "unavailable";
  orderCode?: string;
  confirmPath?: string;
  /** Lý do không ra đơn (OUT_OF_STOCK, SKU_NOT_FOUND, NO_PURCHASE_INTENT…). */
  reason?: string | null;
}> {
  const response = await fetch(
    `${COMMERCE_API_BASE_URL}/api/orders/by-comment/${encodeURIComponent(commentId)}/confirmation`,
    { headers: { "X-Comment-Receipt": receipt }, cache: "no-store" }
  );
  if (!response.ok) throw new Error(`Không thể tải trạng thái đơn (HTTP ${response.status})`);
  return response.json();
}

/**
 * Theo dõi tập hợp các comment_id được gửi từ chính tab/cửa sổ trình duyệt này.
 * Giúp nhận diện chính xác 100% đơn hàng thuộc về tab người gửi, ngăn chặn rò rỉ đơn chéo tài khoản.
 */
export function trackSentCommentId(commentId?: string): void {
  if (typeof window === "undefined" || !commentId) return;
  const w = window as unknown as { __liveorder_sent_comment_ids?: Set<string> };
  if (!w.__liveorder_sent_comment_ids) {
    w.__liveorder_sent_comment_ids = new Set<string>();
  }
  w.__liveorder_sent_comment_ids.add(commentId);
}

export function isCommentSentInThisTab(commentId?: string): boolean {
  if (typeof window === "undefined" || !commentId) return false;
  const w = window as unknown as { __liveorder_sent_comment_ids?: Set<string> };
  return Boolean(w.__liveorder_sent_comment_ids && w.__liveorder_sent_comment_ids.has(commentId));
}

