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

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const adminUser = JSON.stringify({
      id: 1,
      full_name: "Quản trị viên",
      email: "admin@example.com",
      role: "admin",
    });
    localStorage.setItem("admin_access_token", "mock-admin-access-token");
    localStorage.setItem("access_token", "mock-shop-access-token");
    localStorage.setItem("user_role", "admin");
    localStorage.setItem("admin_auth_user", adminUser);
    localStorage.setItem("auth_user", adminUser);
    localStorage.setItem(
      "user_permissions",
      JSON.stringify([
        "livestream:view", "livestream:manage",
        "orders:view", "orders:manage",
        "review_queue:view", "review_queue:manage",
        "products:view", "products:manage",
        "inventory:view", "inventory:adjust",
        "payments:view", "payments:manage",
        "shipping:view", "shipping:manage",
        "users:view", "users:manage",
        "invitations:manage",
        "roles:manage",
      ])
    );
  });
});

test("customer dialog supports Escape and restores keyboard focus", async ({
  page,
}) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const trigger = page.getByRole("button", { name: "Xem A001" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Đặt hàng — sắp có" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: /Đóng/i }).first(),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await page.screenshot({ path: test.info().outputPath("customer.png"), fullPage: true });
  expect(consoleErrors).toEqual([]);
});
test("navigation and combined filters work without horizontal overflow", async ({
  page,
}, testInfo) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/");
  if (testInfo.project.name === "mobile") {
    const chatTab = page.getByRole("button", { name: /Bình luận/i });
    if (await chatTab.isVisible()) {
      await chatTab.click();
    }
  }
  await expect(
    page.getByRole("button", { name: "Thử gửi bình luận" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("link", { name: "Kênh chủ shop" }),
  ).toHaveCount(0);
  await page.goto("/shop");
  
  if (testInfo.project.name === "mobile") {
    await page.getByRole("button", { name: "Mở menu quản lý" }).click();
  }
  await expect(
    page.getByRole("heading", { name: "Tổng quan hoạt động" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Tổng quan" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.screenshot({ path: test.info().outputPath("merchant.png"), fullPage: true });
  await page.getByLabel("Trạng thái", { exact: true }).selectOption("paid");
  await expect(page.getByText("#ORD-8821", { exact: true })).toBeVisible();
  await expect(page.getByText("#ORD-8820", { exact: true })).not.toBeVisible();
  await page.getByLabel("Tìm đơn hàng").fill("không tồn tại");
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy đơn hàng" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test("merchant layout marks the livestream route active and exposes mobile navigation", async ({
  page,
}, testInfo) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto("/admin/livestream/LIVE-2025-08");
  await expect(
    page.getByRole("heading", {
      name: "Đại tiệc Flash Sale BST Linen Hè 2025",
      level: 1,
    }),
  ).toBeVisible();
  if (testInfo.project.name === "mobile") {
    await page.getByRole("button", { name: "Mở menu quản lý" }).click();
  }

  await expect(
    page
      .getByRole("navigation", { name: "Điều hướng chủ shop" })
      .getByRole("link", { name: "Livestream", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: /Theo dõi Live|Vào Studio|Bắt đầu Live/ })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("merchant-live-detail.png"),
    fullPage: true,
  });

  if (testInfo.project.name === "mobile") {
    const menuButton = page.getByRole("button", { name: "Đóng menu quản lý" }).first();
    await expect(menuButton).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("navigation", { name: "Điều hướng chủ shop" })).toBeVisible();
  } else {
    // Desktop: Test collapse and expand sidebar
    const collapseBtn = page.getByRole("button", { name: "Thu gọn menu điều hướng" });
    await expect(collapseBtn).toBeVisible();
    await collapseBtn.click();

    const expandBtn = page.getByRole("button", { name: "Mở menu quản lý" }).first();
    await expect(expandBtn).toBeVisible();
    await expandBtn.click();

    await expect(
      page.getByRole("navigation", { name: "Điều hướng chủ shop" }),
    ).toBeVisible();
  }

  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(consoleErrors).toEqual([]);
});
