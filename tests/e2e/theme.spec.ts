import { test, expect } from "@playwright/test";

test("Sắc tươi stays light without erasing the user's stored dark preference", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.goto("/login");
  const login = page.getByRole("button", { name: "Đăng nhập", exact: true });
  await expect(login).toBeEnabled();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(login).toHaveCSS("background-color", "rgb(218, 36, 27)");
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("dark");

  const palette = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    return Object.fromEntries(["progress", "complete", "pending", "danger", "warning", "neutral", "contract", "receive"]
      .map(role => [role, css.getPropertyValue("--color-chart-" + role).trim().toLowerCase()]));
  });
  expect(palette).toEqual({
    progress: "#00358a", complete: "#009969", pending: "#8855dc", danger: "#da241b",
    warning: "#ce7700", neutral: "#64748b", contract: "#1087ce", receive: "#657fa7",
  });
});
