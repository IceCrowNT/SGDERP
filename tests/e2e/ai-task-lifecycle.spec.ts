import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { signAccount } from "../helpers/account-fixture";

const db = new PrismaClient();
const fixture = JSON.parse(readFileSync(
  process.env.TASK_TEST_FIXTURES || "outputs/task-ai-20261120/fixtures.json", "utf8",
));
test.beforeAll(() => expect(new URL(process.env.DATABASE_URL!).pathname).toMatch(/^\/sdg_tasks_test_\d+$/));
test.afterAll(() => db.$disconnect());

async function openFromBell(page: Page, title: string, id: number, nextAction: string) {
  await page.getByRole("button", { name: /^Thông báo/ }).click();
  await page.getByRole("button", { name: "Cần bạn xử lý", exact: true }).click();
  const row = page.getByRole("link", { name: new RegExp(title) });
  await expect(row).toHaveCount(1);
  await expect(page.getByRole("listitem").filter({ has: row })).toContainText(nextAction);
  await row.click();
  await expect(page).toHaveURL(url => url.pathname === "/" && url.searchParams.get("aiTask") === String(id));
  const panel = page.getByRole("complementary", { name: "Chi tiết công việc AI" });
  await expect(panel.getByRole("heading", { name: title, exact: true })).toBeVisible();
  return panel;
}

test("hai tài khoản xử lý và nghiệm thu cùng một yêu cầu ngay trong chat", async ({ page, context, browser, baseURL }) => {
  test.setTimeout(120000);
  const title = "Đổ mực máy in HCNS " + Date.now();
  const worker = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const stockMovements = () => db.giao_dich_vat_tu.count({ where: { company_id: fixture.companyId } });
    const initialStockMovements = await stockMovements();
    await signAccount(context, fixture.accounts.requester);
    await signAccount(worker, fixture.accounts.worker);
    await page.goto("/?desk=ai&aiChat=new");
    const chat = page.getByRole("region", { name: "Trợ lý AI", exact: true });
    await chat.getByRole("textbox", { name: "Yêu cầu AI" }).fill("Nhờ worker kiểm tra máy in không hoạt động");
    await chat.getByRole("button", { name: "Gửi yêu cầu", exact: true }).click();
    const draft = page.getByRole("complementary", { name: "Chi tiết công việc AI" });
    await expect(draft.getByLabel("Tiêu đề", { exact: true })).toBeVisible({ timeout: 45000 });
    await draft.getByLabel("Tiêu đề", { exact: true }).fill(title);
    await draft.getByRole("button", { name: "Gửi phiếu giao việc", exact: true }).click();
    const findTask = () => db.cong_viec_ho_tro.findFirst({ where: { company_id: fixture.companyId, tieu_de: title } });
    await expect.poll(findTask).not.toBeNull();
    const { id } = (await findTask())!;
    const conversation = new URL(page.url()).searchParams.get("aiChat");
    expect(Number(conversation)).toBeGreaterThan(0);
    const currentState = async () => (await findTask())?.trang_thai;

    const mobile = await worker.newPage();
    await mobile.goto("/?desk=ai");
    const work = await openFromBell(mobile, title, id, "Chờ bạn nhận việc");
    await work.getByRole("button", { name: "Nhận việc", exact: true }).click();
    await expect.poll(currentState).toBe("DANG_THUC_HIEN");
    const evidence = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#246" } }).png().toBuffer();
    await work.getByLabel(/Thêm bằng chứng/).setInputFiles({ name: "may-in.png", mimeType: "image/png", buffer: evidence });
    await expect(work.getByRole("checkbox", { name: "Gửi bằng chứng may-in.png" })).toBeChecked();
    await work.getByRole("button", { name: "Gửi nghiệm thu", exact: true }).click();
    await expect.poll(currentState).toBe("CHO_NGHIEM_THU");
    await expect(work.getByRole("button", { name: "Nghiệm thu và đóng" })).toHaveCount(0);

    const accept = await openFromBell(page, title, id, "Chờ bạn nghiệm thu");
    expect(new URL(page.url()).searchParams.get("aiChat")).toBe(conversation);
    await accept.getByRole("button", { name: "Nghiệm thu và đóng", exact: true }).click();
    await expect.poll(currentState).toBe("HOAN_THANH");
    await page.reload();
    await expect(accept.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(accept.getByRole("button", { name: "Nghiệm thu và đóng" })).toHaveCount(0);
    for (const action of ["BAO_XONG", "NGHIEM_THU"] as const) {
      expect(await db.lich_su_cong_viec.count({ where: { cong_viec_id: id, hanh_dong: action } })).toBe(1);
    }
    expect(await db.tep_cong_viec.count({ where: { cong_viec_id: id, su_kien_bao_xong_id: { not: null } } })).toBe(1);
    expect(await db.cong_viec_ho_tro.count({ where: { company_id: fixture.companyId, tieu_de: title } })).toBe(1);
    expect(await stockMovements()).toBe(initialStockMovements);
  } finally {
    await worker.close();
  }
});

test("chọn nghiệm thu trực tiếp trên đúng bản nháp trong chat", async ({ page, context }) => {
  const requestId = crypto.randomUUID();
  const title = "Lỗi khi tạo tài liệu " + requestId;
  const chat = await db.hoi_thoai_ai.create({
    data: { company_id: fixture.companyId, account_id: fixture.accounts.requester.id, tieu_de: title },
  });
  try {
    await db.tin_nhan_ai.create({data: {
      hoi_thoai_id: chat.id, company_id: fixture.companyId, ma_yeu_cau: requestId,
      vai_tro: "TRO_LY", trang_thai: "HOAN_TAT", noi_dung: "Bạn chọn cách nghiệm thu nào?",
      du_lieu_kem_theo: {
        version: 1, ngu_canh: [], draft: true,
        supportTaskDraft: { requestId, acceptanceChoices: ["NGUOI_YEU_CAU", "KHONG_CAN"], values: {
          title, description: "Kiểm tra lỗi tạo Word", category: "IT", nature: "HO_TRO", priority: "BINH_THUONG",
          targetType: "CA_NHAN", targetId: fixture.people.requestManager.id, acceptance: "QUAN_LY",
          startAt: "2040-01-02T09:00:00.000Z", deadline: null,
        } },
      },
    }});
    await signAccount(context, fixture.accounts.requester);
    await page.goto("/?desk=ai&aiChat=" + chat.id);
    await page.getByRole("button", {name: "Không yêu cầu nghiệm thu", exact: true}).click();
    const panel = page.getByRole("complementary", { name: "Chi tiết công việc AI" });
    await expect(panel.getByLabel("Tiêu đề", {exact:true})).toHaveValue(title);
    await expect(panel.getByRole("radio", {name:"Không yêu cầu nghiệm thu"})).toBeChecked();
    await expect(panel.getByRole("radio", {name:"Quản lý nghiệm thu"})).toHaveCount(0);
    expect(await db.cong_viec_ho_tro.count({where:{request_id:requestId}})).toBe(0);
    await panel.getByRole("button",{name:"Gửi phiếu giao việc",exact:true}).click();
    await expect.poll(async () => (await db.cong_viec_ho_tro.findFirst({where:{request_id:requestId}}))?.che_do_nghiem_thu).toBe("KHONG_CAN");
    const task = await db.cong_viec_ho_tro.findFirstOrThrow({where: {request_id: requestId}});
    expect(task.bat_dau_luc.getTime()).toBe(task.created_at.getTime());
  } finally {
    await db.hoi_thoai_ai.delete({where:{id:chat.id}});
  }
});
