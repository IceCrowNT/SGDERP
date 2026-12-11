import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { signAccount } from "../helpers/account-fixture";
import { execute } from "../../src/lib/ai-asset-extension-server";
import { readAccountSession } from "../../src/lib/account-session";

const database = new URL(process.env.DATABASE_URL ?? "postgresql://localhost/none");
test.skip(!/^\/(?:dntt_m2|ai_assets)_test_\d+$/.test(database.pathname), "Chỉ chạy trên DB kiểm thử.");
const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

test("bỏ chọn một tài sản và tải lại đúng kết quả cập nhật từ chat", async ({ page, context }) => {
  test.setTimeout(120_000);
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Kiểm thử thẻ tài sản" } });
  const permission = await db.quyen.upsert({
    where: { phan_he_hanh_dong: { phan_he: "ASSETS", hanh_dong: "MANAGE" } },
    create: { phan_he: "ASSETS", hanh_dong: "MANAGE", pham_vi: "ALL", ten_quyen: "Quản lý tài sản" },
    update: {},
  });
  const role = await db.vai_tro.create({
    data: {
      company_id: company.id,
      ma_vai_tro: "QLTS",
      ten_vai_tro: "Quản lý tài sản",
      danh_sach_quyen: { create: { permission_id: permission.id } },
    },
  });
  const account = await db.tai_khoan.create({
    data: {
      company_id: company.id,
      ten_dang_nhap: `qa-${randomUUID()}`,
      ten_hien_thi: "Quản lý QA",
      mat_khau_bam: "disabled-for-login",
      danh_sach_vai_tro: { create: { role_id: role.id } },
    },
  });
  const category = await db.loai_tai_san.create({
    data: { company_id: company.id, ma_loai: "TS", ten_loai: "Máy in" },
  });
  const assets = [];
  for (const name of ["Máy in phòng Một", "Máy in phòng Hai"])
    assets.push(
      await db.tai_san.create({
        data: { company_id: company.id, loai_tai_san_id: category.id, ten_tai_san: name },
      }),
    );
  const conversation = await db.hoi_thoai_ai.create({
    data: { company_id: company.id, account_id: account.id, tieu_de: "Cập nhật máy in" },
  });
  const session = await readAccountSession(account.id);
  if (!session) throw Error("Thiếu phiên kiểm thử");
  const source = {
    session,
    job: "GENERAL" as const,
    conversationId: conversation.id,
    requestId: randomUUID(),
    attachmentIds: [],
  };
  const response = await execute(
    "prepare_bulk_asset_update",
    { ids: assets.map((a) => a.id), changes: { notes: "Đã kiểm kê" } },
    source,
  );
  if (!response.card) throw Error("Thiếu thẻ chọn tài sản");
  const turn = {
    company_id: company.id,
    hoi_thoai_id: conversation.id,
    ma_yeu_cau: source.requestId,
    trang_thai: "HOAN_TAT",
  };
  await db.tin_nhan_ai.createMany({
    data: [
      { ...turn, vai_tro: "NGUOI_DUNG", noi_dung: "Thêm ghi chú kiểm kê cho hai máy in" },
      {
        ...turn,
        vai_tro: "TRO_LY",
        noi_dung: "Chọn tài sản cần cập nhật.",
        du_lieu_kem_theo: { version: 1, ngu_canh: [response.trace], extensionCard: response.card },
      },
    ],
  });

  await signAccount(context, account);
  await page.goto(`/?aiChat=${conversation.id}`);
  const open = page.getByRole("button", { name: "Xem chi tiết", exact: true });
  await open.click();
  const first = page.getByRole("checkbox", { name: /Máy in phòng Một/ });
  const second = page.getByRole("checkbox", { name: /Máy in phòng Hai/ });
  await expect(first).toBeChecked();
  await second.uncheck();
  await expect(page.getByText("Đã chọn 1/2 tài sản", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Xác nhận thay đổi", exact: true }).click();
  const receiptText = "Đã cập nhật 1 tài sản.";
  const receipt = page.getByRole("complementary", { name: /cạnh chat$/ }).getByText(receiptText, { exact: true });
  const inChat = page.getByRole("log", { name: "Nội dung trao đổi với AI" }).getByText(receiptText, { exact: true });
  await expect(receipt).toBeVisible();
  await expect(inChat).toBeVisible();
  await page.reload();
  await expect(inChat).toBeVisible();
  await page.getByRole("button", { name: "Xem kết quả", exact: true }).click();
  await expect(receipt).toBeVisible();
  await expect(first).toBeChecked();
  await expect(second).not.toBeChecked();
  await expect(second).toBeDisabled();
  const updated = await db.tai_san.findMany({
    where: { company_id: company.id },
    select: { ghi_chu: true },
    orderBy: { id: "asc" },
  });
  expect(updated.map((a) => a.ghi_chu)).toEqual(["Đã kiểm kê", null]);
});
