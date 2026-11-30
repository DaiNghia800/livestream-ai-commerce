/**
 * API Client for Fetching Livestream Sessions
 * Connects frontend with Commerce Service Backend:
 * - GET /api/livestreams (List livestreams with filter and pagination)
 * - GET /api/livestreams/:id (Get livestream session detail)
 */

import {
  COMMERCE_API_BASE_URL,
  DEFAULT_DEV_MERCHANT_ID,
  getActiveMerchantId,
  getActiveUserRole,
} from "./create-livestream";
import type { Livestream, LivestreamStatus } from "../types/livestream";
import type { LivestreamReportData } from "../types/report";

export interface BackendLivestreamProductSku {
  id: string;
  skuCode: string;
  variantName?: string | null;
  price: number;
  availableStock?: number;
  imageUrl?: string | null;
}

export interface BackendLivestreamProductItem {
  id: string;
  livestreamId: string;
  productId: string;
  variantId: string | null;
  displayOrder: number;
  isFeatured: boolean;
  createdAt: string;
  productName?: string | null;
  productCode?: string | null;
  skuCode?: string | null;
  variantName?: string | null;
  price?: number | null;
  imageUrl?: string | null;
  variants?: BackendLivestreamProductSku[];
}

export interface BackendLivestreamItem {
  id: string;
  merchantId: string;
  shopName?: string | null;
  title: string;
  description: string | null;
  coverImageKey: string | null;
  status: "draft" | "scheduled" | "live" | "ended" | "cancelled";
  channelArn: string | null;
  playbackUrl: string | null;
  replayUrl?: string | null;
  scheduledAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  updatedAt: string;
  productCount: number;
  products?: BackendLivestreamProductItem[];
}

export interface BackendLivestreamListResponse {
  items: BackendLivestreamItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface BackendLivestreamDetailResponse extends BackendLivestreamItem {
  products: BackendLivestreamProductItem[];
}

export interface GetLivestreamsQueryParams {
  status?: string;
  search?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
}

/**
 * Chuyển đổi status từ backend ("draft", "live"...) sang format frontend ("DRAFT", "LIVE"...)
 */
export function mapBackendStatusToFrontend(
  status: string
): LivestreamStatus {
  switch (status.toLowerCase()) {
    case "live":
      return "LIVE";
    case "scheduled":
      return "SCHEDULED";
    case "ended":
    case "cancelled":
      return "ENDED";
    case "starting":
      return "STARTING";
    case "draft":
    default:
      return "DRAFT";
  }
}

/**
 * Format thời gian hiển thị thân thiện cho bảng livestream
 */
export function formatTimeDisplay(dateString?: string | null): {
  timeDisplay: string;
  subTimeDisplay: string;
} {
  if (!dateString) {
    return {
      timeDisplay: "Chưa lên lịch",
      subTimeDisplay: "--",
    };
  }

  const d = new Date(dateString);
  if (isNaN(d.getTime())) {
    return {
      timeDisplay: dateString,
      subTimeDisplay: "--",
    };
  }

  const dateFormatted = d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const timeFormatted = d.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return {
    timeDisplay: `${timeFormatted}, ${dateFormatted}`,
    subTimeDisplay: "Giờ Việt Nam (GMT+7)",
  };
}

export const PUBLIC_ASSET_BASE_URL =
  process.env.PUBLIC_ASSET_BASE_URL ||
  process.env.NEXT_PUBLIC_PUBLIC_ASSET_BASE_URL ||
  "https://liveorder-dev-realtime-images.s3.ap-southeast-1.amazonaws.com";

/**
 * Format link ảnh cover trực tiếp từ S3:
 * - Nếu key đã là link đầy đủ (http/https) -> giữ nguyên
 * - Tự động bổ sung tiền tố "public/" nếu key lưu trước đó chưa có
 */
export function formatCoverImageUrl(
  coverImageKey?: string | null
): string | undefined {
  if (!coverImageKey || !coverImageKey.trim()) return undefined;
  const cleanKey = coverImageKey.trim().replace(/^\/+/, "");
  if (cleanKey.startsWith("http://") || cleanKey.startsWith("https://")) {
    return cleanKey;
  }
  if (cleanKey.startsWith("blob:") || cleanKey.startsWith("data:")) {
    return cleanKey;
  }
  const normalizedKey = cleanKey.startsWith("public/")
    ? cleanKey
    : `public/${cleanKey}`;
  return `${PUBLIC_ASSET_BASE_URL}/${normalizedKey}`;
}

/**
 * Format hiển thị kênh AWS IVS thân thiện, bảo mật thông tin nội bộ (không để lộ chuỗi ARN thô)
 */
export function formatFriendlyIvsChannel(channelArn?: string | null): string {
  if (!channelArn) return "Chưa cấu hình";
  if (channelArn.includes("channel/")) {
    const channelId = channelArn.split("channel/")[1];
    return `IVS-${channelId.slice(0, 8).toUpperCase()}`;
  }
  if (channelArn.startsWith("arn:aws:ivs")) {
    return "AWS IVS HD";
  }
  return channelArn;
}

/**
 * Adapter map dữ liệu từ backend sang kiểu Livestream của frontend UI
 */
export function mapBackendLivestreamToFrontend(
  item: BackendLivestreamItem
): Livestream {
  const { timeDisplay, subTimeDisplay } = formatTimeDisplay(
    item.scheduledAt || item.startedAt || item.createdAt
  );

  let computedSubTimeDisplay = subTimeDisplay;
  if (item.status === "ended") {
    if (item.startedAt && item.endedAt) {
      const startMs = new Date(item.startedAt).getTime();
      const endMs = new Date(item.endedAt).getTime();
      if (!isNaN(startMs) && !isNaN(endMs) && endMs >= startMs) {
        const diffSec = Math.floor((endMs - startMs) / 1000);
        const hours = Math.floor(diffSec / 3600);
        const minutes = Math.floor((diffSec % 3600) / 60);
        const seconds = diffSec % 60;
        computedSubTimeDisplay = `Thời lượng: ${[hours, minutes, seconds].map((v) => String(v).padStart(2, "0")).join(":")}`;
      } else {
        computedSubTimeDisplay = "Phát sóng hoàn tất";
      }
    } else {
      computedSubTimeDisplay = "Phát sóng hoàn tất";
    }
  } else if (item.status === "live") {
    if (item.startedAt) {
      const startMs = new Date(item.startedAt).getTime();
      if (!isNaN(startMs)) {
        const diffSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
        const hours = Math.floor(diffSec / 3600);
        const minutes = Math.floor((diffSec % 3600) / 60);
        const seconds = diffSec % 60;
        computedSubTimeDisplay = `Đã live ${[hours, minutes, seconds].map((v) => String(v).padStart(2, "0")).join(":")}`;
      } else {
        computedSubTimeDisplay = "Đang phát trực tiếp";
      }
    } else {
      computedSubTimeDisplay = "Đang phát trực tiếp";
    }
  } else if (item.status === "scheduled") {
    computedSubTimeDisplay = "Đã lên lịch";
  }

  let startDate: string | undefined = undefined;
  let startTime: string | undefined = undefined;
  if (item.scheduledAt) {
    const d = new Date(item.scheduledAt);
    if (!isNaN(d.getTime())) {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      const hours = String(d.getHours()).padStart(2, "0");
      const minutes = String(d.getMinutes()).padStart(2, "0");
      startDate = `${year}-${month}-${day}`;
      startTime = `${hours}:${minutes}`;
    }
  }

  return {
    id: item.id,
    merchantId: item.merchantId,
    shopName: item.shopName || undefined,
    title: item.title,
    status: mapBackendStatusToFrontend(item.status),
    thumbnail: formatCoverImageUrl(item.coverImageKey),
    coverImageKey: item.coverImageKey || undefined,
    description: item.description || undefined,
    channelName: item.channelArn ? "AWS IVS HD" : "LiveOrder RTMP",
    ivsChannel: formatFriendlyIvsChannel(item.channelArn),
    replayUrl: item.replayUrl || undefined,
    resolution: "1080p60",
    productCount:
      item.productCount || (Array.isArray(item.products) ? item.products.length : 0),
    products: Array.isArray(item.products)
      ? item.products.map((p) => {
          let stock = 0;
          if (Array.isArray(p.variants) && p.variants.length > 0) {
            stock = p.variants.reduce(
              (sum, v) => sum + (typeof v.availableStock === "number" ? v.availableStock : 0),
              0
            );
          } else {
            stock = 100;
          }
          return {
            id: p.productId || p.id,
            sku: p.skuCode || p.productCode || p.productId,
            name: p.productName || `Sản phẩm #${p.productId}`,
            price: typeof p.price === "number" ? p.price : 0,
            originalPrice: undefined,
            stock,
            image: p.imageUrl || undefined,
            isPinned: Boolean(p.isFeatured),
            liveProductId: p.id,
          };
        })
      : undefined,
    scheduledAt: item.scheduledAt || undefined,
    startedAt: item.startedAt || undefined,
    endedAt: item.endedAt || undefined,
    createdAt: item.createdAt || undefined,
    startDate,
    startTime,
    timeDisplay,
    subTimeDisplay: computedSubTimeDisplay,
    currentViewers: item.status === "live" ? 0 : 0,
    peakViewers: 0,
    revenue: 0,
    revenueDisplay: "0 ₫",
    chatCount: 0,
    chatDisplay: "0 tin nhắn",
    chatSubDisplay: "0 msg/phút",
  };
}

/**
 * Gọi API GET /api/livestreams lấy danh sách phiên livestream
 */
export async function getLivestreams(
  params: GetLivestreamsQueryParams = {},
  merchantId?: string
): Promise<{
  items: Livestream[];
  rawItems: BackendLivestreamItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const query = new URLSearchParams();

  if (params.status && params.status !== "ALL") {
    query.set("status", params.status.toLowerCase());
  }

  if (params.search && params.search.trim()) {
    query.set("search", params.search.trim());
  }

  if (params.fromDate) {
    query.set("fromDate", params.fromDate);
  }

  if (params.toDate) {
    query.set("toDate", params.toDate);
  }

  if (params.page && params.page > 0) {
    query.set("page", params.page.toString());
  }

  if (params.limit && params.limit > 0) {
    query.set("limit", params.limit.toString());
  }

  const queryString = query.toString();
  const url = `${COMMERCE_API_BASE_URL}/api/livestreams${queryString ? `?${queryString}` : ""
    }`;

  const headers: Record<string, string> = {};
  if (typeof window !== "undefined") {
    const token =
      localStorage.getItem("admin_access_token") ||
      localStorage.getItem("access_token");
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
  }

  const role = getActiveUserRole();
  const effectiveMerchantId =
    merchantId !== undefined
      ? merchantId
      : role === "admin"
      ? "ALL"
      : getActiveMerchantId();

  if (role === "admin") {
    if (effectiveMerchantId && effectiveMerchantId !== "ALL") {
      headers["X-Merchant-Id"] = effectiveMerchantId;
    }
  } else {
    headers["X-Merchant-Id"] = effectiveMerchantId || getActiveMerchantId();
  }

  const res = await fetch(url, {
    method: "GET",
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Lỗi tải danh sách livestream (HTTP ${res.status})`);
  }

  const data: BackendLivestreamListResponse = await res.json();

  return {
    items: (data.items || []).map(mapBackendLivestreamToFrontend),
    rawItems: data.items || [],
    total: data.total || 0,
    page: data.page || 1,
    limit: data.limit || 10,
    totalPages: data.totalPages || 1,
  };
}

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(id: string): boolean {
  return UUID_V4_REGEX.test(id);
}

/**
 * Gọi API GET /api/livestreams/:id lấy chi tiết phiên livestream
 */
export async function getLivestreamDetail(
  id: string
): Promise<BackendLivestreamDetailResponse> {
  if (!id || !isValidUuid(id)) {
    throw new Error(`Phiên livestream không tồn tại hoặc ID không hợp lệ: ${id}`);
  }

  const url = `${COMMERCE_API_BASE_URL}/api/livestreams/${id}`;

  const res = await fetch(url, {
    method: "GET",
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Lỗi tải chi tiết phiên livestream (HTTP ${res.status})`);
  }

  return (await res.json()) as BackendLivestreamDetailResponse;
}

/**
 * Gọi API PATCH /api/livestreams/:id/status cập nhật trạng thái phiên livestream (bắt đầu, kết thúc...)
 */
export async function updateLivestreamStatus(
  id: string,
  status: "draft" | "scheduled" | "live" | "ended" | "cancelled",
  merchantId: string = getActiveMerchantId()
): Promise<BackendLivestreamItem> {
  if (!id || !isValidUuid(id)) {
    throw new Error(`Phiên livestream không tồn tại hoặc ID không hợp lệ: ${id}`);
  }

  const url = `${COMMERCE_API_BASE_URL}/api/livestreams/${id}/status`;

  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Merchant-Id": merchantId,
    },
    body: JSON.stringify({ status }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.message ||
        `Cập nhật trạng thái livestream thất bại (HTTP ${res.status})`
    );
  }

  return (await res.json()) as BackendLivestreamItem;
}

export interface UpdateLivestreamPayload {
  title?: string;
  description?: string | null;
  scheduledAt?: string | null;
  coverImageKey?: string | null;
}

/**
 * Gọi API PATCH /api/livestreams/:id để cập nhật thông tin phiên livestream (tiêu đề, mô tả, ảnh bìa, lịch phát)
 */
export async function updateLivestream(
  id: string,
  payload: UpdateLivestreamPayload,
  merchantId: string = getActiveMerchantId()
): Promise<BackendLivestreamItem> {
  if (!id || !isValidUuid(id)) {
    throw new Error(`Phiên livestream không tồn tại hoặc ID không hợp lệ: ${id}`);
  }

  const url = `${COMMERCE_API_BASE_URL}/api/livestreams/${id}`;

  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Merchant-Id": merchantId,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.message ||
        `Cập nhật thông tin livestream thất bại (HTTP ${res.status})`
    );
  }

  return (await res.json()) as BackendLivestreamItem;
}

/**
 * Gọi API DELETE /api/livestreams/:id để xóa phiên livestream (áp dụng cho bản nháp/lên lịch)
 */
export async function deleteLivestream(
  id: string,
  merchantId: string = getActiveMerchantId()
): Promise<{ message: string; id: string }> {
  if (!id || !isValidUuid(id)) {
    throw new Error(`Phiên livestream không tồn tại hoặc ID không hợp lệ: ${id}`);
  }

  const url = `${COMMERCE_API_BASE_URL}/api/livestreams/${id}`;

  const res = await fetch(url, {
    method: "DELETE",
    headers: {
      "X-Merchant-Id": merchantId,
    },
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.message ||
        `Xóa phiên livestream thất bại (HTTP ${res.status})`
    );
  }

  return (await res.json()) as { message: string; id: string };
}

export interface IvsStreamConfig {
  channelArn: string;
  playbackUrl: string;
  ingestEndpoint: string;
  streamKey?: string;
}

/**
 * Gọi API GET /api/livestreams/:id/stream-config để lấy hoặc tự động khởi tạo Channel IVS & Stream Key
 */
export async function getIvsStreamConfig(
  id: string,
  merchantId: string = getActiveMerchantId()
): Promise<IvsStreamConfig> {
  if (!id || !isValidUuid(id)) {
    throw new Error(`Phiên livestream không tồn tại hoặc ID không hợp lệ: ${id}`);
  }

  const url = `${COMMERCE_API_BASE_URL}/api/livestreams/${id}/stream-config`;

  const res = await fetch(url, {
    method: "GET",
    headers: {
      "X-Merchant-Id": merchantId,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.message ||
        `Lấy cấu hình phát sóng IVS thất bại (HTTP ${res.status})`
    );
  }

  return (await res.json()) as IvsStreamConfig;
}

export interface IvsChatConfig {
  roomArn: string;
  roomId: string;
}

export interface IvsChatTokenResponse {
  token: string;
  sessionExpirationTime?: string;
  tokenExpirationTime?: string;
  roomArn: string;
  roomId: string;
}

/**
 * Gọi API GET /api/livestreams/:id/chat-config để lấy thông tin IVS Chat Room
 */
export async function getIvsChatConfig(id: string): Promise<IvsChatConfig> {
  if (!id || !isValidUuid(id)) {
    throw new Error(`Phiên livestream không tồn tại hoặc ID không hợp lệ: ${id}`);
  }

  const url = `${COMMERCE_API_BASE_URL}/api/livestreams/${id}/chat-config`;

  const res = await fetch(url, {
    method: "GET",
    cache: "no-store",
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.message ||
        `Lấy cấu hình phòng chat IVS thất bại (HTTP ${res.status})`
    );
  }

  return (await res.json()) as IvsChatConfig;
}

/**
 * Gọi API POST /api/livestreams/:id/chat-token để lấy token xác thực kết nối WebSocket IVS Chat
 */
export async function getIvsChatToken(
  id: string,
  params: {
    userId: string;
    role?: "HOST" | "MODERATOR" | "VIEWER";
    username?: string;
    avatarUrl?: string;
  }
): Promise<IvsChatTokenResponse> {
  if (!id || !isValidUuid(id)) {
    throw new Error(`Phiên livestream không tồn tại hoặc ID không hợp lệ: ${id}`);
  }

  const url = `${COMMERCE_API_BASE_URL}/api/livestreams/${id}/chat-token`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.message ||
        `Lấy token chat IVS thất bại (HTTP ${res.status})`
    );
  }

  return (await res.json()) as IvsChatTokenResponse;
}

/**
 * Gọi API GET /api/livestreams/:id/report lấy dữ liệu tổng kết báo cáo phiên livestream
 */
export async function getLivestreamReport(
  id: string
): Promise<LivestreamReportData> {
  if (!id || !isValidUuid(id)) {
    throw new Error(`Phiên livestream không tồn tại hoặc ID không hợp lệ: ${id}`);
  }

  const url = `${COMMERCE_API_BASE_URL}/api/livestreams/${id}/report`;

  const res = await fetch(url, {
    method: "GET",
    cache: "no-store",
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.message ||
        `Lỗi tải báo cáo livestream (HTTP ${res.status})`
    );
  }

  return (await res.json()) as LivestreamReportData;
}


