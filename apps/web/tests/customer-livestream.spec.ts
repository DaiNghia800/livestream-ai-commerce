import { test, expect, type Page } from "@playwright/test";

function collectConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      const text = message.text();
      if (!text.includes("net::ERR_CONNECTION_REFUSED")) {
        errors.push(text);
      }
    }
  });
  return errors;
}

test.beforeEach(async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    (window as unknown as { __IS_E2E__?: boolean }).__IS_E2E__ = true;
    localStorage.setItem("is_e2e_test", "1");
  });
  if (!testInfo.title.includes("guest") && !testInfo.title.includes("must log in")) {
    await page.addInitScript(() => {
      localStorage.setItem(
        "auth_user",
        JSON.stringify({
          full_name: "Minh Hằng",
          email: "minhhang.live@gmail.com",
        })
      );
    });
  }
});

test("customer livestream page renders header, player, pinned product and chat", async ({
  page,
}, testInfo) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");

  // 1. Verify Header
  await expect(page.getByText("LiveOrder AI").first()).toBeVisible();
  if (testInfo.project.name !== "mobile") {
    await expect(page.getByText(/Shop Livestream|Thời Trang Hè ChicStyle Official/i).first()).toBeVisible();
    await expect(page.getByText(/Độ trễ thấp/i)).toBeVisible();
  }

  // 2. Verify Video Player & Overlays
  await expect(page.getByText(/TRỰC TIẾP|LIVE/i).first()).toBeVisible();
  await expect(page.locator(".tabular-nums").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /Đại tiệc Flash Sale|Thời Trang Hè/i })).toBeVisible();

  // 3. Verify Pinned Product Card (#1)
  await expect(page.getByText("Đang ghim").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Chốt.*Mã 1|Mã 1/i }).first()).toBeVisible();
  await expect(page.getByText(/199\.000|269\.000/).first()).toBeVisible();

  // 4. Test Syntax Injection
  const syntaxBtn = page.getByRole("button", { name: /Chốt.*Mã 1|Mã 1/i }).first();
  await syntaxBtn.click();

  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }

  const commentInput = page.locator("input[placeholder*='Cú pháp']");
  await expect(commentInput).toHaveValue(/Chốt.*Mã 1.*x1/i);

  // 5. Send Comment and Verify AI Order Detection Card
  await page.getByRole("button", { name: "Thử gửi bình luận" }).click();
  await expect(commentInput).toHaveValue("");

  // Verify sent comment is visible in chat
  await expect(page.locator("p", { hasText: /Chốt.*Mã 1/i }).first()).toBeVisible();

  // Simulate AI order detected event to verify AI Detection Card
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("liveorder:order_detected", {
        detail: {
          orderId: "ord-test-1",
          displayCode: "Mã 1",
          productName: "Áo sơ mi Linen Cổ Tàu",
          customerName: "Minh Hằng",
          quantity: "1",
          holdExpiresAt: new Date(Date.now() + 120000).toISOString(),
        },
      })
    );
  });
  await expect(page.getByText(/Đã giữ hàng cho bạn|Hệ thống AI Gemini đã ghi nhận/i).first()).toBeVisible({
    timeout: 5000,
  });
  await expect(page.getByText(/Điền địa chỉ|Xác nhận địa chỉ/i).first()).toBeVisible();

  expect(consoleErrors).toEqual([]);
});

test("customer product detail modal opens and closes properly", async ({
  page,
}, testInfo) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");

  // Click on product detail button
  const detailBtn = page.getByRole("button", { name: /Xem A001|Xem chi tiết/i }).first();
  await detailBtn.click();

  // Dialog visible
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByText(/Mã 1|Chi tiết/i).first()).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Đặt hàng|Chốt & Mua|Mua ngay/i }).first()).toBeVisible();

  // Click Chốt ngay from dialog to fill chat
  const quickOrderBtn = dialog.getByRole("button", { name: /Chốt ngay|Chốt & Mua/i }).first();
  await quickOrderBtn.click();
  await expect(dialog).not.toBeVisible();

  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }

  const commentInput = page.locator("input[placeholder*='Cú pháp']");
  await expect(commentInput).toHaveValue(/(?:Mã 1|A001)/i);

  expect(consoleErrors).toEqual([]);
});

test("customer livestream UX improvements (urgency, countdown, viewing indicators, like effects)", async ({
  page,
}, testInfo) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");

  // 1. Verify Urgency & Stock indicators (#2)
  await expect(page.getByText(/Còn \d+/).first()).toBeVisible();
  const ctaBtn = page.getByRole("button", { name: /Đặt Mua/i }).first();
  await expect(ctaBtn).toBeVisible();

  // 2. Verify Viewing counts (#6)
  await expect(page.getByText(/đang xem/i).first()).toBeVisible();

  // 3. Verify Like button interaction (#8)
  const likeBtn = page.getByRole("button", { name: "Thả tim cho livestream" });
  await expect(likeBtn).toBeVisible();
  await likeBtn.click();
  await expect(likeBtn).toHaveClass(/(border-rose-300|fill-rose-500)/);

  // 4. Test AI Detection Countdown Timer (#4)
  const syntaxBtn = page.getByRole("button", { name: /Chốt.*Mã 1|Mã 1/i }).first();
  await syntaxBtn.click();

  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }

  await page.getByRole("button", { name: "Thử gửi bình luận" }).click();

  // Simulate AI order detected event to verify countdown progress bar
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("liveorder:order_detected", {
        detail: {
          orderId: "ord-test-timer",
          displayCode: "Mã 1",
          productName: "Áo sơ mi Linen Cổ Tàu",
          customerName: "Minh Hằng",
          quantity: "1",
          holdExpiresAt: new Date(Date.now() + 120000).toISOString(),
        },
      })
    );
  });

  // Verify reservation countdown progress bar
  await expect(page.getByText(/Đã giữ hàng cho bạn|Thời gian giữ chỗ còn lại/i).first()).toBeVisible({
    timeout: 5000,
  });
  await expect(page.getByText(/\d+:\d{2}/).first()).toBeVisible();

  expect(consoleErrors).toEqual([]);
});

test("customer mobile sticky product bar displays and functions on small screen", async ({
  page,
}) => {
  // Set viewport to mobile
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");

  // Sticky product bar should be visible on mobile (#3)
  const buyNowBtn = page.getByRole("button", { name: "Mua Ngay", exact: true });
  await expect(buyNowBtn).toBeVisible();

  // Click Mua Ngay fills chat input (#9)
  await buyNowBtn.click();

  const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
  if (await chatTab.isVisible()) {
    await chatTab.click();
  }
  const commentInput = page.locator("input[placeholder*='Cú pháp']");
  await expect(commentInput).toHaveValue(/Chốt.*(?:Mã 1|A001).*x1/i);
});

test("floating in-video pinned product card allows instant purchase without scrolling", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");

  // 1. Enter fullscreen to reveal floating in-video card
  const fsBtn = page.getByRole("button", { name: "Toàn màn hình" });
  if (await fsBtn.isVisible()) {
    await fsBtn.click();
  }

  // On mobile screens (window.innerWidth < 640), the floating card starts minimized by default
  const expandBtn = page.getByRole("button", { name: "Mở rộng sản phẩm đang ghim" });
  if (await expandBtn.isVisible()) {
    await expandBtn.click();
  }

  // Verify Floating Pinned Card is visible directly on the video player
  const inVideoBuyBtn = page.locator("div.absolute button[title*='Chốt']").first();
  await expect(inVideoBuyBtn).toBeVisible();

  // 2. Click "Chốt Mã 1" directly on the video card (Zero-Scroll Shopping)
  await inVideoBuyBtn.click();

  // 3. Verify chat input is filled instantly
  const commentInput = page.locator("input[placeholder*='Cú pháp']");
  await expect(commentInput).toHaveValue(/Chốt.*Mã 1.*x1/i);

  // 4. Test minimize & expand toggle
  const minimizeBtn = page.getByRole("button", { name: "Thu nhỏ thẻ sản phẩm" });
  await minimizeBtn.click();

  // Minimized badge pill appears
  await expect(expandBtn).toBeVisible();
  await expect(minimizeBtn).not.toBeVisible();

  // Click to expand again
  await expandBtn.click();
  await expect(minimizeBtn).toBeVisible();

  expect(consoleErrors).toEqual([]);
});

test("tiktok-style horizontal product carousel displays multiple products and supports quick syntax fill", async ({
  page,
}, testInfo) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");

  // 1. Verify Catalog Carousel Header & Count
  await expect(page.getByText(/Các sản phẩm khác|Sản phẩm/i).first()).toBeVisible();
  await expect(page.getByText(/sản phẩm|mặt hàng/i).first()).toBeVisible();

  // 2. Verify Carousel Items exist
  await expect(page.getByText(/Mã 2|2/).first()).toBeVisible();
  await expect(page.getByText(/Mã 3|3/).first()).toBeVisible();
  await expect(page.getByText(/Mã 4|4/).first()).toBeVisible();

  // 3. Click quick fill "+ Chốt Mã 4" from the carousel
  const fillBtn = page.getByRole("button", { name: /Chốt.*Mã 4/i }).first();
  await expect(fillBtn).toBeVisible();
  await fillBtn.click();

  // 4. Verify chat input has syntax
  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }
  const commentInput = page.locator("input[placeholder*='Cú pháp']");
  await expect(commentInput).toHaveValue(/Chốt.*Mã 4.*x1/i);

  expect(consoleErrors).toEqual([]);
});

test("in-live quick order modal dialog opens cleanly without horizontal overflow or duplicate buttons", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");

  // 1. Click "Đặt mua" or "Đặt Mua Ngay"
  const quickBuyBtn = page.getByRole("button", { name: /Đặt Mua/i }).first();
  await expect(quickBuyBtn).toBeVisible();
  await quickBuyBtn.click();

  // 2. Dialog appears with concise title "Đặt hàng nhanh"
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("heading", { name: "Đặt hàng nhanh" })).toBeVisible();

  // 3. Verify no duplicate "Đóng" button exists in the quick order dialog (only "Hủy" and "Xác nhận đặt hàng")
  await expect(dialog.getByRole("button", { name: "Đóng", exact: true })).not.toBeVisible();
  await expect(dialog.getByRole("button", { name: "Hủy" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Xác nhận đặt hàng/ })).toBeVisible();

  // 4. Verify size selection is available and functional
  await expect(dialog.getByText(/Kích thước \(Size\)/)).toBeVisible();
  const sizeMBtn = dialog.getByRole("button", { name: "M", exact: true });
  await expect(sizeMBtn).toBeVisible();
  await sizeMBtn.click();
  await expect(dialog.getByText("Size M", { exact: true })).toBeVisible();

  // 5. Verify input fields work cleanly without overlapping icons
  const nameInput = dialog.locator("#quick-order-name");
  await expect(nameInput).toBeVisible();
  await nameInput.fill("Nguyễn Văn A");
  await expect(nameInput).toHaveValue("Nguyễn Văn A");

  // 6. Verify checkbox is compact and properly sized
  const flashSaleCheckbox = page.locator('input[type="checkbox"]').first();
  await expect(flashSaleCheckbox).toBeVisible();
  const boxBounds = await flashSaleCheckbox.boundingBox();
  expect(boxBounds).not.toBeNull();
  if (boxBounds) {
    // Checkbox should be around 16px to 20px, not giant 40-50px
    expect(boxBounds.width).toBeLessThanOrEqual(24);
    expect(boxBounds.height).toBeLessThanOrEqual(24);
  }

  // 7. Verify no horizontal overflow in dialog (scrollWidth should equal clientWidth)
  const isOverflowingHorizontally = await dialog.evaluate((el) => {
    return el.scrollWidth > el.clientWidth;
  });
  expect(isOverflowingHorizontally).toBe(false);

  // 8. Test closing via "Hủy" button
  await page.getByRole("button", { name: "Hủy" }).click();
  await expect(dialog).not.toBeVisible();

  expect(consoleErrors).toEqual([]);
});

test("customer must log in with real account or guest info to comment and order", async ({
  page,
}, testInfo) => {
  // Mock API login để kiểm thử đăng nhập tài khoản thật
  await page.route("**/api/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: "mock-jwt-token-customer",
        refresh_token: "mock-refresh-token",
        token_type: "bearer",
        user: {
          id: "usr-real-101",
          email: "khachhang@gmail.com",
          full_name: "Lê Văn Hùng",
          role: "customer",
        },
      }),
    });
  });

  await page.goto("/");

  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }

  // 1. Check chat shows requirement for guest
  await expect(page.getByText(/Bắt buộc đăng nhập|đăng nhập/i).first()).toBeVisible();
  const commentInput = page.getByPlaceholder(/Vui lòng đăng nhập|đăng nhập/i);
  await expect(commentInput).toBeVisible();

  // 2. Click input -> Opens Real Login Dialog
  await commentInput.click();
  const authDialog = page.getByRole("dialog");
  await expect(authDialog).toBeVisible();
  await expect(page.getByText("Đăng nhập để chốt đơn & bình luận")).toBeVisible();
  await expect(authDialog.getByRole("button", { name: "Đăng nhập tài khoản" })).toBeVisible();

  // 3. Fill real account credentials
  const emailInput = authDialog.locator("#auth-account-email");
  const passwordInput = authDialog.locator("#auth-account-password");
  await emailInput.fill("khachhang@gmail.com");
  await passwordInput.fill("123456");

  // 4. Click Submit
  await authDialog.getByRole("button", { name: "Đăng nhập & Bắt đầu bình luận" }).click();
  await expect(authDialog).not.toBeVisible();

  // 5. Chat is unlocked
  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }
  await expect(page.locator("input[placeholder*='Cú pháp']")).toBeVisible();
  if (testInfo.project.name !== "mobile") {
    await expect(page.getByText("Lê Văn Hùng").first()).toBeVisible();
  }
});

test("customer live auth dialog allows guest mode for COD orders", async ({
  page,
}, testInfo) => {
  await page.goto("/");

  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }

  // Click input -> Opens Login Dialog
  const commentInput = page.getByPlaceholder(/Vui lòng đăng nhập|đăng nhập/i);
  await expect(commentInput).toBeVisible();
  await commentInput.click();
  const authDialog = page.getByRole("dialog");
  await expect(authDialog).toBeVisible();

  // Switch to "Khách vãng lai" tab
  const guestTab = authDialog.getByRole("button", { name: "Khách vãng lai" });
  await expect(guestTab).toBeVisible();
  await guestTab.click();

  // Check name and email inputs
  const nameInput = authDialog.locator("#auth-custom-name");
  const emailInput = authDialog.locator("#auth-custom-email");
  await expect(nameInput).toBeVisible();
  await expect(emailInput).toBeVisible();

  // Fill guest info
  await nameInput.fill("Khách Vãng Lai");
  await emailInput.fill("guest@gmail.com");

  // Submit button is enabled
  const submitBtn = authDialog.getByRole("button", { name: "Xác nhận & Bắt đầu bình luận" });
  await expect(submitBtn).toBeEnabled();
});

test("customer can add products to personal cart and checkout multi-item order", async ({
  page,
}) => {
  await page.goto("/");

  // 1. Check Header Cart starts with 0 or empty badge
  const headerCartBtn = page.getByLabel("Giỏ hàng cá nhân");
  await expect(headerCartBtn).toBeVisible();

  // 2. Click "Thêm vào giỏ" on hero pinned product
  const addToCartBtn = page.getByRole("button", { name: "Thêm vào giỏ", exact: true }).first();
  await expect(addToCartBtn).toBeVisible();
  await addToCartBtn.click();

  // Toast notification appears
  await expect(page.getByText(/Đã thêm .* vào giỏ hàng cá nhân!/)).toBeVisible();

  // 3. Header Cart Count badge increments to 1
  await expect(headerCartBtn).toContainText("1");

  // 4. Click Header Cart button -> Opens CustomerPersonalCartDialog
  await headerCartBtn.click();
  await expect(page.getByText(/Giỏ hàng của bạn \(1 món\)/)).toBeVisible();
  await expect(page.getByText(/Ưu đãi độc quyền trên Livestream/)).toBeVisible();

  // 5. Test increment quantity in personal cart
  const plusBtn = page.getByRole("button", { name: "Tăng số lượng" }).first();
  await plusBtn.click();
  await expect(page.getByText(/Giỏ hàng của bạn \(2 món\)/)).toBeVisible();

  // 6. Click "Mua hàng" for selected items
  const checkoutBtn = page.getByRole("button", { name: /Mua hàng/ });
  await checkoutBtn.click();

  // Multi-item cart checkout dialog opens
  await expect(page.getByText(/Thanh toán giỏ hàng \(2 món\)/)).toBeVisible();

  // Fill recipient info
  await page.fill("#cart-order-name", "Trần Thị Mai");
  await page.fill("#cart-order-phone", "0988776655");
  await page.fill("#cart-order-address", "789 Đường Lê Lợi, Quận 1, TP.HCM");

  // Submit cart order
  await page.getByRole("button", { name: /Xác nhận đặt/ }).click();

  // Verify Order Success modal appears
  await expect(page.getByRole("heading", { name: "Đặt hàng thành công", exact: true })).toBeVisible();
  await expect(page.getByText(/Đơn hàng gộp 2 sản phẩm/)).toBeVisible();
});

