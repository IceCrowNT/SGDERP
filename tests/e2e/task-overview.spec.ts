import { expect, test, type Locator, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { signAccount } from "../helpers/account-fixture";

test.skip(!/^\/sdg_tasks_test_\d+$/.test(new URL(process.env.DATABASE_URL ?? "postgresql://localhost/none").pathname), "Requires an isolated task database");
test.setTimeout(120_000);
const db = new PrismaClient();
const overview = "/tasks/overview";
const active = ["DANG_THUC_HIEN", "CAN_BO_SUNG"] as const;
type Account = {id: number; company_id: number; employee_id: number; phien_ban_dang_nhap: number};
let f: {companyId: number; supportDept: {id: number}; requestDept: {id: number}; accounts: Record<string, Account>};
const listCount = (page: Page) => page.getByRole("navigation", {name: "Phân trang công việc"});

test.beforeAll(async () => {
  f = JSON.parse(readFileSync(process.env.TASK_TEST_FIXTURES ?? "outputs/task-implementation-20261120/browser-fixtures.json", "utf8"));
});
test.afterAll(() => db.$disconnect());

async function checkCard(page: Page, link: Locator, count: number) {
  await expect(link).toHaveAccessibleName(new RegExp("(?:^|\\s)" + count + " việc$"));
  const destination = new URL(await link.getAttribute("href") ?? "", page.url()).href;
  await link.click();
  await expect(page).toHaveURL(destination, {timeout: 45_000});
  await expect(listCount(page)).toContainText(new RegExp("^" + count + " công việc · Trang"), {timeout: 45_000});
  await page.goBack();
  await expect(page).toHaveURL(/\/tasks\/overview$/);
  await expect(page.getByRole("heading", {name: "Tổng quan công việc", exact: true})).toBeVisible();
}

test("employee opens the module, reconciles actionable counts and returns from attention detail", async ({page, context}) => {
  await signAccount(context, f.accounts.requester);
  await page.goto(overview);
  await page.getByRole("button", {name: "Yêu cầu hỗ trợ", exact: true}).click();
  const form = page.getByRole("dialog");
  const title = "Kiểm tra máy in " + randomUUID();
  await form.getByLabel("Tiêu đề", {exact: true}).fill(title);
  await form.getByLabel("Nội dung", {exact: true}).fill("Cần kiểm tra máy in tại quầy lễ tân.");
  await form.getByRole("combobox", {name: "Người hỗ trợ *", exact: true}).click();
  await page.getByRole("option", {name: "worker", exact: true}).click();
  const oldest = await db.cong_viec_ho_tro.aggregate({
    where: {company_id: f.companyId}, _min: {han_hoan_thanh: true},
  });
  const oneDay = 86_400_000;
  const due = Math.min(Date.now(), oldest._min.han_hoan_thanh?.getTime() ?? Date.now()) - oneDay;
  await form.getByText(/^Thông tin thêm ·/).click();
  await form.getByLabel(/^Bắt đầu/).fill(new Date(due - oneDay).toISOString().slice(0, 16));
  await form.getByLabel("Hạn hoàn thành", {exact: true}).fill(new Date(due).toISOString().slice(0, 16));
  await form.getByRole("button", {name: "Gửi yêu cầu", exact: true}).click();
  await expect(page).toHaveURL(/\/tasks\/\d+\?returnTo=/);
  const late = await db.cong_viec_ho_tro.findFirstOrThrow({where: {company_id: f.companyId, tieu_de: title}});
  const worker = f.accounts.worker;
  await signAccount(context, worker);
  await page.goto("/tasks/" + late.id);
  await page.getByRole("button", {name: "Nhận việc", exact: true}).click();
  await expect.poll(() => db.cong_viec_ho_tro.count({
    where: {id: late.id, nguoi_thuc_hien_id: worker.employee_id, trang_thai: "DANG_THUC_HIEN"},
  })).toBe(1);
  const scope = { company_id: f.companyId };
  const [receive, review, doingOverdue] = await Promise.all([
    db.cong_viec_ho_tro.count({where: {...scope, trang_thai: "CHO_NHAN", nguoi_duoc_yeu_cau_id: worker.employee_id}}),
    db.cong_viec_ho_tro.count({where: {...scope, trang_thai: "CHO_NGHIEM_THU", nguoi_nghiem_thu_id: worker.employee_id}}),
    db.cong_viec_ho_tro.count({where: {...scope, trang_thai: {in: [...active]}, nguoi_thuc_hien_id: worker.employee_id, han_hoan_thanh: {lt: new Date()}}}),
  ]);
  await page.goto("/tasks");
  const entry = page.getByRole("link", {name: "Công việc", exact: true});
  await expect(entry).toHaveAttribute("href", overview);
  await entry.press("ArrowDown");
  const shortcuts = page.getByRole("dialog", {name: "Công việc", exact: true});
  await expect(shortcuts.getByRole("link", {name: "Công việc của tôi", exact: true})).toHaveAttribute("href", "/tasks");
  await page.keyboard.press("Escape");
  await expect(shortcuts).toBeHidden();
  await entry.press("Enter");
  await expect(page.getByRole("heading", {name: "Tổng quan công việc", exact: true})).toBeVisible();
  await expect(page.getByRole("region", {name: "Phòng tôi phụ trách"})).toHaveCount(0);
  const cards = page.getByRole("navigation", {name: "Công việc đến lượt tôi"});
  await checkCard(page, cards.getByRole("link", {name: /^Chờ tôi nhận/}), receive);
  await checkCard(page, cards.getByRole("link", {name: /^Chờ tôi nghiệm thu/}), review);
  await checkCard(page, cards.getByRole("link", {name: /^Việc tôi đang làm quá hạn/}), doingOverdue);
  const row = page.getByRole("region", {name: "Việc cần chú ý"}).getByRole("link").filter({hasText: late.tieu_de});
  await expect(row).toContainText("Quá hạn");
  await page.screenshot({path: test.info().outputPath("overview-employee.png"), fullPage: true});
  await row.click();
  await expect(page).toHaveURL(new RegExp("/tasks/" + late.id + "\\?returnTo="));
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe(overview);
  await page.getByRole("link", {name: "Về Tổng quan công việc", exact: true}).click();
  await expect(page).toHaveURL(/\/tasks\/overview$/);
  await expect(page.getByRole("heading", {name: "Tổng quan công việc", exact: true})).toBeVisible();
});

test("requester creates a support request and returns to the module overview", async ({page, context}) => {
  await signAccount(context, f.accounts.requester);
  await page.goto(overview);
  await page.getByRole("button", {name: "Yêu cầu hỗ trợ", exact: true}).click();
  const form = page.getByRole("dialog");
  const title = "Yêu cầu hỗ trợ phòng " + randomUUID();
  await form.getByLabel("Tiêu đề", {exact: true}).fill(title);
  await form.getByLabel("Nội dung", {exact: true}).fill("Máy in văn phòng không nhận lệnh in.");
  await form.getByRole("combobox", {name: "Gửi tới", exact: true}).click();
  await page.getByRole("option", {name: "Phòng ban", exact: true}).click();
  await form.getByRole("combobox", {name: "Phòng hỗ trợ *", exact: true}).click();
  await page.getByRole("option", {name: "Phòng hỗ trợ", exact: true}).click();
  await form.getByRole("button", {name: "Gửi yêu cầu", exact: true}).click();
  await expect(page).toHaveURL(/\/tasks\/\d+\?returnTo=/);
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe(overview);
  await expect(page.getByRole("heading", {name: title, exact: true})).toBeVisible();
  await page.getByRole("link", {name: "Về Tổng quan công việc", exact: true}).click();
  await expect(page.getByRole("heading", {name: "Tổng quan công việc", exact: true})).toBeVisible();
});

test("coordinator can open the queue and workload on desktop and mobile", async ({page, context}) => {
  await signAccount(context, f.accounts.supportManager);
  const scope = { company_id: f.companyId, phong_ho_tro_id: f.supportDept.id };
  const queue = await db.cong_viec_ho_tro.count({where: {...scope, trang_thai: "CHO_NHAN", loai_dich_nhan: "PHONG_BAN"}});
  const doing = await db.cong_viec_ho_tro.count({where: {...scope, trang_thai: {in: [...active]}, nguoi_thuc_hien_id: f.accounts.worker.employee_id}});
  await page.goto(overview);
  const section = page.getByRole("region", {name: "Phòng tôi phụ trách"});
  const unassigned = section.getByRole("link", {name: /^Chờ phân công/});
  await checkCard(page, unassigned, queue);
  await expect(section.getByRole("link", {name: /^worker \d+ việc$/})).toBeVisible();
  await page.screenshot({path: test.info().outputPath("overview-desktop.png"), fullPage: true});
  await page.setViewportSize({width: 390, height: 844});
  await page.goto("/tasks");
  await page.getByRole("button", {name: "Mở menu", exact: true}).click();
  await page.getByRole("dialog").getByRole("link", {name: "Công việc", exact: true}).click();
  await expect(page).toHaveURL(/\/tasks\/overview$/);
  await expect(section.getByRole("heading", {name: "Việc đang làm theo nhân viên"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path: test.info().outputPath("overview-mobile.png"), fullPage: true});
  await checkCard(page, section.getByRole("link", {name: /^worker \d+ việc$/}), doing);
  await page.setViewportSize({width: 320, height: 740});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("direct overview is permission checked, including its counts", async ({page, context}) => {
  await signAccount(context, f.accounts.noRights);
  await page.goto(overview);
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("navigation", {name: "Công việc đến lượt tôi"})).toHaveCount(0);
  await expect(page.getByRole("region", {name: "Phòng tôi phụ trách"})).toHaveCount(0);
  await expect(page.getByRole("button", {name: "Yêu cầu hỗ trợ", exact: true})).toHaveCount(0);
});
