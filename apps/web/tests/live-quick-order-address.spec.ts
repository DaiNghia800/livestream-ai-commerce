import { expect, test, type Page } from "@playwright/test";

/**
 * Mua bằng nút trên trang live, theo nhịp TikTok Shop:
 *   Chọn phân loại → "Mua ngay" → màn Thanh toán (sổ địa chỉ, sản phẩm, vận
 *   chuyển — bảng giá theo địa chỉ, khách chọn hãng — cách trả, lời nhắn,
 *   tổng đã gồm ship) → Đặt hàng → kết quả (COD: thành công; online: bước
 *   thanh toán).
 * Khách đã đăng nhập đi đường này với đơn thật; khách vãng lai vẫn gõ tay
 * trong sheet cũ. Backend được giả lập hoàn toàn.
 */

const LIVE_ID = "f1524476-ab92-40c7-b7ec-e61f946b87a9";
const NOW = "2026-11-02T10:00:00.000Z";

const LIVE_ITEM = {
  id: LIVE_ID, merchantId: "a0000000-0000-0000-0000-000000000001", title: "Phiên kiểm thử nút mua",
  description: null, coverImageKey: null, status: "live", channelArn: null, playbackUrl: null, replayUrl: null,
  scheduledAt: null, startedAt: NOW, endedAt: null, createdAt: NOW, updatedAt: NOW, productCount: 1,
};
const PRODUCT = {
  id: "lp-1", livestreamId: LIVE_ID, productId: "31", variantId: null, displayOrder: 1, isFeatured: true,
  createdAt: NOW, productName: "Áo thun A12", productCode: "A12", skuCode: "A12-DEN-M", variantName: "Đen / M",
  price: 199000, imageUrl: null,
};
const ADDRESS = [
  {
    id: "dc-1", recipientName: "Đạt Lê", recipientPhone: "0989541246",
    provinceName: "Cần Thơ", wardCode: "92001", wardName: "Phường Hưng Phú",
    streetLine: "12 Nguyễn Huệ, khu dân cư Hưng Phú 1 dãy nhà số 3", label: "HOME", isDefault: true,
    createdAt: "2026-10-20T00:00:00Z",
  },
  {
    id: "dc-2", recipientName: "Lê Văn Tiến", recipientPhone: "0909000111",
    provinceName: "Thành phố Hồ Chí Minh", wardCode: "79001", wardName: "Phường Bến Nghé",
    streetLine: "1 Hùng Vương", label: "OFFICE", isDefault: false, createdAt: "2026-10-21T00:00:00Z",
  },
];
const CART = {
  id: "o-1", orderCode: "LIVE-20261102-abc123", status: "DRAFT", totalAmount: "199000.00",
  recipientName: null, recipientPhone: null, shippingAddress: null, addressNormalized: false,
  livestreamTitle: LIVE_ITEM.title, confirmToken: "tok-1",
  items: [{ id: "it-1", skuId: "7", skuCode: "A12-DEN-M", productName: "Áo thun A12", quantity: 1, requestedQty: 1,
    isPartial: false, unitPrice: "199000.00", variantName: "Đen / M", imageUrl: null }],
};

/** Bảng giá vận chuyển giả: shop tự giao miễn phí và GHN 30.000đ. */
const RATES = {
  weightGram: 500,
  items: [
    { carrier: "self", carrierLabel: "Shop tự giao", serviceCode: "self", fee: "0", etaText: "Shop liên hệ hẹn giao" },
    { carrier: "ghn", carrierLabel: "Giao Hàng Nhanh", serviceCode: "2", fee: "30000", etaText: "2 - 3 ngày" },
  ],
};

type Stub = {
  live: boolean;
  address: typeof ADDRESS | null;
  onPlace?: (body: unknown) => void;
  /** Trạng thái đơn trả về cho các lần hỏi lại sau khi đặt (online). */
  statusesAfter?: string[];
  /** Lần xác nhận đầu bị 409 "phí vừa đổi", lần sau mới qua. */
  priceChangesOnce?: boolean;
  /** Đếm số lần màn hình hỏi bảng giá. */
  rateCounter?: { calls: number };
};

async function stubBackend(page: Page, stub: Stub) {
  const statusesAfter = [...(stub.statusesAfter ?? [])];
  let priceChangePending = Boolean(stub.priceChangesOnce);
  await page.route("**/api/**", (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const p = u.pathname;
    if (p === "/api/orders/shipping-options" && req.method() === "POST") {
      if (stub.rateCounter) stub.rateCounter.calls += 1;
      // Giỏ chưa thành đơn: client gửi số món + tiền hàng để server ước.
      expect(req.postDataJSON()).toMatchObject({ itemCount: 1, goodsAmount: "199000" });
      return route.fulfill({ json: RATES });
    }
    if (p === "/api/orders/confirm/tok-1" && req.method() === "GET") {
      const status = statusesAfter.length > 1 ? statusesAfter.shift()! : statusesAfter[0] ?? "AWAITING_PAYMENT";
      return route.fulfill({ json: { ...CART, status, cancelReason: status === "CANCELLED" ? "OUT_OF_STOCK_AT_PAYMENT" : null } });
    }
    if (p === "/api/me/addresses") return route.fulfill({ json: { items: stub.address ?? [] } });
    if (stub.live && p === "/api/livestreams") {
      return route.fulfill({ json: { items: [LIVE_ITEM], total: 1, page: 1, limit: 10, totalPages: 1 } });
    }
    if (stub.live && p === `/api/livestreams/${LIVE_ID}`) {
      return route.fulfill({ json: { ...LIVE_ITEM, products: [PRODUCT] } });
    }
    if (stub.live && p === `/api/livestreams/${LIVE_ID}/products`) {
      return route.fulfill({ json: { data: [PRODUCT], total: 1 } });
    }
    if (p === "/api/me/cart/items" && req.method() === "POST") {
      stub.onPlace?.(req.postDataJSON());
      return route.fulfill({ status: 201, json: { cart: CART, rejected: [] } });
    }
    if (p === "/api/orders/confirm/tok-1" && req.method() === "POST") {
      const body = req.postDataJSON() as {
        paymentMethod?: string;
        shippingOption?: { carrier: string; serviceCode: string; fee: string };
      };
      stub.onPlace?.(body);
      if (priceChangePending) {
        priceChangePending = false;
        return route.fulfill({ status: 409, json: {
          error: "ShippingQuoteChanged", message: "đổi giá", carrier: "ghn", serviceCode: "2",
          expectedFee: body.shippingOption?.fee ?? "0", actualFee: "35000",
        } });
      }
      // Phí khách chọn ghi vào đơn, tổng đã gồm ship — như server thật làm.
      const fee = Number(body.shippingOption?.fee ?? 0);
      // Online: server trả AWAITING_PAYMENT (chưa giữ hàng); COD: CONFIRMED.
      return route.fulfill({ json: { ...CART, status: body.paymentMethod === "ONLINE" ? "AWAITING_PAYMENT" : "CONFIRMED",
        recipientName: "Đạt Lê", recipientPhone: "0989541246",
        shippingAddress: "12 Nguyễn Huệ, khu dân cư Hưng Phú 1 dãy nhà số 3, Phường Hưng Phú, Cần Thơ",
        totalAmount: `${199000 + fee}.00`,
        shippingCarrier: body.shippingOption?.carrier ?? null,
        shippingServiceCode: body.shippingOption?.serviceCode ?? null,
        shippingFee: `${fee}.00`,
      } });
    }
    if (p === "/api/payments/customer/confirm/tok-1/gateways") {
      return route.fulfill({ json: { items: [{ name: "mock", label: "Cổng giả (môi trường thử)", ready: true, missing: [] }] } });
    }
    if (p === "/api/payments/customer/confirm/tok-1/transfer") {
      return route.fulfill({ json: { available: false, reason: "UNCONFIGURED", status: null, amount: null, paidAmount: null,
        txnRef: null, bankCode: null, accountNumber: null, accountName: null, qrUrl: null, sandbox: true } });
    }
    return route.fulfill({ status: 503, json: { error: "Unavailable" } });
  });
}

async function login(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("access_token", "tok-e2e");
    localStorage.setItem("auth_user", JSON.stringify({ id: 7, full_name: "Đạt Lê", email: "dat@example.com" }));
  });
}

/** Mở sheet "Chọn phân loại" của sản phẩm đầu tiên (chờ trang hydrate xong). */
async function openVariantSheet(page: Page) {
  await page.goto("/");
  const buyButton = page.getByRole("button", { name: /^(Mua ngay|Đặt Mua)/i }).first();
  await buyButton.waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500);
  await buyButton.click();
  const sheet = page.getByRole("dialog").filter({ hasText: "Đặt hàng nhanh" });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Từ sheet phân loại sang màn Thanh toán (khách đã đăng nhập). */
async function goToCheckout(page: Page) {
  const sheet = await openVariantSheet(page);
  await expect(page.locator("#quick-order-name")).toHaveCount(0);
  await sheet.getByTestId("mua-ngay-thanh-toan").click();
  const screen = page.getByTestId("live-checkout");
  await expect(screen).toBeVisible();
  return screen;
}

test("đã đăng nhập, phiên thật: màn Thanh toán đủ các bước; online → chờ tiền về mới báo thành công", async ({ page }) => {
  const postedBodies: unknown[] = [];
  await login(page);
  // Lần hỏi đầu còn chờ, lần sau tiền đã về (server giữ hàng → CONFIRMED).
  await stubBackend(page, { live: true, address: ADDRESS, onPlace: (b) => postedBodies.push(b), statusesAfter: ["AWAITING_PAYMENT", "CONFIRMED"] });
  const screen = await goToCheckout(page);

  // 1. Địa chỉ từ sổ (mặc định), 2. sản phẩm, 3. vận chuyển, 4. cách trả, 6. tổng
  const close = screen.getByTestId("delivery-address");
  await expect(close).toContainText("Đạt Lê");
  await expect(close).toContainText("12 Nguyễn Huệ, khu dân cư Hưng Phú 1 dãy nhà số 3, Phường Hưng Phú, Cần Thơ");
  await expect(screen.getByText("Áo thun A12")).toBeVisible();
  // 3. Vận chuyển: bảng giá về theo địa chỉ, dòng rẻ nhất chọn sẵn, tổng chưa cộng ship.
  const shippingGroup = screen.getByRole("radiogroup", { name: "Phương thức vận chuyển" });
  await expect(shippingGroup.getByRole("radio")).toHaveCount(2);
  await expect(shippingGroup.getByRole("radio", { name: /Shop tự giao/ })).toBeChecked();
  await expect(screen.getByTestId("grand-total")).toHaveText(/199\.000/);
  await expect(screen.getByRole("radio", { name: /Thanh toán khi nhận hàng/ })).toBeChecked();
  await expect(screen.getByText("Tổng cộng")).toBeVisible();

  // Thay đổi địa chỉ ngay trong màn Thanh toán
  await close.getByRole("button", { name: "Thay đổi" }).click();
  const popup = page.getByRole("dialog").last();
  await popup.getByRole("radio", { name: /1 Hùng Vương/ }).check();
  await popup.getByRole("button", { name: "Xác nhận" }).click();
  await expect(close).toContainText("Lê Văn Tiến");

  await screen.getByRole("radio", { name: /Thanh toán online/ }).check();
  await screen.getByRole("button", { name: "Đặt hàng" }).click();

  const result = page.getByTestId("live-checkout-result");
  await expect(result).toBeVisible();
  // Chưa thành công: đơn chờ thanh toán, hàng chưa giữ, hiện cổng để trả.
  await expect(page.getByRole("heading", { name: "Chờ thanh toán" })).toBeVisible();
  await expect(result).toContainText("mời bạn thanh toán");
  await expect(result).toContainText("chưa được giữ");
  await expect(result).toContainText("LIVE-20261102-abc123");
  await expect(result).toContainText("1 Hùng Vương, Phường Bến Nghé, Thành phố Hồ Chí Minh");
  await expect(result.getByTestId("payment-step")).toContainText("Cổng giả");
  // Chưa cấu hình chuyển khoản thì không in "shop chưa cấu hình" cho khách.
  await expect(result.getByText(/chưa cấu hình/)).toHaveCount(0);

  // Tiền về: server đã giữ hàng → giờ mới là thành công, cổng biến mất.
  await expect(result).toContainText("Thanh toán thành công, hàng đã được giữ!", { timeout: 15000 });
  await expect(result.getByTestId("payment-step")).toHaveCount(0);

  // Đơn thật: thêm vào giỏ server với SKU của phiên, rồi xác nhận bằng địa chỉ đã chọn + ONLINE.
  expect(postedBodies[0]).toMatchObject({ livestreamId: LIVE_ID, skuCode: "A12-DEN-M", quantity: 1 });
  expect(postedBodies[1]).toMatchObject({
    recipientName: "Lê Văn Tiến", streetLine: "1 Hùng Vương", paymentMethod: "ONLINE",
    shippingOption: { carrier: "self", serviceCode: "self", fee: "0" },
  });
});

test("online nhưng hết hàng lúc tiền về: báo huỷ và hoàn tiền", async ({ page }) => {
  await login(page);
  await stubBackend(page, { live: true, address: ADDRESS, statusesAfter: ["AWAITING_PAYMENT", "CANCELLED"] });
  const screen = await goToCheckout(page);
  await screen.getByRole("radio", { name: /Thanh toán online/ }).check();
  await screen.getByRole("button", { name: "Đặt hàng" }).click();
  const result = page.getByTestId("live-checkout-result");
  await expect(result).toContainText("Hết hàng đúng lúc tiền về", { timeout: 15000 });
  await expect(result).toContainText("hoàn lại số tiền");
  await expect(result.getByTestId("payment-step")).toHaveCount(0);
});

test("COD: chọn GHN, phí vào tổng ngay, đặt hàng thành công kèm hãng đã chọn", async ({ page }) => {
  const postedBodies: unknown[] = [];
  await login(page);
  await stubBackend(page, { live: true, address: ADDRESS, onPlace: (b) => postedBodies.push(b) });
  const screen = await goToCheckout(page);

  const shippingGroup = screen.getByRole("radiogroup", { name: "Phương thức vận chuyển" });
  await shippingGroup.getByRole("radio", { name: /Giao Hàng Nhanh/ }).check();
  await expect(screen.getByTestId("shipping-fee")).toContainText("30.000");
  await expect(screen.getByTestId("grand-total")).toHaveText(/229\.000/);

  await screen.getByRole("button", { name: "Đặt hàng" }).click();
  // exact: tiêu đề hộp thoại là "Đặt hàng thành công", h4 bên trong là "…!".
  await expect(page.getByRole("heading", { name: "Đặt hàng thành công", exact: true })).toBeVisible();
  const result = page.getByTestId("live-checkout-result");
  await expect(result.getByTestId("payment-step")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Xem đơn hàng" })).toHaveAttribute("href", "/orders");
  // Kết quả đọc từ server: hãng đã chọn và tổng đã gồm ship.
  await expect(result).toContainText("Giao Hàng Nhanh · 30.000");
  await expect(result).toContainText("229.000");
  expect(postedBodies[1]).toMatchObject({ paymentMethod: "COD", shippingOption: { carrier: "ghn", serviceCode: "2", fee: "30000" } });
});

test("phí hãng đổi giữa chừng: báo phí mới, nạp lại bảng giá, bấm lại không thêm món vào giỏ lần nữa", async ({ page }) => {
  const postedBodies: unknown[] = [];
  const rateCounter = { calls: 0 };
  await login(page);
  await stubBackend(page, { live: true, address: ADDRESS, onPlace: (b) => postedBodies.push(b), priceChangesOnce: true, rateCounter });
  const screen = await goToCheckout(page);
  const shippingGroup = screen.getByRole("radiogroup", { name: "Phương thức vận chuyển" });
  await shippingGroup.getByRole("radio", { name: /Giao Hàng Nhanh/ }).check();
  const before = rateCounter.calls;

  await screen.getByRole("button", { name: "Đặt hàng" }).click();
  const error = screen.getByRole("alert").filter({ hasText: "Phí vận chuyển vừa thay đổi" });
  await expect(error).toContainText("35.000");
  await expect.poll(() => rateCounter.calls).toBeGreaterThan(before);

  // Bấm lại: giỏ server đã có món từ lần trước, chỉ xác nhận lại.
  await screen.getByRole("button", { name: "Đặt hàng" }).click();
  await expect(page.getByRole("heading", { name: "Đặt hàng thành công", exact: true })).toBeVisible();
  const cartAdds = postedBodies.filter((b) => (b as { livestreamId?: string }).livestreamId === LIVE_ID);
  expect(cartAdds).toHaveLength(1);
  const confirmRequest = postedBodies.filter((b) => (b as { paymentMethod?: string }).paymentMethod);
  expect(confirmRequest).toHaveLength(2);
});

test("sổ địa chỉ trống: mời thêm địa chỉ và khoá nút Đặt hàng", async ({ page }) => {
  await login(page);
  await stubBackend(page, { live: true, address: null });
  const screen = await goToCheckout(page);
  await expect(screen.getByText("Bạn chưa có địa chỉ nhận hàng.")).toBeVisible();
  await expect(screen.getByRole("button", { name: "Thêm địa chỉ" })).toBeVisible();
  await expect(screen.getByRole("button", { name: "Đặt hàng" })).toBeDisabled();
});

test("phiên demo (không có backend): báo rõ và không cho đặt", async ({ page }) => {
  await login(page);
  await stubBackend(page, { live: false, address: ADDRESS });
  const screen = await goToCheckout(page);
  await expect(screen.getByText(/phiên demo/)).toBeVisible();
  await expect(screen.getByRole("button", { name: "Đặt hàng" })).toBeDisabled();
});

test("khách chưa đăng nhập bấm Mua ngay sẽ mở hộp thoại đăng nhập bắt buộc", async ({ page }) => {
  await stubBackend(page, { live: false, address: null });
  await page.goto("/");
  await page.getByRole("button", { name: /Đặt Mua/i }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Đăng nhập để chốt đơn & bình luận")).toBeVisible();
});
