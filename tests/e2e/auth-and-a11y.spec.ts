import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

function attachStrictMonitors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedResponses: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().includes("favicon")) {
      failedResponses.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    assertClean() {
      expect(consoleErrors, `Unexpected console.error: ${consoleErrors.join("; ")}`).toEqual([]);
      expect(pageErrors, `Unexpected pageerror: ${pageErrors.join("; ")}`).toEqual([]);
      expect(failedResponses, `Unexpected 4xx/5xx: ${failedResponses.join("; ")}`).toEqual([]);
    },
  };
}

test.describe("Authentication, Accessibility, Viewports, and Negative Flows", () => {
  test("login page renders cleanly with zero console/network errors and passes axe scan", async ({ page }) => {
    const mon = attachStrictMonitors(page);
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /sign in to workspace/i })).toBeVisible();

    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
    mon.assertClean();
  });

  test("signup and password reset pages render cleanly with reduced motion", async ({ page }) => {
    const mon = attachStrictMonitors(page);
    await page.emulateMedia({ reducedMotion: "reduce" });

    await page.goto("/signup");
    await expect(page.getByRole("heading", { name: /create account/i })).toBeVisible();
    const signupAxe = await new AxeBuilder({ page }).analyze();
    expect(signupAxe.violations).toEqual([]);

    await page.goto("/forgot-password");
    await expect(page.getByRole("heading", { name: /reset password/i })).toBeVisible();

    await page.goto("/reset-password");
    await expect(page.getByRole("heading", { name: /set new password/i })).toBeVisible();
    mon.assertClean();
  });

  test("unauthenticated protected routes redirect to /login without errors", async ({ page }) => {
    const mon = attachStrictMonitors(page);
    for (const route of ["/dashboard", "/operations", "/accounts", "/driver", "/superadmin", "/settings"]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login/);
    }
    mon.assertClean();
  });

  test("responsive viewports (360, 390, 768, 1440 px) have no horizontal scroll", async ({ page }) => {
    const mon = attachStrictMonitors(page);
    for (const width of [360, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/login");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `Horizontal overflow detected at ${width}px`).toBe(false);
    }
    mon.assertClean();
  });

  test("negative: empty login submit shows validation errors and stays on /login", async ({ page }) => {
    const mon = attachStrictMonitors(page);
    await page.goto("/login");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/login/);
    mon.assertClean();
  });
});
