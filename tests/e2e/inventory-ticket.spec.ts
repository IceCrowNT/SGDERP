import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { signAccount } from "../helpers/account-fixture";
const db = new PrismaClient();
test.afterAll(async () => db.$disconnect());
test("workflow completion hides materials and leaves old requests out of inventory", async ({ page, context }) => {
  expect(new URL(process.env.DATABASE_URL!).pathname).toMatch(/^\/sdg_assets_test_\d+$/);
  const c = await db.cong_ty.create({ data: { ten_cong_ty: `Ticket IT ${randomUUID()}` } });
  const dept = await db.phong_ban.create({ data: { company_id: c.id, ma_phong_ban: "KD", ten_phong_ban: "Phòng Kinh doanh" } });
  const person = await db.nhan_su.create({ data: { company_id: c.id, department_id: dept.id, ho_ten: "IT xử lý", tinh_trang_lam_viec: "ACTIVE" } });
  const grants = await db.quyen.findMany({ where: { OR: [{ phan_he: "WORKFLOW", hanh_dong: { in: ["VIEW", "EXECUTE"] } }, { phan_he: "INVENTORY", hanh_dong: "MANAGE" }] } });
  const role = await db.vai_tro.create({ data: { company_id: c.id, ma_vai_tro: "IT", ten_vai_tro: "IT", danh_sach_quyen: { create: grants.map(g => ({ permission_id: g.id })) } } });
  const account = await db.tai_khoan.create({ data: { company_id: c.id, employee_id: person.id, ten_dang_nhap: `ticket-${randomUUID()}`, ten_hien_thi: "IT", mat_khau_bam: "disabled", danh_sach_vai_tro: { create: { role_id: role.id } } } });
  const category = await db.loai_vat_tu.create({ data: { company_id: c.id, ma_loai: "MUC", ten_loai: "Mực in", hang_muc: "TIEU_HAO" } });
  const item = await db.mat_hang_vat_tu.create({ data: { company_id: c.id, ten_mat_hang: "Mực 140g", don_vi_tinh: "lọ", loai_vat_tu_id: category.id } });
  await db.giao_dich_vat_tu.create({ data: { company_id: c.id, mat_hang_vat_tu_id: item.id, loai_giao_dich: "NHAP", so_luong: 20, account_id: account.id, request_id: randomUUID() } });
  const template = await db.mau_quy_trinh.create({ data: { company_id: c.id, ma: "SUPPORT", ten: "Hỗ trợ IT", tai_khoan_tao_id: account.id } });
  const step = await db.buoc_mau_quy_trinh.create({ data: { company_id: c.id, mau_quy_trinh_id: template.id, thu_tu: 1, ten: "IT xử lý", loai_buoc: "TASK", cach_chon_nguoi: "SPECIFIC_EMPLOYEE", nguoi_chi_dinh_id: person.id } });
  await db.mau_quy_trinh.update({ where: { id: template.id }, data: { trang_thai: "PUBLISHED" } });
  const ticket = await db.ho_so_quy_trinh.create({ data: { company_id: c.id, mau_quy_trinh_id: template.id, tieu_de: "Đổ mực phòng Kinh doanh", noi_dung: "Máy in hết mực", nguoi_gui_id: person.id, phong_nguoi_gui_id: dept.id, tai_khoan_tao_id: account.id, trang_thai: "IN_PROGRESS" } });
  await db.buoc_xu_ly_quy_trinh.create({ data: { company_id: c.id, mau_quy_trinh_id: template.id, ho_so_quy_trinh_id: ticket.id, buoc_mau_quy_trinh_id: step.id, nguoi_duoc_giao_id: person.id, trang_thai: "PENDING", thoi_diem_bat_dau: new Date() } });
  const line = await db.dong_vat_tu_quy_trinh.create({ data: {
    company_id: c.id, ho_so_quy_trinh_id: ticket.id, mat_hang_vat_tu_id: item.id, phong_ban_nhan_id: dept.id, so_luong: 2,
  } });

  await signAccount(context, account);
  await page.goto(`/workflows/${ticket.id}`);
  const complete = page.getByRole("button", { name: "Hoàn tất công việc", exact: true });
  await expect(complete).toBeEnabled();
  const materials = page.getByRole("region", { name: "Vật tư sử dụng" });
  await expect(materials).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sửa vật tư" })).toHaveCount(0);
  await complete.click();
  await page.getByRole("region", { name: "Xác nhận thao tác", exact: true }).getByRole("button", { name: "Hoàn tất công việc", exact: true }).click();
  await expect.poll(async () => (await db.ho_so_quy_trinh.findUniqueOrThrow({ where: { id: ticket.id } })).trang_thai).toBe("COMPLETED");
  await page.reload();
  await expect(page.getByRole("heading", { name: ticket.tieu_de })).toBeVisible();
  await expect(materials).toHaveCount(0);
  expect(await db.giao_dich_vat_tu.count({ where: { mat_hang_vat_tu_id: item.id } })).toBe(1);
  expect(await db.dong_vat_tu_quy_trinh.findUniqueOrThrow({ where: { id: line.id } })).toEqual(line);
});
