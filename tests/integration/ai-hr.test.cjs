/* eslint-disable @typescript-eslint/no-require-imports -- Run the real Server Actions against a disposable PostgreSQL database. */
const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const Module = require("node:module");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_(?:ai_workflow|ai_hr|hr_gender)_test_\d+$/);
const session = new AsyncLocalStorage();
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: session.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return originalLoad.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { storeAiSecret } = require("../../src/lib/ai-secret-store.ts");
const { askAi } = require("../../src/actions/ai.ts");
const { getAiChat } = require("../../src/actions/ai-chat.ts");
const { getAiHrPrivateProfile } = require("../../src/actions/ai-hr-read.ts");
const { confirmAiHrProposal } = require("../../src/actions/ai-hr-write.ts");

const run = randomUUID().slice(0, 8);
const oldFetch = global.fetch;
const oldVault = process.env.AI_SECRET_STORAGE_DIR;
let company, otherCompany, department, reader, manager, admin, outsider, basic, person, vault;
const ok = result => { assert.equal(result.success, true, result.message); return result; };
async function as(account, callback) {
  return session.run(await createSessionToken({ userId: account.id, companyId: account.company_id, sessionVersion: account.phien_ban_dang_nhap }), callback);
}
async function account(label, grants, tenant = company.id) {
  const permissions = await Promise.all(grants.map(async ([phan_he, hanh_dong]) => db.quyen.upsert({
    where: { phan_he_hanh_dong: { phan_he, hanh_dong } }, update: {},
    create: { phan_he, hanh_dong, ten_quyen: phan_he + " " + hanh_dong },
  })));
  const role = await db.vai_tro.create({ data: { company_id: tenant, ma_vai_tro: label, ten_vai_tro: label,
    danh_sach_quyen: { create: permissions.map(p => ({ permission_id: p.id })) } } });
  return db.tai_khoan.create({ data: { company_id: tenant, ten_dang_nhap: run + label,
    ten_hien_thi: label, mat_khau_bam: "test-only", danh_sach_vai_tro: { create: { role_id: role.id } } } });
}
before(async () => {
  vault = await mkdtemp(join(tmpdir(), "sdg-hr-test-"));
  process.env.AI_SECRET_STORAGE_DIR = vault;
  company = await db.cong_ty.create({ data: { ten_cong_ty: "HR test " + run } });
  otherCompany = await db.cong_ty.create({ data: { ten_cong_ty: "HR other " + run } });
  for (const id of [company.id, otherCompany.id]) {
    await db.ket_noi_ai.create({ data: { company_id: id, ten_ket_noi: "HR", model_mac_dinh: "test-hr", la_mac_dinh: true,
      tham_chieu_bi_mat: await storeAiSecret(id, "sk-test-hr-secret-000000000000"), hau_to_khoa: "0000" } });
  }
  department = await db.phong_ban.create({ data: { company_id: company.id, ma_phong_ban: "BLD", ten_phong_ban: "Ban lãnh đạo" } });
  person = await db.nhan_su.create({ data: { company_id: company.id, department_id: department.id,
    ho_ten: "Phương Kiểm Thử", chuc_vu: "Tổng Giám đốc", tinh_trang_lam_viec: "ACTIVE", thu_dien_tu: "private@example.test" } });
  reader = await account("VIEWER", [["HR", "VIEW"]]);
  manager = await account("HR", [["HR", "MANAGE"]]);
  admin = await account("ADMINISTRATOR", [["HR", "MANAGE"], ["ACCOUNTS", "MANAGE"], ["ROLES","MANAGE"], ["WORKFLOW", "MANAGE"]]);
  basic = await account("BASIC", []);
  outsider = await account("OUTSIDER", [["HR","MANAGE"]], otherCompany.id);
});
after(async () => {
  global.fetch = oldFetch;
  Module._load = originalLoad;
  if (oldVault === undefined) delete process.env.AI_SECRET_STORAGE_DIR;
  else process.env.AI_SECRET_STORAGE_DIR = oldVault;
  if (vault) await rm(vault, { recursive: true, force: true });
  await db.$disconnect();
});

async function turn(user, name, args, { job = "GENERAL", conversationId, allowed = true, message = "Kiểm tra nhân sự" } = {}) {
  const requestId = randomUUID();
  let output, firstInput, advertised, calls = 0;
  global.fetch = async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(options.body);
    let item;
    if (calls++ === 0) {
      firstInput = body.input;
      advertised = body.tools.some(t => t.name === name);
      item = { type: "function_call", name, call_id: requestId, arguments: JSON.stringify(args) };
    } else {
      output = JSON.parse(body.input.filter(entry => entry.type === "function_call_output").at(-1).output);
      item = { type: "message", content: [{ type: "output_text", text: "Đã kiểm tra." }] };
    }
    return Response.json({ status: "completed", output: [item], usage: { input_tokens: 5, output_tokens: 2 } });
  };
  const result = await as(user, () => askAi({ requestId, job, conversationId, message }));
  assert.equal(advertised, allowed, name + ": " + (result.message || ""));
  assert.equal(result.success, allowed, result.message);
  return { keys: { conversationId: result.conversationId, requestId }, output, result, firstInput };
}
const confirm = (user, keys) => as(user, () => confirmAiHrProposal(keys));
const history = (user, id) => as(user, () => getAiChat({ id }));
const latest = async id => (await db.nhan_su.findUniqueOrThrow({ where: { id } })).updated_at.toISOString();

test("HR profile, local-only contact and the actual reason an employee cannot receive a workflow step", async () => {
  const search = await turn(reader, "search_hr_employees", { search: "phuong kiem thu" }, { job: "LOOKUP" });
  assert.deepEqual(search.output.rows.map(p => p.id), [person.id]);
  const read = await turn(reader, "get_hr_employee", { id: person.id }, { conversationId: search.keys.conversationId });
  assert(!JSON.stringify(read.output).includes("private@example.test"));
  assert(!JSON.stringify(read.output).includes(person.ho_ten));
  assert(!JSON.stringify(read.firstInput).includes(person.ho_ten));
  const message = ok(await history(reader, read.keys.conversationId)).messages.at(-1);
  assert.equal(message.hrLinks[0].id, person.id);
  assert(ok(await as(reader, () => getAiHrPrivateProfile(person.id))).fields.some(field => field.value === "private@example.test"));
  const eligibility = await turn(admin, "check_hr_workflow_assignee", { id: person.id, kind: "APPROVAL" });
  assert.equal(eligibility.output.eligible, false);
  assert.match(eligibility.output.reason, /chưa liên kết tài khoản/);
  await turn(reader, "check_hr_workflow_assignee", { id: person.id, kind: "TASK" }, { allowed: false });
  await turn(basic, "get_hr_overview", {}, { allowed: false });
  assert((await turn(outsider, "get_hr_employee", { id: person.id })).output.error);
  assert.equal((await as(outsider, () => getAiHrPrivateProfile(person.id))).success, false);
  await turn(reader, "prepare_hr_employee", {}, { allowed: false });
  await turn(manager, "prepare_hr_employee", {}, { job: "LOOKUP", allowed: false });
});

test("employee edits need owner confirmation and fresh versions, simultaneous confirmations write once", async () => {
  const args = { fullName: "Nhân sự thử nghiệm", departmentId: department.id, employmentStatus: "ACTIVE" };
  const draft = await turn(manager, "prepare_hr_employee", args);
  assert(draft.result.hrProposal);
  assert.equal(await db.nhan_su.count({ where: { company_id: company.id, ho_ten: args.fullName } }), 0);
  assert.equal((await confirm(admin, draft.keys)).success, false);
  const receipts = await Promise.all([confirm(manager, draft.keys), confirm(manager, draft.keys)]);
  const id = ok(receipts[0]).id;
  assert.equal(ok(receipts[1]).id, id);
  assert.equal(await db.nhan_su.count({ where: { company_id: company.id, ho_ten: args.fullName } }), 1);
  const version = await latest(id);
  const rename = await turn(manager, "prepare_hr_employee", { id, version, position: "Kỹ sư" }, { conversationId: draft.keys.conversationId });
  const stale = await turn(manager, "prepare_hr_employee", { id, version, position: "Trợ lý" });
  assert.equal(ok(await confirm(manager, rename.keys)).id, id);
  assert.equal((await confirm(manager, stale.keys)).success, false);
  assert.equal((await db.nhan_su.findUniqueOrThrow({ where: { id } })).chuc_vu, "Kỹ sư");
  const managerDraft = await turn(manager, "prepare_hr_direct_manager", { id, version: await latest(id), managerId: person.id });
  ok(await confirm(manager, managerDraft.keys));
  const place = await db.vi_tri.create({ data: { company_id: company.id, ma_vi_tri: "A1", ten_vi_tri: "Phòng mẫu", loai_vi_tri: "PHONG" } });
  const move = await turn(manager, "prepare_hr_work_location", { id, version: await latest(id), locationId: place.id });
  ok(await confirm(manager, move.keys));
  const employee = await db.nhan_su.findUniqueOrThrow({where:{id}});
  assert.equal(employee.vi_tri_lam_viec_id, place.id);
  assert.equal(employee.quan_ly_truc_tiep_id, person.id);
});

test("gender changes require confirmation, retain omitted values and stay in the private ERP profile", async () => {
  const editor = await account("GENDER_MANAGER", [["HR", "MANAGE"]]);
  const employee = await db.nhan_su.create({ data: {
    company_id: company.id, department_id: department.id, ho_ten: "Hồ sơ giới tính " + run,
    tinh_trang_lam_viec: "ACTIVE", gioi_tinh: "NAM",
  } });
  const auditWhere = { company_id: company.id, phan_he: "HR", doi_tuong_id: String(employee.id), hanh_dong: "UPDATE" };
  const draft = await turn(editor, "prepare_hr_employee", {
    id: employee.id, version: await latest(employee.id), gender: "NU",
  }, { message: "Cập nhật giới tính của hồ sơ giới tính thành Nữ." });
  // Đề xuất dừng tại ERP để xác nhận; không gửi dữ liệu trước/sau trở lại model.
  assert.equal(draft.output, undefined);
  assert.deepEqual(draft.result.hrProposal.changes, [{ label: "Giới tính", before: "Nam", after: "Nữ" }]);
  assert.equal((await db.nhan_su.findUniqueOrThrow({ where: { id: employee.id } })).gioi_tinh, "NAM");
  assert.equal(await db.nhat_ky_hoat_dong.count({ where: auditWhere }), 0);
  assert.equal(ok(await confirm(editor, draft.keys)).id, employee.id);
  assert.equal((await db.nhan_su.findUniqueOrThrow({ where: { id: employee.id } })).gioi_tinh, "NU");
  const changed = await db.nhat_ky_hoat_dong.findFirstOrThrow({ where: auditWhere, orderBy: { id: "desc" } });
  assert.equal(changed.account_id, editor.id);
  assert.equal(changed.du_lieu_cu.gioi_tinh, "NAM");
  assert.equal(changed.du_lieu_moi.gioi_tinh, "NU");

  const read = await turn(reader, "get_hr_employee", { id: employee.id });
  assert.doesNotMatch(JSON.stringify(read.output), /"gender"|"gioi_tinh"|"NU"|"Nữ"/);
  const profile = ok(await as(reader, () => getAiHrPrivateProfile(employee.id)));
  assert.deepEqual(profile.fields.find(field => field.label === "Giới tính"), { label: "Giới tính", value: "Nữ" });

  const position = await turn(editor, "prepare_hr_employee", {
    id: employee.id, version: await latest(employee.id), position: "Chuyên viên",
  }, { message: "Cập nhật chức vụ của hồ sơ giới tính thành Chuyên viên." });
  assert.equal(Object.hasOwn(position.result.hrProposal.values, "gender"), false);
  ok(await confirm(editor, position.keys));
  const retained = await db.nhan_su.findUniqueOrThrow({ where: { id: employee.id } });
  assert.equal(retained.chuc_vu, "Chuyên viên");
  assert.equal(retained.gioi_tinh, "NU");

  const clear = await turn(editor, "prepare_hr_employee", {
    id: employee.id, version: await latest(employee.id), gender: null,
  }, { message: "Bỏ giá trị giới tính đã nhập của hồ sơ giới tính." });
  assert.deepEqual(clear.result.hrProposal.changes, [{ label: "Giới tính", before: "Nữ", after: null }]);
  assert.equal((await db.nhan_su.findUniqueOrThrow({ where: { id: employee.id } })).gioi_tinh, "NU");
  ok(await confirm(editor, clear.keys));
  assert.equal((await db.nhan_su.findUniqueOrThrow({ where: { id: employee.id } })).gioi_tinh, null);
  const cleared = await db.nhat_ky_hoat_dong.findFirstOrThrow({ where: auditWhere, orderBy: { id: "desc" } });
  assert.equal(cleared.du_lieu_cu.gioi_tinh, "NU");
  assert.equal(cleared.du_lieu_moi.gioi_tinh, null);
});

test("department reference survives its own confirmed deletion, protection of occupied departments still applies", async () => {
  const editor = await account("ORG_EDITOR", [["HR", "MANAGE"]]);
  const create = await turn(editor, "prepare_hr_department", { name: "Phòng mới", code: "NEW", parentId: department.id });
  const id = ok(await confirm(editor, create.keys)).id;
  const read = await turn(editor, "get_hr_department", { id }, { conversationId: create.keys.conversationId });
  const update = await turn(editor, "prepare_hr_department", { id, version: read.output.version, name: "Phòng dự án" });
  ok(await confirm(editor, update.keys));
  const version = (await db.phong_ban.findUniqueOrThrow({ where: { id } })).updated_at.toISOString();
  const remove = await turn(editor, "prepare_hr_department_delete", { id, version }, { conversationId: create.keys.conversationId });
  ok(await confirm(editor, remove.keys));
  ok(await confirm(editor, remove.keys));
  assert.equal(ok(await history(editor, remove.keys.conversationId)).messages.at(-1).hrResult.id, id);
  assert.equal(await db.phong_ban.findUnique({ where: { id } }), null);
  const occupied = await turn(editor, "prepare_hr_department_delete", { id: department.id, version: department.updated_at.toISOString() });
  assert(occupied.output.error);
  assert.equal(occupied.result.hrProposal, undefined);
});

test("account creation requires both permissions, temporary credentials only returned on first confirmation", async () => {
  await turn(manager, "prepare_hr_employee_account", {}, { allowed: false });
  const draft = await turn(admin, "prepare_hr_employee_account", { id: person.id, version: await latest(person.id) });
  const saved = ok(await confirm(admin, draft.keys));
  assert(saved.credentials?.password);
  assert.equal((await confirm(admin, draft.keys)).credentials, undefined);
  const stored = ok(await history(admin, draft.keys.conversationId));
  assert(!JSON.stringify(stored).includes(saved.credentials.password));
  assert.equal(await db.tai_khoan.count({ where: { employee_id: person.id } }), 1);
});

test("losing HR permission also blocks chat history that only accessed aggregate/empty search", async () => {
  const user = await account("REVOKED", [["HR", "VIEW"]]);
  const read = await turn(user, "search_hr_employees", { search: "no-such-person" });
  assert.deepEqual(read.output.rows, []);
  await db.tai_khoan_vai_tro.deleteMany({ where: { account_id: user.id } });
  assert.equal((await history(user, read.keys.conversationId)).success, false);
});

test("HR overview, branch totals, profile manager and pagination agree with the directory", async () => {
  const viewer = await account("DIRECTORY", [["HR", "VIEW"]]);
  const branch = await db.phong_ban.create({ data: { company_id: company.id, ma_phong_ban: "ENG", ten_phong_ban: "Khối kỹ thuật" } });
  const child = await db.phong_ban.create({ data: { company_id: company.id, parent_id: branch.id, nguoi_phu_trach_id: person.id, ma_phong_ban: "MECH", ten_phong_ban: "Phòng Cơ khí" } });
  await db.nhan_su.createMany({ data: Array.from({ length: 22 }, (_, i) => ({
    company_id: company.id, department_id: child.id, ho_ten: "Nhân sự cơ khí " + i, tinh_trang_lam_viec: i === 21 ? "LEFT" : "ACTIVE",
  })) });
  const summary = (await turn(viewer, "get_hr_overview", {})).output;
  assert.equal(summary.activeByBranch.rows.find(d => d.id === branch.id).active, 21);
  assert(!summary.activeByBranch.rows.some(d => d.id === child.id));
  const departments = (await turn(viewer, "search_hr_departments", { parentId: branch.id, search: "co khi" })).output;
  assert.deepEqual(departments.rows.map(d => d.id), [child.id]);
  const dept = (await turn(viewer, "get_hr_department", { id: child.id, page: 2 })).output;
  assert.equal(dept.head.id, person.id);
  assert.equal(dept.employees.total, 22);
  assert.equal(dept.employees.rows.length, 2);
  assert.equal(dept.employees.nextPage, null);
  const first = (await turn(viewer, "search_hr_employees", { departmentId: branch.id, status: "ACTIVE" })).output;
  const next = (await turn(viewer, "search_hr_employees", { departmentId: branch.id, status: "ACTIVE", page: 2 })).output;
  assert.equal(first.total, 21);
  assert.equal(first.nextPage, 2);
  assert.equal(new Set([...first.rows, ...next.rows].map(r => r.id)).size, 21);
  const direct = (await turn(viewer, "search_hr_employees", { departmentId: branch.id, includeChildren: false })).output;
  assert.equal(direct.total, 0);
  const profile = (await turn(viewer, "get_hr_employee", { id: first.rows[0].id })).output;
  assert.equal(profile.directManager.person.id, person.id);
  assert.equal(profile.directManager.source, "DEPARTMENT");
});

test("HR assignment options exclude inactive locations and roles beyond the actor's grants", async () => {
  const limited = await account("HRANDACCOUNTS", [["HR", "MANAGE"], ["ACCOUNTS", "MANAGE"]]);
  const places = await Promise.all([true, false].map((active, i) => db.vi_tri.create({ data: {
    company_id: company.id, ma_vi_tri: "AIR" + i, ten_vi_tri: "Phòng lab " + i, loai_vi_tri: "PHONG", dang_su_dung: active,
  } })));
  const options = (await turn(limited, "lookup_hr_work_locations", { search: "phong lab" })).output;
  assert.deepEqual(options.rows.map(r => r.id), [places[0].id]);
  const roles = (await turn(limited, "lookup_hr_account_roles", {})).output.rows;
  assert(roles.some(r => r.code === "HRANDACCOUNTS"));
  assert(!roles.some(r => r.code === "ADMINISTRATOR"));
  await turn(reader, "lookup_hr_work_locations", {}, { allowed: false });
  await turn(manager, "lookup_hr_account_roles", {}, { allowed: false });
});

test("implicit DEFAULT checks the issuer's grants in accounts, HR and the AI preview", async () => {
  const { saveAccount } = require("../../src/actions/account.ts");
  const { createEmployee } = require("../../src/actions/employee.ts");
  const { defaultRole } = require("../../src/lib/account-defaults.ts");
  const issuer = await account("ISSUER", [["HR", "MANAGE"], ["ACCOUNTS", "MANAGE"]]);
  const roleId = await db.$transaction(tx => defaultRole(tx, company.id));
  const permission = await db.quyen.findUniqueOrThrow({
    where: { phan_he_hanh_dong: { phan_he: "WORKFLOW", hanh_dong: "MANAGE" } },
  });
  const key = { role_id: roleId, permission_id: permission.id };
  await db.vai_tro_quyen.create({ data: key });
  try {
    const result = await as(issuer, () => saveAccount({
      username: "", employeeId: person.id, displayName: "Nhân sự thử", password: "", isActive: true, roleIds: [],
    }));
    assert.match(result.message, /vượt quyền/);
    const profile = await as(issuer, () => createEmployee({
      fullName: "Kiểm tra quyền mặc định", departmentId: department.id, employmentStatus: "ACTIVE", createAccount: true,
    }));
    assert.match(profile.message, /vượt quyền/);
    const draft = await turn(issuer, "prepare_hr_employee_account", { id: person.id, version: await latest(person.id) });
    assert.match(JSON.stringify(draft.output), /vượt quyền/);
    assert.equal(await db.nhan_su.count({ where: { company_id: company.id, ho_ten: "Kiểm tra quyền mặc định" } }), 0);
  } finally {
    await db.vai_tro_quyen.delete({ where: { role_id_permission_id: key } });
  }
});
