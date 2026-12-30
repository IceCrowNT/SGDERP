import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { signAccount } from "../helpers/account-fixture";
import { defaultRole } from "../../src/lib/account-defaults";

const database = new URL(process.env.DATABASE_URL ?? "postgresql://localhost/none");
test.skip(!/^\/dntt_m2_test_\d+$/.test(database.pathname), "Chỉ chạy trên DB kiểm thử ĐNTT.");
const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

test("lưu, sửa bảng kê và trình đúng ĐNTT ngay trong khung chat đã mở lại", async ({ page, context }) => {
  test.setTimeout(120_000);
  const nonce = randomUUID();
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Kiểm thử chat kế toán" } });
  const department = await db.phong_ban.create({
    data: { company_id: company.id, ma_phong_ban: "HC", ten_phong_ban: "Hành chính" },
  });
  const employee = await db.nhan_su.create({
    data: { company_id: company.id, ho_ten: "Nhân viên QA", department_id: department.id, tinh_trang_lam_viec: "ACTIVE" },
  });
  const head = await db.nhan_su.create({
    data: { company_id: company.id, ho_ten: "Trưởng phòng QA", department_id: department.id, tinh_trang_lam_viec: "ACTIVE" },
  });
  const recipient = await db.tai_khoan.create({
    data: { company_id: company.id, employee_id: head.id, ten_hien_thi: head.ho_ten, ten_dang_nhap: `tp-${nonce}`, mat_khau_bam: "disabled-for-login" },
  });
  await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: head.id } });
  const account = await db.tai_khoan.create({
    data: {
      company_id: company.id,
      employee_id: employee.id,
      ten_dang_nhap: `qa-${nonce}`,
      ten_hien_thi: "Kế toán QA",
      danh_sach_vai_tro: { create: { role_id: await defaultRole(db, company.id) } },
      mat_khau_bam: "disabled-for-login",
    },
  });
  const sop = await db.sop_ke_toan.create({
    data: {
      ma: "TT",
      ten: "Chi phí văn phòng",
      company_id: company.id,
      trang_thai: "DA_PHAT_HANH",
      loai_nghiep_vu: "THANH_TOAN",
    },
  });
  const thread = await db.hoi_thoai_ai.create({
    data: { company_id: company.id, account_id: account.id, tieu_de: "Lập đề nghị thanh toán" },
  });
  const turn = { company_id: company.id, hoi_thoai_id: thread.id, ma_yeu_cau: nonce, trang_thai: "HOAN_TAT" };
  await db.tin_nhan_ai.createMany({
    data: [
      { ...turn, vai_tro: "NGUOI_DUNG", noi_dung: "Lập đề nghị thanh toán 900.000 đồng cho 2 dây HDMI" },
      {
        ...turn,
        vai_tro: "TRO_LY",
        noi_dung: "Rà soát phiếu.",
        du_lieu_kem_theo: {
          version: 1,
          ngu_canh: [{ tool: "prepare_payment_draft", filters: {}, references: [] }],
          extensionCard: {
            domain: "payment",
            title: "Lập đề nghị thanh toán",
            data: {
              mode: "draft",
              fileIds: [],
              files: [],
              description: "Mua 2 dây HDMI",
              amount: 900000,
              notice: "",
              reading: {
                description: "Mua 2 dây HDMI",
                lines: [],
                sopId: sop.id,
                supplier: "",
                bank: null,
                ambiguous: false,
              },
            },
          },
        },
      },
    ],
  });

  await signAccount(context, account);
  await page.goto(`/?aiChat=${thread.id}`);
  const open = page.getByRole("button", { name: "Xem chi tiết", exact: true });
  await open.click();
  await expect(page.getByLabel("Số tiền đề nghị thanh toán (đồng)")).toHaveValue("900.000");
  await expect(page.getByRole("combobox", { name: "Nghiệp vụ thanh toán (SOP)" })).toContainText(sop.ten);
  await page.getByRole("button", { name: "Lưu nháp", exact: true }).click();
  const panel = page.getByRole("complementary", { name: /cạnh chat$/ });
  const slip = panel.getByRole("article", { name: "Phiếu đề nghị thanh toán" });
  const send = panel.getByRole("button", { name: "Xác nhận và gửi trưởng phòng" });
  const inChat = page.getByRole("log", { name: "Nội dung trao đổi với AI" });
  await expect(slip).toBeVisible();
  const draft = await db.de_nghi_ke_toan.findFirstOrThrow({ where: { company_id: company.id } });
  await expect(inChat.getByText(`Đã lưu nháp ${draft.ma}.`, { exact: true })).toBeVisible();
  await expect(slip).toContainText(draft.ma);
  await expect(send).toBeDisabled();
  await expect(send).toBeInViewport();
  expect(draft.trang_thai).toBe("NHAP");
  await page.reload();
  const reopen = inChat.getByRole("button", { name: "Mở phiếu", exact: true });
  await reopen.click();
  await expect(slip).toContainText(draft.ma);
  await expect(send).toBeDisabled();

  await panel.getByRole("button", { name: "Chỉnh sửa", exact: true }).click();
  await panel.getByText("Bổ sung bảng kê thủ công", { exact: true }).click();
  await panel.getByRole("button", { name: "Thêm dòng" }).click();
  const lines = panel.getByRole("table", { name: "Bảng kê thanh toán" });
  await lines.getByLabel("Diễn giải").fill("Mua 2 dây HDMI");
  await lines.getByLabel("Số tiền (đồng)").fill("900000");
  await lines.getByLabel("Số chứng từ").fill("HD-12");
  await lines.getByRole("textbox", { name: "Ngày chứng từ", exact: true }).fill("15/12/2026");
  // Mô phỏng riêng bước trích nội dung bằng AI. Bản ảnh được tải lên, lưu và đọc lại qua ERP.
  await page.route("**/api/accounting/requests/read-invoices", route => route.fulfill({
    json: { data: { description: "", lines: [], sopId: null, supplier: "", bank: null, ambiguous: false } },
  }));
  await panel.getByLabel("Chọn tệp chứng từ").setInputFiles({
    name: "hoa-don.png", mimeType: "image/png",
    buffer: await readFile(path.join(process.cwd(), "public", "logo.png")),
  });
  await panel.getByRole("button", { name: "Lưu nháp", exact: true }).click();
  await expect(slip.getByRole("row").filter({ hasText: "HD-12" })).toContainText("15/12/2026");
  await panel.getByRole("region", { name: "hoa-don.png" }).scrollIntoViewIfNeeded();
  const invoice = panel.getByRole("img", { name: "hoa-don.png" });
  await expect.poll(() => invoice.evaluate((image: HTMLImageElement) => image.naturalWidth), { timeout: 45_000 }).toBeGreaterThan(0);
  await expect(send).toBeEnabled();
  expect((await db.de_nghi_ke_toan.findUniqueOrThrow({ where: { id: draft.id } })).trang_thai).toBe("NHAP");
  await send.click();
  await expect(panel).toContainText("Chờ trưởng phòng ban", { timeout: 20_000 });
  await expect(send).toHaveCount(0);
  await expect(page).toHaveURL(url => url.pathname === "/" && url.searchParams.get("aiChat") === String(thread.id));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await reopen.click();
  await expect(panel).toContainText("Chờ trưởng phòng ban");
  await expect(slip).toContainText(draft.ma);
  await expect(slip).toBeVisible();
  await expect(send).toHaveCount(0);
  expect(await db.de_nghi_ke_toan.count({ where: { company_id: company.id } })).toBe(1);
  expect(await db.luot_duyet_de_nghi.count({ where: { de_nghi_id: draft.id, quyet_dinh: "SUBMIT" } })).toBe(1);
  expect(await db.thong_bao_cong_viec.count({ where: { de_nghi_ke_toan_id: draft.id, tai_khoan_nhan_id: recipient.id } })).toBe(1);
});
