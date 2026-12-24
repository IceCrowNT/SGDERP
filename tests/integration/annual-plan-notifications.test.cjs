/* eslint-disable @typescript-eslint/no-require-imports -- Use real actions and signed sessions. Only Next's request context is supplied by the test. */
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const Module = require("node:module");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_(?:annual_plan|assets)_test_\d+$/);
const request = new AsyncLocalStorage();
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: request.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return originalLoad.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { mutateAnnualPlan } = require("../../src/actions/annual-plan.ts");
const { createSupportTask } = require("../../src/actions/support-task.ts");
const bell = require("../../src/actions/notification.ts");
const workflow = require("../../src/actions/workflow.ts");

after(async () => {
  Module._load = originalLoad;
  await db.$disconnect();
});

function ok(result) {
  assert.equal(result.success, true, [result.message, result.fieldErrors && JSON.stringify(result.fieldErrors)].filter(Boolean).join(" "));
  return result;
}
async function as(account, fn) {
  const token = await createSessionToken({
    userId: account.id, companyId: account.company_id, sessionVersion: account.phien_ban_dang_nhap,
  });
  return request.run(token, fn);
}
const annual = (actor, command) => as(actor, async () => ok(await mutateAnnualPlan({ requestId: randomUUID(), ...command })).data);
const pulse = (actor, afterId = 0) => as(actor, async () => ok(await bell.getNotificationPulse(afterId, actor.id)));
const inbox = (actor, actionable = false, throughId) =>
  as(actor, async () => ok(await bell.getAccountNotifications(1, actor.id, actionable, throughId)));
const read = (actor, id, scope) =>
  as(actor, async () => ok(await bell.markNotificationRead(id, actor.id, scope)));

async function person(companyId, departmentId, name, grants) {
  const employee = await db.nhan_su.create({ data: {
    company_id: companyId, department_id: departmentId, ma_nhan_su: name, ho_ten: name, tinh_trang_lam_viec: "ACTIVE",
  } });
  const permissions = await db.quyen.findMany({ where: { OR: grants.map(([phan_he, hanh_dong]) => ({ phan_he, hanh_dong, pham_vi: "ALL" })) } });
  assert.equal(permissions.length, grants.length, "All fixture permissions must exist in the migration");
  const role = await db.vai_tro.create({ data: {
    company_id: companyId, ma_vai_tro: name, ten_vai_tro: name,
    danh_sach_quyen: { create: permissions.map(p => ({ permission_id: p.id })) },
  } });
  return db.tai_khoan.create({ data: {
    company_id: companyId, employee_id: employee.id, ten_dang_nhap: "annual-bell-" + companyId + "-" + name,
    ten_hien_thi: name, mat_khau_bam: "disabled", danh_sach_vai_tro: { create: { role_id: role.id } },
  } });
}

async function createWorkflowNotice(manager, worker) {
  const { id } = ok(await as(manager, () => workflow.saveWorkflowTemplate({
    code: "BELL", name: "Duyệt phiếu khảo sát", description: "",
    steps: [{ name: "Người phụ trách duyệt", instructions: "", kind: "APPROVAL", assignment: "REQUESTER_DEPARTMENT_HEAD", employeeId: null }],
  })));
  const template = await db.mau_quy_trinh.findUniqueOrThrow({ where: { id } });
  ok(await as(manager, () => workflow.changeWorkflowTemplate({ id, version: template.updated_at.toISOString(), command: "PUBLISH" })));
  const draft = ok(await as(worker, () => workflow.saveWorkflowDraft({ templateId: id, title: "Phiếu khảo sát thử", content: "Đề nghị duyệt khảo sát." })));
  const record = await db.ho_so_quy_trinh.findUniqueOrThrow({ where: { id: draft.id } });
  ok(await as(worker, () => workflow.actOnWorkflow({ id: record.id, version: record.updated_at.toISOString(), command: "SUBMIT", reason: "" })));
  return record.id;
}

test("annual-plan bell follows approval, groups four sources, and enforces the recipient's current rights", async (t) => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Annual bell " + randomUUID() } });
  const dep = await db.phong_ban.create({ data: { company_id: company.id, ma_phong_ban: "IT", ten_phong_ban: "Phòng thử" } });
  const grant = (module, ...actions) => actions.map(action => [module, action]);
  const worker = await person(company.id, dep.id, "WORKER", [
    ...grant("ANNUAL_PLAN", "VIEW", "UPDATE"), ...grant("SUPPORT_TASK", "VIEW", "CREATE", "ACCEPT"), ...grant("WORKFLOW", "VIEW", "CREATE"),
  ]);
  const manager = await person(company.id, dep.id, "HEAD", [
    ...grant("ANNUAL_PLAN", "VIEW", "MANAGE"), ...grant("SUPPORT_TASK", "VIEW", "EXECUTE"),
    ...grant("WORKFLOW", "VIEW", "APPROVE", "MANAGE"), ...grant("ACCOUNTS", "MANAGE"), ...grant("ROLES", "MANAGE"),
  ]);
  const director = await person(company.id, dep.id, "DIRECTOR", grant("ANNUAL_PLAN", "VIEW", "APPROVE"));
  await db.phong_ban.update({ where: { id: dep.id }, data: { nguoi_phu_trach_id: manager.employee_id } });
  const { planId } = await annual(manager, { kind: "createPlan", departmentId: dep.id, year: 2027, title: "Kế hoạch thử" });
  const planCommand = async (actor, kind, fields = {}) => {
    const plan = await db.ke_hoach_nam.findUniqueOrThrow({ where: { id: planId } });
    return annual(actor, { kind, planId, planVersion: plan.version, ...fields });
  };
  const { itemId } = await planCommand(manager, "createItem", {
    parentId: null, itemKind: "CONG_VIEC", title: "Khảo sát hiện trạng", due: "2027-01-05", assigneeId: worker.employee_id,
  });
  const changeItem = async (actor, kind, fields) => {
    const item = await db.muc_ke_hoach.findUniqueOrThrow({ where: { id: itemId } });
    return annual(actor, { kind, planId, itemId, version: item.version, ...fields });
  };

  assert.equal((await pulse(worker)).unread, 0);
  await planCommand(manager, "submitPlan");
  const submitted = await pulse(director);
  assert.equal(submitted.unread, 1);
  assert.equal(submitted.latest.planHref, "/plans/" + planId);
  assert.equal((await inbox(director, true)).rows[0].actionLabel, "Chờ bạn duyệt kế hoạch");
  await read(worker, submitted.latest.id, "one");
  assert.equal((await pulse(director)).unread, 1, "Another account cannot read this event");
  await planCommand(director, "returnPlan", { reason: "Điều chỉnh phạm vi" });
  assert.equal((await inbox(manager, true)).rows[0].loai, "KE_HOACH_TRA_LAI");
  assert.equal((await inbox(director)).total, 0, "Director loses access to the returned draft");
  assert.equal((await pulse(worker)).unread, 0);

  await planCommand(manager, "submitPlan");
  const resubmitted = await inbox(director);
  assert.equal(resubmitted.total, 1);
  assert.equal(resubmitted.rows[0].unreadCount, 2);
  await read(director, resubmitted.rows[0].id, "task");
  assert.equal((await pulse(director)).unread, 0);
  await planCommand(director, "approvePlan");
  const assigned = await pulse(worker);
  assert.equal(assigned.unread, 1);
  assert.equal(assigned.latest.source, "planItem");
  assert.equal(assigned.latest.planHref, "/plans/" + planId + "?item=" + itemId);
  assert.equal((await inbox(worker, true)).rows[0].actionLabel, "Cập nhật việc kế hoạch");
  const midnight = Date.parse("2027-01-06T00:00:00+07:00");
  const clock = t.mock.method(Date, "now", () => midnight - 1);
  assert.equal((await inbox(worker, "new")).total, 1);
  assert.equal((await inbox(worker, "upcoming")).total, 0);
  assert.equal((await inbox(worker, "overdue")).total, 0);
  clock.mock.mockImplementation(() => midnight);
  assert.equal((await inbox(worker, "overdue")).total, 1);
  assert.equal((await inbox(worker, "new")).total, 0);
  clock.mock.restore();
  const approved = await inbox(manager);
  assert.equal(approved.total, 1);
  assert.equal(approved.rows[0].loai, "KE_HOACH_DA_DUYET");
  assert.equal(approved.rows[0].unreadCount, 2);
  assert.equal((await inbox(manager, true)).total, 0);

  await changeItem(worker, "progress", { status: "HOAN_THANH", outcome: "Đã khảo sát" });
  assert.equal((await inbox(worker, true)).total, 0);
  const ticket = ok(await as(worker, () => createSupportTask({
    requestId: randomUUID(), title: "Cấp quyền khảo sát", description: "Thử chuông", category: "IT",
    nature: "HO_TRO", priority: "BINH_THUONG", targetType: "CA_NHAN", targetId: manager.employee_id,
    acceptance: "NGUOI_YEU_CAU", startAt: null, deadline: null,
  })));
  const workflowId = await createWorkflowNotice(manager, worker);
  const mixed = await inbox(manager);
  const groups = new Map(mixed.rows.map(row => [row.source, row]));
  assert.equal(mixed.total, 4);
  assert.equal(groups.get("plan").targetId, planId);
  assert.equal(groups.get("planItem").targetId, itemId);
  assert.equal(groups.get("task").targetId, ticket.id);
  assert.equal(groups.get("workflow").targetId, workflowId);
  assert.deepEqual((await inbox(manager, true)).rows.map(row => row.source).sort(), ["task", "workflow"]);
  await read(manager, groups.get("planItem").id, "task");
  const afterGroup = await inbox(manager);
  assert.equal(afterGroup.unread, mixed.unread - 1);
  assert.equal(afterGroup.rows.find(row => row.source === "plan").unreadCount, 2);
  const page = await inbox(manager, false, approved.throughId);
  assert.deepEqual(page.rows.map(row => row.source), ["plan"]);
  await read(manager, page.throughId, "inbox");
  const afterSnapshotRead = await inbox(manager);
  assert.equal(afterSnapshotRead.rows.find(row => row.source === "plan").unreadCount, 0);
  assert.equal(afterSnapshotRead.rows.find(row => row.source === "task").unreadCount, 1);
  assert.equal(afterSnapshotRead.rows.find(row => row.source === "workflow").unreadCount, 1);

  await changeItem(manager, "progress", { status: "DANG_THUC_HIEN", reason: "Khảo sát bổ sung" });
  const additional = await pulse(worker, assigned.cursor);
  assert.equal(additional.newCount, 1);
  assert.equal(additional.latest.targetId, itemId);
  const reopened = (await inbox(worker)).rows.find(row => row.source === "planItem");
  assert.equal(reopened.unreadCount, 2);
  await read(worker, reopened.id, "one");
  assert.equal((await inbox(worker)).rows.find(row => row.source === "planItem").unreadCount, 1);
  await db.vai_tro_quyen.deleteMany({ where: {
    vai_tro: { company_id: company.id, ma_vai_tro: "WORKER" }, quyen: { phan_he: "ANNUAL_PLAN", hanh_dong: "VIEW" },
  } });
  const otherSources = await inbox(worker);
  assert.ok(otherSources.rows.every(row => !["planItem", "plan"].includes(row.source)));
  const afterRevocation = await pulse(worker);
  assert.equal(afterRevocation.unread, otherSources.rows.reduce((sum, row) => sum + row.unreadCount, 0));
  assert.notEqual(afterRevocation.latest?.source, "planItem");
  await read(worker, assigned.latest.id, "task");
  const old = await db.thong_bao_cong_viec.findUniqueOrThrow({ where: { id: assigned.latest.id } });
  assert.equal(old.da_doc_luc, null, "A hidden plan notification cannot be marked as read");
  assert.equal((await as(worker, () => bell.getNotificationPulse(0, manager.id))).success, false);
});
