import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { PDFDocument } from "pdf-lib";
import { readAccountSession } from "../../src/lib/account-session";
import { writeAttachment } from "../../src/lib/ai-attachment-storage";
import { execute as libraryTool } from "../../src/lib/ai-library-extension-server";
import { execute as adminTool } from "../../src/lib/ai-admin-extension-server";
import { signAccount } from "../helpers/account-fixture";

const database = new URL(process.env.DATABASE_URL ?? "postgresql://localhost/none");
test.skip(
  !/^\/sdg_test_library_\d+$/.test(database.pathname) ||
    !process.env.DOCUMENT_STORAGE_DIR || !process.env.AI_ATTACHMENT_STORAGE_DIR,
  "Dùng cơ sở dữ liệu và kho tệp kiểm thử riêng.",
);
const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

async function fixture(context: BrowserContext, modules: string[]) {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Thử nghiệm thẻ chat" } });
  const grants = await Promise.all(modules.map((phan_he) => db.quyen.upsert({
    where: { phan_he_hanh_dong: { phan_he, hanh_dong: "MANAGE" } },
    create: { phan_he, hanh_dong: "MANAGE", pham_vi: "ALL", ten_quyen: phan_he },
    update: {},
  })));
  const role = await db.vai_tro.create({
    data: { company_id: company.id, ma_vai_tro: "QA", ten_vai_tro: "QA",
      danh_sach_quyen: { create: grants.map((g) => ({ permission_id: g.id })) } },
  });
  const account = await db.tai_khoan.create({
    data: { company_id: company.id, ten_dang_nhap: randomUUID(), ten_hien_thi: "Thử nghiệm",
      mat_khau_bam: "disabled-for-login", danh_sach_vai_tro: { create: { role_id: role.id } } },
  });
  const thread = await db.hoi_thoai_ai.create({
    data: { company_id: company.id, account_id: account.id, tieu_de: "Kiểm tra thao tác trong chat" },
  });
  const session = await readAccountSession(account.id);
  if (!session) throw Error("Thiếu phiên kiểm thử");
  await signAccount(context, account);
  const chat = { session, job: "GENERAL" as const, conversationId: thread.id, requestId: randomUUID(), attachmentIds: [] };
  return { company, account, thread, chat };
}

async function openProposal(
  page: Page, f: Awaited<ReturnType<typeof fixture>>, tool: typeof libraryTool,
  name: string, args: Record<string, unknown>, content: string,
) {
  const answer = await tool(name, args, f.chat);
  if (!answer.card) throw Error("Thiếu thẻ xác nhận");
  const turn = { company_id: f.company.id, hoi_thoai_id: f.thread.id, ma_yeu_cau: f.chat.requestId, trang_thai: "HOAN_TAT" };
  await db.tin_nhan_ai.createMany({ data: [
    { ...turn, vai_tro: "NGUOI_DUNG", noi_dung: content },
    { ...turn, vai_tro: "TRO_LY", noi_dung: "Mời xem đề xuất.",
      du_lieu_kem_theo: { version: 1, ngu_canh: [answer.trace], extensionCard: answer.card } },
  ] });
  await page.goto(`/?aiChat=${f.thread.id}`);
  await page.getByRole("button", { name: "Xem chi tiết", exact: true }).click();
}

async function verifyReceipt(page: Page, message: string) {
  const aside = page.getByRole("complementary", { name: /cạnh chat$/ });
  const inChat = page.getByRole("log", { name: "Nội dung trao đổi với AI" }).getByText(message, { exact: true });
  await expect(aside.getByText(message, { exact: true })).toBeVisible();
  await expect(inChat).toBeVisible();
  await page.reload();
  await expect(inChat).toBeVisible();
  await page.getByRole("button", { name: "Xem kết quả", exact: true }).click();
  await expect(aside.getByText(message, { exact: true })).toBeVisible();
}

test("lưu tệp qua nút trong chat, mở lại bản đã lưu và đổi tên qua đề xuất", async ({ context, page }) => {
  test.setTimeout(120_000);
  const f = await fixture(context, ["DOCUMENTS"]);
  const filename = "Báo cáo thử.pdf";
  const generated = await db.tin_nhan_ai.create({ data: {
    company_id: f.company.id, hoi_thoai_id: f.thread.id, ma_yeu_cau: randomUUID(),
    vai_tro: "TRO_LY", trang_thai: "HOAN_TAT", noi_dung: "Đã tạo báo cáo.",
    du_lieu_kem_theo: { version: 1, ngu_canh: [] },
  } });
  const key = randomUUID();
  const bytes = Buffer.from(await (await PDFDocument.create()).save());
  await writeAttachment(key, bytes, { kind: "pdf", note: "", pdf: { pages: 1, fields: [] } });
  await db.tep_dinh_kem_ai.create({ data: {
    company_id: f.company.id, account_id: f.account.id, hoi_thoai_id: f.thread.id, tin_nhan_id: generated.id,
    ma_tai_len: randomUUID(), ten_tep: filename, loai_tep: "pdf", khoa_luu_tru: key, dung_luong: bytes.length,
    tom_tat: { generated: true, note: "Tệp kết quả" },
  } });
  const fileButton = page.getByRole("button", { name: `Lưu vào thư viện: ${filename}`, exact: true });
  const aside = page.getByRole("complementary", { name: /cạnh chat$/ });
  await page.goto(`/?aiChat=${f.thread.id}`);
  await fileButton.click();
  await expect(aside.getByRole("textbox", { name: "Tên tài liệu", exact: true })).toHaveValue(filename);
  await aside.getByRole("button", { name: "Lưu vào thư viện", exact: true }).click();
  await expect(aside.getByText("Đã lưu tài liệu vào thư viện.", { exact: true })).toBeVisible();
  await page.reload();
  await fileButton.click();
  const document = await db.tai_lieu.findFirstOrThrow({ where: { company_id: f.company.id, ten: filename } });
  await expect(aside.getByRole("link", { name: `${filename} · Cá nhân` })).toHaveAttribute("href", `/documents/${document.id}`);
  await openProposal(page, f, libraryTool, "prepare_library_operation", {
    action: "rename", documentId: document.id, name: "Báo cáo tuần.pdf",
  }, "Đổi tên báo cáo");
  await expect(aside.getByRole("textbox", { name: "Tên tài liệu", exact: true })).toHaveValue("Báo cáo tuần.pdf");
  await aside.getByRole("button", { name: "Đổi tên tài liệu", exact: true }).click();
  await verifyReceipt(page, "Đã hoàn tất: đổi tên tài liệu.");
  expect((await db.tai_lieu.findUniqueOrThrow({ where: { id: document.id } })).ten).toBe("Báo cáo tuần.pdf");
});

test("xem tác động, khóa tài khoản và mở lại đúng biên nhận", async ({ page, context }) => {
  test.setTimeout(120_000);
  const f = await fixture(context, ["ACCOUNTS", "ROLES"]);
  const target = await db.tai_khoan.create({ data: {
    company_id: f.company.id, ten_dang_nhap: randomUUID(), ten_hien_thi: "Cộng tác viên", mat_khau_bam: "disabled-for-login",
  } });
  await openProposal(page, f, adminTool, "prepare_account_access", { accountId: target.id, active: false }, "Khóa tài khoản cộng tác viên");
  const aside = page.getByRole("complementary", { name: /cạnh chat$/ });
  await expect(aside.getByText("Được đăng nhập", { exact: true })).toBeVisible();
  await expect(aside.getByText("Đã khóa", { exact: true })).toBeVisible();
  expect((await db.tai_khoan.findUniqueOrThrow({ where: { id: target.id } })).cho_phep_dang_nhap).toBe(true);
  await aside.getByRole("button", { name: "Xác nhận thay đổi" }).click();
  await verifyReceipt(page, "Đã cập nhật trạng thái đăng nhập.");
  expect((await db.tai_khoan.findUniqueOrThrow({ where: { id: target.id } })).cho_phep_dang_nhap).toBe(false);
});
