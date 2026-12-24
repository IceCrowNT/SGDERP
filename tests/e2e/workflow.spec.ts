import { test, expect, type Locator, type Page, type Request } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { PDFDocument } from "pdf-lib";
import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { signAccount } from "../helpers/account-fixture";
import { parallelDiagram } from "../helpers/workflow-parallel";
import { diagramFromSteps, diagramSchema } from "../../src/lib/workflow-diagram";
import designs from "../../src/lib/workflow-samples.json";
const db = new PrismaClient();
const run = randomUUID().slice(0, 8);
test.describe.configure({ mode: "serial" });
type Account = Awaited<ReturnType<typeof db.tai_khoan.create>>;
let company: number,
  foreignCompany: number,
  department: number,
  otherDepartment: number,
  manager: Account,
  coordinator: Account,
  requester: Account,
  head: Account,
  it: Account,
  outsider: Account,
  sibling: Account,
  foreign: Account;
let templateId: number,
  actReq: Request,
  draftReq: Request,
  templateReq: Request,
  changeReq: Request;
const isAction = (r: Request) =>
  r.method() === "POST" && Boolean(r.headers()["next-action"]) && r.postData()?.startsWith("[{") === true;
async function replay(page: Page, req: Request, input: unknown) {
  return (
    await page.request.post(new URL(req.url()).pathname, {
      headers: {
        "Next-Action": req.headers()["next-action"],
        "Content-Type": req.headers()["content-type"],
      },
      data: JSON.stringify([input]),
    })
  ).text();
}
async function role(code: string, actions: string[], tenant = company) {
  const perms = await db.quyen.findMany({
    where: {
      OR: [
        ...actions.map((hanh_dong) => ({ phan_he: "WORKFLOW", hanh_dong })),
        ...(code === "MANAGER"
          ? [
              { phan_he: "ROLES", hanh_dong: "MANAGE" },
              { phan_he: "ACCOUNTS", hanh_dong: "MANAGE" },
            ]
          : []),
      ],
    },
  });
  return db.vai_tro.create({
    data: {
      company_id: tenant,
      ma_vai_tro: code,
      ten_vai_tro: code,
      danh_sach_quyen: {
        create: perms.map((p) => ({ permission_id: p.id })),
      },
    },
  });
}
async function account(
  name: string,
  actions: string[],
  personId?: number,
  tenant = company,
) {
  const r = await role(name, actions, tenant);
  return db.tai_khoan.create({
    data: {
      company_id: tenant,
      employee_id: personId,
      ten_dang_nhap: `wf-${run}-${name}`,
      ten_hien_thi: name,
      mat_khau_bam: "test-disabled",
      danh_sach_vai_tro: { create: { role_id: r.id } },
    },
  });
}
async function person(
  name: string,
  tenant = company,
  dept: number | null = department,
) {
  return db.nhan_su.create({
    data: {
      company_id: tenant,
      department_id: dept,
      ho_ten: name,
      tinh_trang_lam_viec: "ACTIVE",
    },
  });
}
async function as(page: Page, a: Account) {
  await signAccount(page.context(), a);
}
async function command(
  page: Page,
  id: number,
  cmd: string,
  extra: Record<string, unknown> = {},
) {
  const r = await db.ho_so_quy_trinh.findUniqueOrThrow({
    where: { id: id },
    include: { danh_sach_buoc: true },
  });
  const step = r.danh_sach_buoc.find((b) =>
    ["PENDING", "BLOCKED"].includes(b.trang_thai),
  );
  return replay(page, actReq, {
    id,
    version: r.updated_at.toISOString(),
    command: cmd,
    stepId: step?.id,
    reason: "Kiểm thử quy trình",
    ...extra,
  });
}
async function draft(page: Page, title: string, tid = templateId) {
  await as(page, requester);
  expect(
    await replay(page, draftReq, {
      templateId: tid,
      title,
      content: "Nội dung thử nghiệm",
    }),
  ).toContain('"success":true');
  return db.ho_so_quy_trinh.findFirstOrThrow({
    where: { company_id: company, tieu_de: title },
  });
}
async function choose(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: false }).click();
}
async function positionsFromStart(canvas: Locator) {
  return canvas.locator("[data-workflow-node]").evaluateAll(elements => {
    const start = elements.find(el => (el as HTMLElement).dataset.workflowNode === "start") as HTMLElement | undefined;
    if (!start) return {};
    return Object.fromEntries(elements.map(el => {
      const box = el as HTMLElement;
      return [box.dataset.workflowNode!, { x: box.offsetLeft - start.offsetLeft, y: box.offsetTop - start.offsetTop }];
    })) as Record<string, { x: number; y: number }>;
  });
}
test.beforeAll(async () => {
  company = (
    await db.cong_ty.create({ data: { ten_cong_ty: `WORKFLOW TEST ${run}` } })
  ).id;
  foreignCompany = (
    await db.cong_ty.create({
      data: { ten_cong_ty: `WORKFLOW FOREIGN ${run}` },
    })
  ).id;
  department = (
    await db.phong_ban.create({
      data: {
        company_id: company,
        ma_phong_ban: "TEST",
        ten_phong_ban: "Phòng thử nghiệm",
      },
    })
  ).id;
  otherDepartment = (
    await db.phong_ban.create({
      data: {
        company_id: company,
        ma_phong_ban: "OTHER",
        ten_phong_ban: "Phòng mới",
      },
    })
  ).id;
  manager = await account("MANAGER", ["MANAGE"]);
  coordinator = await account("COORDINATOR", ["MANAGE"]);
  requester = await account(
    "REQUESTER",
    ["VIEW", "CREATE", "EXECUTE"],
    (await person("Người gửi thử nghiệm")).id,
  );
  head = await account(
    "HEAD",
    ["VIEW", "APPROVE"],
    (await person("Trưởng phòng thử nghiệm")).id,
  );
  it = await account(
    "IT",
    ["VIEW", "EXECUTE"],
    (await person("IT thử nghiệm")).id,
  );
  outsider = await account(
    "OUTSIDER",
    ["VIEW", "APPROVE"],
    (await person("Người duyệt khác")).id,
  );
  sibling = await account(
    "SECOND_ACCOUNT",
    ["VIEW", "CREATE", "APPROVE"],
    requester.employee_id!,
  );
  foreign = await account(
    "FOREIGN",
    ["VIEW", "MANAGE"],
    undefined,
    foreignCompany,
  );
  await db.phong_ban.update({
    where: { id: department },
    data: { nguoi_phu_trach_id: head.employee_id },
  });
});
test.afterAll(async () => {
  // Only isolated fixture tenants; local transaction disables immutable-history triggers for cleanup.
  if (company) {
    const files = await db.tep_quy_trinh.findMany({ where: { company_id: company }, select: { khoa_luu_tru: true } });
    const directory = path.join(process.env.WORKFLOW_DOCUMENT_STORAGE_DIR || "var/workflow-documents", String(company));
    for (const file of files) {
      await rm(path.join(directory, "attachments", file.khoa_luu_tru), { force: true });
      await rm(path.join(directory, "attachment-prints", file.khoa_luu_tru), { recursive: true, force: true });
    }
  }
  if (company)
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "SET LOCAL session_replication_role = replica",
      );
      const records = await tx.ho_so_quy_trinh.findMany({
        where: { company_id: { in: [company, foreignCompany] } }, select: { id: true },
      });
      await tx.thong_bao_cong_viec.deleteMany({
        where: { ho_so_quy_trinh_id: { in: records.map(record => record.id) } },
      });
      await tx.lich_su_quy_trinh.deleteMany({
        where: { company_id: { in: [company, foreignCompany] } },
      });
      await tx.tep_quy_trinh.deleteMany({ where: { company_id: company } });
      await tx.buoc_xu_ly_quy_trinh.deleteMany({
        where: { company_id: { in: [company, foreignCompany] } },
      });
      await tx.nhanh_song_song.deleteMany({ where: { company_id: company } });
      await tx.luot_song_song.deleteMany({ where: { company_id: company } });
      await tx.ho_so_quy_trinh.deleteMany({
        where: { company_id: { in: [company, foreignCompany] } },
      });
      await tx.buoc_mau_quy_trinh.deleteMany({
        where: { company_id: { in: [company, foreignCompany] } },
      });
      await tx.mau_quy_trinh.deleteMany({
        where: { company_id: { in: [company, foreignCompany] } },
      });
      await tx.nhat_ky_hoat_dong.deleteMany({
        where: { company_id: { in: [company, foreignCompany] } },
      });
      const accs = await tx.tai_khoan.findMany({
        where: { company_id: { in: [company, foreignCompany] } },
        select: { id: true },
      });
      const roles = await tx.vai_tro.findMany({
        where: { company_id: { in: [company, foreignCompany] } },
        select: { id: true },
      });
      await tx.tai_khoan_vai_tro.deleteMany({
        where: { account_id: { in: accs.map((a) => a.id) } },
      });
      await tx.vai_tro_quyen.deleteMany({
        where: { role_id: { in: roles.map((a) => a.id) } },
      });
      await tx.tai_khoan.deleteMany({
        where: { company_id: { in: [company, foreignCompany] } },
      });
      await tx.nhan_su.deleteMany({
        where: { company_id: { in: [company, foreignCompany] } },
      });
      await tx.phong_ban.deleteMany({
        where: { company_id: { in: [company, foreignCompany] } },
      });
      await tx.vai_tro.deleteMany({
        where: { company_id: { in: [company, foreignCompany] } },
      });
      await tx.cong_ty.deleteMany({
        where: { id: { in: [company, foreignCompany] } },
      });
    });
  await db.$disconnect();
});
test("điều phối hồ sơ không có công cụ thiết kế mẫu của quản trị hệ thống", async ({ page }) => {
  await as(page, coordinator);
  await page.goto("/workflows");
  await expect(page.getByRole("button", { name: "Điều phối", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Mẫu quy trình", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Tạo mẫu/ })).toHaveCount(0);
});

test("di chuyển node, mô phỏng và nhập lại đầu ra từ tệp thiết kế", async ({ page }) => {
  await as(page, manager);
  await page.goto("/workflows");
  await page.getByRole("tab", { name: "Mẫu quy trình", exact: true }).click();
  await page.getByRole("button", { name: /^Tạo mẫu(?: đầu tiên)?$/ }).click();
  await page.getByRole("button", { name: "Thông tin mẫu", exact: true }).click();
  await page.getByLabel("Mã mẫu", { exact: true }).fill("VISUAL_QA");
  await page.keyboard.press("Escape");
  await page.getByLabel("Tên mẫu", { exact: true }).fill("Bàn giao thiết bị");
  const handle = page.getByRole("button", { name: "Di chuyển Duyệt yêu cầu bằng phím mũi tên" });
  const position = () => handle.evaluate(el => el.parentElement!.style.left);
  const before = await position();
  await handle.scrollIntoViewIfNeeded();
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 48, box.y + box.height / 2 + 24, { steps: 4 });
  await page.mouse.up();
  await expect.poll(position).not.toBe(before);
  await page.getByRole("button", { name: "Hoàn tác", exact: true }).click();
  await expect.poll(position).toBe(before);
  const step = page.getByRole("button", { name: "Chọn bước Duyệt yêu cầu", exact: true });
  await step.dblclick();
  const inlineName = page.getByRole("textbox", { name: "Sửa tên ngay trên khối" });
  await inlineName.fill("Kiểm tra yêu cầu");
  await inlineName.press("Enter");
  await expect(page.getByRole("button", { name: "Chọn bước Kiểm tra yêu cầu", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Hoàn tác", exact: true }).click();
  const body = (await step.boundingBox())!;
  await page.mouse.move(body.x + body.width / 2, body.y + body.height / 2);
  await page.mouse.down();
  await page.mouse.move(body.x + body.width / 2 + 32, body.y + body.height / 2 + 16, { steps: 5 });
  await page.mouse.up();
  await expect.poll(position).not.toBe(before);
  await page.getByRole("button", { name: "Hoàn tác", exact: true }).click();
  await page.getByRole("button", { name: "Thêm khối Kết thúc", exact: true }).click();
  const canvas = page.getByRole("region", { name: "Vùng vẽ sơ đồ" });
  await page.getByRole("textbox", { name: "Tên bước", exact: true }).fill("Trả hồ sơ");
  await page.getByRole("button", { name: "Đóng thuộc tính bước" }).click();
  await canvas.getByRole("button", { name: "Nối từ bước Duyệt yêu cầu" }).dragTo(
    canvas.getByRole("button", { name: "Chọn bước Trả hồ sơ" }),
  );
  await expect(page.getByRole("textbox", { name: "Nhãn đường nối đến Trả hồ sơ" })).not.toHaveValue("");
  await page.getByRole("button", { name: "Đóng thuộc tính bước" }).click();
  await canvas.getByRole("button", { name: "Chọn bước Trả hồ sơ" }).click();
  await page.getByRole("button", { name: "Xóa bước đang chọn" }).click();
  await page.getByRole("button", { name: "Chọn bước Duyệt yêu cầu" }).click();
  await page.getByLabel("Đầu ra", { exact: true }).fill("Biên bản đã ký");
  const formEditor = page.getByRole("region", { name: "Biểu mẫu tại bước" });
  for (const label of ["Số phiếu", "Nhận xét"]) {
    await formEditor.getByLabel("Tên trường mới").fill(label);
    await formEditor.getByRole("button", { name: "Thêm trường", exact: true }).click();
  }
  const comments = formEditor.getByRole("group", { name: "Nhận xét", exact: true });
  await comments.getByRole("combobox").click();
  await page.getByRole("option", { name: "Văn bản nhiều dòng" }).click();
  await comments.getByRole("checkbox", { name: "Bắt buộc nhập" }).check();
  await comments.getByRole("button", { name: "Đưa Nhận xét lên" }).click();
  await comments.getByLabel("Tên trường", { exact: true }).fill("Ý kiến duyệt");
  await page.getByRole("button", { name: "Kiểm tra", exact: true }).click();
  await expect(page.getByText("Sơ đồ hợp lệ.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Mô phỏng", exact: true }).click();
  const preview = page.getByRole("complementary", { name: "Mô phỏng", exact: true });
  await preview.getByRole("button").first().click();
  await expect(preview.getByRole("heading", { name: "Duyệt yêu cầu" })).toBeVisible();
  await preview.getByRole("button", { name: /Kết thúc$/ }).click();
  await expect(preview.getByRole("heading", { name: "Kết thúc" })).toBeVisible();
  await page.getByRole("button", { name: "Thoát mô phỏng" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tùy chọn mẫu" }).click();
  await page.getByRole("menuitem", { name: "Xuất thiết kế" }).click();
  const file = await download;
  const buffer = await readFile((await file.path())!);
  const exported = diagramSchema.parse(JSON.parse(buffer.toString()).diagram);
  expect(exported.nodes.find(node => node.kind === "APPROVAL")?.formFields).toEqual([
    { key: "nhan_xet", label: "Ý kiến duyệt", type: "textarea", required: true },
    { key: "so_phieu", label: "Số phiếu", type: "text", required: false },
  ]);
  await page.getByLabel("Tên mẫu", { exact: true }).fill("Đổi tên khi chưa nhập");
  page.once("dialog", dialog => dialog.accept());
  await page.locator('input[type="file"]').setInputFiles({
    name: file.suggestedFilename(), mimeType: "application/json", buffer,
  });
  await expect(page.getByLabel("Tên mẫu", { exact: true })).toHaveValue("Bàn giao thiết bị");
  await page.getByRole("button", { name: "Chọn bước Duyệt yêu cầu" }).click();
  await expect(page.getByLabel("Đầu ra", { exact: true })).toHaveValue("Biên bản đã ký");
  await expect(formEditor.getByRole("group", { name: "Ý kiến duyệt" }).getByRole("checkbox")).toBeChecked();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Lưu mẫu nháp" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await db.mau_quy_trinh.count({ where: { company_id: company, ma: "VISUAL_QA" } })).toBe(1);
});

test("bốn ô chữ ký QR của đề nghị thanh toán ghi nhận từng tài khoản sau xác nhận", async ({ page }) => {
  test.setTimeout(180000);
  const sample = designs.find(design => design.code === "QT_DE_NGHI_THANH_TOAN")!;
  const diagram = diagramSchema.parse(sample.diagram);
  const accountant = outsider;
  const director = await account("DIRECTOR_QR", ["VIEW", "APPROVE"], (await person("Giám đốc thử nghiệm")).id);
  diagram.nodes.find(node => node.id === "accountant")!.employeeId = accountant.employee_id;
  diagram.nodes.find(node => node.id === "director")!.employeeId = director.employee_id;
  const template = await db.mau_quy_trinh.create({ data: {
    ma: sample.code, ten: sample.name, so_do: diagram, company_id: company, tai_khoan_tao_id: manager.id,
  } });
  await as(page, manager);
  await page.goto(`/workflows?template=${template.id}`);
  await page.locator(`#workflow-template-${template.id}`).getByRole("button", { name: "Phát hành v1", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const record = await db.ho_so_quy_trinh.create({ data: {
    company_id: company, mau_quy_trinh_id: template.id, tieu_de: "Thanh toán tiền xe", noi_dung: "",
    tai_khoan_tao_id: requester.id, nguoi_gui_id: requester.employee_id!, phong_nguoi_gui_id: department,
    du_lieu_khoi_tao: { nguoi_thu_huong: "Đơn vị vận tải", noi_dung: "Tiền xe", so_tien: "500.000 VND", hinh_thuc: "Tiền mặt" },
  } });
  const url = `/workflows/${record.id}`;
  const signatures = page.getByRole("region", { name: "Chữ ký xác nhận" });
  const confirm = page.getByRole("region", { name: "Xác nhận thao tác" });
  await as(page, requester);
  await page.goto(url);
  await expect(signatures.getByText("Chưa ký", { exact: true })).toHaveCount(4);
  await page.getByRole("button", { name: "Gửi hồ sơ", exact: true }).click();
  await confirm.getByRole("button", { name: "Gửi hồ sơ", exact: true }).click();
  await expect(page.getByRole("button", { name: "Ký xác nhận", exact: true })).toBeVisible();
  const accounts = [requester, head, accountant, director];
  for (const [index, actor] of accounts.entries()) {
    await as(page, actor);
    await page.goto(url);
    const sign = page.getByRole("button", { name: "Ký xác nhận", exact: true });
    await sign.click();
    await expect(confirm.getByText(/phiếu sẽ ghi QR nhân sự/)).toBeVisible();
    await expect(signatures.getByText(`Đã ký ${index}/4`)).toBeVisible();
    await confirm.getByRole("button", { name: "Ký xác nhận", exact: true }).click();
    await expect(signatures.getByText(`Đã ký ${index + 1}/4`)).toBeVisible();
    const slot = signatures.getByRole("listitem").nth(index);
    await expect(slot.getByRole("link")).toHaveAttribute("href", `/employees?employeeId=${actor.employee_id}`);
    await expect(slot.getByRole("img")).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Đề nghị đã được duyệt" }).first()).toBeVisible();
  const events = await db.lich_su_quy_trinh.findMany({
    where: { ho_so_quy_trinh_id: record.id, chi_tiet: { path: ["qrSignature"], equals: true } }, orderBy: { id: "asc" },
  });
  expect(events.map(event => event.tai_khoan_thao_tac_id)).toEqual(accounts.map(actor => actor.id));
});

test("đính kèm ở hồ sơ nháp và đúng lượt, mở bản PDF có QR và tải bản gốc", async ({ page }) => {
  test.setTimeout(120000);
  const template = await db.mau_quy_trinh.create({ data: {
    ma: "QR_TEP", ten: "Thử tài liệu có QR", company_id: company, tai_khoan_tao_id: manager.id,
    danh_sach_buoc: { create: {
      thu_tu: 1, ten: "Trưởng phòng kiểm tra", loai_buoc: "APPROVAL", cach_chon_nguoi: "REQUESTER_DEPARTMENT_HEAD",
    } },
  } });
  await db.mau_quy_trinh.update({ where: { id: template.id }, data: { trang_thai: "PUBLISHED", thoi_diem_phat_hanh: new Date() } });
  const record = await db.ho_so_quy_trinh.create({ data: {
    company_id: company, mau_quy_trinh_id: template.id, tieu_de: "Phiếu thử tài liệu", noi_dung: "Đính kèm biên bản",
    tai_khoan_tao_id: requester.id, nguoi_gui_id: requester.employee_id!, phong_nguoi_gui_id: department,
  } });
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Trang 1");
  pdf.addPage().drawText("Trang 2");
  const buffer = Buffer.from(await pdf.save());
  const url = `/workflows/${record.id}`;
  await as(page, requester);
  await page.goto(url);
  const form = page.getByRole("form", { name: "Đính kèm tài liệu" });
  const upload = async (label: string, name: string) => {
    await form.getByLabel(label).setInputFiles({ name, mimeType: "application/pdf", buffer });
    await form.getByRole("button", { name: "Đính kèm", exact: true }).click();
    await expect(page.getByText(name, { exact: true })).toBeVisible({ timeout: 30000 });
  };
  await upload("Đính kèm vào hồ sơ nháp", "chung-tu.pdf");
  const preview = await page.getByRole("link", { name: /Xem bản in có QR/ }).getAttribute("href");
  const print = await page.request.get(preview!);
  expect(print.headers()["content-disposition"]).toContain("inline");
  expect((await PDFDocument.load(await print.body())).getPageCount()).toBe(2);
  const copy = await page.request.get(`${preview}?download=1`);
  expect(copy.headers()["content-disposition"]).toContain("attachment");
  expect(await copy.body()).toEqual(await print.body());
  const original = await page.request.get(`${preview}?original=1`);
  expect(await original.body()).toEqual(buffer);
  expect(await print.body()).not.toEqual(buffer);
  await page.getByRole("button", { name: "Gửi hồ sơ", exact: true }).click();
  await page.getByRole("region", { name: "Xác nhận thao tác" }).getByRole("button", { name: "Gửi hồ sơ" }).click();
  await expect(form).toHaveCount(0);
  await as(page, head);
  await page.goto(url);
  await upload("Đính kèm vào bước “Trưởng phòng kiểm tra”", "xac-nhan.pdf");
  const attached = await db.tep_quy_trinh.findMany({ where: { ho_so_quy_trinh_id: record.id }, orderBy: { id: "asc" } });
  expect(attached.map(row => row.buoc_xu_ly_quy_trinh_id)).toEqual([null, expect.any(Number)]);
  await as(page, foreign);
  expect((await page.request.get(preview!)).ok()).toBe(false);
  expect((await page.request.get(`${preview}?original=1`)).ok()).toBe(false);
});

test("biểu mẫu văn bản lưu dở, kiểm tra khi nộp và giữ kết quả từng lượt", async ({ page }) => {
  test.setTimeout(120000);
  const diagram = diagramFromSteps([
    { kind: "TASK", name: "Đặt xe", instructions: "", assignment: "REQUESTER", employeeId: null },
    { kind: "APPROVAL", name: "Xác nhận chuyến", instructions: "", assignment: "REQUESTER_DEPARTMENT_HEAD", employeeId: null },
  ]);
  const [start, task, approval] = diagram.nodes;
  start.formFields = [
    { key: "diem_don", label: "Điểm đón", type: "text", required: true },
    { key: "dien_thoai", label: "Điện thoại liên hệ", type: "text", required: false },
  ];
  task.formFields = [{ key: "ma_chuyen", label: "Mã chuyến", type: "text", required: true }];
  approval.formFields = [{ key: "ket_qua", label: "Kết quả kiểm tra", type: "textarea", required: true }];
  diagram.edges.push({ id: "bo_sung", from: approval.id, to: task.id, label: "Trả bổ sung",
    skipRequiredFields: true, requiredNoteLabel: "Lý do bổ sung" });
  const template = await db.mau_quy_trinh.create({ data: {
    ma: "FORM_TAXI", ten: "Đặt xe theo biểu mẫu", so_do: diagram, tai_khoan_tao_id: manager.id, company_id: company,
  } });
  await as(page, manager);
  await page.goto(`/workflows?template=${template.id}`);
  await page.locator(`#workflow-template-${template.id}`).getByRole("button", { name: "Phát hành v1", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await as(page, requester);
  await page.goto("/workflows");
  await page.getByRole("button", { name: "Tạo hồ sơ", exact: true }).click();
  await choose(page, "Mẫu quy trình", template.ten);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Tiêu đề yêu cầu", { exact: true }).fill("Đặt xe hai chiều");
  await dialog.getByLabel("Điện thoại liên hệ", { exact: true }).fill("0900000001");
  await dialog.getByRole("button", { name: "Lưu hồ sơ nháp" }).click();
  await expect(page).toHaveURL(/\/workflows\/\d+$/, { timeout: 60000 });
  const url = page.url();
  const id = Number(url.split("/").at(-1));
  const work = page.getByRole("region", { name: "Xử lý hồ sơ", exact: true });
  const confirmation = work.getByRole("region", { name: "Xác nhận thao tác" });
  async function finish(label: string, note?: string) {
    await work.getByRole("button", { name: label, exact: true }).click();
    if (note) await confirmation.getByRole("textbox").fill(note);
    await confirmation.getByRole("button", { name: label, exact: true }).click();
    await expect(confirmation).toHaveCount(0);
  }
  await page.reload();
  await work.getByRole("button", { name: "Gửi hồ sơ", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Sửa hồ sơ nháp" })).toBeVisible();
  await expect(dialog.getByLabel("Điện thoại liên hệ", { exact: true })).toHaveValue("0900000001");
  await dialog.getByLabel("Điểm đón", { exact: true }).fill("Trụ sở Sao Đỏ");
  await dialog.getByRole("button", { name: "Lưu hồ sơ nháp" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Trụ sở Sao Đỏ", { exact: true })).toBeVisible();
  await finish("Gửi hồ sơ");

  const form = work.getByRole("form", { name: "Biểu mẫu của bước" });
  const trip = form.getByLabel("Mã chuyến", { exact: true });
  await work.getByRole("button", { name: "Hoàn tất công việc", exact: true }).click();
  await expect(form.getByText("Vui lòng nhập “Mã chuyến”.")).toBeVisible();
  await trip.fill("ML-0285");
  await form.getByRole("button", { name: "Lưu dở" }).click();
  const currentStep = () => db.buoc_xu_ly_quy_trinh.findFirstOrThrow({ where: { ho_so_quy_trinh_id: id, trang_thai: "PENDING" } });
  await expect.poll(async () => (await currentStep()).du_lieu_nhap).toEqual({ ma_chuyen: "ML-0285" });
  await page.reload();
  await expect(trip).toHaveValue("ML-0285");
  await finish("Hoàn tất công việc");
  await as(page, head);
  await page.goto(url);
  await expect(work.getByText("ML-0285", { exact: true })).toBeVisible();
  await finish("Trả bổ sung", "Đổi mã chuyến đi");
  await as(page, requester);
  await page.goto(url);
  await expect(trip).toHaveValue("");
  await trip.fill("ML-0310");
  await finish("Hoàn tất công việc");
  await as(page, head);
  await page.goto(url);
  await form.getByLabel("Kết quả kiểm tra", { exact: true }).fill("Đã kiểm tra\nĐủ thông tin.");
  await finish("Duyệt");
  await expect.poll(async () => (await db.ho_so_quy_trinh.findUniqueOrThrow({ where: { id } })).trang_thai).toBe("COMPLETED");
  const progress = page.getByRole("region", { name: "Tiến trình hồ sơ" });
  await progress.getByRole("tab", { name: "Lịch sử từng lượt", exact: true }).click();
  const taskVisits = progress.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Đặt xe", exact: true }) });
  await expect(taskVisits).toHaveCount(2);
  for (const [index, result] of ["ML-0285", "ML-0310"].entries()) {
    const visit = taskVisits.nth(index);
    await visit.getByText("Kết quả biểu mẫu", { exact: true }).click();
    await expect(visit.getByText(result, { exact: true })).toBeVisible();
  }
});

test("chọn một trong bốn cách phân công khi mở nháp và nhập thiết kế từng ghi tên nhân sự", async ({ page }) => {
  const diagram = diagramFromSteps([{
    name: "Bàn giao thiết bị", instructions: "", kind: "TASK", assignment: "SPECIFIC_EMPLOYEE", employeeId: null,
  }]);
  const legacy = {
    ...diagram,
    nodes: diagram.nodes.map(node => node.kind === "TASK"
      ? { ...node, assignment: "FORM_EMPLOYEE", assignmentField: "IT thử nghiệm" }
      : node),
  };
  const template = await db.mau_quy_trinh.create({ data: {
    company_id: company, ma: "LEGACY_ASSIGNEE", ten: "Mẫu bàn giao", tai_khoan_tao_id: manager.id, so_do: legacy,
  } });
  await as(page, manager);
  await page.goto("/workflows");
  await page.getByRole("tab", { name: "Mẫu quy trình", exact: true }).click();
  await page.getByRole("button", { name: "Mẫu bàn giao", exact: true }).click();
  await page.locator(`#workflow-template-${template.id}`).getByRole("button", { name: "Sửa bản nháp", exact: true }).click();
  const stepButton = page.getByRole("button", { name: "Chọn bước Bàn giao thiết bị", exact: true });
  await stepButton.click();
  const assignment = page.getByRole("combobox", { name: "Người xử lý", exact: true });
  const person = page.getByRole("combobox", { name: "Nhân sự cụ thể", exact: true });
  await expect(assignment).toHaveText("Nhân sự cụ thể");
  await expect(person).toHaveText("Chọn nhân sự");
  await expect(page.getByRole("textbox", { name: /Trường nhân sự trên phiếu/ })).toHaveCount(0);
  await assignment.click();
  await expect(page.getByRole("option")).toHaveText(["Người tạo đơn", "Quản lý người tạo đơn", "Nhân sự cụ thể", "Do bước trước chỉ định"]);
  await page.getByRole("option", { name: "Người tạo đơn", exact: true }).click();
  await expect(person).toHaveCount(0);
  await page.getByRole("button", { name: "Kiểm tra", exact: true }).click();
  await expect(page.getByText("Sơ đồ hợp lệ.", { exact: true })).toBeVisible();
  await choose(page, "Người xử lý", "Quản lý người tạo đơn");
  await expect(person).toHaveCount(0);
  await choose(page, "Người xử lý", "Do bước trước chỉ định");
  await expect(person).toHaveCount(0);
  await expect(page.getByText(/người xử lý bước trước chọn phòng ban/)).toBeVisible();
  await choose(page, "Người xử lý", "Nhân sự cụ thể");
  await choose(page, "Nhân sự cụ thể", "IT thử nghiệm");
  await expect(person).toContainText("IT thử nghiệm");
  page.once("dialog", dialog => dialog.accept());
  await page.locator('input[type="file"]').setInputFiles({
    name: "phan-cong-cu.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      format: "sdg-workflow-diagram", version: 1, code: template.ma, name: "Mẫu vừa nhập", description: "", diagram: legacy,
    })),
  });
  await expect(page.getByLabel("Tên mẫu", { exact: true })).toHaveValue("Mẫu vừa nhập");
  await stepButton.click();
  await expect(assignment).toHaveText("Nhân sự cụ thể");
  await expect(person).toHaveText("Chọn nhân sự");
  await choose(page, "Nhân sự cụ thể", "IT thử nghiệm");
  await page.getByRole("button", { name: "Lưu mẫu nháp", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const saved = await db.mau_quy_trinh.findUniqueOrThrow({ where: { id: template.id } });
  const step = diagramSchema.parse(saved.so_do).nodes.find(node => node.kind === "TASK");
  expect(step).toMatchObject({ assignment: "SPECIFIC_EMPLOYEE", employeeId: it.employee_id });
  expect(step).not.toHaveProperty("assignmentField");
});

test("bật ký QR riêng từng bước và mở lại mẫu đã lưu", async ({ page }) => {
  const diagram = diagramFromSteps([
    { name: "Lập phiếu", instructions: "", kind: "TASK", assignment: "REQUESTER", employeeId: null },
    { name: "Kiểm tra phiếu", instructions: "", kind: "APPROVAL", assignment: "REQUESTER_DEPARTMENT_HEAD", employeeId: null },
  ]);
  const template = await db.mau_quy_trinh.create({ data: {
    company_id: company, ma: "QR_CONFIG", ten: "Mẫu ký QR", tai_khoan_tao_id: manager.id, so_do: diagram,
  } });
  await as(page, manager);
  const edit = async () => {
    await page.goto("/workflows");
    await page.getByRole("tab", { name: "Mẫu quy trình", exact: true }).click();
    await page.getByRole("button", { name: template.ten, exact: true }).click();
    await page.locator(`#workflow-template-${template.id}`).getByRole("button", { name: "Sửa bản nháp", exact: true }).click();
  };
  const select = (name: string) => page.getByRole("button", { name: "Chọn bước " + name, exact: true }).click();
  const signature = page.getByRole("checkbox", { name: "Ký xác nhận bằng QR nhân sự", exact: true });
  await edit();
  await select("Bắt đầu");
  await expect(signature).toHaveCount(0);
  for (const name of ["Lập phiếu", "Kiểm tra phiếu"]) {
    await select(name);
    await expect(signature).not.toBeChecked();
    await signature.check();
  }
  await select("Lập phiếu");
  await signature.uncheck();
  await page.getByRole("button", { name: "Lưu mẫu nháp", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await edit();
  await select("Lập phiếu");
  await expect(signature).not.toBeChecked();
  await select("Kiểm tra phiếu");
  await expect(signature).toBeChecked();
});

test("căn giữa cả sơ đồ mua sắm và giữ chỗ của khối khi mở thuộc tính", async ({ page }) => {
  await as(page, manager);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/workflows");
  await page.getByRole("tab", { name: "Mẫu quy trình", exact: true }).click();
  await page.getByRole("button", { name: /^Tạo mẫu(?: đầu tiên)?$/ }).click();
  await page.getByRole("button", { name: "Tùy chọn mẫu" }).click();
  await page.getByRole("menuitem", { name: "Dùng mẫu tham khảo" }).click();
  await page.getByRole("menuitem", { name: "Duyệt yêu cầu mua sắm", exact: true }).click();
  const canvas = page.getByRole("region", { name: "Vùng vẽ sơ đồ" });
  await expect(canvas.locator("[data-workflow-node]")).toHaveCount(7);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect.poll(() => canvas.evaluate(frame => {
    const parts = frame.querySelectorAll("[data-workflow-node], [data-workflow-edge] path:first-child, [data-workflow-edge] text");
    const boxes = [...parts].map(part => part.getBoundingClientRect());
    const left = frame.getBoundingClientRect().left + frame.clientLeft;
    const leftGap = Math.min(...boxes.map(box => box.left)) - left;
    const rightGap = left + frame.clientWidth - Math.max(...boxes.map(box => box.right));
    return Math.abs(leftGap - rightGap);
  })).toBeLessThan(8);
  const step = canvas.getByRole("button", { name: "Chọn bước Trưởng phòng xét nhu cầu", exact: true });
  const before = (await step.boundingBox())!;
  await step.click();
  await expect(page.getByRole("complementary", { name: "Thuộc tính bước" })).toBeVisible();
  expect(Math.abs((await step.boundingBox())!.x - before.x)).toBeLessThan(2);
});

test("tạo mẫu qua UI, phát hành, gửi → head duyệt → IT hoàn tất", async ({
  page, browser,
}) => {
  test.setTimeout(120000);
  await as(page, manager);
  await page.goto("/workflows");
  await page.getByRole("tab", { name: "Mẫu quy trình", exact: true }).click();
  await page.getByRole("button", { name: /^Tạo mẫu(?: đầu tiên)?$/ }).click();
  await page.getByRole("button", { name: "Lưu mẫu nháp", exact: true }).click();
  await expect(page.getByText("Nhập mã mẫu", { exact: true })).toBeVisible();
  await page.getByLabel("Mã mẫu", { exact: true }).fill("IT_SUPPORT");
  await page.keyboard.press("Escape");
  await page
    .getByLabel("Tên mẫu", { exact: true })
    .fill("Hỗ trợ IT thử nghiệm");
  await page.getByRole("button", { name: "Chọn bước Duyệt yêu cầu", exact: true }).click();
  await page.getByRole("button", { name: "Thêm khối Thực hiện", exact: true }).click();
  await page.getByRole("textbox", { name: "Tên bước", exact: true }).fill("IT xử lý");
  await choose(page, "Người xử lý", "Nhân sự cụ thể");
  await choose(page, "Nhân sự cụ thể", "IT thử nghiệm");
  let sent = page.waitForRequest(isAction);
  await page.getByRole("button", { name: "Lưu mẫu nháp", exact: true }).click();
  templateReq = await sent;
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("tab", { name: "Mẫu quy trình", exact: true }).click();
  await page.getByRole("button", { name: "Phát hành v1", exact: true }).click();
  sent = page.waitForRequest(isAction);
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  changeReq = await sent;
  await expect(page.getByRole("dialog")).toHaveCount(0);
  templateId = (
    await db.mau_quy_trinh.findFirstOrThrow({
      where: { company_id: company, ma: "IT_SUPPORT" },
    })
  ).id;
  await as(page, requester);
  await page.goto("/workflows");
  await page.getByRole("button", { name: "Tạo hồ sơ", exact: true }).click();
  await page
    .getByLabel("Tiêu đề yêu cầu", { exact: true })
    .fill("Máy tính không khởi động");
  await page
    .getByLabel("Nội dung yêu cầu", { exact: true })
    .fill("Kiểm tra máy tính bàn ở phòng thử nghiệm.");
  sent = page.waitForRequest(isAction);
  await page
    .getByRole("button", { name: "Lưu hồ sơ nháp", exact: true })
    .click();
  draftReq = await sent;
  await expect(page).toHaveURL(/\/workflows\/\d+/);
  const id = Number(page.url().split("/").pop());
  await page.getByRole("button", { name: "Gửi hồ sơ", exact: true }).click();
  sent = page.waitForRequest(isAction);
  const confirmation = page.getByRole("region", { name: "Xác nhận thao tác" });
  await confirmation.getByRole("button", { name: "Gửi hồ sơ", exact: true }).click();
  actReq = await sent;
  await expect(confirmation).toHaveCount(0);
  await expect(page.locator("header").getByText("Đang xử lý", { exact: true })).toBeVisible();
  await as(page, head);
  await page.goto("/workflows");
  const bell = page.getByRole("button", { name: /^Thông báo, \d+ chưa đọc$/ });
  await expect(bell).toHaveAccessibleName("Thông báo, 1 chưa đọc");
  await bell.click();
  const inbox = page.getByRole("dialog", { name: "Thông báo", exact: true });
  await inbox.getByRole("button", { name: "Việc mới" }).click();
  const row = inbox.getByRole("listitem").filter({ hasText: "Máy tính không khởi động" });
  const notice = row.getByRole("link", { name: "Máy tính không khởi động" });
  await expect(notice).toHaveAttribute("href", `/workflows/${id}`);
  await expect(row).toContainText("Chờ bạn duyệt");
  await notice.click();
  await expect(page).toHaveURL(new RegExp(`/workflows/${id}$`));
  await expect(bell).toHaveAccessibleName("Thông báo, 0 chưa đọc");
  const recipient = await browser.newPage({ baseURL: new URL(page.url()).origin });
  await as(recipient, it);
  await recipient.goto("/workflows");
  await expect(recipient.getByRole("button", { name: "Thông báo, 0 chưa đọc" })).toBeVisible();
  await page.getByRole("button", { name: "Duyệt", exact: true }).click();
  await confirmation.getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  await recipient.bringToFront();
  await recipient.evaluate(() => window.dispatchEvent(new Event("focus")));
  const arrival = recipient.locator("[data-sonner-toast]").filter({ hasText: "Máy tính không khởi động" });
  await expect(arrival).toContainText("Chờ bạn thực hiện", { timeout: 40000 });
  const description = (await arrival.locator("[data-description]").boundingBox())!;
  await recipient.mouse.click(description.x + 5, description.y + description.height / 2);
  await expect(recipient).toHaveURL(new RegExp(`/workflows/${id}$`));
  await expect(recipient.getByRole("button", { name: "Thông báo, 0 chưa đọc" })).toBeVisible();
  await expect(recipient.getByRole("button", { name: "Hoàn tất công việc", exact: true })).toBeVisible();
  await recipient.close();
  await as(page, it);
  await page.goto(`/workflows/${id}`);
  await page
    .getByRole("button", { name: "Hoàn tất công việc", exact: true })
    .click();
  await confirmation.getByRole("button", { name: "Hoàn tất công việc", exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  expect(
    (await db.ho_so_quy_trinh.findUniqueOrThrow({ where: { id: id } }))
      .trang_thai,
  ).toBe("COMPLETED");
  const history = page.locator("details").filter({ has: page.locator("summary").filter({ hasText: "Lịch sử xử lý" }) });
  await history.locator("summary").click();
  await expect(
    history.getByText("Hoàn tất quy trình", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "outputs/workflow/desktop-detail.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "outputs/workflow/mobile-detail.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await as(page, requester);
  await page.goto("/workflows");
  await bell.click();
  await expect(row).toContainText("Hoàn tất quy trình");
  await inbox.getByRole("button", { name: "Việc mới" }).click();
  await expect(inbox.getByText("Chưa có việc mới.")).toBeVisible();
  await page.keyboard.press("Escape");
  // Existing serialized forms and published templates without a graph keep their sequential contracts.
  await as(page, manager);
  expect(await replay(page, templateReq, {
    code: "IT_LEGACY", name: "Mẫu IT tuần tự", description: "",
    steps: [
      { name: "Duyệt yêu cầu", instructions: "", kind: "APPROVAL", assignment: "REQUESTER_DEPARTMENT_HEAD", employeeId: null },
      { name: "IT xử lý", instructions: "", kind: "TASK", assignment: "SPECIFIC_EMPLOYEE", employeeId: it.employee_id },
    ],
  })).toContain('"success":true');
  const legacyTemplate = await db.mau_quy_trinh.findFirstOrThrow({ where: { company_id: company, ma: "IT_LEGACY" } });
  templateId = legacyTemplate.id;
  expect(await replay(page, changeReq, { id: templateId, version: legacyTemplate.updated_at.toISOString(), command: "PUBLISH" })).toContain('"success":true');
});
test("QT_TAXI lưu thiết kế, trả về người lập ở cả hai cấp và giữ từng lần bổ sung", async ({ page }) => {
  test.setTimeout(120000);
  const node = (id: string, kind: string, name: string, x: number, y: number) => ({
    id, kind, name, x, y, instructions: "", output: "", assignment: "REQUESTER_DEPARTMENT_HEAD", employeeId: null,
  });
  const edge = (id: string, from: string, to: string, label = "") => ({ id, from, to, label });
  const diagram = {
    nodes: [
      node("start", "START", "Bắt đầu đặt xe", 32, 40),
      node("head", "APPROVAL", "Trưởng phòng duyệt", 526, 40),
      { ...node("end", "END", "Hoàn thành", 1056, 134), output: "Được đặt xe, xuất phiếu" },
      { ...node("request", "TASK", "Thực hiện", 284, 41), assignment: "REQUESTER" },
      { ...node("hr", "APPROVAL", "TP HCNS phê duyệt", 783, 135), assignment: "SPECIFIC_EMPLOYEE", employeeId: outsider.employee_id },
    ],
    edges: [
      edge("begin", "start", "request"), edge("head-return", "head", "request", "Không duyệt"),
      edge("head-forward", "head", "hr", "Duyệt"), edge("submit", "request", "head"),
      edge("hr-return", "hr", "request", "Không duyệt"), edge("finish", "hr", "end", "Duyệt"),
    ],
  };
  await as(page, manager);
  await page.goto("/workflows");
  await page.getByRole("tab", { name: "Mẫu quy trình", exact: true }).click();
  await page.getByRole("button", { name: /^Tạo mẫu(?: đầu tiên)?$/ }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "QT_TAXI.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "sdg-workflow-diagram", version: 1, code: "QT_TAXI", name: "Quy trình đặt xe TAXI", description: "", diagram })),
  });
  await page.getByRole("button", { name: "Thông tin mẫu", exact: true }).click();
  await expect(page.getByLabel("Mã mẫu", { exact: true })).toHaveValue("QT_TAXI");
  await page.keyboard.press("Escape");
  const designer = page.getByRole("region", { name: "Vùng vẽ sơ đồ" });
  const relativePositions = await positionsFromStart(designer);
  const forwardIds = ["start", "request", "head", "hr", "end"];
  for (let step = 1; step < forwardIds.length; step++) {
    expect(relativePositions[forwardIds[step]].y).toBeGreaterThan(relativePositions[forwardIds[step - 1]].y);
  }
  await page.getByRole("button", { name: "Lưu mẫu nháp", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const saved = await db.mau_quy_trinh.findFirstOrThrow({ where: { company_id: company, ma: "QT_TAXI" } });
  const stored = diagramSchema.parse(saved.so_do);
  expect(stored.orientation).toBe("vertical");
  expect(stored.edges).toEqual(diagram.edges);
  const start = stored.nodes.find(node => node.id === "start")!;
  expect(stored.nodes).toEqual(diagram.nodes.map(original => ({
    ...original, x: start.x + relativePositions[original.id].x, y: start.y + relativePositions[original.id].y,
  })));
  await page.getByRole("tab", { name: "Mẫu quy trình", exact: true }).click();
  await page.locator(`#workflow-template-${saved.id}`).getByRole("button", { name: "Phát hành v1", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await as(page, requester);
  await page.goto("/workflows");
  await page.getByRole("button", { name: "Tạo hồ sơ", exact: true }).click();
  await choose(page, "Mẫu quy trình", "Quy trình đặt xe TAXI");
  const preview = page.getByRole("dialog").getByRole("region", { name: "Vùng vẽ sơ đồ" });
  await expect.poll(() => positionsFromStart(preview)).toEqual(relativePositions);
  await page.getByLabel("Tiêu đề yêu cầu", { exact: true }).fill("Đặt xe đi công tác");
  await page.getByLabel("Nội dung yêu cầu", { exact: true }).fill("Đề nghị đặt taxi");
  await page.getByRole("button", { name: "Lưu hồ sơ nháp", exact: true }).click();
  await expect(page).toHaveURL(/\/workflows\/\d+/, { timeout: 30000 });
  const url = page.url();
  const id = Number(url.split("/").pop());
  const flow = page.getByRole("region", { name: "Tiến trình hồ sơ" });
  const workspace = page.getByRole("region", { name: "Xử lý hồ sơ" });
  const graph = flow.getByRole("region", { name: "Vùng vẽ sơ đồ" });
  const currentNode = graph.locator('[data-step-state="current"]');
  const currentVisit = flow.getByRole("list", { name: "Các lượt xử lý" }).locator('[aria-current="step"]');
  const traceTab = flow.getByRole("tab", { name: "Lịch sử từng lượt" });
  const diagramTab = flow.getByRole("tab", { name: "Sơ đồ quy trình" });
  await expect(diagramTab).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => positionsFromStart(graph)).toEqual(relativePositions);
  async function follow(button: string, note?: string, prior?: string) {
    await workspace.getByRole("button", { name: button, exact: true }).click();
    const confirmation = workspace.getByRole("region", { name: "Xác nhận thao tác" });
    if (note !== undefined) {
      const field = confirmation.getByRole("textbox");
      if (prior !== undefined) await expect(field).toHaveValue(prior);
      await field.fill(note);
    }
    const request = page.waitForRequest(isAction);
    await confirmation.getByRole("button", { name: button, exact: true }).click();
    await expect(confirmation).toHaveCount(0);
    return request;
  }
  const submitAction = await follow("Gửi hồ sơ");
  await expect(workspace.getByRole("heading", { name: "Thực hiện", exact: true })).toBeVisible();
  await expect(diagramTab).toHaveAttribute("aria-selected", "true");
  await expect(currentNode).toContainText("Thực hiện");
  await expect(graph.locator('[data-workflow-node="hr"]')).toContainText("Chưa đến");
  await expect(graph.locator('[data-workflow-edge="begin"]')).toHaveAttribute("data-followed", "true");
  await expect(graph.locator('[data-workflow-edge="finish"]')).toHaveAttribute("data-followed", "false");
  await traceTab.click();
  await expect(currentVisit).toContainText("Thực hiện");
  const initial = await db.ho_so_quy_trinh.findUniqueOrThrow({ where: { id }, include: { danh_sach_buoc: true } });
  const active = initial.danh_sach_buoc.find(step => step.trang_thai === "PENDING")!;
  expect(active.nguoi_duoc_giao_id).toBe(requester.employee_id);
  const command = { id, stepId: active.id, version: initial.updated_at.toISOString(), command: "FOLLOW_EDGE", edgeId: "submit", reason: "" };
  expect(await replay(page, submitAction, { ...command, edgeId: "finish" })).toContain('"success":false');
  await as(page, head);
  expect(await replay(page, submitAction, command)).toContain('"success":false');
  await as(page, requester);
  await follow("Hoàn tất công việc", "Đón 08h");
  expect(await replay(page, submitAction, command)).toContain('"success":false');
  await as(page, head);
  await page.goto(url);
  await follow("Không duyệt", "Bổ sung điểm đón");
  await as(page, requester);
  await page.goto(url);
  await expect(workspace.getByText("Bổ sung điểm đón", { exact: true })).toBeVisible();
  await expect(currentNode).toHaveAttribute("data-workflow-node", "request");
  await expect(graph.locator('[data-workflow-edge="head-return"]')).toHaveAttribute("data-followed", "true");
  await traceTab.click();
  await expect(currentVisit).toContainText("Lượt 2");
  await follow("Hoàn tất công việc", "Đón 08h tại trụ sở", "Đón 08h");
  await as(page, head);
  await page.goto(url);
  await follow("Duyệt");
  await as(page, outsider);
  await page.goto(url);
  await follow("Không duyệt", "Bổ sung chiều về");
  await as(page, requester);
  await page.goto(url);
  await expect(workspace.getByText("Bổ sung chiều về", { exact: true })).toBeVisible();
  await expect(graph.locator('[data-workflow-edge="hr-return"]')).toHaveAttribute("data-followed", "true");
  await traceTab.click();
  await expect(currentVisit).toContainText("Lượt 3");
  const newHead = await account("NEW_TAXI_HEAD", ["VIEW", "APPROVE"], (await person("Trưởng phòng mới")).id);
  await db.phong_ban.update({ where: { id: department }, data: { nguoi_phu_trach_id: newHead.employee_id } });
  try {
    await follow("Hoàn tất công việc", "Đón 08h tại trụ sở, về 16h", "Đón 08h tại trụ sở");
  } finally {
    await db.phong_ban.update({ where: { id: department }, data: { nguoi_phu_trach_id: head.employee_id } });
  }
  await expect(workspace.getByRole("heading", { name: "Trưởng phòng duyệt", exact: true })).toBeVisible();
  await traceTab.click();
  await expect(currentVisit).toContainText("Trưởng phòng duyệt");
  await as(page, head);
  await page.goto(url);
  await expect(flow).toBeVisible();
  await expect(page.getByRole("button", { name: "Duyệt", exact: true })).toHaveCount(0);
  await as(page, newHead);
  await page.goto(url);
  await follow("Duyệt");
  await as(page, outsider);
  await page.goto(url);
  await follow("Duyệt");
  await expect(workspace.getByRole("heading", { name: "Hoàn thành", exact: true })).toBeVisible();
  await expect(workspace.getByText("Được đặt xe, xuất phiếu", { exact: true })).toBeVisible();
  const completed = await db.ho_so_quy_trinh.findUniqueOrThrow({
    where: { id }, include: { danh_sach_lich_su: { orderBy: { id: "asc" } } },
  });
  expect(completed.trang_thai).toBe("COMPLETED");
  expect(completed.noi_dung).toBe("Đề nghị đặt taxi");
  const transitions = completed.danh_sach_lich_su.filter(event => event.hanh_dong === "EDGE_FOLLOWED");
  expect(transitions.map(event => (event.chi_tiet as { edgeId: string }).edgeId)).toEqual([
    "begin", "submit", "head-return", "submit", "head-forward", "hr-return", "submit", "head-forward", "finish",
  ]);
  expect(transitions.filter(event => event.nhan_su_thao_tac_id === requester.employee_id && (event.chi_tiet as { nodeId: string }).nodeId === "request").map(event => event.y_kien))
    .toEqual(["Đón 08h", "Đón 08h tại trụ sở", "Đón 08h tại trụ sở, về 16h"]);
});
test("server chặn khác công ty, sai người, MANAGE duyệt thay, payload thừa và hai lần gửi/duyệt", async ({
  page,
  browser,
}) => {
  const r = await draft(page, "Kiểm tra quyền");
  expect(await command(page, r.id, "SUBMIT")).toContain(
    '"success":true',
  );
  await as(page, outsider);
  await page.goto(`/workflows/${r.id}`);
  await expect(
    page.getByText("Không tìm thấy hồ sơ hoặc không có quyền xem."),
  ).toBeVisible();
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":false',
  );
  await as(page, foreign);
  expect(await command(page, r.id, "CANCEL")).toContain(
    '"success":false',
  );
  await as(page, manager);
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":false',
  );
  await as(page, head);
  expect(
    await command(page, r.id, "APPROVE", { companyId: company }),
  ).toContain('"success":false');
  const before = await db.ho_so_quy_trinh.findUniqueOrThrow({
    where: { id: r.id },
    include: { danh_sach_buoc: true },
  });
  const payload = {
    id: r.id,
    version: before.updated_at.toISOString(),
    stepId: before.danh_sach_buoc.find((b) => b.trang_thai === "PENDING")!
      .id,
    command: "APPROVE",
    reason: "",
  };
  const other = await browser.newPage();
  await as(other, head);
  const results = await Promise.all([
    replay(page, actReq, payload),
    replay(other, actReq, payload),
  ]);
  expect(results.filter((r) => r.includes('"success":true'))).toHaveLength(1);
  await other.close();
  expect(
    await db.lich_su_quy_trinh.count({
      where: { ho_so_quy_trinh_id: r.id, hanh_dong: "APPROVED" },
    }),
  ).toBe(1);
});
test("trưởng phòng duyệt hồ sơ của mình bằng tài khoản có quyền; thiếu người phụ trách chặn gửi", async ({
  page,
}) => {
  const r = await draft(page, "Trưởng phòng gửi đề xuất");
  await db.phong_ban.update({
    where: { id: department },
    data: { nguoi_phu_trach_id: null },
  });
  try {
    expect(await command(page, r.id, "SUBMIT")).toContain("Chưa chọn người xử lý");
    expect(await db.buoc_xu_ly_quy_trinh.count({ where: { ho_so_quy_trinh_id: r.id } })).toBe(0);
    await db.phong_ban.update({ where: { id: department }, data: { nguoi_phu_trach_id: requester.employee_id } });
    expect(await command(page, r.id, "SUBMIT")).toContain('"success":true');
    const step = await db.buoc_xu_ly_quy_trinh.findFirstOrThrow({ where: { ho_so_quy_trinh_id: r.id, trang_thai: "PENDING" } });
    expect(step.nguoi_duoc_giao_id).toBe(requester.employee_id);
    await page.goto(`/workflows/${r.id}`);
    const approve = page.getByRole("button", { name: "Duyệt", exact: true });
    await expect(approve).toHaveCount(0);
    await as(page, sibling);
    await page.reload();
    await approve.click();
    await page.getByRole("region", { name: "Xác nhận thao tác" }).getByRole("button", { name: "Duyệt", exact: true }).click();
    await expect(page.getByRole("heading", { name: "IT xử lý", exact: true })).toBeVisible();
    const decision = await db.lich_su_quy_trinh.findFirstOrThrow({ where: { ho_so_quy_trinh_id: r.id, hanh_dong: "APPROVED" } });
    expect(decision.nhan_su_thao_tac_id).toBe(requester.employee_id);
    expect(decision.tai_khoan_thao_tac_id).toBe(sibling.id);
  } finally {
    await db.phong_ban.update({ where: { id: department }, data: { nguoi_phu_trach_id: head.employee_id } });
  }
});
test("đổi head không đổi người đang duyệt; chốt phòng, mất quyền thì chuyển giao có lịch sử", async ({
  page,
}) => {
  const r = await draft(page, "Bàn giao bước");
  expect(await command(page, r.id, "SUBMIT")).toContain(
    '"success":true',
  );
  await db.phong_ban.update({
    where: { id: department },
    data: { nguoi_phu_trach_id: outsider.employee_id },
  });
  await db.nhan_su.update({
    where: { id: requester.employee_id! },
    data: { department_id: otherDepartment },
  });
  expect(
    (
      await db.buoc_xu_ly_quy_trinh.findFirstOrThrow({
        where: { ho_so_quy_trinh_id: r.id, trang_thai: "PENDING" },
      })
    ).nguoi_duoc_giao_id,
  ).toBe(head.employee_id);
  await db.tai_khoan.update({
    where: { id: it.id },
    data: { cho_phep_dang_nhap: false },
  });
  await as(page, head);
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":true',
  );
  expect(
    (
      await db.buoc_xu_ly_quy_trinh.findFirstOrThrow({
        where: { ho_so_quy_trinh_id: r.id, trang_thai: "BLOCKED" },
      })
    ).ly_do_tam_dung,
  ).toContain("đủ quyền");
  expect(
    (
      await db.ho_so_quy_trinh.findUniqueOrThrow({
        where: { id: r.id },
      })
    ).phong_nguoi_gui_id,
  ).toBe(department);
  await db.tai_khoan.update({
    where: { id: it.id },
    data: { cho_phep_dang_nhap: true },
  });
  await as(page, manager);
  expect(
    await command(page, r.id, "REASSIGN", {
      employeeId: it.employee_id,
      reason: "",
    }),
  ).toContain('"success":false');
  expect(
    await command(page, r.id, "REASSIGN", {
      employeeId: it.employee_id,
    }),
  ).toContain('"success":true');
  await as(page, it);
  expect(await command(page, r.id, "COMPLETE")).toContain(
    '"success":true',
  );
  expect(
    await db.lich_su_quy_trinh.count({
      where: { ho_so_quy_trinh_id: r.id, hanh_dong: "REASSIGNED" },
    }),
  ).toBe(1);
  await db.nhan_su.update({
    where: { id: requester.employee_id! },
    data: { department_id: department },
  });
  await db.phong_ban.update({
    where: { id: department },
    data: { nguoi_phu_trach_id: head.employee_id },
  });
});
test("thu hồi quyền đang mở áp dụng ngay; không cộng quyền giữa hai tài khoản của một người", async ({
  page,
}) => {
  const r = await draft(page, "Thu hồi quyền");
  expect(await command(page, r.id, "SUBMIT")).toContain(
    '"success":true',
  );
  await as(page, head);
  await page.goto(`/workflows/${r.id}`);
  const headRole = (
    await db.tai_khoan_vai_tro.findFirstOrThrow({
      where: { account_id: head.id },
    })
  ).role_id;
  const approval = await db.quyen.findUniqueOrThrow({
    where: { phan_he_hanh_dong: { phan_he: "WORKFLOW", hanh_dong: "APPROVE" } },
  });
  await db.vai_tro_quyen.delete({
    where: {
      role_id_permission_id: {
        role_id: headRole,
        permission_id: approval.id,
      },
    },
  });
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":false',
  );
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Duyệt", exact: true }),
  ).toHaveCount(0);
  const split = await account("SPLIT", ["APPROVE"], head.employee_id!);
  await as(page, split);
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":false',
  );
  await db.vai_tro_quyen.create({
    data: { role_id: headRole, permission_id: approval.id },
  });
  await db.nhan_su.update({
    where: { id: head.employee_id! },
    data: { tinh_trang_lam_viec: "LEFT" },
  });
  await as(page, head);
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":false',
  );
  await db.nhan_su.update({
    where: { id: head.employee_id! },
    data: { tinh_trang_lam_viec: "ACTIVE" },
  });
  await as(page, manager);
  expect(
    await command(page, r.id, "REASSIGN", {
      employeeId: outsider.employee_id,
    }),
  ).toContain('"success":true');
  await as(page, head);
  await page.goto(`/workflows/${r.id}`);
  await expect(
    page.getByText("Không tìm thấy hồ sơ hoặc không có quyền xem."),
  ).toBeVisible();
  await as(page, outsider);
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":true',
  );
});
test("từ chối cần lý do, lập hồ sơ mới, hủy không sửa lịch sử cũ", async ({
  page,
}) => {
  const r = await draft(page, "Từ chối thử");
  expect(await command(page, r.id, "SUBMIT")).toContain(
    '"success":true',
  );
  await as(page, head);
  expect(await command(page, r.id, "REJECT", { reason: "" })).toContain(
    '"success":false',
  );
  expect(
    await command(page, r.id, "REJECT", {
      reason: "Cần mô tả rõ thiết bị",
    }),
  ).toContain('"success":true');
  expect(
    (
      await db.ho_so_quy_trinh.findUniqueOrThrow({
        where: { id: r.id },
      })
    ).trang_thai,
  ).toBe("REJECTED");
  expect(
    await db.buoc_xu_ly_quy_trinh.count({
      where: { ho_so_quy_trinh_id: r.id, trang_thai: "CANCELLED" },
    }),
  ).toBe(1);
  await as(page, requester);
  expect(
    await replay(page, draftReq, {
      templateId,
      title: "Lập lại thử",
      content: "Đã bổ sung",
      previousId: r.id,
    }),
  ).toContain('"success":true');
  const copy = await db.ho_so_quy_trinh.findFirstOrThrow({
    where: { company_id: company, tieu_de: "Lập lại thử" },
  });
  expect(copy.ho_so_truoc_id).toBe(r.id);
  expect(await command(page, copy.id, "SUBMIT")).toContain(
    '"success":true',
  );
  expect(await command(page, copy.id, "CANCEL")).toContain(
    '"success":false',
  );
  await as(page, manager);
  expect(await command(page, copy.id, "CANCEL")).toContain(
    '"success":true',
  );
  expect(
    await db.buoc_xu_ly_quy_trinh.count({
      where: {
        ho_so_quy_trinh_id: copy.id,
        trang_thai: { in: ["WAITING", "PENDING", "BLOCKED"] },
      },
    }),
  ).toBe(0);
  await expect(
    db.lich_su_quy_trinh.updateMany({
      where: { ho_so_quy_trinh_id: r.id },
      data: { y_kien: "rewrite" },
    }),
  ).rejects.toThrow();
});
test("lỗi ghi lịch sử rollback toàn bộ quyết định", async ({ page }) => {
  const r = await draft(page, "Rollback lịch sử");
  expect(await command(page, r.id, "SUBMIT")).toContain(
    '"success":true',
  );
  await as(page, head);
  const fn = `wf_test_failure_${run}`;
  await db.$executeRawUnsafe(
    `CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.company_id=${company} AND NEW.hanh_dong='APPROVED' THEN RAISE EXCEPTION 'Test history failure'; END IF; RETURN NEW; END $$`,
  );
  await db.$executeRawUnsafe(
    `CREATE TRIGGER ${fn} BEFORE INSERT ON quy_trinh.lich_su_quy_trinh FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
  );
  try {
    expect(await command(page, r.id, "APPROVE")).toContain(
      '"success":false',
    );
    expect(
      (
        await db.buoc_xu_ly_quy_trinh.findFirstOrThrow({
          where: { ho_so_quy_trinh_id: r.id, trang_thai: "PENDING" },
        })
      ).nguoi_duoc_giao_id,
    ).toBe(head.employee_id);
    expect(
      await db.lich_su_quy_trinh.count({
        where: { ho_so_quy_trinh_id: r.id, hanh_dong: "APPROVED" },
      }),
    ).toBe(0);
  } finally {
    await db.$executeRawUnsafe(`DROP TRIGGER ${fn} ON quy_trinh.lich_su_quy_trinh`);
    await db.$executeRawUnsafe(`DROP FUNCTION ${fn}()`);
  }
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":true',
  );
});
test("mẫu phát hành bất biến, phiên bản mới không đổi hồ sơ đang chạy, FK ngăn ghép mẫu/công ty", async ({
  page,
}) => {
  const r = await draft(page, "Giữ phiên bản cũ");
  expect(await command(page, r.id, "SUBMIT")).toContain(
    '"success":true',
  );
  await as(page, manager);
  let t = await db.mau_quy_trinh.findUniqueOrThrow({
    where: { id: templateId },
  });
  expect(
    await replay(page, templateReq, {
      id: t.id,
      version: t.updated_at.toISOString(),
      code: t.ma,
      name: "Sửa bản đã phát hành",
      description: "",
      steps: [
        {
          name: "x",
          instructions: "",
          kind: "TASK",
          assignment: "SPECIFIC_EMPLOYEE",
          employeeId: it.employee_id,
        },
      ],
    }),
  ).toContain('"success":false');
  await expect(
    db.mau_quy_trinh.update({
      where: { id: templateId },
      data: { ten: "Sửa bằng SQL" },
    }),
  ).rejects.toThrow();
  expect(
    await replay(page, changeReq, {
      id: t.id,
      version: t.updated_at.toISOString(),
      command: "COPY",
    }),
  ).toContain('"success":true');
  const copied = await db.mau_quy_trinh.findFirstOrThrow({
    where: { ma: t.ma, company_id: company, phien_ban: 2 },
    include: { danh_sach_buoc: true },
  });
  expect(
    await replay(page, changeReq, {
      id: copied.id,
      version: copied.updated_at.toISOString(),
      command: "PUBLISH",
    }),
  ).toContain('"success":true');
  t = await db.mau_quy_trinh.findUniqueOrThrow({
    where: { id: templateId },
  });
  expect(t.trang_thai).toBe("RETIRED");
  expect(
    (
      await db.ho_so_quy_trinh.findUniqueOrThrow({
        where: { id: r.id },
      })
    ).mau_quy_trinh_id,
  ).toBe(templateId);
  const active = await db.buoc_xu_ly_quy_trinh.findFirstOrThrow({
    where: { ho_so_quy_trinh_id: r.id, trang_thai: "PENDING" },
  });
  await expect(
    db.buoc_xu_ly_quy_trinh.update({
      where: { id: active.id },
      data: { buoc_mau_quy_trinh_id: copied.danh_sach_buoc[0].id },
    }),
  ).rejects.toThrow();
  await expect(
    db.ho_so_quy_trinh.create({
      data: {
        company_id: foreignCompany,
        mau_quy_trinh_id: templateId,
        tieu_de: "foreign",
        noi_dung: "x",
        nguoi_gui_id: requester.employee_id!,
        phong_nguoi_gui_id: department,
        tai_khoan_tao_id: foreign.id,
      },
    }),
  ).rejects.toThrow();
  await as(page, head);
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":true',
  );
});
test("ma trận vai trò lưu riêng quyền workflow và giữ quyền quản trị hiện có", async ({
  page,
}) => {
  await as(page, manager);
  await page.goto("/roles");
  await page.getByRole("link", { name: "Thêm vai trò", exact: true }).click();
  await page.getByRole("navigation", { name: "Phân hệ quyền" }).getByRole("button", { name: "Quy trình", exact: true }).click();
  await page
    .getByLabel("Mã vai trò", { exact: true })
    .fill("WORKFLOW_REVIEWER");
  await page
    .getByLabel("Tên vai trò", { exact: true })
    .fill("Duyệt quy trình thử nghiệm");
  await page.getByLabel("Xem hồ sơ liên quan", { exact: true }).check();
  await page.getByLabel("Duyệt bước được giao", { exact: true }).check();
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page).toHaveURL(/\/roles$/);
  const r = await db.vai_tro.findFirstOrThrow({
    where: { company_id: company, ma_vai_tro: "WORKFLOW_REVIEWER" },
    include: { danh_sach_quyen: { include: { quyen: true } } },
  });
  expect(r.danh_sach_quyen.map((p) => p.quyen.hanh_dong).sort()).toEqual([
    "APPROVE",
    "VIEW",
  ]);
  await expect(
    page.getByText("Quy trình: Duyệt bước được giao", { exact: true }).first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Sửa vai trò MANAGER", exact: true })
    .click();
  await page.getByLabel("Tạo và gửi hồ sơ", { exact: true }).check();
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page).toHaveURL(/\/roles$/);
  const mgr = await db.vai_tro.findFirstOrThrow({
    where: { company_id: company, ma_vai_tro: "MANAGER" },
    include: { danh_sach_quyen: { include: { quyen: true } } },
  });
  expect(
    mgr.danh_sach_quyen
      .map((p) => `${p.quyen.phan_he}:${p.quyen.hanh_dong}`)
      .sort(),
  ).toEqual([
    "ACCOUNTS:MANAGE",
    "ROLES:MANAGE",
    "WORKFLOW:CREATE",
    "WORKFLOW:MANAGE",
  ]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Sửa vai trò MANAGER", exact: true })
    .click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "outputs/workflow/mobile-permissions.png",
    fullPage: true,
  });
});
test("head mới chỉ áp dụng bước chưa kích hoạt và vẫn theo phòng lúc gửi", async ({
  page,
}) => {
  await as(page, manager);
  expect(
    await replay(page, templateReq, {
      code: "HEAD_LATER",
      name: "Head ở bước sau",
      description: "",
      steps: [
        {
          name: "Duyệt đầu",
          instructions: "",
          kind: "APPROVAL",
          assignment: "SPECIFIC_EMPLOYEE",
          employeeId: head.employee_id,
        },
        {
          name: "Duyệt phòng",
          instructions: "",
          kind: "APPROVAL",
          assignment: "REQUESTER_DEPARTMENT_HEAD",
          employeeId: null,
        },
      ],
    }),
  ).toContain('"success":true');
  const t = await db.mau_quy_trinh.findFirstOrThrow({
    where: { company_id: company, ma: "HEAD_LATER" },
  });
  expect(
    await replay(page, changeReq, {
      id: t.id,
      version: t.updated_at.toISOString(),
      command: "PUBLISH",
    }),
  ).toContain('"success":true');
  const r = await draft(page, "Đổi head ở bước sau", t.id);
  expect(await command(page, r.id, "SUBMIT")).toContain(
    '"success":true',
  );
  await db.phong_ban.update({
    where: { id: department },
    data: { nguoi_phu_trach_id: outsider.employee_id },
  });
  await db.nhan_su.update({
    where: { id: requester.employee_id! },
    data: { department_id: otherDepartment },
  });
  await as(page, head);
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":true',
  );
  const pending = await db.buoc_xu_ly_quy_trinh.findFirstOrThrow({
    where: { ho_so_quy_trinh_id: r.id, trang_thai: "PENDING" },
  });
  expect(pending.nguoi_duoc_giao_id).toBe(outsider.employee_id);
  await as(page, outsider);
  expect(await command(page, r.id, "APPROVE")).toContain(
    '"success":true',
  );
});

test("danh mục gộp phiên bản, mở đúng nháp và dùng đúng bản phát hành", async ({ page }) => {
  const name = "Đề xuất mua sắm thiết bị";
  const renamed = "Trang bị máy tính mới";
  const code = "QT_MUA_THIET_BI";
  const versions = await Promise.all((["RETIRED", "PUBLISHED", "DRAFT", "DRAFT"] as const).map((status, index) =>
    db.mau_quy_trinh.create({ data: {
      company_id: company, ma: code, ten: index === 3 ? renamed : name, phien_ban: index + 1, trang_thai: status,
      mo_ta: `Nội dung riêng của v${index + 1}`, tai_khoan_tao_id: manager.id,
    } }),
  ));
  // An earlier published code would be selected by the generic new-record form.
  await db.mau_quy_trinh.create({ data: {
    company_id: company, ma: "AAA_DAT_XE", ten: "Đặt xe", trang_thai: "PUBLISHED", tai_khoan_tao_id: manager.id,
  } });

  const catalog = page.getByRole("tab", { name: "Mẫu quy trình", exact: true });
  const search = page.getByRole("searchbox", { name: "Tìm theo tên hoặc mã mẫu" });
  const template = page.getByRole("button", { name, exact: true });
  await as(page, manager);
  await page.goto("/workflows");
  await catalog.click();
  await search.fill("de xuat mua sam");
  await expect(template).toHaveCount(1);
  await expect(page.getByText("2 bản nháp", { exact: true })).toBeVisible();
  await expect(page.getByText("Hồ sơ trong danh sách", { exact: true })).toHaveCount(0);
  await template.press("Enter");
  await expect(page.locator(`#workflow-template-${versions[1].id}`)).toContainText("Nội dung riêng của v2");
  await choose(page, "Phiên bản mẫu", "v4 · Nháp");
  await expect(page.locator(`#workflow-template-${versions[3].id}`)).toContainText("Nội dung riêng của v4");
  await choose(page, "Lọc trạng thái", "Có bản nháp");
  await expect(template).toBeVisible();
  await search.fill("trang bi may tinh moi");
  await expect(template).toContainText(renamed);
  await template.click();
  await expect(page.locator(`#workflow-template-${versions[3].id}`)).toContainText("Nội dung riêng của v4");
  await choose(page, "Lọc trạng thái", "Ngừng dùng");
  await expect(template).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workflows?template=${versions[2].id}`);
  const detail = page.locator(`#workflow-template-${versions[2].id}`);
  await expect(detail).toContainText("Nội dung riêng của v3");
  await expect(detail.getByRole("button", { name: "Phát hành v3" })).toBeEnabled();
  await expect(page.getByRole("combobox", { name: "Lọc trạng thái" })).toHaveText("Đang dùng và nháp");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("danh-muc-mau-mobile.png") });
  await page.setViewportSize({ width: 320, height: 680 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await detail.getByRole("button", { name: "Sửa bản nháp" }).click();
  await expect(page.getByRole("dialog").getByLabel("Tên mẫu", { exact: true })).toHaveValue(name);

  await page.setViewportSize({ width: 1280, height: 800 });
  await as(page, requester);
  await page.goto(`/workflows?template=${versions[2].id}`);
  await expect(page.getByText(/không còn trong danh sách bạn được xem/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sửa bản nháp" })).toHaveCount(0);
  await expect(page.getByText("2 bản nháp", { exact: true })).toHaveCount(0);
  await search.fill(code);
  await page.getByRole("button", { name: "Dùng mẫu", exact: true }).click();
  const draftForm = page.getByRole("dialog");
  await expect(draftForm.getByRole("combobox", { name: "Mẫu quy trình", exact: true })).toHaveText(`${name} · v2`);
  await draftForm.getByLabel("Tiêu đề yêu cầu", { exact: true }).fill("Mua thiết bị từ danh mục");
  await draftForm.getByLabel("Nội dung yêu cầu", { exact: true }).fill("Dùng phiên bản được phát hành.");
  await draftForm.getByRole("button", { name: "Lưu hồ sơ nháp", exact: true }).click();
  await expect(page).toHaveURL(/\/workflows\/\d+\?returnTo=/);
  const record = await db.ho_so_quy_trinh.findUniqueOrThrow({ where: { id: Number(new URL(page.url()).pathname.split("/").at(-1)) } });
  expect(record.mau_quy_trinh_id).toBe(versions[1].id);
  await page.getByRole("link", { name: "Về Mẫu quy trình" }).click();
  await expect(catalog).toHaveAttribute("aria-selected", "true");
  await expect(search).toHaveValue(code);
  await expect(page.locator(`#workflow-template-${versions[1].id}`)).toBeVisible();
});

test("danh mục giới hạn thao tác theo quyền và xác nhận đúng phiên bản khi sao chép hoặc ngừng dùng", async ({ page }) => {
  const viewer = await account("CATALOG_VIEWER", ["VIEW"], (await person("Người xem danh mục")).id);
  const name = "Đặt dịch vụ vận tải";
  const live = await db.mau_quy_trinh.create({ data: {
    company_id: company, ma: "CATALOG_VAN_TAI", ten: name, mo_ta: "Mô tả được sao chép",
    trang_thai: "PUBLISHED", tai_khoan_tao_id: manager.id,
  } });
  const versionLink = `/workflows?template=${live.id}`;
  await as(page, viewer);
  await page.goto(versionLink);
  const published = page.locator(`#workflow-template-${live.id}`);
  await expect(published).toBeVisible();
  await expect(page.getByRole("button", { name: "Dùng mẫu" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Tạo mẫu|Tạo phiên bản mới|Thao tác với phiên bản/ })).toHaveCount(0);

  await as(page, manager);
  await page.goto(versionLink);
  await published.getByRole("button", { name: "Tạo phiên bản mới" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toContainText(`${name} · v1`);
  await dialog.getByRole("button", { name: "Xác nhận" }).click();
  await expect(dialog).toHaveCount(0);
  const copy = await db.mau_quy_trinh.findFirstOrThrow({ where: { company_id: company, ma: live.ma, phien_ban: 2 } });
  await expect(page.locator(`#workflow-template-${copy.id}`)).toContainText("Mô tả được sao chép");
  await choose(page, "Phiên bản mẫu", "v1 · Đang phát hành");
  await published.getByRole("button", { name: "Thao tác với phiên bản v1" }).click();
  await page.getByRole("menuitem", { name: "Ngừng dùng" }).click();
  await expect(dialog.getByRole("heading")).toContainText(`Ngừng dùng ${name} · v1`);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect((await db.mau_quy_trinh.findUniqueOrThrow({ where: { id: live.id } })).trang_thai).toBe("PUBLISHED");
  await published.getByRole("button", { name: "Thao tác với phiên bản v1" }).click();
  await page.getByRole("menuitem", { name: "Ngừng dùng" }).click();
  await dialog.getByRole("button", { name: "Xác nhận" }).click();
  await expect(dialog).toHaveCount(0);
  const versions = await db.mau_quy_trinh.findMany({
    where: { company_id: company, ma: live.ma }, orderBy: { phien_ban: "asc" }, select: { trang_thai: true },
  });
  expect(versions.map(version => version.trang_thai)).toEqual(["RETIRED", "DRAFT"]);
});

test("danh mục ẩn mẫu đã ngừng dùng và chỉ xóa phiên bản không có liên kết", async ({ page }) => {
  const navigation = { waitUntil: "domcontentloaded" } as const;
  const common = { company_id: company, tai_khoan_tao_id: manager.id };
  const name = "Đề nghị cấp văn phòng phẩm";
  const code = "CATALOG_VPP";
  const [live, draft, retired, unused] = await Promise.all([
    db.mau_quy_trinh.create({ data: { ...common, ma: code, ten: name, trang_thai: "PUBLISHED" } }),
    db.mau_quy_trinh.create({ data: { ...common, ma: code, ten: name, phien_ban: 2, trang_thai: "DRAFT" } }),
    db.mau_quy_trinh.create({ data: { ...common, ma: "CATALOG_CU", ten: "Dịch vụ đã ngừng", trang_thai: "RETIRED" } }),
    db.mau_quy_trinh.create({ data: { ...common, ma: "CATALOG_THU", ten: "Mẫu phát hành thử", trang_thai: "PUBLISHED" } }),
  ]);
  await db.ho_so_quy_trinh.create({ data: {
    company_id: company, mau_quy_trinh_id: live.id, tieu_de: "Đề nghị cấp giấy", noi_dung: "",
    tai_khoan_tao_id: requester.id, nguoi_gui_id: requester.employee_id!, phong_nguoi_gui_id: department,
  } });
  const status = page.getByRole("combobox", { name: "Lọc trạng thái" });
  const row = (title: string) => page.getByRole("button", { name: title, exact: true });
  const menu = page.getByRole("button", { name: /Thao tác với phiên bản/ });
  const remove = page.getByRole("menuitem", { name: "Xóa vĩnh viễn" });
  const confirm = page.getByRole("dialog");
  const deleteVersion = async () => {
    await confirm.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(page).toHaveURL(/\/workflows\?tab=templates/);
    await expect(page.getByText(/không còn trong danh sách bạn được xem/)).toHaveCount(0);
  };
  await as(page, manager);
  await page.goto(`/workflows?template=${draft.id}`, navigation);
  await expect(status).toHaveText("Đang dùng và nháp");
  await expect(row(name)).toHaveCount(1);
  await expect(row(retired.ten)).toHaveCount(0);
  await menu.click();
  await remove.click();
  await expect(confirm.getByRole("heading")).toContainText(`Xóa vĩnh viễn ${name} · v2`);
  await expect(confirm).toContainText(code);
  await expect(confirm.getByRole("button", { name: "Quay lại" })).toBeFocused();
  await page.screenshot({ path: test.info().outputPath("xoa-phien-ban.png") });
  await confirm.getByRole("button", { name: "Quay lại" }).click();
  await expect(confirm).toHaveCount(0);
  await menu.click();
  await remove.click();
  await deleteVersion();
  expect(await db.mau_quy_trinh.findUnique({ where: { id: draft.id } })).toBeNull();
  await expect(page.getByRole("row").filter({ has: row(name) })).not.toContainText("bản nháp");
  await row(name).click();
  await expect(page.locator(`#workflow-template-${live.id}`)).toBeVisible();
  await menu.click();
  await expect(page.getByRole("menuitem", { name: "Ngừng dùng" })).toBeVisible();
  await expect(remove).toHaveCount(0);
  await page.keyboard.press("Escape");
  await choose(page, "Lọc trạng thái", "Tất cả trạng thái");
  await expect(page).toHaveURL(/status=ALL/);
  await expect(row(retired.ten)).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.goto(`/workflows?template=${retired.id}`, navigation);
  await expect(status).toHaveText("Đã ngừng dùng");
  await expect(page.locator(`#workflow-template-${retired.id}`)).toBeVisible();
  await menu.click();
  await remove.click();
  await expect(confirm).toContainText(retired.ten);
  expect(await confirm.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("xoa-phien-ban-mobile.png") });
  await deleteVersion();
  expect(await db.mau_quy_trinh.findUnique({ where: { id: retired.id } })).toBeNull();
  await expect(status).toHaveText("Đang dùng và nháp");
  await row(unused.ten).click();
  await menu.click();
  await remove.click();
  await deleteVersion();
  await expect(row(unused.ten)).toHaveCount(0);
  expect(await db.mau_quy_trinh.findUnique({ where: { id: unused.id } })).toBeNull();
});

test("giao người khi chuyển bước theo đúng nhánh đã chọn", async ({ page }) => {
  test.setTimeout(180000);
  const reviewer = await account("REVIEWER", ["VIEW", "APPROVE"], (await person("Nguyễn An", company, otherDepartment)).id);
  const diagram = parallelDiagram({ C2: head.employee_id! });
  diagram.nodes = diagram.nodes.filter(node => node.id !== "E");
  diagram.edges = diagram.edges.filter(edge => edge.from !== "E" && edge.to !== "E");
  for (const node of diagram.nodes) {
    if (["B", "C", "D"].includes(node.id)) node.assignment = "PREVIOUS_ACTOR";
    if (["B", "D"].includes(node.id)) node.kind = "APPROVAL";
    if (node.id === "B") node.name = "Duyệt đề xuất";
    if (["C", "D"].includes(node.id)) node.name = "Thẩm định";
  }
  diagram.edges.find(e => e.id === "B-split")!.label = "Xin ý kiến hai phòng";
  diagram.edges.find(e => e.id === "split-C")!.label = "Kỹ thuật";
  diagram.edges.find(e => e.id === "split-D")!.label = "Tài chính";
  diagram.edges.push({ id: "direct", from: "B", to: "F", label: "Chuyển thẳng" });
  const template = await db.mau_quy_trinh.create({ data: {
    company_id: company, tai_khoan_tao_id: manager.id, ma: "GIAO_BUOC", ten: "Giao thẩm định", so_do: diagram,
  } });
  const navigation = { waitUntil: "domcontentloaded" } as const;
  await as(page, manager);
  await page.goto(`/workflows?template=${template.id}`, navigation);
  await page.locator(`#workflow-template-${template.id}`).getByRole("button", { name: "Phát hành v1" }).click();
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const record = await db.ho_so_quy_trinh.create({ data: {
    company_id: company, mau_quy_trinh_id: template.id, tieu_de: "Đề xuất đầu tư", noi_dung: "",
    tai_khoan_tao_id: requester.id, nguoi_gui_id: requester.employee_id!, phong_nguoi_gui_id: department,
  } });
  const url = `/workflows/${record.id}`;
  const confirmation = page.getByRole("region", { name: "Xác nhận thao tác" });
  const assignments = confirmation.getByRole("region", { name: "Phân công bước tiếp theo" });
  await as(page, requester);
  await page.goto(url, navigation);
  await page.getByRole("button", { name: "Gửi hồ sơ", exact: true }).click();
  await expect(confirmation.getByRole("button", { name: "Gửi hồ sơ" })).toBeDisabled();
  await choose(page, "Phòng ban", "Phòng thử nghiệm");
  await choose(page, "Người xử lý", "Trưởng phòng thử nghiệm");
  await confirmation.getByRole("button", { name: "Gửi hồ sơ" }).click();
  await expect(confirmation).toHaveCount(0);
  await as(page, head);
  await page.goto(url, navigation);
  await page.getByRole("button", { name: "Chuyển thẳng", exact: true }).click();
  await expect(assignments).toHaveCount(0);
  await confirmation.getByRole("button", { name: "Quay lại" }).click();
  await page.getByRole("button", { name: "Xin ý kiến hai phòng", exact: true }).click();
  const submit = confirmation.getByRole("button", { name: "Xin ý kiến hai phòng" });
  const select = async (branch: string, label: string, value: string) => {
    await assignments.getByRole("group", { name: new RegExp(branch) }).getByRole("combobox", { name: label }).click();
    await page.getByRole("option", { name: value }).click();
  };
  await expect(assignments.getByRole("group")).toHaveCount(2);
  await select("Kỹ thuật", "Phòng ban", "Phòng thử nghiệm");
  await select("Kỹ thuật", "Người xử lý", "IT thử nghiệm");
  await expect(submit).toBeDisabled();
  await select("Tài chính", "Phòng ban", "Phòng thử nghiệm");
  await select("Tài chính", "Người xử lý", "Trưởng phòng thử nghiệm");
  await expect(submit).toBeEnabled();
  await select("Tài chính", "Phòng ban", "Phòng mới");
  await expect(submit).toBeDisabled();
  await select("Tài chính", "Người xử lý", "Nguyễn An");
  await expect(submit).toBeEnabled();
  const hideDevBadge = "nextjs-portal { display: none }";
  await assignments.screenshot({ path: test.info().outputPath("phan-cong-song-song.png"), style: hideDevBadge });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await expect(assignments).toContainText("Đã phân công 2/2");
  expect(await assignments.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await assignments.screenshot({ path: test.info().outputPath("phan-cong-mobile.png"), style: hideDevBadge });
  await submit.click();
  await expect(confirmation).toHaveCount(0);
  const pending = await db.buoc_xu_ly_quy_trinh.findMany({
    where: { ho_so_quy_trinh_id: record.id, trang_thai: "PENDING" }, include: { buoc_mau: true },
  });
  expect(pending).toHaveLength(2);
  expect(pending.find(step => step.buoc_mau.loai_buoc === "TASK")?.nguoi_duoc_giao_id).toBe(it.employee_id);
  expect(pending.find(step => step.buoc_mau.loai_buoc === "APPROVAL")?.nguoi_duoc_giao_id).toBe(reviewer.employee_id);
});
