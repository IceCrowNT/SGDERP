import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { signAccount } from "../helpers/account-fixture";

const database = new URL(process.env.DATABASE_URL ?? "postgresql://localhost/none");
test.skip(!/^\/sdg_ai_chat_delete_test_\d+$/.test(database.pathname), "Chỉ dùng CSDL thử xóa hội thoại.");
const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

test("hủy xóa, xóa từ lịch sử lưu trữ và xóa cuộc chat đang mở trên điện thoại", async ({ page, context }) => {
  test.setTimeout(90_000);
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "QA xóa cuộc chat" } });
  const account = await db.tai_khoan.create({ data: {
    company_id: company.id, ten_hien_thi: "Nhân viên thử", ten_dang_nhap: randomUUID(), mat_khau_bam: "disabled-for-login",
  } });
  async function startChat(title: string, archived = false) {
    return db.hoi_thoai_ai.create({ data: {
      company_id: company.id, account_id: account.id, tieu_de: title, trang_thai: archived ? "LUU_TRU" : "DANG_MO",
      danh_sach_tin_nhan: { create: { ma_yeu_cau: randomUUID(), vai_tro: "NGUOI_DUNG", trang_thai: "HOAN_TAT", noi_dung: title } },
    } });
  }
  const run = randomUUID();
  const active = await startChat("Hội thoại đang soạn " + run);
  const archived = await startChat("Hội thoại đã lưu trữ " + run, true);
  await signAccount(context, account);
  await page.goto("/?aiChat=" + active.id);
  await expect(page.getByRole("heading", { name: active.tieu_de, exact: true })).toBeVisible();
  const input = page.getByRole("textbox", { name: "Yêu cầu AI", exact: true });
  await input.fill("Nội dung chưa gửi");
  const history = page.getByRole("complementary", { name: "Lịch sử hội thoại" });
  await history.getByRole("button", { name: "Đã lưu trữ", exact: true }).click();
  const options = history.getByRole("button", { name: "Thao tác: " + archived.tieu_de, exact: true });
  const menu = page.getByRole("menuitem", { name: "Xóa cuộc chat", exact: true });
  const confirm = page.getByRole("button", { name: "Xóa vĩnh viễn", exact: true });
  await options.click();
  await menu.click();
  await expect(confirm).toBeVisible();
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(options).toBeVisible();
  expect(await db.hoi_thoai_ai.count({ where: { id: archived.id } })).toBe(1);
  await options.click();
  await menu.click();
  await confirm.click();
  await expect(options).toHaveCount(0);
  await expect(input).toHaveValue("Nội dung chưa gửi");
  await expect(page).toHaveURL(url => url.searchParams.get("aiChat") === String(active.id));
  expect(await db.hoi_thoai_ai.count({ where: { id: archived.id } })).toBe(0);

  await page.setViewportSize({ width: 390, height: 844 });
  const historyToggle = page.getByRole("button", { name: "Lịch sử chat", exact: true });
  await historyToggle.click();
  const sheet = page.getByRole("dialog", { name: "Lịch sử chat", exact: true });
  await sheet.getByRole("button", { name: "Đang mở", exact: true }).click();
  await sheet.getByRole("button", { name: "Thao tác: " + active.tieu_de, exact: true }).click();
  await menu.click();
  await expect(page.getByRole("button", { name: "Hủy", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await page.getByRole("button", { name: "Thao tác cuộc chat", exact: true }).click();
  await menu.click();
  await confirm.click();
  await expect(page).toHaveURL(url => url.searchParams.get("aiChat") === "new");
  await expect(input).toHaveValue("");
  await expect(page.getByRole("log")).not.toContainText(active.tieu_de);
  await page.reload();
  await expect(input).toBeEnabled();
  expect(await db.hoi_thoai_ai.count({ where: { id: active.id } })).toBe(0);
  await historyToggle.click();
  await expect(sheet.getByText("Chưa có hội thoại trong danh sách này.", { exact: true })).toBeVisible();
});
