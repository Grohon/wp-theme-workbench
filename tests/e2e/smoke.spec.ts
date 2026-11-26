import { expect, test } from "@playwright/test";

test("home page renders the workbench shell", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Theme Workbench/i })).toBeVisible();
});
