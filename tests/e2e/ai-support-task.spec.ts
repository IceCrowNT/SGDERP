import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { signAccount } from "../helpers/account-fixture";
const db = new PrismaClient();
const out = process.env.TASK_QA_OUTPUT || "outputs/task-review-20261125";
const f = JSON.parse(
  readFileSync(
    process.env.TASK_TEST_FIXTURES || "outputs/task-ai-20261120/fixtures.json",
    "utf8",
  ),
);
test.beforeAll(() =>
  expect(new URL(process.env.DATABASE_URL!).pathname).toMatch(
    /^\/sdg_tasks_test_\d+$/,
  ),
);
test.afterAll(() => db.$disconnect());
test("AI ticket: recover draft, edit, confirm, reopen saved ticket without duplicate", async ({
  page,
  context,
}) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await signAccount(context, f.accounts.requester);
  await page.goto("/?aiChat=new");
  const count = await db.cong_viec_ho_tro.count({
    where: { company_id: f.companyId },
  });
  const chat = page.getByRole("region", { name: "Trợ lý AI", exact: true });
  await chat
    .getByRole("textbox", { name: "Yêu cầu AI", exact: true })
    .fill("Nhờ worker kiểm tra máy in không hoạt động");
  await chat.getByRole("button", { name: "Gửi yêu cầu", exact: true }).click();
  const panel = page.getByRole("complementary", {
    name: "Chi tiết công việc AI",
    exact: true,
  });
  await expect(panel.getByLabel("Tiêu đề", { exact: true })).toHaveValue(
    "Máy in cần hỗ trợ",
    { timeout: 45000 },
  );
  expect(
    await db.cong_viec_ho_tro.count({ where: { company_id: f.companyId } }),
  ).toBe(count);
  const conversation = await db.hoi_thoai_ai.findFirstOrThrow({
    where: { account_id: f.accounts.requester.id },
    orderBy: { id: "desc" },
  });
  const message = await db.tin_nhan_ai.findFirstOrThrow({
    where: { hoi_thoai_id: conversation.id, vai_tro: "TRO_LY" },
  });
  const draft = (
    message.du_lieu_kem_theo as { supportTaskDraft: { requestId: string } }
  ).supportTaskDraft;
  await page.reload();
  // History must restore the server-owned draft, not just component state.
  await chat
    .getByRole("button", { name: "Mở phiếu giao việc", exact: true })
    .click();
  await expect(panel.getByLabel("Tiêu đề", { exact: true })).toHaveValue(
    "Máy in cần hỗ trợ",
  );
  await expect(panel.getByLabel("Hạn hoàn thành", { exact: true })).toHaveValue(
    "",
  );
  await expect(panel.getByText(/^Thông tin thêm/)).toHaveCount(0);
  await expect(panel.getByLabel(/^Bắt đầu/)).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Gửi phiếu giao việc", exact: true })).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(panel.getByLabel("Tiêu đề", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `${out}/ai-draft-mobile.png`,
    fullPage: true,
    caret: "initial",
  });
  await panel
    .getByLabel("Tiêu đề", { exact: true })
    .fill("Máy in: đã kiểm tra nguồn điện");
  await panel.getByRole("button",{name:"Đóng bảng công việc",exact:true}).click();
  await chat.getByRole("button",{name:"Phiếu giao việc đang mở",exact:true}).click();
  await expect(panel.getByLabel("Tiêu đề",{exact:true})).toHaveValue("Máy in: đã kiểm tra nguồn điện");
  // Keyboard activation avoids the development-only Next Insight badge covering this mobile button.
  await panel.getByRole("button",{name:"Quay lại trao đổi",exact:true}).press("Enter");
  await chat.getByRole("button",{name:"Mở phiếu giao việc",exact:true}).click();
  await expect(panel.getByLabel("Tiêu đề",{exact:true})).toHaveValue("Máy in: đã kiểm tra nguồn điện");
  await panel.getByRole("button",{name:"Đóng bảng công việc",exact:true}).click();
  await page.setViewportSize({width:1440,height:1000});
  await page.getByRole("link",{name:"Công việc",exact:true}).press("ArrowDown");
  await page.getByRole("link",{name:"Công việc của tôi",exact:true}).click();
  await expect(page).toHaveURL(/\/tasks$/, { timeout: 30000 });
  await page.goBack();
  await chat.getByRole("button",{name:"Mở phiếu giao việc",exact:true}).click();
  await expect(panel.getByLabel("Tiêu đề",{exact:true})).toHaveValue("Máy in: đã kiểm tra nguồn điện");
  await page.setViewportSize({width:390,height:844});
  await panel.getByRole("button", { name: "Gửi phiếu giao việc", exact: true }).click();
  await expect(panel.getByRole("heading", { name: "Máy in: đã kiểm tra nguồn điện", exact: true })).toBeVisible();
  await expect
    .poll(() =>
      db.cong_viec_ho_tro.count({ where: { company_id: f.companyId } }),
    )
    .toBe(count + 1);
  const created = await db.cong_viec_ho_tro.findFirstOrThrow({
    where: { company_id: f.companyId, request_id: draft.requestId },
  });
  expect(created.tieu_de).toBe("Máy in: đã kiểm tra nguồn điện");
  expect(created.han_hoan_thanh).toBeNull();
  expect(created.bat_dau_luc.getTime()).toBe(created.created_at.getTime());
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.reload();
  await expect(panel.getByRole("heading", { name: created.tieu_de, exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Đóng bảng công việc", exact: true }).click();
  await expect(page).toHaveURL(url => !url.searchParams.has("aiTask"));
  await chat
    .getByRole("button", { name: "Mở phiếu giao việc", exact: true })
    .click();
  await expect(page).toHaveURL(url => url.searchParams.get("aiTask") === String(created.id));
  await expect(panel.getByRole("heading", { name: created.tieu_de, exact: true })).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Gửi phiếu giao việc", exact: true }),
  ).toHaveCount(0);
  expect(
    await db.cong_viec_ho_tro.count({ where: { company_id: f.companyId } }),
  ).toBe(count + 1);
  await page.screenshot({
    path: `${out}/ai-created-desktop.png`,
    fullPage: true,
    caret: "initial",
  });
  await panel.getByRole("button", { name: "Thao tác khác", exact: true }).click();
  await page.getByRole("menuitem", { name: "Mở trang chi tiết" }).click();
  await page.getByRole("link", { name: "Về Bàn làm việc" }).click();
  await expect(page.getByRole("tab", { name: "Trợ lý AI", exact: true })).toHaveAttribute("aria-selected", "true");
  expect(new URL(page.url()).searchParams.get("aiChat")).toBe(String(conversation.id));
  expect(errors).toEqual([]);
});

test('IT lookup offers real people, distinguishes duplicate names, preserves text and keeps HCNS as the support location', async ({ page, context }) => {
  test.setTimeout(120000);
  const ids = [f.people.worker.id, f.people.worker2.id, f.people.noRights.id];
  const original = await db.nhan_su.findMany({ where: { id: { in: ids }, company_id: f.companyId } });
  try {
    await db.nhan_su.updateMany({ where: { id: { in: ids }, company_id: f.companyId }, data: { chuc_vu: 'Nhân viên IT', ho_ten: 'Nguyễn Văn An' } });
    await signAccount(context, f.accounts.requester);
    await page.setViewportSize({ width: 1512, height: 982 });
    await page.goto('/?aiChat=new');
    const chat = page.getByRole('region', { name: 'Trợ lý AI', exact: true });
    const input = chat.getByRole('textbox', { name: 'Yêu cầu AI', exact: true });
    await input.fill('Nhờ IT đổ mực máy in phòng HCNS');
    await chat.getByRole('button', { name: 'Gửi yêu cầu', exact: true }).click();
    const worker = original.find(p=>p.id===f.people.worker2.id)!;
    const choose = chat.getByRole('button', { name: `Chọn Nguyễn Văn An (${worker.ma_nhan_su})`, exact: true });
    await expect(choose).toBeEnabled({timeout:45000});
    const blocked = original.find(p=>p.id===f.people.noRights.id)!;
    await expect(chat.getByRole('button',{name:`Chọn Nguyễn Văn An (${blocked.ma_nhan_su})`,exact:true})).toBeDisabled();
    await expect(chat.getByText('Chưa có tài khoản hoạt động với quyền nhận việc.',{exact:true})).toBeVisible();
    const conversationId=Number(new URL(page.url()).searchParams.get('aiChat'));
    await page.reload(); await expect(choose).toBeEnabled();
    const messages=await db.tin_nhan_ai.count({where:{hoi_thoai_id:conversationId}});
    await input.fill('Ưu tiên xử lý buổi chiều.'); await choose.click();
    await expect(input).toHaveValue(/Ưu tiên xử lý buổi chiều\.[\s\S]*Chọn người tiếp nhận:/);
    expect(await db.tin_nhan_ai.count({where:{hoi_thoai_id:conversationId}})).toBe(messages);
    await input.fill('');
    await page.screenshot({path:`${out}/choices-desktop.png`});
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>document.documentElement.classList.add('dark'));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`${out}/choices-mobile.png`});
    await choose.click();
    const panel=page.getByRole('complementary',{name:'Chi tiết công việc AI',exact:true});
    await expect(panel.getByLabel('Tiêu đề',{exact:true})).toHaveValue('Đổ mực máy in phòng HCNS',{timeout:45000});
    const answer=await db.tin_nhan_ai.findFirstOrThrow({where:{hoi_thoai_id:conversationId,vai_tro:'TRO_LY'},orderBy:{id:'desc'}});
    const draft=(answer.du_lieu_kem_theo as {supportTaskDraft:{requestId:string;values:{targetId:number;description:string}}}).supportTaskDraft;
    expect(draft.values.targetId).toBe(worker.id);expect(draft.values.description).toContain('HCNS');
    expect(await db.cong_viec_ho_tro.count({where:{company_id:f.companyId,request_id:draft.requestId}})).toBe(0);
  } finally {
    for(const person of original) await db.nhan_su.update({where:{id:person.id},data:{chuc_vu:person.chuc_vu,ho_ten:person.ho_ten}});
  }
});

test("mixed historical workflow proposal displays the workflow and keeps an earlier ticket selection in the composer", async ({ page, context }) => {
  const actor = f.accounts.requester;
  const assignee = await db.nhan_su.findFirstOrThrow({ where: { id: f.people.worker.id, company_id: f.companyId } });
  const target = { kind: "people", id: assignee.id, name: assignee.ho_ten, code: assignee.ma_nhan_su ?? "",
    position: "", department: "", canReceive: true, unavailableReason: null };
  const lookup = { tool: "lookup_support_targets", filters: {}, references: [{ kind: "people", ids: [assignee.id] }], supportTargets: [target] };
  const chat = await db.hoi_thoai_ai.create({ data: { company_id: f.companyId, account_id: actor.id, tieu_de: "Thử quy trình và hỗ trợ" } });
  const message = { hoi_thoai_id: chat.id, company_id: f.companyId, trang_thai: "HOAN_TAT", vai_tro: "TRO_LY" };
  const first = await db.tin_nhan_ai.create({ data: { ...message, ma_yeu_cau: randomUUID(), noi_dung: "Người tiếp nhận công việc",
    du_lieu_kem_theo: { version: 1, ngu_canh: [lookup] } } });
  await db.tin_nhan_ai.create({ data: { ...message, ma_yeu_cau: randomUUID(), noi_dung: "Hồ sơ đang chờ xem lại",
    du_lieu_kem_theo: { version: 1, ngu_canh: [lookup], workflowProposal: {
      kind: "record", templateName: "Đăng ký xe", values: { templateId: 1, title: "Chuyến đi", content: "Đi công tác thứ hai" },
    } } } });
  await signAccount(context, actor);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?desk=ai&aiChat=${chat.id}`);
  const choices = page.getByRole("button", { name: `Chọn ${target.name} (${target.code})`, exact: true });
  await expect(choices).toHaveCount(1);
  await page.getByRole("button", { name: "Xem đề xuất · Lưu hồ sơ nháp" }).click();
  const panel = page.getByRole("complementary", { name: "Quy trình cạnh chat" });
  await expect(panel.getByText("Đi công tác thứ hai")).toBeVisible();
  await choices.click();
  await expect(page.getByRole("textbox", { name: "Yêu cầu AI" })).toHaveValue(new RegExp(`tin nhắn #${first.id}`));
  await expect(panel).toBeVisible();
  expect(await db.tin_nhan_ai.count({ where: { hoi_thoai_id: chat.id } })).toBe(2);

  // A new support request in the same conversation still submits its own recipient choice.
  const latest = await db.tin_nhan_ai.create({ data: { ...message, ma_yeu_cau: randomUUID(), noi_dung: "Chọn người nhận cho yêu cầu hỗ trợ mới",
    du_lieu_kem_theo: { version: 1, ngu_canh: [lookup] } } });
  await page.reload();
  await expect(choices).toHaveCount(2);
  const isSelection = (body: string | null) => body?.includes(`tin nhắn #${latest.id}`) === true;
  await page.route("**/*", route => isSelection(route.request().postData()) ? route.abort() : route.continue());
  const submitted = page.waitForRequest(req => req.method() === "POST" && isSelection(req.postData()));
  await choices.last().click();
  await submitted;
});
