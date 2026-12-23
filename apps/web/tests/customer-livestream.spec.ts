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
  const unauthenticatedTestTitle = [
    "guest",
    "must log in",
    "unauthenticated",
    "khách cần đăng nhập",
    "hộp thoại xác thực",
  ].some((keyword) => testInfo.title.toLowerCase().includes(keyword));

  if (!unauthenticatedTestTitle) {
    await page.addInitScript(() => {
      localStorage.setItem("access_token", "e2e-valid-customer-jwt");
      localStorage.setItem("user_role", "customer");
      localStorage.setItem(
        "auth_user",
        JSON.stringify({
          id: "usr-e2e-1",
          full_name: "Minh Hằng",
          email: "minhhang.live@gmail.com",
          role: "customer",
        })
      );
    });
  }
});

test("trang livestream dành cho khách hiển thị tiêu đề, trình phát, sản phẩm ghim và chat", async ({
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
          customerId: "usr-e2e-1",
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

test("hộp thoại chi tiết sản phẩm mở và đóng đúng cách", async ({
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

test("trải nghiệm livestream có thông báo khẩn cấp, đếm ngược, chỉ báo lượt xem và hiệu ứng thích", async ({
  page,
}, testInfo) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");

  // 1. Verify Urgency & Stock indicators (#2)
  await expect(page.getByText(/Còn \d+/).first()).toBeVisible();
  const ctaBtn = page.getByRole("button", { name: /Đặt Mua/i }).first();
  await expect(ctaBtn).toBeVisible();

  // 2. Verify per-product fake viewing counts are removed while player viewer counter stays visible
  await expect(page.getByText(/đang xem/i)).toHaveCount(0);
  await expect(page.locator(".tabular-nums").first()).toBeVisible();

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
          customerId: "usr-e2e-1",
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

test("thanh sản phẩm ghim trên điện thoại hiển thị và hoạt động ở màn hình nhỏ", async ({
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

test("thẻ sản phẩm ghim nổi trên video cho phép mua nhanh mà không cần cuộn trang", async ({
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

test("băng chuyền sản phẩm ngang kiểu TikTok hiển thị nhiều sản phẩm và hỗ trợ điền nhanh cú pháp", async ({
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

test("hộp thoại đặt hàng nhanh trong livestream mở gọn, không tràn ngang hoặc lặp nút", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");

  // 1. Click "Đặt mua" or "Đặt Mua Ngay"
  const quickBuyBtn = page.getByRole("button", { name: /Đặt Mua/i }).first();
  await expect(quickBuyBtn).toBeVisible();
  await quickBuyBtn.click();

  // 2. Variant selection dialog appears for authenticated customer
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("heading", { name: "Chọn biến thể & Đặt hàng nhanh" })).toBeVisible();

  // 3. Verify no duplicate "Đóng" button exists and action buttons are visible
  await expect(dialog.getByRole("button", { name: "Đóng", exact: true })).not.toBeVisible();
  await expect(dialog.getByRole("button", { name: "Thêm vào giỏ" })).toBeVisible();
  await expect(dialog.getByTestId("mua-ngay-thanh-toan")).toBeVisible();

  // 4. Verify size selection is available and functional
  await expect(dialog.getByText(/Kích thước \(Size\)/)).toBeVisible();
  const sizeMBtn = dialog.getByRole("button", { name: "M", exact: true });
  await expect(sizeMBtn).toBeVisible();
  await sizeMBtn.click();
  await expect(dialog.getByText("Size M", { exact: true })).toBeVisible();

  // 5. Clicking "Mua ngay" transitions to LiveCheckoutDialog ("Thanh toán")
  await dialog.getByTestId("mua-ngay-thanh-toan").click();
  const liveCheckout = page.getByTestId("live-checkout");
  await expect(liveCheckout).toBeVisible();

  // 6. Verify no horizontal overflow in dialog (scrollWidth should equal clientWidth)
  const isOverflowingHorizontally = await liveCheckout.evaluate((el) => {
    return el.scrollWidth > el.clientWidth;
  });
  expect(isOverflowingHorizontally).toBe(false);

  expect(consoleErrors).toEqual([]);
});

test("khách cần đăng nhập tài khoản để bình luận, thêm vào giỏ và đặt hàng", async ({
  page,
}, testInfo) => {
  test.slow();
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

  // Unauthenticated buyer clicking "Thêm vào giỏ" or "Đặt Mua Ngay" is prompted with Login Dialog
  await page.getByRole("button", { name: "Thêm vào giỏ", exact: true }).first().click();
  const gatedDialog = page.getByRole("dialog");
  await expect(gatedDialog).toBeVisible();
  await expect(gatedDialog.getByText("Đăng nhập để chốt đơn & bình luận")).toBeVisible();
  await gatedDialog.getByRole("button", { name: "Đóng hộp thoại", exact: true }).click();
  await expect(gatedDialog).not.toBeVisible();

  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }

  // 1. Check chat shows requirement for unauthenticated visitor
  await expect(page.getByText(/Đăng nhập tài khoản để bình luận|Cần đăng nhập trước khi bình luận/i).first()).toBeVisible();
  const commentInput = page.getByPlaceholder(/Đăng nhập để chốt đơn|Vui lòng đăng nhập/i);
  await expect(commentInput).toBeVisible();

  // 2. Click input -> Opens Real Login Dialog
  await commentInput.click();
  const authDialog = page.getByRole("dialog");
  await expect(authDialog).toBeVisible();
  await expect(page.getByText("Đăng nhập để chốt đơn & bình luận")).toBeVisible();
  await expect(authDialog.getByRole("tab", { name: "Đăng nhập tài khoản" })).toBeVisible();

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

test("hộp thoại xác thực khi xem livestream hỗ trợ đăng ký nhanh mà không cần chế độ khách", async ({
  page,
}, testInfo) => {
  await page.route("**/api/auth/register", async (route) => {
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: "mock-jwt-registered-customer",
        refresh_token: "mock-refresh-registered",
        token_type: "bearer",
        user: {
          id: "usr-reg-202",
          email: "khachmoi@gmail.com",
          full_name: "Khách Mới Đăng Ký",
          role: "customer",
        },
      }),
    });
  });

  await page.goto("/");

  // Unauthenticated visitor can still view product detail modal
  await page.getByRole("button", { name: /Xem A001|Xem chi tiết/i }).first().click();
  const detailModal = page.getByRole("dialog");
  await expect(detailModal).toBeVisible();
  await detailModal.getByRole("button", { name: "Đóng hộp thoại", exact: true }).click();
  await expect(detailModal).not.toBeVisible();

  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }

  // Click input -> Opens Auth Dialog
  const commentInput = page.getByPlaceholder(/Đăng nhập để chốt đơn|Vui lòng đăng nhập/i);
  await expect(commentInput).toBeVisible();
  await commentInput.click();
  const authDialog = page.getByRole("dialog");
  await expect(authDialog).toBeVisible();

  // Guest tab no longer exists; "Đăng ký nhanh" tab is shown instead
  await expect(authDialog.getByText("Khách vãng lai")).toHaveCount(0);
  const registerTab = authDialog.getByRole("tab", { name: "Đăng ký nhanh" });
  await expect(registerTab).toBeVisible();
  await registerTab.click();

  await authDialog.locator("#auth-register-name").fill("Khách Mới Đăng Ký");
  await authDialog.locator("#auth-register-email").fill("khachmoi@gmail.com");
  await authDialog.locator("#auth-register-password").fill("MatKhau123");
  await authDialog.locator("#auth-register-confirm-password").fill("MatKhau123");

  await authDialog.getByRole("button", { name: "Đăng ký & Bắt đầu bình luận" }).click();
  await expect(authDialog).not.toBeVisible();

  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }
  await expect(page.locator("input[placeholder*='Cú pháp']")).toBeVisible();
});

test("khách có thể thêm sản phẩm vào giỏ cá nhân và thanh toán đơn nhiều mặt hàng", async ({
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

  // 6. Click "Mua hàng" for selected items -> Opens LiveCheckoutDialog
  const checkoutBtn = page.getByRole("button", { name: /Mua hàng/ });
  await checkoutBtn.click();

  const liveCheckout = page.getByTestId("live-checkout");
  await expect(liveCheckout).toBeVisible();
  await expect(liveCheckout.getByText(/Áo sơ mi Linen/i)).toBeVisible();
});

test("giỏ cá nhân cộng dồn cùng biến thể và giữ riêng các biến thể khác nhau", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");

  await expect(page.getByText("Các sản phẩm khác trong phiên live")).toBeVisible();

  const headerCartBtn = page.getByLabel("Giỏ hàng cá nhân");
  const addPinnedBtn = page.getByRole("button", { name: "Thêm vào giỏ", exact: true }).first();
  await addPinnedBtn.click();
  await expect(headerCartBtn).toContainText("1");

  // Adding the exact same variant again accumulates quantity to 2
  await addPinnedBtn.click();
  await expect(headerCartBtn).toContainText("2");

  // Color-only product (TB06): adding two different colors keeps 2 distinct rows
  await page.getByRole("button", { name: "Thêm vào giỏ TB06" }).click();
  await expect(headerCartBtn).toContainText("3");

  await page.getByText("Túi Tote Canvas Linen Mộc Thêu Tay Tối Giản").first().click();
  const detailDialog = page.getByRole("dialog");
  await expect(detailDialog).toBeVisible();
  await detailDialog.getByRole("button", { name: "Trắng mộc" }).click();
  await detailDialog.getByRole("button", { name: "Thêm vào giỏ" }).click();
  await expect(headerCartBtn).toContainText("4");

  await headerCartBtn.click();
  await expect(page.getByText("Giỏ hàng của bạn (4 món)")).toBeVisible();
  await expect(page.getByText("Chọn tất cả (3 mặt hàng)")).toBeVisible();

  expect(consoleErrors).toEqual([]);
});

test("phiên livestream thật hiển thị viewerCount từ 1 và cập nhật sau mỗi chu kỳ thăm dò 3 giây", async ({
  page,
}) => {
  const liveId = "22222222-2222-4222-8222-222222222222";
  let nextViewerCount = 1;

  await page.route(`**/api/livestreams*`, async (route) => {
    const url = route.request().url();
    if (url.includes(`/api/livestreams/${liveId}`)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: liveId,
          merchantId: "a0000000-0000-0000-0000-000000000001",
          shopName: "Bé bự",
          title: "Phiên live thật kiểm tra mắt xem",
          description: null,
          coverImageKey: null,
          status: "live",
          channelArn: null,
          playbackUrl: null,
          scheduledAt: null,
          startedAt: "2026-12-01T00:00:00.000Z",
          endedAt: null,
          createdAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
          productCount: 0,
          products: [],
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: liveId,
            merchantId: "a0000000-0000-0000-0000-000000000001",
            shopName: "Bé bự",
            title: "Phiên live thật kiểm tra mắt xem",
            description: null,
            coverImageKey: null,
            status: "live",
            channelArn: null,
            playbackUrl: null,
            scheduledAt: null,
            startedAt: "2026-12-01T00:00:00.000Z",
            endedAt: null,
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z",
            productCount: 0,
          },
        ],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      }),
    });
  });

  await page.route(`**/api/v1/realtime/livestreams/${liveId}/heartbeat`, async (route) => {
    const count = nextViewerCount;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        livestreamId: liveId,
        viewerId: "viewer-test",
        viewerCount: count,
        peakViewers: count,
        timestamp: Date.now(),
      }),
    });
  });

  await page.goto("/");

  // First heartbeat reports 1 viewer -> must display 1 (never fallback 2845)
  const counter = page.locator(".tabular-nums").first();
  await expect(counter).toHaveText("1", { timeout: 5000 });
  await expect(page.getByText("2.845")).toHaveCount(0);

  // Next 3s polling cycle updates to 2
  nextViewerCount = 2;
  await expect(counter).toHaveText("2", { timeout: 5000 });
});

test("sự kiện yêu cầu làm rõ cùng sản phẩm vẫn giữ cửa sổ giữ hàng AI đang hoạt động", async ({
  page,
}, testInfo) => {
  await page.goto("/");

  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: "Bình luận & Chốt đơn" });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }

  // 1. Trigger AI hold order for Mã 2
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("liveorder:order_detected", {
        detail: {
          orderId: "ord-hold-2",
          orderCode: "ORD-HOLD-2",
          displayIndex: "2",
          displayCode: "Mã 2",
          productCode: "DM02",
          productName: "Đầm Maxi Linen Cột Nơ Eo Dáng Xòe Đi Biển",
          variantName: "Xanh ngọc · M",
          customerName: "Minh Hằng",
          customerId: "usr-e2e-1",
          quantity: "1",
          deltaQuantity: "1",
          holdExpiresAt: new Date(Date.now() + 120000).toISOString(),
        },
      })
    );
  });

  await expect(page.getByText(/Đã giữ hàng cho bạn/i).first()).toBeVisible();

  // 2. Dispatch clarification notice for the same product (e.g. missing/wrong syntax on retry)
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("liveorder:order_needs_clarification", {
        detail: {
          commentId: "cmt-clarify-2",
          productCode: "DM02",
          displayCode: "Mã 2",
          customerName: "Minh Hằng",
          customerId: "usr-e2e-1",
          reviewReason: "Thiếu kích cỡ",
          message: "Vui lòng chọn thêm Size hợp lệ cho Mã 2 nhé!",
        },
      })
    );
  });

  // Clarification warning shows, AND the existing AI hold card stays visible
  await expect(page.getByText("Vui lòng chọn thêm Size hợp lệ cho Mã 2 nhé!").first()).toBeVisible();
  await expect(page.getByText(/Đã giữ hàng cho bạn/i).first()).toBeVisible();
});

