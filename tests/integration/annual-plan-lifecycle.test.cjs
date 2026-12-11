/* eslint-disable @typescript-eslint/no-require-imports -- Real Server Actions in an isolated PostgreSQL database. */
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const Module = require("node:module");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_(?:annual_plan|assets)_test_\d+$/);
const context = new AsyncLocalStorage();
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: context.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return originalLoad.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { splitAnnualPoints } = require("../../src/lib/annual-plan.ts");
const { todayVietnam } = require("../../src/lib/asset-depreciation.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const workflow = require("../../src/actions/workflow.ts");
const { diagramFromSteps } = require("../../src/lib/workflow-diagram.ts");
const {
  getAnnualPlans,
  getAnnualPlan,
  getAnnualWorkList,
  getAnnualItemHistory,
  getAnnualLinkedWorkflows,
  mutateAnnualPlan,
} = require("../../src/actions/annual-plan.ts");

after(() => db.$disconnect());

function ok(result) {
  assert.equal(result.success, true, result.message);
  return result.data;
}
function rejected(result, pattern) {
  assert.equal(result.success, false);
  if (pattern) assert.match(result.message, pattern);
}
async function as(account, fn) {
  return context.run(
    await createSessionToken({
      userId: account.id,
      companyId: account.company_id,
      sessionVersion: account.phien_ban_dang_nhap,
    }),
    fn,
  );
}
const send = (user, command) => as(user, () => mutateAnnualPlan({ requestId: randomUUID(), ...command }));

async function account(company, department, name, grants, employeeId) {
  const person =
    employeeId ??
    (
      await db.nhan_su.create({
        data: {
          company_id: company.id,
          department_id: department.id,
          ho_ten: name,
          tinh_trang_lam_viec: "ACTIVE",
        },
      })
    ).id;
  const permissions = await db.quyen.findMany({
    where: {
      phan_he: "ANNUAL_PLAN",
      hanh_dong: { in: grants },
      pham_vi: "ALL",
    },
  });
  assert.equal(permissions.length, grants.length);
  const role = await db.vai_tro.create({
    data: {
      company_id: company.id,
      ma_vai_tro: name,
      ten_vai_tro: name,
      danh_sach_quyen: { create: permissions.map((p) => ({ permission_id: p.id })) },
    },
  });
  return db.tai_khoan.create({
    data: {
      ten_dang_nhap: "annual-" + randomUUID(),
      ten_hien_thi: name,
      mat_khau_bam: "disabled",
      company_id: company.id,
      employee_id: person,
      danh_sach_vai_tro: { create: { role_id: role.id } },
    },
  });
}

test("Từ bản nháp đến việc cá nhân, điểm và thông báo theo quyền hiện hành", async () => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Kế hoạch thử " + randomUUID() } });
  const department = await db.phong_ban.create({
    data: {
      company_id: company.id,
      ma_phong_ban: "HCNS",
      ten_phong_ban: "Hành chính nhân sự",
    },
  });
  const team = await db.phong_ban.create({
    data: {
      company_id: company.id,
      parent_id: department.id,
      ma_phong_ban: "HC",
      ten_phong_ban: "Hành chính",
    },
  });
  const manager = await account(company, department, "HEAD", ["VIEW", "MANAGE", "APPROVE"]);
  const samePerson = await account(
    company,
    department,
    "SECOND_ACCOUNT",
    ["VIEW", "APPROVE"],
    manager.employee_id,
  );
  const director = await account(company, department, "DIRECTOR", ["VIEW", "APPROVE"]);
  const worker = await account(company, team, "EMPLOYEE", ["VIEW", "UPDATE"]);
  const peer = await account(company, department, "PEER", ["VIEW", "UPDATE"]);
  const observer = await account(company, department, "OVERVIEW", ["VIEW", "VIEW_ALL"]);
  const noView = await account(company, department, "NO_VIEW", ["APPROVE"]);
  await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: manager.employee_id } });

  const { planId } = ok(
    await send(manager, { kind: "createPlan", departmentId: department.id, year: 2026, title: "Kế hoạch HCNS" }),
  );
  const plan = async (user = manager) => ok(await as(user, () => getAnnualPlan(planId)));
  const item = async (id) => (await plan()).items.find((i) => i.id === id);
  const list = async (user, mode, state = "open") =>
    ok(await as(user, () => getAnnualWorkList(mode, { year: 2026, state })));
  const notice = (type, user) =>
    db.thong_bao_cong_viec.count({ where: { company_id: company.id, loai: type, tai_khoan_nhan_id: user.id } });
  const withPlan = async (user, command) =>
    send(user, { planId, planVersion: (await plan()).version, ...command });
  const withItem = async (user, id, command) =>
    send(user, { planId, itemId: id, version: (await item(id)).version, ...command });

  const { itemId: parent } = ok(
    await withPlan(manager, {
      kind: "createItem",
      parentId: null,
      itemKind: "CONG_VIEC",
      title: "Khám sức khỏe",
      assigneeId: worker.employee_id,
      due: "2000-01-01",
    }),
  );
  ok(await withItem(manager, parent, { kind: "editItem", title: "Khám sức khỏe", points: 2 }));
  const { itemId: privateItem } = ok(
    await withPlan(manager, {
      kind: "createItem",
      parentId: null,
      itemKind: "CONG_VIEC",
      title: "Nhiệm vụ khác của phòng",
      due: todayVietnam(),
    }),
  );
  assert.equal((await list(worker, "mine")).total, 0);
  assert.equal((await list(manager, "department")).total, 0);
  assert.equal(await notice("KE_HOACH_GIAO_VIEC", worker), 0);
  for (const user of [worker, director, observer, samePerson, noView]) {
    rejected(await as(user, () => getAnnualPlan(planId)));
  }
  ok(await withPlan(manager, { kind: "submitPlan" }));
  const overview = async (user, year = 2026) => ok(await as(user, () => getAnnualPlans(year)));
  assert.deepEqual((await overview(director)).attentionItems, []);
  assert.ok((await overview(director)).plans.some(p => p.id === planId && p.status === "CHO_DUYET"));
  assert.equal((await overview(observer)).plans.length, 0);
  assert.equal(await notice("KE_HOACH_TRINH_DUYET", director), 1);
  assert.equal(await notice("KE_HOACH_TRINH_DUYET", manager), 1);
  assert.equal(await notice("KE_HOACH_TRINH_DUYET", samePerson), 1);
  assert.equal((await plan(manager)).canReview, true);
  assert.equal((await plan(samePerson)).canReview, true);
  rejected(await withPlan(worker, { kind: "approvePlan" }));
  rejected(await withPlan(noView, { kind: "approvePlan" }));
  rejected(await withItem(manager, parent, { kind: "editItem", title: "Sửa khi đang duyệt" }));
  assert.equal((await plan(director)).canReview, true);
  assert.equal((await plan(director)).items.find((i) => i.id === parent).needsReassignment, false);
  ok(await withPlan(manager, { kind: "returnPlan", reason: "Bổ sung nội dung" }));
  assert.equal((await plan()).returnReason, "Bổ sung nội dung");
  assert.equal(await notice("KE_HOACH_TRA_LAI", manager), 1);
  assert.equal(await notice("KE_HOACH_GIAO_VIEC", worker), 0);
  ok(
    await withItem(manager, parent, {
      kind: "editItem",
      title: "Khám sức khỏe",
      target: "Có danh sách nhân sự tham gia",
    }),
  );
  ok(await withPlan(manager, { kind: "submitPlan" }));
  const approval = { kind: "approvePlan", planId, planVersion: (await plan()).version, requestId: randomUUID() };
  const approvals = await Promise.all([send(director, approval), send(director, approval)]);
  approvals.forEach(ok);
  ok(await withItem(manager, privateItem, { kind: "progress", status: "DANG_THUC_HIEN", blocker: "Chờ xác nhận" }));
  const startedPrivateItem = await item(privateItem);
  assert.deepEqual(startedPrivateItem.actual, [{ start: todayVietnam(new Date(startedPrivateItem.updated)), end: null }]);
  for (const user of [manager, observer, director]) {
    const attention = (await overview(user)).attentionItems;
    assert.deepEqual(attention.filter(i => i.overdue).map(i => i.id), [parent]);
    assert.deepEqual(attention.filter(i => i.blocker).map(i => [i.id, i.blocker]), [[privateItem, "Chờ xác nhận"]]);
  }
  assert.equal((await overview(worker)).attentionItems, null);
  assert.deepEqual((await overview(samePerson)).attentionItems, []);
  assert.deepEqual((await overview(observer, 2027)).attentionItems, []);
  const otherReviewer = await account(company, team, "OTHER_REVIEWER", ["VIEW", "APPROVE"], worker.employee_id);
  assert.deepEqual((await overview(otherReviewer)).attentionItems.map(i => i.id), [parent]);
  assert.equal(await notice("KE_HOACH_DA_DUYET", manager), 1);
  assert.equal(await notice("KE_HOACH_GIAO_VIEC", worker), 1);
  assert.equal((await plan(director)).items.length, 2);
  assert.equal((await list(worker, "mine")).total, 1);
  assert.deepEqual(
    (await list(manager, "department")).rows.map((r) => r.id),
    [privateItem],
  );
  assert.deepEqual(
    (await plan(worker)).items.map((i) => i.id),
    [parent],
  );
  rejected(await as(peer, () => getAnnualPlan(planId)));
  rejected(await withItem(manager, parent, { kind: "editItem", title: "Sửa nội dung gốc" }));
  rejected(
    await withPlan(worker, {
      kind: "createItem",
      parentId: parent,
      itemKind: "CONG_VIEC",
      title: "Giao hộ",
      assigneeId: peer.employee_id,
    }),
  );

  const children = [];
  for (let n = 0; n < 3; n++) {
    children.push(
      ok(
        await withPlan(worker, {
          kind: "createItem",
          parentId: parent,
          itemKind: "CONG_VIEC",
          title: "Việc con " + n,
          ...(n === 2 ? { assigneeId: null } : {}),
        }),
      ).itemId,
    );
  }
  assert.equal(await notice("KE_HOACH_CHO_PHAN_CONG", manager), 1);
  assert.deepEqual(
    new Set((await list(manager, "department")).rows.map((i) => i.id)),
    new Set([children[2], privateItem]),
  );
  rejected(
    await withItem(worker, parent, { kind: "progress", status: "HOAN_THANH", outcome: "Đã xong" }),
    /việc con/,
  );
  ok(await withPlan(manager, { kind: "allocate", itemId: parent, mode: "equal" }));
  assert.deepEqual(
    (await plan()).items.filter((i) => children.includes(i.id)).map((i) => i.points),
    [0.67, 0.67, 0.66],
  );
  const badAllocation = await withPlan(manager, {
    kind: "allocate",
    itemId: parent,
    mode: "manual",
    allocations: children.map((itemId) => ({ itemId, points: 1 })),
  });
  rejected(badAllocation, /Tổng điểm/);
  assert.equal((await item(children[0])).points, 0.67);
  ok(await withItem(manager, children[2], { kind: "assign", assigneeId: peer.employee_id }));
  const peerView = await plan(peer);
  assert.deepEqual(
    peerView.items.map((i) => i.id),
    [parent, children[2]],
  );
  assert.equal(peerView.items[0].access, "ancestor");
  assert.equal(peerView.items[0].points, null);
  const workerView = await plan(worker);
  assert.equal(workerView.items.find((i) => i.id === children[2]).assignee, null);
  assert.equal(workerView.items.find((i) => i.id === children[2]).points, null);
  const before = await item(children[0]);
  const progresses = await Promise.all(
    ["A", "B"].map((outcome) =>
      send(worker, {
        kind: "progress",
        planId,
        itemId: before.id,
        version: before.version,
        status: "DANG_THUC_HIEN",
        outcome,
      }),
    ),
  );
  assert.equal(progresses.filter((r) => r.success).length, 1);
  const startedChild = await item(children[0]);
  const childStart = todayVietnam(new Date(startedChild.updated));
  for (const [n, id] of children.entries()) {
    ok(
      await withItem(n === 2 ? peer : worker, id, {
        kind: "progress",
        status: "HOAN_THANH",
        outcome: "Đã ghi nhận kết quả",
      }),
    );
  }
  ok(
    await withItem(worker, parent, {
      kind: "progress",
      status: "HOAN_THANH",
      outcome: "Hoàn thành toàn bộ đợt khám",
    }),
  );
  assert.equal((await plan()).total, 2);
  assert.equal((await plan()).done, 1);
  assert.deepEqual((await overview(observer)).attentionItems.map(i => i.id), [privateItem]);
  assert.equal((await plan(worker)).total, 1);
  assert.equal((await plan(worker)).done, 1);
  const finishedChild = await item(children[0]);
  assert.deepEqual(finishedChild.actual, [{ start: childStart, end: todayVietnam(new Date(finishedChild.updated)) }]);
  const closedParent = await item(parent);
  const closedDay = todayVietnam(new Date(closedParent.updated));
  assert.deepEqual(closedParent.actual, [{ start: null, end: closedDay }]);
  assert.deepEqual((await plan(peer)).items.find(i => i.id === parent).actual, []);
  assert.deepEqual((await plan(worker)).items.find(i => i.id === children[2]).actual, []);
  rejected(await withItem(worker, parent, { kind: "progress", status: "DANG_THUC_HIEN", reason: "bổ sung" }));
  rejected(await withItem(manager, parent, { kind: "progress", status: "DANG_THUC_HIEN" }));
  ok(await withItem(manager, parent, { kind: "progress", status: "DANG_THUC_HIEN", reason: "Bổ sung biên bản" }));
  const reopenedParent = await item(parent);
  assert.deepEqual(reopenedParent.actual, [
    { start: null, end: closedDay },
    { start: todayVietnam(new Date(reopenedParent.updated)), end: null },
  ]);
  assert.equal(await notice("KE_HOACH_MO_LAI", worker), 1);
  assert.ok(
    ok(await as(worker, () => getAnnualItemHistory(planId, parent))).some((h) =>
      h.after?.includes("Bổ sung biên bản"),
    ),
  );
  rejected(await as(peer, () => getAnnualItemHistory(planId, parent)));
  assert.equal(ok(await as(observer, () => getAnnualPlans(2026))).plans[0].total, 2);
  // HR transfer is effective immediately for all read, mutation and queue entry points.
  const otherDepartment = await db.phong_ban.create({
    data: {
      company_id: company.id,
      ma_phong_ban: "KT",
      ten_phong_ban: "Kế toán",
    },
  });
  await db.nhan_su.update({ where: { id: worker.employee_id }, data: { department_id: otherDepartment.id } });
  assert.equal((await list(worker, "mine")).total, 0);
  rejected(await as(worker, () => getAnnualPlan(planId)));
  rejected(
    await withItem(worker, parent, {
      kind: "progress",
      status: "DANG_THUC_HIEN",
      outcome: "sau khi chuyển phòng",
    }),
  );
  assert.equal((await list(manager, "department")).rows.find((i) => i.id === parent).needsReassignment, true);
  ok(await withItem(manager, parent, { kind: "assign", assigneeId: peer.employee_id }));
  assert.equal(
    (await list(manager, "department")).rows.some((i) => i.id === parent),
    false,
  );
  assert.equal(
    (await list(peer, "mine")).rows.some((i) => i.id === parent),
    true,
  );

  const otherCompany = await db.cong_ty.create({
    data: { ten_cong_ty: "Pháp nhân ngoài phạm vi " + randomUUID() },
  });
  const foreignDepartment = await db.phong_ban.create({
    data: {
      company_id: otherCompany.id,
      ma_phong_ban: "HCNS",
      ten_phong_ban: "HCNS pháp nhân khác",
    },
  });
  const outsider = await account(otherCompany, foreignDepartment, "DIRECTOR", [
    "VIEW",
    "VIEW_ALL",
    "MANAGE",
    "UPDATE",
    "APPROVE",
  ]);
  const foreignIndex = ok(await as(outsider, () => getAnnualPlans(2026)));
  assert.equal(foreignIndex.plans.length, 0);
  assert.deepEqual(foreignIndex.attentionItems, []);
  rejected(await as(outsider, () => getAnnualPlan(planId)));
  rejected(await withItem(outsider, parent, { kind: "progress", status: "DANG_THUC_HIEN" }));
  rejected(await withItem(manager, parent, { kind: "assign", assigneeId: outsider.employee_id }));
});

test("Tổng quan tính tiến trình một lần cho mỗi nhánh công việc trong phạm vi người xem", async () => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Thử tiến trình " + randomUUID() } });
  const department = await db.phong_ban.create({
    data: { company_id: company.id, ma_phong_ban: "QLDA", ten_phong_ban: "Ban quản lý dự án" },
  });
  const manager = await account(company, department, "HEAD", ["VIEW", "MANAGE"]);
  const director = await account(company, department, "DIRECTOR", ["VIEW", "APPROVE"]);
  const worker = await account(company, department, "EMPLOYEE", ["VIEW", "UPDATE"]);
  await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: manager.employee_id } });
  const { planId } = ok(await send(manager, { kind: "createPlan", departmentId: department.id, year: 2027, title: "Kế hoạch 2027" }));
  const plan = () => as(manager, () => getAnnualPlan(planId)).then(ok);
  const overview = (user) => as(user, () => getAnnualPlans(2027)).then(ok);
  async function add(title, parentId = null, fields = {}) {
    const row = await db.muc_ke_hoach.create({ data: {
      company_id: company.id, ke_hoach_id: planId, loai: "CONG_VIEC", tieu_de: title, parent_id: parentId, ...fields,
    } });
    return row.id;
  }
  async function update(itemId, status) {
    const item = (await plan()).items.find(row => row.id === itemId);
    ok(await send(manager, {
      planId, kind: "progress", itemId, version: item.version, status,
      ...(status === "HOAN_THANH" && { outcome: "Đã nghiệm thu" }),
    }));
  }
  async function expectProgress(user, { done = 0, active = 0, notStarted = 0, unreported = 0 }) {
    const row = (await overview(user)).plans.find(p => p.id === planId);
    assert.deepEqual(row.progress, { active, notStarted, unreported });
    assert.equal(row.done, done);
    assert.equal(row.total, done + active + notStarted + unreported);
  }

  await expectProgress(manager, {});
  const group = await add("Công trình", null, { loai: "NHOM" });
  const main = await add("Xây trạm điện", group);
  const branch = await add("Lắp thiết bị", main, { nguoi_thuc_hien_id: worker.employee_id });
  const leaf = await add("Đấu dây", branch);
  const sibling = await add("Chuẩn bị mặt bằng", main);
  const other = await add("Khảo sát dự án", group);
  await add("Việc chưa báo cáo");
  await add("Việc đã gỡ", null, { deleted_at: new Date() });
  await expectProgress(manager, { unreported: 3 });
  assert.equal((await overview(worker)).plans.length, 0);
  ok(await send(manager, { kind: "submitPlan", planId, planVersion: (await plan()).version }));
  assert.equal((await overview(director)).plans[0].status, "CHO_DUYET");
  ok(await send(director, { kind: "approvePlan", planId, planVersion: (await plan()).version }));
  await expectProgress(manager, { unreported: 3 });
  await expectProgress(worker, { unreported: 1 });

  await update(other, "CHUA_THUC_HIEN");
  await update(sibling, "DANG_THUC_HIEN");
  await expectProgress(manager, { active: 1, notStarted: 1, unreported: 1 });
  // Người được giao nhánh lắp thiết bị không thấy tiến độ của nhánh mặt bằng.
  await expectProgress(worker, { unreported: 1 });
  await update(sibling, "CHUA_THUC_HIEN");
  await expectProgress(manager, { notStarted: 2, unreported: 1 });
  await update(leaf, "DANG_THUC_HIEN");
  await expectProgress(manager, { active: 1, notStarted: 1, unreported: 1 });
  await expectProgress(worker, { active: 1 });
  await update(leaf, "HOAN_THANH");
  await expectProgress(worker, { active: 1 });
  await update(branch, "HOAN_THANH");
  await expectProgress(worker, { done: 1 });
  await update(sibling, "HOAN_THANH");
  // Cả hai việc con đã xong nhưng người phụ trách chưa báo xong công việc cha.
  await expectProgress(manager, { active: 1, notStarted: 1, unreported: 1 });
  await update(main, "HOAN_THANH");
  await expectProgress(manager, { done: 1, notStarted: 1, unreported: 1 });
});

test("Chỉ lưu các gợi ý đã xác nhận trong bản nháp, nguyên lô và đúng một lần", async () => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Thử gợi ý " + randomUUID() } });
  const department = await db.phong_ban.create({
    data: { company_id: company.id, ma_phong_ban: "HCNS", ten_phong_ban: "Hành chính nhân sự" },
  });
  const manager = await account(company, department, "HEAD", ["VIEW", "MANAGE", "VIEW_ALL"]);
  const director = await account(company, department, "DIRECTOR", ["VIEW", "APPROVE"]);
  await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: manager.employee_id } });
  const { planId } = ok(await send(manager, {
    kind: "createPlan", departmentId: department.id, year: 2027, title: "Kế hoạch thử",
  }));
  const plan = async () => ok(await as(manager, () => getAnnualPlan(planId)));
  const original = await plan();
  const { itemId: parentId } = ok(await send(manager, {
    kind: "createItem", planId, planVersion: original.version, parentId: null, itemKind: "NHOM", title: "Đào tạo",
  }));
  const draft = await plan();
  const base = { kind: "createSuggestedItems", planId, planVersion: draft.version };
  const first = { parentId, title: "Khảo sát nhu cầu", target: "Danh sách nhu cầu đào tạo" };
  const second = { parentId: null, title: "Rà soát hồ sơ", target: "Biên bản đối chiếu" };
  const batch = { ...base, items: [first, second], requestId: randomUUID() };
  rejected(await send(director, batch));
  rejected(await send(manager, { ...batch, planVersion: original.version }), /thay đổi/);
  rejected(await send(manager, { ...batch, items: [first, { ...second, parentId: 2000000000 }] }), /Mục cha/);
  rejected(await send(manager, { ...batch, items: [first, { ...first, title: " KHẢO SÁT   NHU CẦU " }] }), /trùng/);
  rejected(await send(manager, { ...batch, items: [{ ...second, assigneeId: manager.employee_id }] }));
  assert.equal((await plan()).items.length, 1);
  assert.equal((await plan()).version, draft.version);

  const replies = await Promise.all([send(manager, batch), send(manager, batch)]);
  for (const reply of replies) assert.deepEqual(ok(reply), { planId, itemId: null });
  const saved = await plan();
  assert.equal(saved.version, draft.version + 1);
  const added = saved.items.filter(item => item.kind === "CONG_VIEC");
  assert.equal(added.length, 2);
  for (const input of batch.items) {
    const item = added.find(row => row.title === input.title);
    assert.equal(item.parentId, input.parentId);
    assert.equal(item.target, input.target);
    assert.equal(item.assigneeId, null);
    assert.equal(item.due, null);
    assert.equal(item.points, null);
    const history = ok(await as(manager, () => getAnnualItemHistory(planId, item.id)));
    assert.equal(history.filter(entry => entry.action === "createSuggestedItems").length, 1);
  }
  assert.equal(await db.thong_bao_cong_viec.count({ where: { company_id: company.id } }), 0);
  rejected(await send(manager, { ...batch, items: [first] }), /thao tác khác/);
  rejected(await send(manager, { ...base, planVersion: saved.version, items: [second] }), /trùng/);
  rejected(await send(manager, {
    ...base, planVersion: saved.version, items: [{ ...first, parentId: added[0].id }],
  }), /Chọn một nhóm/);

  const branch = {
    parentId, title: "Tổ chức đào tạo", target: "Hoàn tất khóa học", points: 3.01,
    children: [
      { title: "Chuẩn bị tài liệu", target: "Bộ tài liệu", points: 1 },
      { title: "Tổ chức lớp", target: "Biên bản kết quả", points: 2.01 },
    ],
  };
  const call = { ...base, planVersion: saved.version, items: [branch] };
  const invalidBranches = [
    [{ ...branch, children: [branch.children[0]] }, /Tổng điểm/],
    [{ ...branch, points: null }, /xác nhận quỹ/],
    [{ ...branch, children: [{ ...branch.children[0], points: null }] }, /xác nhận quỹ/],
    [{ ...branch, children: [branch.children[0], { ...branch.children[0], title: " CHUẨN BỊ  TÀI LIỆU " }] }, /Trùng việc con/],
    [{ ...branch, children: [{ ...branch.children[0], points: -1 }] }, /Kiểm tra/],
    [{ ...branch, children: [{ ...branch.children[0], points: 3.011 }] }, /Kiểm tra/],
    [{ ...branch, points: 0.000001, children: [] }, /Kiểm tra/],
    [{ ...branch, children: [{ ...branch.children[0], parentId }] }, /Kiểm tra/],
    [{ ...branch, children: [{ ...branch.children[0], children: [] }] }, /Kiểm tra/],
  ];
  for (const [bad, pattern] of invalidBranches) {
    rejected(await send(manager, { ...call, items: [{ ...first, title: "Việc không được lưu" }, bad] }), pattern);
  }
  assert.equal((await plan()).version, saved.version);
  assert.equal((await plan()).items.length, saved.items.length);
  const parentGroup = saved.items.find(row => row.id === parentId);
  ok(await send(manager, {
    kind: "editItem", planId, itemId: parentId, version: parentGroup.version, title: parentGroup.title, points: 5,
  }));
  call.planVersion = (await plan()).version;
  rejected(await send(manager, call), /còn 5 điểm/);
  const sameTitleOtherGroup = { ...branch, parentId: null, points: null, children: [{ ...branch.children[0], points: null }] };
  const treeBatch = {
    ...call, requestId: randomUUID(), items: [branch, sameTitleOtherGroup, { ...first, title: "Chi phí lớp học", points: 1.99 }],
  };
  const duplicateReplies = await Promise.all([send(manager, treeBatch), send(manager, treeBatch)]);
  for (const result of duplicateReplies) ok(result);
  const withTree = await plan();
  assert.equal(withTree.version, call.planVersion + 1);
  const parent = withTree.items.find(row => row.title === branch.title && row.parentId === parentId);
  const otherParent = withTree.items.find(row => row.title === branch.title && row.parentId === null);
  const sortedChildren = withTree.items.filter(row => row.parentId === parent.id).sort((a, b) => a.id - b.id);
  assert.equal(parent.points, 3.01);
  assert.deepEqual(sortedChildren.map(row => [row.title, row.points]), branch.children.map(row => [row.title, row.points]));
  const unscored = withTree.items.filter(row => row.parentId === otherParent.id);
  assert.equal(unscored.length, 1);
  assert.equal(unscored[0].points, null);
  for (const row of [parent, otherParent, ...sortedChildren, ...unscored]) {
    assert.equal(row.sourcePoints, null);
    assert.equal(row.assigneeId, null);
    const history = ok(await as(manager, () => getAnnualItemHistory(planId, row.id)));
    assert.equal(history.filter(entry => entry.action === "createSuggestedItems").length, 1);
  }

  // Người dùng có thể giữ nguyên các trường vừa nhập ở form thêm việc rồi chỉ bổ sung các việc con đã chọn.
  const manual = {
    kind: "createItem", itemKind: "CONG_VIEC", planId, planVersion: withTree.version, parentId: null,
    title: "Học liệu", target: "Bộ học liệu", description: "Mô tả riêng", solution: "Dùng kho nội bộ",
    conditions: "Có tài liệu nguồn", schedule: "Tháng 5", due: "2027-05-03", points: 0.02,
    children: [0.01, 0.01, 0].map((value, i) => ({ title: "Soạn bài " + i, target: "Bản soạn", points: value })),
    requestId: randomUUID(),
  };
  rejected(await send(manager, { ...manual, itemKind: "NHOM" }), /bản nháp/);
  rejected(await send(manager, { ...manual, parentId }), /còn 0 điểm/);
  const manualId = ok(await send(manager, manual)).itemId;
  assert.equal(ok(await send(manager, manual)).itemId, manualId);
  const manualTree = await plan();
  const manualItem = manualTree.items.find(row => row.id === manualId);
  for (const field of ["title", "target", "description", "conditions", "solution", "schedule", "due", "points"]) {
    assert.equal(manualItem[field], manual[field]);
  }
  assert.deepEqual(manualTree.items.filter(row => row.parentId === manualId).map(row => row.points), [0.01, 0.01, 0]);
  const scheduledChild = manualTree.items.find(row => row.parentId === manualId);
  const setChildSchedule = { kind: "editItem", planId, itemId: scheduledChild.id,
    title: scheduledChild.title, version: scheduledChild.version };
  rejected(await send(manager, { ...setChildSchedule, schedule: "Tháng 5–6" }), /lịch của mục cha/);
  rejected(await send(manager, { kind: "createItem", itemKind: "CONG_VIEC", planId,
    planVersion: manualTree.version, parentId: manualId, title: "Ngoài lịch", schedule: "Tháng 6" }), /lịch của mục cha/);
  ok(await send(manager, { ...setChildSchedule, schedule: "Tháng 5" }));
  rejected(await send(manager, { kind: "editItem", planId, itemId: manualId, version: manualItem.version,
    title: manualItem.title, schedule: "Tháng 1–3" }), /lịch mục con/);
  // Mô phỏng lịch dạng chữ từ Excel có khoảng trắng và chưa thể đổi ra tháng.
  const legacySchedule = "  Theo thông báo từng đợt\nTrong năm 2027  ";
  await db.muc_ke_hoach.update({ where: { id: scheduledChild.id }, data: { thoi_gian_nguon: legacySchedule } });
  ok(await send(manager, { ...setChildSchedule, version: scheduledChild.version + 1, title: "Đổi tên học liệu", schedule: legacySchedule }));
  assert.equal((await plan()).items.find(row => row.id === scheduledChild.id).schedule, legacySchedule);
  ok(await send(manager, {
    kind: "allocate", planId, planVersion: (await plan()).version, itemId: parent.id, mode: "manual",
    allocations: sortedChildren.map((row, i) => ({ itemId: row.id, points: i === 0 ? 0.51 : 2.5 })),
  }));
  const afterAdjust = await plan();
  assert.deepEqual(afterAdjust.items.filter(row => row.parentId === parent.id).map(row => row.points).sort(), [0.51, 2.5]);
  const station = {
    parentId: otherParent.id, title: "Xây dựng 5 trạm điện", target: "Bàn giao 5 trạm điện", points: 10,
    children: [{ title: "Nghiệm thu các trạm", target: "Biên bản nghiệm thu", points: 10 }],
  };
  ok(await send(manager, { ...base, planVersion: afterAdjust.version, items: [station] }));
  const expanded = await plan();
  const savedStation = expanded.items.find(item => item.title === station.title);
  assert.equal(savedStation.parentId, otherParent.id);
  assert.equal(expanded.items.find(item => item.parentId === savedStation.id).points, 10);
  ok(await send(manager, { kind: "submitPlan", planId, planVersion: expanded.version }));
  rejected(await send(manager, { ...base, planVersion: (await plan()).version, items: [first] }), /kế hoạch nháp/);
  ok(await send(director, { kind: "approvePlan", planId, planVersion: (await plan()).version }));
  rejected(await send(manager, { ...base, planVersion: (await plan()).version, items: [first] }), /kế hoạch nháp/);
  rejected(await send(manager, { ...manual, requestId: randomUUID(), parentId: manualId, planVersion: (await plan()).version }), /bản nháp/);
  await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: null } });
  rejected(await send(manager, batch), /Quyền truy cập/);
  rejected(await send(manager, manual), /Quyền truy cập/);
});

test("Chuyển nhánh 0 điểm giữa hai mục có quỹ và giữ nguyên phân bổ", async () => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Thử chuyển mục " + randomUUID() } });
  const department = await db.phong_ban.create({
    data: { company_id: company.id, ma_phong_ban: "QLDA", ten_phong_ban: "Ban quản lý dự án" },
  });
  const manager = await account(company, department, "HEAD", ["VIEW", "MANAGE"]);
  await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: manager.employee_id } });
  const { planId } = ok(await send(manager, {
    kind: "createPlan", departmentId: department.id, year: 2026, title: "Kế hoạch xây dựng",
  }));
  async function add(title, parentId, points) {
    return db.muc_ke_hoach.create({
      data: { company_id: company.id, ke_hoach_id: planId, loai: "CONG_VIEC", tieu_de: title, parent_id: parentId, diem_phan_bo: points },
    });
  }
  const source = await add("Xây dựng", null, 50);
  const target = await add("Xây nhà ăn", source.id, 5);
  const other = await add("Các dự án khác", source.id, 45);
  const branch = await add("Triển khai hai dự án", source.id, 0);
  const child = await add("Khảo sát", branch.id, 0);
  const move = (row, parentId) => send(manager, {
    kind: "editItem", planId, itemId: row.id, version: row.version, title: row.tieu_de, parentId,
  });
  ok(await move(branch, target.id));
  rejected(await move(other, target.id), /Phân bổ điểm ở mục cha/);
  const plan = ok(await as(manager, () => getAnnualPlan(planId)));
  assert.deepEqual(
    plan.items.map(row => [row.id, row.parentId, row.points]).sort((a, b) => a[0] - b[0]),
    [[source.id, null, 50], [target.id, source.id, 5], [other.id, source.id, 45],
      [branch.id, target.id, 0], [child.id, branch.id, 0]],
  );
});

test("Hạng mục VPP tổng hợp hồ sơ theo mẫu, kỳ đề nghị và quyền ở cả hai phân hệ", async () => {
  const makeCompany = name => db.cong_ty.create({ data: { ten_cong_ty: name + " " + randomUUID() } });
  const company = await makeCompany("Liên kết kế hoạch và quy trình");
  const foreignCompany = await makeCompany("Đơn vị khác");
  const makeDept = (tenant, code) => db.phong_ban.create({ data: {
    company_id: tenant.id, ma_phong_ban: code, ten_phong_ban: code,
  } });
  const ownerDept = await makeDept(company, "HCNS");
  const senderDept = await makeDept(company, "KD");
  const foreignDept = await makeDept(foreignCompany, "HCNS");
  const head = await account(company, ownerDept, "HEAD", ["VIEW", "MANAGE"]);
  const director = await account(company, ownerDept, "DIRECTOR", ["VIEW", "APPROVE"]);
  const requester = await account(company, senderDept, "REQUESTER", ["VIEW", "VIEW_ALL"]);
  const workflowOnly = await account(company, senderDept, "WF_ONLY", []);
  const siblingWorker = await account(company, ownerDept, "SIBLING", ["VIEW", "UPDATE"]);
  const foreign = await account(foreignCompany, foreignDept, "FOREIGN", ["VIEW", "VIEW_ALL"]);
  await db.phong_ban.update({ where: { id: ownerDept.id }, data: { nguoi_phu_trach_id: head.employee_id } });
  async function grant(user, resource, action) {
    const membership = await db.tai_khoan_vai_tro.findFirstOrThrow({ where: { account_id: user.id } });
    const permission = await db.quyen.findFirstOrThrow({ where: { phan_he: resource, hanh_dong: action, pham_vi: "ALL" } });
    await db.vai_tro_quyen.create({ data: { role_id: membership.role_id, permission_id: permission.id } });
  }
  for (const resource of ["WORKFLOW", "ACCOUNTS", "ROLES"]) await grant(head, resource, "MANAGE");
  for (const action of ["VIEW", "CREATE", "EXECUTE"]) await grant(requester, "WORKFLOW", action);
  for (const user of [workflowOnly, siblingWorker, foreign]) await grant(user, "WORKFLOW", "MANAGE");
  function template(user, dept, code, status = "PUBLISHED", revision = 1) {
    return db.mau_quy_trinh.create({ data: {
      company_id: user.company_id, ma: code, ten: code, phien_ban: revision, trang_thai: status,
      tai_khoan_tao_id: user.id, phong_chu_quan_id: dept.id,
    } });
  }
  const v1 = await template(head, ownerDept, "VPP");
  const otherTemplate = await template(head, ownerDept, "CONG_TAC");
  const wrongDept = await template(head, senderDept, "MUA_HANG");
  const unpublished = await template(head, ownerDept, "NHAP", "DRAFT");
  const foreignTemplate = await template(foreign, foreignDept, "VPP");
  const { planId } = ok(await send(head, { kind: "createPlan", departmentId: ownerDept.id, year: 2026, title: "Kế hoạch cấp VPP" }));
  const detail = async () => ok(await as(head, () => getAnnualPlan(planId)));
  const command = async (user, data) => send(user, { planId, planVersion: (await detail()).version, ...data });
  assert.deepEqual((await detail()).workflowTemplates.map(t => t.id).sort(), [v1.id, otherTemplate.id].sort());
  const { itemId } = ok(await command(head, { kind: "createItem", parentId: null, itemKind: "CONG_VIEC", title: "Quản lý VPP", workflowTemplateId: v1.id }));
  const edit = async (user, workflowTemplateId) => {
    const row = (await detail()).items.find(i => i.id === itemId);
    return send(user, { kind: "editItem", planId, itemId, version: row.version, title: row.title, workflowTemplateId });
  };
  const list = (user, id = itemId, before) => as(user, () => getAnnualLinkedWorkflows(planId, id, before));
  rejected(await list(head));
  for (const forbidden of [wrongDept, unpublished, foreignTemplate]) rejected(await edit(head, forbidden.id));
  rejected(await edit(requester, null));
  ok(await edit(head, null));
  assert.equal((await detail()).items.find(i => i.id === itemId).workflowTemplate, null);
  ok(await edit(head, v1.id));
  const { itemId: sibling } = ok(await command(head, { kind: "createItem", parentId: null, itemKind: "CONG_VIEC",
    title: "Công tác", workflowTemplateId: otherTemplate.id, assigneeId: siblingWorker.employee_id }));
  ok(await command(head, { kind: "submitPlan" }));
  rejected(await edit(head, null));
  rejected(await list(head));
  ok(await command(director, { kind: "approvePlan" }));
  rejected(await edit(head, otherTemplate.id));

  function recordData(tpl, user, dept, title, sentAt, month) {
    return {
      company_id: user.company_id, mau_quy_trinh_id: tpl.id, tai_khoan_tao_id: user.id, nguoi_gui_id: user.employee_id,
      phong_nguoi_gui_id: dept.id, tieu_de: title, noi_dung: "", trang_thai: sentAt ? "IN_PROGRESS" : "DRAFT",
      thoi_diem_gui: sentAt ? new Date(sentAt) : null, ...(month && { du_lieu_khoi_tao: { thang_de_nghi_cap: month } }),
    };
  }
  const record = (...args) => db.ho_so_quy_trinh.create({ data: recordData(...args) });
  const december = "2025-12-20T09:00:00Z";
  const january = "2026-01-02T09:00:00Z";
  const iso = await record(v1, requester, senderDept, "Đề nghị tháng 1", december, "2026-01");
  const legacy = await record(v1, requester, senderDept, "Mẫu cũ ghi 01/2026", december, "01/2026");
  async function workflowCall(user, action, input) {
    const result = await as(user, () => action(input));
    assert.equal(result.success, true, result.message);
    return result;
  }
  const v2 = await workflowCall(head, workflow.changeWorkflowTemplate, { id: v1.id, version: v1.updated_at.toISOString(), command: "COPY" });
  const templateVersion = async () => (await db.mau_quy_trinh.findUniqueOrThrow({ where: { id: v2.id } })).updated_at.toISOString();
  const diagram = diagramFromSteps([{ name: "Nhận VPP", instructions: "", kind: "TASK", assignment: "REQUESTER", employeeId: null }]);
  diagram.nodes[0].formFields = [{ key: "thang_de_nghi_cap", label: "Tháng đề nghị cấp", type: "month", required: true }];
  await workflowCall(head, workflow.saveWorkflowTemplate, { id: v2.id, version: await templateVersion(), code: "VPP", name: "VPP", description: "", diagram });
  await workflowCall(head, workflow.changeWorkflowTemplate, { id: v2.id, version: await templateVersion(), command: "PUBLISH" });
  const form = { templateId: v2.id, title: "Đăng ký cấp VPP", content: "" };
  const malformed = await as(requester, () => workflow.saveWorkflowDraft({ ...form, formAnswers: { thang_de_nghi_cap: "2027-13" } }));
  rejected(malformed, /Tháng đề nghị cấp/);
  const draft = await workflowCall(requester, workflow.saveWorkflowDraft, form);
  const recordVersion = async () => (await db.ho_so_quy_trinh.findUniqueOrThrow({ where: { id: draft.id } })).updated_at.toISOString();
  const submit = async () => ({ id: draft.id, version: await recordVersion(), command: "SUBMIT", reason: "" });
  const blank = await submit();
  rejected(await as(requester, () => workflow.actOnWorkflow(blank)), /Tháng đề nghị cấp/);
  await workflowCall(requester, workflow.saveWorkflowDraft, { ...form, id: draft.id, version: await recordVersion(), formAnswers: { thang_de_nghi_cap: "2027-01" } });
  await workflowCall(requester, workflow.actOnWorkflow, await submit());
  const localNewYear = await record(v2, head, ownerDept, "Không ghi kỳ, đã sang năm tại Việt Nam", "2025-12-31T17:00:00Z");
  const other = await record(otherTemplate, head, ownerDept, "Hồ sơ công tác", january);
  await record(v2, requester, senderDept, "Bản nháp tháng 1", null, "2026-01");
  await record(v2, requester, senderDept, "Gửi tháng 1 cho tháng 12 năm trước", january, "2025-12");
  await record(v2, requester, senderDept, "Chưa sang năm tại Việt Nam", "2025-12-31T16:59:59Z");
  await record(v2, requester, senderDept, "Đã sang tháng 1 năm sau tại Việt Nam", "2026-12-31T17:00:00Z");
  await record(foreignTemplate, foreign, foreignDept, "Cùng mã, khác công ty", january);

  const participantRows = ok(await list(requester)).rows;
  assert.deepEqual(participantRows.map(r => [r.id, r.period, r.department]), [
    [legacy.id, "2026-01", senderDept.ten_phong_ban], [iso.id, "2026-01", senderDept.ten_phong_ban],
  ]);
  const managedRows = ok(await list(head)).rows;
  assert.deepEqual(managedRows.map(r => r.id), [localNewYear.id, legacy.id, iso.id]);
  assert.equal(managedRows[0].period, null);
  rejected(await list(workflowOnly));
  rejected(await list(director));
  rejected(await list(foreign));
  rejected(await list(siblingWorker));
  assert.deepEqual(ok(await list(siblingWorker, sibling)).rows.map(r => r.id), [other.id]);
  await db.ho_so_quy_trinh.createMany({ data: Array.from({ length: 15 }, (_, i) =>
    recordData(v2, head, ownerDept, "Giao VPP " + i, january)) });
  const firstPage = ok(await list(head));
  assert.equal(firstPage.rows.length, 15);
  assert.equal(firstPage.nextBefore, firstPage.rows.at(-1).id);
  const secondPage = ok(await list(head, itemId, firstPage.nextBefore));
  assert.deepEqual(secondPage.rows.map(r => r.id), managedRows.map(r => r.id));
  assert.equal(secondPage.nextBefore, null);
});

test("Tự chia quỹ tới từng 0,01 điểm theo trọng số của những việc con được chọn", () => {
  assert.deepEqual(splitAnnualPoints(10.01, [3, 2, 1]), [5, 3.34, 1.67]);
  assert.deepEqual(splitAnnualPoints(0.02, [1, 1, 1]), [0.01, 0.01, 0]);
  assert.deepEqual(splitAnnualPoints(null, [1, 2]), [null, null]);
  assert.deepEqual(splitAnnualPoints(0, [1, 2]), [0, 0]);
  assert.deepEqual(splitAnnualPoints(1.01, []), []);
  const shares = splitAnnualPoints(9999999999.99, [99, 100, 71, 42, 13]);
  assert.equal(shares.reduce((sum, value) => sum + Math.round(value * 100), 0), 999999999999);
});

test("Phòng một người trình và tự duyệt kế hoạch bằng hai thao tác", async () => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Phòng một người" } });
  const department = await db.phong_ban.create({ data: {
    company_id: company.id, ma_phong_ban: "QA", ten_phong_ban: "Phòng thử nghiệm",
  } });
  const head = await account(company, department, "HEAD", ["VIEW", "MANAGE", "APPROVE"]);
  await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: head.employee_id } });
  const { planId } = ok(await send(head, { kind: "createPlan", departmentId: department.id, year: 2026, title: "Kế hoạch" }));
  const plan = () => as(head, () => getAnnualPlan(planId)).then(ok);
  const act = async command => ok(await send(head, { planId, planVersion: (await plan()).version, ...command }));
  await act({ kind: "createItem", parentId: null, itemKind: "CONG_VIEC", title: "Đối chiếu công nợ" });
  await act({ kind: "submitPlan" });
  assert.equal((await plan()).canReview, true);
  await act({ kind: "approvePlan" });
  const saved = await db.ke_hoach_nam.findUniqueOrThrow({ where: { id: planId } });
  assert.deepEqual([saved.trang_thai, saved.nguoi_trinh_id, saved.nguoi_duyet_id], ["CO_HIEU_LUC", head.id, head.id]);
});
