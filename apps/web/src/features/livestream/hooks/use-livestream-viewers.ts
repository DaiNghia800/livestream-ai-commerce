"use client";

import { useEffect, useRef, useState, useCallback } from "react";

const REALTIME_API_URL =
  process.env.NEXT_PUBLIC_REALTIME_API_URL || "http://localhost:3002";

export interface LivestreamViewersHookResult {
  /** Số mắt xem trực tiếp hiện tại */
  viewerCount: number;
  /** Kỷ lục mắt xem cao nhất của phiên */
  peakViewers: number;
  /** Trạng thái kết nối tới realtime service */
  isConnected: boolean;
  /** Định danh duy nhất của viewer này trong phiên */
  viewerId: string;
}

export interface UseLivestreamViewersOptions {
  /** Read-only observers (Studio/Monitoring) poll GET /viewers without counting themselves as viewers */
  readOnly?: boolean;
}

/**
 * Hook quản lý mắt xem livestream realtime (Redis Sliding Window presence).
 * - Tự động gửi heartbeat (hoặc poll GET /viewers nếu readOnly) định kỳ mỗi 3s khi phiên live đang diễn ra.
 * - Tự động gửi tín hiệu leave để giảm mắt xem tức thì khi người dùng tắt tab hoặc unmount.
 * - Khả năng chịu lỗi: Nếu realtime service chưa bật, UI vẫn hoạt động mượt mà không crash.
 */
export function useLivestreamViewers(
  livestreamId?: string,
  isLive = false,
  heartbeatIntervalMs = 3000,
  options: UseLivestreamViewersOptions = {}
): LivestreamViewersHookResult {
  const { readOnly = false } = options;
  const [viewerCount, setViewerCount] = useState<number>(isLive && !readOnly ? 1 : 0);
  const [peakViewers, setPeakViewers] = useState<number>(isLive && !readOnly ? 1 : 0);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [viewerId] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    let id = sessionStorage.getItem("live_viewer_id");
    if (!id) {
      id = `viewer-${Math.random().toString(36).substring(2, 11)}-${Date.now().toString(36)}`;
      sessionStorage.setItem("live_viewer_id", id);
    }
    return id;
  });

  // Ref lưu viewerId và livestreamId để dùng an toàn trong event listeners
  const viewerIdRef = useRef<string>(viewerId);
  const livestreamIdRef = useRef<string | undefined>(livestreamId);

  useEffect(() => {
    livestreamIdRef.current = livestreamId;
  }, [livestreamId]);

  useEffect(() => {
    viewerIdRef.current = viewerId;
  }, [viewerId]);

  // 2. Gửi heartbeat hoặc đọc số mắt xem (readOnly)
  const syncViewerCount = useCallback(async () => {
    const currentLiveId = livestreamIdRef.current;
    const currentViewerId = viewerIdRef.current;
    if (!currentLiveId) return;
    if (!readOnly && !currentViewerId) return;

    try {
      const endpoint = readOnly
        ? `${REALTIME_API_URL}/api/v1/realtime/livestreams/${encodeURIComponent(currentLiveId)}/viewers`
        : `${REALTIME_API_URL}/api/v1/realtime/livestreams/${encodeURIComponent(currentLiveId)}/heartbeat`;

      const response = await fetch(
        endpoint,
        readOnly
          ? { method: "GET", cache: "no-store" }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ viewerId: currentViewerId }),
            }
      );

      if (response.ok) {
        const data = await response.json();
        if (typeof data.viewerCount === "number") {
          setViewerCount(data.viewerCount);
        }
        if (typeof data.peakViewers === "number") {
          setPeakViewers(data.peakViewers);
        }
        setIsConnected(true);
      }
    } catch {
      // Graceful fallback: Khi realtime service offline, không ném lỗi làm crash UI
      setIsConnected(false);
    }
  }, [readOnly]);

  // 3. Gửi leave signal khi tắt tab hoặc rời trang
  const sendLeaveSignal = useCallback(() => {
    if (readOnly) return;
    const currentLiveId = livestreamIdRef.current;
    const currentViewerId = viewerIdRef.current;
    if (!currentLiveId || !currentViewerId) return;

    const url = `${REALTIME_API_URL}/api/v1/realtime/livestreams/${encodeURIComponent(currentLiveId)}/leave`;
    const payload = JSON.stringify({ viewerId: currentViewerId });

    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      const blob = new Blob([payload], { type: "application/json" });
      navigator.sendBeacon(url, blob);
    } else if (typeof fetch !== "undefined") {
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  }, [readOnly]);

  // 4. Quản lý chu kỳ ping/poll & dọn dẹp
  useEffect(() => {
    if (!livestreamId || !isLive) {
      return;
    }

    // Đồng bộ ngay khi vào live (đẩy qua microtask để không trigger setState đồng bộ trong effect)
    const initialTimer = setTimeout(() => {
      void syncViewerCount();
    }, 0);

    // Định kỳ cập nhật
    const interval = setInterval(() => {
      void syncViewerCount();
    }, heartbeatIntervalMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void syncViewerCount();
      }
    };

    const handleUnload = () => {
      sendLeaveSignal();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    if (!readOnly) {
      window.addEventListener("beforeunload", handleUnload);
      window.addEventListener("pagehide", handleUnload);
    }

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (!readOnly) {
        window.removeEventListener("beforeunload", handleUnload);
        window.removeEventListener("pagehide", handleUnload);
        sendLeaveSignal();
      }
    };
  }, [livestreamId, isLive, heartbeatIntervalMs, readOnly, syncViewerCount, sendLeaveSignal]);

  return {
    viewerCount,
    peakViewers,
    isConnected,
    viewerId,
  };
}

