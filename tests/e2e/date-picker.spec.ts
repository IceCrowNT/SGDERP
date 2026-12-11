import { test, expect } from "@playwright/test";
import { cleanFixtures, fixtureSession } from "../helpers/account-fixture";

test.afterEach(cleanFixtures);

test("lịch dùng chung trong hộp thoại HR giữ ngày nhập và cho chọn bằng bàn phím", async ({ page, context }) => {
  await fixtureSession(context, "HR", "MANAGE");
  await page.goto("/employees");
  await page.getByRole("button", { name: "Thêm nhân sự" }).click();
  const field = page.getByRole("textbox", { name: "Ngày sinh", exact: true });
  const trigger = page.getByRole("button", { name: "Mở lịch · Ngày sinh" });
  await field.fill("31/02/2025");
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveValue("31/02/2025");

  await field.fill("2024-02-29");
  await expect(field).toHaveValue("29/02/2024");
  await trigger.click();
  const calendar = page.getByRole("dialog", { name: "Lịch · Ngày sinh" });
  await expect(calendar.getByRole("combobox", { name: "Chọn năm" })).toHaveValue("2024");
  await calendar.getByRole("combobox", { name: "Chọn năm" }).selectOption("2026");
  await calendar.getByRole("combobox", { name: "Chọn tháng" }).selectOption("11");
  await calendar.getByRole("button", { name: /^15\/12\/2026(?:,|$)/ }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue("16/12/2026");
  await expect(calendar).toBeHidden();

  await trigger.click();
  await calendar.screenshot({ path: test.info().outputPath("lich-mau-a.png") });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 375, height: 740 });
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await trigger.click();
  const bounds = await calendar.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375);
  await page.keyboard.press("Escape");
  await expect(field).toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await calendar.getByRole("button", { name: "Hôm nay", exact: true }).click();
  const today = await page.evaluate(() => new Intl.DateTimeFormat("en-GB").format(new Date()));
  await expect(field).toHaveValue(today);
  await field.clear();
  await expect(field).toHaveValue("");
});
