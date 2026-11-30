import { expect, test } from "@playwright/test";

test("login page renders", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("[data-slot='card-title']", { hasText: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
});

test("protected dashboard redirects to login", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
});

test("stale session cookies are cleared on visit", async ({ page, context }) => {
  const ref = new URL(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://example.supabase.co",
  ).hostname.split(".")[0];
  const cookieName = `sb-${ref}-auth-token`;
  await context.addCookies([
    {
      name: cookieName,
      value: JSON.stringify({
        access_token: "invalid.access.token",
        refresh_token: "invalid-refresh-token",
        token_type: "bearer",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      }),
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
    { name: "remember-me", value: "true", domain: "localhost", path: "/", sameSite: "Lax" },
  ]);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  const cookies = await context.cookies();
  expect(cookies.some((cookie) => cookie.name === cookieName && cookie.value.length > 0)).toBe(false);
});
