import { expect, test, type Page } from "@playwright/test";

// 2026-11-02: trang chủ chuyển sang trang live của nhánh dev (CustomerLiveView,
// giỏ hàng trong localStorage). CustomerLiveConnected + CartDrawer không còn
// được mount ở route nào; giữ spec này để dùng lại khi nối giỏ server-side
// vào trang live mới.
test.skip(true, "CustomerLiveConnected không còn ở '/', chờ nối giỏ server vào trang live dev");

/**
 * Giỏ hàng trong phiên live: AI chốt từ bình luận → toast + huy hiệu,
 * ngăn kéo bên phải để xem/sửa, và xác nhận mua ngay trong ngăn kéo.
 */

const LIVE_ID = "11111111-1111-4111-8111-111111111111";
const TOKEN = "tok-gio";

const SESSION = {
  id: LIVE_ID, merchantId: "m-1", title: "Phiên test giỏ", description: null, coverImageKey: null,
  status: "live", channelArn: null, playbackUrl: null, replayUrl: null, scheduledAt: null,
  startedAt: "2026-10-24T10:00:00Z", endedAt: null, createdAt: "2026-10-24T09:00:00Z", updatedAt: "2026-10-24T09:00:00Z",
  productCount: 1,
  products: [{ id: "lp-1", livestreamId: LIVE_ID, productId: "p-1", variantId: null, displayOrder: 1, isFeatured: false,
    createdAt: "2026-10-24T09:00:00Z", productName: "Áo mmm", skuCode: "AO-MMM", price: 250000 }],
};

const CART_WITH_SHIRT = {
  id: "order-1", orderCode: "LIVE-20261024-aaa111", status: "DRAFT", totalAmount: "750000.00",
  recipientName: null, recipientPhone: null, shippingAddress: null, addressNormalized: false,
  livestreamTitle: "Phiên test giỏ", confirmToken: TOKEN,
  items: [{ id: "item-1", skuId: "1", skuCode: "AO-MMM", productName: "Áo mmm", variantName: "Đen · M",
    imageUrl: null, sourceComment: "tôi muốn mua 3 cái áo mmm", quantity: 3, requestedQty: 3, isPartial: false, unitPrice: "250000.00" }],
};

const ADDRESS = [{
  id: "dc-1", recipientName: "Lê Trần Tiến", recipientPhone: "0989541246", provinceName: "Khánh Hòa",
  wardCode: "22366", wardName: "Phường Nha Trang", streetLine: "88 Trần Phú", label: "HOME", isDefault: true,
  createdAt: "2026-10-22T00:00:00Z",
}];

type Cart = typeof CART_WITH_SHIRT | null;

/** Dựng trang live với máy chủ giả; `trangThai.gio` là giỏ hiện tại, đổi được giữa chừng. */
async function setupPage(page: Page, loggedIn: boolean, status: { cart: Cart; aiDone: boolean }) {
  const requests: Array<{ method: string; path: string; body: unknown }> = [];

  await page.route((u) => u.pathname.startsWith("/api/"), async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const p = u.pathname;
    const m = req.method();
    if (p.startsWith("/api/me/cart") || p.startsWith("/api/orders/confirm/")) {
      requests.push({ method: m, path: p, body: m === "GET" ? null : req.postDataJSON() });
    }

    if (p === "/api/livestreams/public/live") return route.fulfill({ json: { items: [{ id: LIVE_ID, title: SESSION.title }] } });
    if (p === `/api/livestreams/${LIVE_ID}`) return route.fulfill({ json: SESSION });
    if (p === `/api/livestreams/${LIVE_ID}/chat-token`) return route.fulfill({ status: 503, json: { error: "no ivs" } });
    if (p === `/api/livestreams/${LIVE_ID}/comments` && m === "GET") return route.fulfill({ json: { data: [] } });
    if (p === `/api/livestreams/${LIVE_ID}/comments` && m === "POST") {
      const body = req.postDataJSON();
      return route.fulfill({ status: 201, json: {
        data: { id: "c-1", livestreamId: LIVE_ID, userId: body.userId, username: body.username, content: body.content, role: "buyer", createdAt: new Date().toISOString() },
        confirmationReceipt: "bien-nhan-gia",
      } });
    }
    if (p === "/api/orders/by-comment/c-1/confirmation") {
      if (status.aiDone) {
        status.cart = CART_WITH_SHIRT;
        return route.fulfill({ json: { status: "ready", orderCode: CART_WITH_SHIRT.orderCode, confirmPath: `/confirm/${TOKEN}` } });
      }
      return route.fulfill({ json: { status: "processing" } });
    }
    if (p === "/api/me/customer-ids") return route.fulfill({ status: 204, body: "" });
    if (p === "/api/me/cart" && m === "GET") return route.fulfill({ json: { cart: status.cart } });
    if (p.startsWith("/api/me/cart/items/") && m === "PATCH") {
      const q = req.postDataJSON().quantity as number;
      status.cart = status.cart && { ...status.cart, totalAmount: String(q * 250000) + ".00",
        items: status.cart.items.map((i) => ({ ...i, quantity: q, requestedQty: q })) };
      return route.fulfill({ json: { cart: status.cart } });
    }
    if (p.startsWith("/api/me/cart/items/") && m === "DELETE") {
      status.cart = null;
      return route.fulfill({ json: { cart: null } });
    }
    if (p === "/api/me/addresses") return route.fulfill({ json: { items: ADDRESS } });
    if (p === "/api/me/profile") return route.fulfill({ json: { id: 7, email: "tien@example.com", fullName: "Lê Trần Tiến", phone: "0989541246", role: "customer" } });
    if (p === `/api/orders/confirm/${TOKEN}/shipping-options` && m === "POST") {
      return route.fulfill({ json: { weightGram: 1500, items: [
        { carrier: "self", carrierLabel: "Shop tự giao", serviceCode: "self", fee: "0", etaText: "Shop liên hệ hẹn giao" },
      ] } });
    }
    if (p === `/api/orders/confirm/${TOKEN}` && m === "POST") {
      status.cart = null;
      return route.fulfill({ json: { ...CART_WITH_SHIRT, ...req.postDataJSON(), status: "CONFIRMED" } });
    }
    if (p.startsWith("/api/payments/customer/confirm/")) {
      if (p.endsWith("/gateways")) return route.fulfill({ json: { items: [{ name: "mock", label: "Cổng giả", ready: true, missing: [] }] } });
      if (p.endsWith("/status")) return route.fulfill({ json: { method: "ONLINE", status: "PENDING", amount: "750000.00", paidAmount: "0" } });
      return route.fulfill({ json: { available: false, reason: "UNCONFIGURED", status: null, amount: null, paidAmount: null, txnRef: null, bankCode: null, accountNumber: null, accountName: null, qrUrl: null, sandbox: true } });
    }
    if (p === "/api/shipments/provinces") return route.fulfill({ json: { items: ["Khánh Hòa"] } });
    if (p === "/api/shipments/wards-current") return route.fulfill({ json: { items: [{ code: "22366", name: "Phường Nha Trang" }] } });
    return route.fulfill({ status: 404, json: { error: "NotStubbed", path: p } });
  });

  await page.addInitScript((matches: boolean) => {
    if (matches) {
      localStorage.setItem("access_token", "token-gia");
      localStorage.setItem("auth_user", JSON.stringify({ full_name: "Lê Trần Tiến", email: "tien@example.com" }));
    } else {
      localStorage.removeItem("access_token");
      localStorage.removeItem("auth_user");
    }
  }, loggedIn);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: SESSION.title })).toBeVisible();
  return requests;
}

const cartButton = (page: Page) => page.getByRole("button", { name: /^Giỏ hàng/ });
const drawer = (page: Page) => page.getByTestId("cart-drawer");

async function postCheckoutComment(page: Page) {
  await page.getByLabel("Bình luận của bạn").fill("tôi muốn mua 3 cái áo mmm");
  await page.getByRole("button", { name: "Gửi bình luận" }).click();
}

test("đăng nhập, giỏ trống: nút giỏ không có huy hiệu, mở ra thấy giỏ trống", async ({ page }) => {
  await setupPage(page, true, { cart: null, aiDone: true });
  await expect(cartButton(page)).toBeVisible();
  await expect(page.getByTestId("cart-item-count")).toHaveCount(0);

  await cartButton(page).click();
  await expect(drawer(page)).toBeVisible();
  await expect(drawer(page).getByText("Giỏ hàng trống.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
});

test("bình luận chốt → AI ok → toast nói đúng món, huy hiệu nhảy, giỏ có món", async ({ page }) => {
  await setupPage(page, true, { cart: null, aiDone: true });
  await postCheckoutComment(page);

  const toast = page.getByTestId("toast");
  await expect(toast).toContainText("Đã thêm 3 × Áo mmm vào giỏ hàng");
  await expect(page.getByTestId("cart-item-count")).toHaveText("3");
  // Đã đăng nhập thì không còn đường dẫn rời trang.
  await expect(page.getByRole("link", { name: /Mở form xác nhận/ })).toHaveCount(0);

  await toast.getByRole("button", { name: "Xem giỏ" }).click();
  const item = drawer(page).getByTestId("cart-item");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("Áo mmm");
  await expect(item).toContainText("Đen · M");
  await expect(drawer(page)).toContainText("Tạm tính (3 sản phẩm)");
  await expect(drawer(page)).toContainText("750.000");
});

test("tăng / giảm / xoá gửi đúng yêu cầu và cập nhật giỏ", async ({ page }) => {
  const requests = await setupPage(page, true, { cart: CART_WITH_SHIRT, aiDone: true });
  await cartButton(page).click();
  const item = drawer(page).getByTestId("cart-item");

  await item.getByRole("button", { name: "Tăng số lượng" }).click();
  await expect(item.getByRole("group")).toContainText("4");
  await expect(page.getByTestId("cart-item-count")).toHaveText("4");
  expect(requests.find((r) => r.method === "PATCH")?.body).toEqual({ quantity: 4 });

  await item.getByRole("button", { name: "Giảm số lượng" }).click();
  await expect(item.getByRole("group")).toContainText("3");

  await item.getByRole("button", { name: /^Bỏ / }).click();
  await expect(drawer(page).getByText("Giỏ hàng trống.")).toBeVisible();
  await expect(page.getByTestId("cart-item-count")).toHaveCount(0);
  expect(requests.some((r) => r.method === "DELETE" && r.path.endsWith("/item-1"))).toBe(true);
});

test("Xác nhận mua hàng → địa chỉ mặc định + COD → Đã chốt đơn, giỏ về trống", async ({ page }) => {
  const requests = await setupPage(page, true, { cart: CART_WITH_SHIRT, aiDone: true });
  await cartButton(page).click();
  await drawer(page).getByRole("button", { name: "Xác nhận mua hàng" }).click();

  await expect(drawer(page).getByRole("heading", { name: "Xác nhận mua hàng" })).toBeVisible();
  const address = drawer(page).getByTestId("delivery-address");
  await expect(address).toContainText("Lê Trần Tiến");
  await expect(address).toContainText("88 Trần Phú, Phường Nha Trang, Khánh Hòa");
  await expect(drawer(page).getByRole("radio", { name: /COD/ })).toBeChecked();
  await expect(drawer(page)).toContainText("3 × Áo mmm");

  await drawer(page).getByLabel("Ghi chú cho shipper (không bắt buộc)").fill("Gọi trước khi giao");
  await drawer(page).getByRole("button", { name: "Xác nhận đơn hàng" }).click();

  await expect(drawer(page).getByRole("heading", { name: "Đã chốt đơn" })).toBeVisible();
  await expect(drawer(page).getByRole("link", { name: "Xem đơn mua" })).toHaveAttribute("href", "/orders");
  const confirmRequest = requests.find((r) => r.method === "POST" && r.path.includes("/orders/confirm/"));
  expect(confirmRequest?.body).toMatchObject({
    recipientName: "Lê Trần Tiến", recipientPhone: "0989541246", provinceName: "Khánh Hòa",
    wardCode: "22366", streetLine: "88 Trần Phú", note: "Gọi trước khi giao", paymentMethod: "COD",
  });
  await expect(page.getByTestId("cart-item-count")).toHaveCount(0);
});

test("chọn chuyển khoản thì khối thanh toán hiện ngay trong ngăn kéo", async ({ page }) => {
  await setupPage(page, true, { cart: CART_WITH_SHIRT, aiDone: true });
  await cartButton(page).click();
  await drawer(page).getByRole("button", { name: "Xác nhận mua hàng" }).click();
  await drawer(page).getByRole("radio", { name: /Chuyển khoản/ }).check();
  await drawer(page).getByRole("button", { name: "Xác nhận đơn hàng" }).click();

  await expect(drawer(page).getByText(/Chọn cổng hoặc quét QR/)).toBeVisible();
  await expect(drawer(page).getByText("Thanh toán trực tuyến")).toBeVisible();
});

test("chưa đăng nhập: nút giỏ dẫn tới đăng nhập, vẫn có link mở form như cũ", async ({ page }) => {
  await setupPage(page, false, { cart: null, aiDone: true });
  await expect(page.getByRole("link", { name: /^Giỏ hàng/ })).toHaveAttribute("href", "/login");

  await postCheckoutComment(page);
  await expect(page.getByRole("link", { name: /Mở form xác nhận/ })).toHaveAttribute("href", `/confirm/${TOKEN}`);
  await expect(page.getByTestId("toast")).toHaveCount(0);
});
