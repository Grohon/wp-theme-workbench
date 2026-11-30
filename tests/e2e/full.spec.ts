import { expect, test, type Page } from "@playwright/test";
import { e2eCredentials } from "./credentials";

const suffix = Date.now().toString().slice(-6);

test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

async function login(page: Page) {
  const { email, password } = e2eCredentials();
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard$/, { timeout: 20_000 });
  await page.getByRole("heading", { name: "Workspace overview" }).waitFor();
}

async function deleteProjectByName(page: Page, name: string) {
  await page.goto("/projects");
  const link = page.getByRole("link", { name, exact: true });
  await link.waitFor();
  const href = await link.getAttribute("href");
  const id = href?.split("/").pop();
  expect(id).toBeTruthy();
  const response = await page.evaluate(async (projectId) => {
    const result = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
    return result.ok;
  }, id!);
  expect(response).toBe(true);
  await page.reload();
  await expect(page.getByRole("link", { name })).toHaveCount(0);
}

async function expectNoOverflow(page: Page) {
  const result = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(result.scrollWidth).toBeLessThanOrEqual(result.innerWidth + 1);
}

const appRoutes = [
  ["/dashboard", "Workspace overview"],
  ["/projects", "Projects"],
  ["/folders", "Folders"],
  ["/shared", "Shared with me"],
  ["/library", "Color Library"],
  ["/library/identify", "Identify a color"],
  ["/contrast", "Contrast checker"],
  ["/compare", "Compare themes"],
  ["/validation", "Validation"],
  ["/typography", "Typography preview"],
  ["/similar", "Similar colors"],
  ["/import", "Import theme.json"],
  ["/analyze", "Analyze theme.json"],
  ["/notifications", "Notifications"],
  ["/trash", "Trash"],
  ["/settings", "Appearance"],
  ["/account", "My Account"],
];

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test.describe(`${viewport.name} layout`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("public pages render without horizontal overflow", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));

      for (const [route, heading] of [
        ["/", "Manage theme.json with clarity."],
        ["/login", "Sign in"],
        ["/register", "Create account"],
        ["/forgot-password", "Reset password"],
      ]) {
        await page.goto(route);
        await page.locator("h1, [data-slot='card-title']").filter({ hasText: heading }).first().waitFor();
        await expectNoOverflow(page);
      }
      expect(errors).toEqual([]);
    });

    test("app pages render without horizontal overflow", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await login(page);

      for (const [route, heading] of appRoutes) {
        await page.goto(route);
        await page.locator("h1, [data-slot='card-title']").filter({ hasText: heading }).first().waitFor();
        await expectNoOverflow(page);
      }

      await page.goto("/dashboard");
      await page.locator("#dashboard-hex").waitFor();

      await page.goto("/library");
      const colorLinks = page.locator("a[href^='/library/%23']");
      await colorLinks.first().waitFor();
      const colorHref = await colorLinks.first().getAttribute("href");
      if (colorHref) {
        await page.goto(colorHref);
        await page.getByText("Explore similar colors").waitFor();
        await expectNoOverflow(page);
      }

      await page.goto("/projects");
      await page.getByRole("heading", { name: "Projects", exact: true }).waitFor();
      const projectLinks = page.locator("a[href^='/projects/']");
      if (await projectLinks.count()) {
        const projectHref = await projectLinks.first().getAttribute("href");
        if (projectHref) {
          await page.goto(projectHref);
          await page.getByRole("button", { name: "Settings" }).waitFor();
          await expectNoOverflow(page);
        }
      }

      await page.goto("/folders");
      await page.getByRole("heading", { name: "Folders", exact: true }).waitFor();
      const folderLinks = page.locator("a[href^='/folders/']");
      if (await folderLinks.count()) {
        const folderHref = await folderLinks.first().getAttribute("href");
        if (folderHref) {
          await page.goto(folderHref);
          await page.getByText("Members").waitFor();
          await expectNoOverflow(page);
        }
      }

      expect(errors).toEqual([]);
    });

    if (viewport.name === "mobile") {
      test("mobile navigation opens and navigates", async ({ page }) => {
        await login(page);
        await page.getByRole("button", { name: "Open navigation" }).click();
        await page.getByRole("link", { name: "Color Library" }).click();
        await page.getByRole("heading", { name: "Color Library" }).waitFor();
        await expectNoOverflow(page);
      });
    }
  });
}

test("auth flow: remember me, logout, and login again", async ({ page }) => {
  await login(page);
  const cookies = await page.context().cookies();
  expect(cookies.some((cookie) => cookie.name === "remember-me")).toBe(true);
  const authCookie = cookies.find((cookie) => cookie.name.includes("auth-token"));
  expect(authCookie?.expires).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(/\/login$/);
  const afterLogout = await page.context().cookies();
  expect(afterLogout.some((cookie) => cookie.name === "remember-me")).toBe(false);

  await login(page);
  await expect(page.getByRole("heading", { name: "Workspace overview" })).toBeVisible();
});

test("auth flow: without remember me uses a session cookie", async ({ page }) => {
  const { email, password } = e2eCredentials();
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.uncheck("#remember");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard$/, { timeout: 20_000 });
  const cookies = await page.context().cookies();
  expect(cookies.some((cookie) => cookie.name === "remember-me")).toBe(false);
  expect(cookies.find((cookie) => cookie.name.includes("auth-token"))?.expires).toBe(-1);
});

test("folder and project lifecycle via context menu", async ({ page }) => {
  await login(page);

  const folderName = `E2E Folder ${suffix}`;
  const projectName = `E2E Project ${suffix}`;

  await page.goto("/folders");
  await page.fill("#folder-name", folderName);
  await page.getByRole("button", { name: "Create folder" }).click();
  await page.getByRole("link", { name: folderName }).waitFor();

  await page.getByRole("link", { name: folderName }).click();
  await page.waitForURL(/\/folders\/[0-9a-f-]+$/);
  await page.fill("#folder-project-name", projectName);
  await page.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: projectName }).waitFor();

  await page.goto("/projects");
  const card = page.locator("div[data-slot='card']").filter({ hasText: projectName }).first();
  await card.getByRole("button", { name: `Actions for ${projectName}` }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const dialog = page.locator("[data-slot='dialog-content']");
  await dialog.locator("input[name='name']").fill(`${projectName} Renamed`);
  await dialog.getByRole("button", { name: "Save" }).click();
  await page.getByRole("link", { name: `${projectName} Renamed` }).waitFor();

  const renamed = `${projectName} Renamed`;
  const renamedCard = page.locator("div[data-slot='card']").filter({ hasText: renamed }).first();
  await renamedCard.getByRole("button", { name: `Actions for ${renamed}` }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await page.getByRole("link", { name: `${renamed} (Copy)` }).waitFor();

  const copyCard = page.locator("div[data-slot='card']").filter({ hasText: `${renamed} (Copy)` }).first();
  await copyCard.getByRole("button", { name: `Actions for ${renamed} (Copy)` }).click();
  await page.getByRole("menuitem", { name: "Move to" }).click();
  await dialog.locator("select[name='folderId']").selectOption("");
  await dialog.getByRole("button", { name: "Move" }).click();
  await page.getByRole("link", { name: `${renamed} (Copy)` }).waitFor();

  const copyCardAfterMove = page.locator("div[data-slot='card']").filter({ hasText: `${renamed} (Copy)` }).first();
  await copyCardAfterMove.getByRole("button", { name: `Actions for ${renamed} (Copy)` }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("link", { name: `${renamed} (Copy)` })).toHaveCount(0);
  await deleteProjectByName(page, renamed);

  await page.goto("/folders");
  const folderCard = page.locator("div[data-slot='card']").filter({ hasText: folderName }).first();
  await folderCard.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("link", { name: folderName })).toHaveCount(0);
});

test("project editor: settings, colors, JSON, autosave, revisions", async ({ page }) => {
  await login(page);
  const projectName = `E2E Editor ${suffix}`;
  await page.goto("/projects");
  await page.fill("#new-project-name", projectName);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("link", { name: projectName }).waitFor();
  await page.getByRole("link", { name: projectName }).click();
  await page.waitForURL(/\/projects\/[0-9a-f-]+$/);

  await page.fill("#contentSize", "640px");
  await page.getByText("Saved", { exact: true }).waitFor({ timeout: 10_000 });
  await page.reload();
  await expect(page.locator("#contentSize")).toHaveValue("640px");

  await page.getByRole("button", { name: "Colors" }).click();
  await page.getByText("Add from Color Library").waitFor();
  await page.fill("#new-color-name", "E2E Blue");
  await page.fill("#new-color-hex", "#123ABC");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Color 1 name" })).toHaveValue("E2E Blue");
  await page.getByRole("checkbox", { name: "Select color 1" }).check();
  await page.fill("#bulk-name", "Bulk Blue");
  await page.getByRole("button", { name: "Rename selected" }).click();
  await expect(page.getByRole("textbox", { name: "Color 1 name" })).toHaveValue("Bulk Blue");

  await page.getByRole("button", { name: "JSON", exact: true }).click();
  await page.getByRole("button", { name: "Format" }).click();
  await expect(page.locator(".cm-content")).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Redo" }).click();

  await page.locator("summary", { hasText: "Revision history" }).click();
  await page.getByRole("button", { name: "Compare" }).first().click();
  await page.getByText(/Changes from revision/).waitFor();
  await deleteProjectByName(page, projectName);
});

test("analysis, import, color tools, and diagnostics", async ({ page }) => {
  await login(page);

  const json = JSON.stringify({
    version: 3,
    settings: {
      color: { palette: [{ name: "E2E Color", slug: "e2e-color", color: "#ABCDEF" }] },
      typography: { fontFamilies: [{ name: "System", slug: "system", fontFamily: "system-ui" }] },
    },
  });

  await page.goto("/analyze");
  await page.fill("#theme-json", json);
  await page.getByRole("button", { name: "Analyze" }).click();
  await page.getByText("Analysis", { exact: true }).waitFor();

  const importName = `E2E Import ${suffix}`;
  await page.goto("/import");
  await page.fill("#import-json", json);
  await page.fill("#import-name", importName);
  await page.getByRole("button", { name: "Preview changes" }).click();
  await page.getByText("Review", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.waitForURL(/\/projects\/[0-9a-f-]+$/, { timeout: 20_000 });

  await page.goto("/library");
  await page.fill("input[placeholder='Search name, slug, or HEX']", "fff");
  await page.locator("a[href^='/library/%23']").first().waitFor();
  await page.locator("a[href^='/library/%23']").first().click();
  await page.waitForURL(/\/library\/%23/);
  await page.getByRole("link", { name: "Explore similar colors" }).click();
  await page.getByRole("heading", { name: "Similar colors" }).waitFor();

  const unknownHex = `#A${suffix.slice(0, 5)}`;
  await page.goto(`/library/identify?hex=${encodeURIComponent(unknownHex)}`);
  await page.getByRole("button", { name: "Identify" }).click();
  await page.getByText("Not in your library yet").waitFor();
  await expect(page.getByRole("button", { name: "Add to library" })).toBeVisible();
  await expect(page.getByText("View color record")).toHaveCount(0);

  await page.goto("/library/identify");
  await page.fill("#hex", "#ABCDEF");
  await page.getByRole("button", { name: "Identify" }).click();
  await page.getByText("View color record").waitFor();

  await page.goto("/contrast");
  await page.fill("#contrast-foreground", "#767676");
  await page.fill("#contrast-background", "#FFFFFF");
  await page.getByText(/:1/).first().waitFor();

  await page.goto("/compare");
  await page.getByRole("button", { name: "Paste / file" }).nth(0).click();
  await page.locator("textarea").nth(0).fill(json);
  await page.getByRole("button", { name: "Paste / file" }).nth(1).click();
  await page.locator("textarea").nth(1).fill(
    JSON.stringify({ ...JSON.parse(json), title: "Compared variant" }),
  );
  await page.getByRole("button", { name: "Compare themes" }).click();
  await page.getByText(/added/).first().waitFor();

  await page.goto("/validation");
  await page.getByRole("button", { name: "Paste / file" }).click();
  await page.fill("#validation-json", json);
  await page.getByRole("button", { name: "Validate" }).click();
  await page.locator("[data-slot='card-title']", { hasText: "Diagnostics" }).waitFor();

  await page.goto("/typography");
  await page.getByRole("button", { name: "Paste / file" }).click();
  await page.fill("#typography-json", json);
  await page.getByRole("button", { name: "Preview typography" }).click();
  await page.getByText("Font families").waitFor();
  await deleteProjectByName(page, importName);
});

test("settings, account, notifications, and admin access", async ({ page }) => {
  await login(page);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(true);
  await page.getByRole("button", { name: "Compact", exact: true }).click();
  expect(await page.getAttribute("html", "data-density")).toBe("compact");
  await page.getByRole("button", { name: "Light", exact: true }).click();
  await page.getByRole("button", { name: "Comfortable", exact: true }).click();

  await page.goto("/account");
  await page.fill("#displayName", `E2E Tester ${suffix}`);
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.locator("#displayName")).toHaveValue(`E2E Tester ${suffix}`);
  await page.getByText("This device").waitFor();

  await page.goto("/notifications");
  await page.getByRole("heading", { name: "Notifications" }).waitFor();

  await page.goto("/admin");
  await page.waitForURL(/\/dashboard$/);
});
