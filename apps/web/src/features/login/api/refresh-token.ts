import { COMMERCE_API_BASE_URL } from "../../livestream/api/create-livestream";

let refreshPromise: Promise<boolean> | null = null;

/**
 * Âm thầm làm mới session đăng nhập bằng refresh_token (Silent Refresh).
 * - Sử dụng mutex promise để chống race condition khi nhiều component cùng gọi.
 * - Tự động cập nhật access_token và refresh_token mới vào localStorage.
 */
export async function silentRefreshToken(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const refreshToken =
        localStorage.getItem("admin_refresh_token") ||
        localStorage.getItem("refresh_token");

      if (!refreshToken) {
        return false;
      }

      const response = await fetch(`${COMMERCE_API_BASE_URL}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      if (!response.ok) {
        return false;
      }

      const data = await response.json();
      if (!data.access_token || !data.refresh_token) {
        return false;
      }

      const role = data.user?.role || localStorage.getItem("user_role") || "";
      const isStaffOrAdmin = role === "admin" || role === "shop_owner";

      localStorage.setItem("access_token", data.access_token);
      localStorage.setItem("refresh_token", data.refresh_token);
      if (isStaffOrAdmin) {
        localStorage.setItem("admin_access_token", data.access_token);
        localStorage.setItem("admin_refresh_token", data.refresh_token);
      }

      if (data.user) {
        const userJson = JSON.stringify(data.user);
        localStorage.setItem("auth_user", userJson);
        if (isStaffOrAdmin) {
          localStorage.setItem("admin_auth_user", userJson);
        }
        if (data.user.role) {
          localStorage.setItem("user_role", data.user.role);
        }
      }

      window.dispatchEvent(new Event("storage"));
      return true;
    } catch (err) {
      console.warn("[silentRefreshToken] Lỗi khi làm mới token:", err);
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}
