import { test, expect, type Page } from "@playwright/test";

// E2E thật: KHÔNG có page.route – mọi request đi tới Commerce + Postgres local.
const commerceUrl = process.env.E2E_COMMERCE_URL ?? "http://localhost:8100";
const password = "E2eReal123";

function uniqueEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
}

async function login(page: Page, email: string, pass: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Mật khẩu" }).fill(pass);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
}

test.beforeAll(async ({ request }) => {
  // Lỗi môi trường phải hiện rõ, không để thành lỗi giao diện khó hiểu.
  const health = await request.get(`${commerceUrl}/health`);
  expect(health.status(), `Commerce chưa chạy ở ${commerceUrl}`).toBe(200);
});

let apiUrls: string[] = [];

test.beforeEach(async ({ page }) => {
  // Bằng chứng "không stub": ghi lại mọi request /api/ của trình duyệt.
  apiUrls = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/")) apiUrls.push(req.url());
  });
});

test.afterEach(() => {
  expect(apiUrls.length).toBeGreaterThan(0);
  for (const url of apiUrls) expect(url.startsWith(`${commerceUrl}/api/`), url).toBe(true);
});

test("customer registers, logs in and receives tokens the real API accepts", async ({ page, request }) => {
  const email = uniqueEmail();

  await page.goto("/register");
  await page.getByLabel("Họ và tên").fill("Khách E2E");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Mật khẩu", exact: true }).fill(password);
  await page.getByRole("textbox", { name: "Xác nhận mật khẩu" }).fill(password);
  await page.getByLabel("Tôi đồng ý với điều khoản và chính sách bảo mật.").check();
  const registerResponse = page.waitForResponse(`${commerceUrl}/api/auth/register`);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  expect((await registerResponse).status()).toBe(201);
  await expect(page).toHaveURL(/\/login\?registered=1$/);

  const loginResponse = page.waitForResponse(`${commerceUrl}/api/auth/login`);
  await login(page, email, password);
  expect((await loginResponse).status()).toBe(200);
  await expect(page).toHaveURL(/\/$/);

  const stored = await page.evaluate(() => ({
    role: localStorage.getItem("user_role"),
    refresh: localStorage.getItem("refresh_token"),
    access: localStorage.getItem("access_token"),
    admin: localStorage.getItem("admin_access_token"),
  }));
  expect(stored.role).toBe("customer");
  expect(stored.access).toBeTruthy();
  expect(stored.admin).toBeNull();

  // Token do backend thật cấp: refresh phải được chính backend chấp nhận.
  const refreshed = await request.post(`${commerceUrl}/api/auth/refresh`, {
    data: { refresh_token: stored.refresh },
  });
  expect(refreshed.status()).toBe(200);
  expect((await refreshed.json()).access_token).toBeTruthy();
});

test("wrong password is rejected by the real API and nothing is stored", async ({ page, request }) => {
  const email = uniqueEmail();
  const created = await request.post(`${commerceUrl}/api/auth/register`, {
    data: { full_name: "Khách E2E sai mật khẩu", email, password },
  });
  expect(created.status()).toBe(201);

  const loginResponse = page.waitForResponse(`${commerceUrl}/api/auth/login`);
  await login(page, email, "WrongPass123");
  expect((await loginResponse).status()).toBe(401);

  // Lọc theo nội dung: Next.js luôn có thêm một role="alert" rỗng (__next-route-announcer__).
  await expect(page.getByRole("alert").filter({ hasText: "Email hoặc mật khẩu không đúng" })).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate(() => localStorage.getItem("access_token"))).toBeNull();
});
