/* eslint-disable @typescript-eslint/no-require-imports -- Chạy Server Actions với phiên riêng trên bản sao PC01. */
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const Module = require("node:module");

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "localhost");
assert.match(url.pathname, /^\/pc01_test_\d+$/);
const request = new AsyncLocalStorage();
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: request.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return load.call(this, name, ...args);
};

const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { readAccountSession } = require("../../src/lib/account-session.ts");
const { getSession } = require("../../src/lib/auth.ts");
const { CONTRACT_ACTIONS } = require("../../src/lib/role-catalog.ts");
const { getRoles, saveRole } = require("../../src/actions/role.ts");
after(() => db.$disconnect());

function form(changes = {}) {
  return {
    code: "PC01_REVIEW",
    name: "Thẩm định hợp đồng",
    description: "",
    permissions: { HR: "VIEW", ACCOUNTS: "NONE", ROLES: "NONE", AUDIT: "NONE" },
    ...changes,
  };
}

async function fixture() {
  const { id: companyId } = await db.cong_ty.create({
    data: { ten_cong_ty: "Công ty kiểm thử quyền PC01 " + randomUUID() },
  });
  async function roleWith(grants) {
    const rights = await db.quyen.findMany({
      where: { pham_vi: "ALL", OR: grants.map(([phan_he, hanh_dong]) => ({ phan_he, hanh_dong })) },
    });
    assert.equal(rights.length, grants.length);
    return db.vai_tro.create({
      data: {
        company_id: companyId, ma_vai_tro: randomUUID(), ten_vai_tro: "Quyền thử " + randomUUID(),
        danh_sach_quyen: { create: rights.map(p => ({ permission_id: p.id })) },
      },
    });
  }
  async function login(role) {
    const user = await db.tai_khoan.create({
      data: {
        company_id: companyId, ten_dang_nhap: randomUUID(), ten_hien_thi: "Kiểm thử PC01",
        mat_khau_bam: "test-only", danh_sach_vai_tro: { create: { role_id: role.id } },
      },
    });
    const token = await createSessionToken(await readAccountSession(user.id));
    return {
      save: value => request.run(token, () => saveRole(value)),
      session: () => request.run(token, () => getSession()),
      list: () => request.run(token, () => getRoles()),
    };
  }
  const admin = await login(await roleWith([["ACCOUNTS", "MANAGE"], ["ROLES", "MANAGE"]]));
  async function current() {
    const result = await admin.list();
    assert.equal(result.success, true);
    const role = result.roles.find(r => r.code === "PC01_REVIEW");
    assert.ok(role);
    return role;
  }
  const audit = () => db.nhat_ky_hoat_dong.findMany({
    where: { company_id: companyId, phan_he: "ROLE" }, orderBy: { id: "asc" },
  });
  return { admin, login, roleWith, current, audit };
}

test("Tạo và sửa vai trò PC01, thu hồi từng quyền có hiệu lực ngay trên phiên đang mở", async () => {
  const { admin, login, current, audit } = await fixture();
  assert.deepEqual((await admin.session()).contractActions, []);
  assert.equal((await admin.save(form({ contractActions: CONTRACT_ACTIONS }))).success, true);
  const { id, version, contractActions } = await current();
  assert.deepEqual(contractActions, CONTRACT_ACTIONS);
  const member = await login({ id });
  assert.deepEqual((await member.session()).contractActions, CONTRACT_ACTIONS);
  const keep = ["LEGAL_REVIEW", "LEGAL_ASSIGN"];
  assert.equal((await admin.save(form({ id, version, contractActions: keep }))).success, true);
  const session = await member.session();
  assert.deepEqual(session.contractActions, keep);
  assert.equal(session.permissions.HR, "VIEW");
  assert.equal(session.permissions.CONTRACT, undefined);
  assert.deepEqual((await current()).contractActions, keep);
  const events = await audit();
  assert.deepEqual(events.map(e => e.hanh_dong), ["CREATE", "PERMISSION_CHANGE"]);
  assert.deepEqual(events[1].du_lieu_moi.contractActions, keep);
});

test("Biểu mẫu cũ giữ quyền PC01, mảng rỗng chỉ gỡ quyền Hợp đồng", async () => {
  const { admin, current, audit } = await fixture();
  const keep = ["READ_ALL", "CHIEF_APPROVE"];
  assert.equal((await admin.save(form({ contractActions: keep, workflowActions: ["VIEW"] }))).success, true);
  const { id, version } = await current();
  assert.equal((await admin.save(form({ id, version, description: "Cập nhật biểu mẫu cũ" }))).success, true);
  const role = await current();
  assert.deepEqual(role.contractActions, keep);
  assert.deepEqual((await audit())[1].du_lieu_moi.contractActions, keep);
  assert.equal((await admin.save(form({ id, version: role.version, contractActions: [] }))).success, true);
  const after = await current();
  assert.deepEqual(after.contractActions, []);
  assert.deepEqual(after.workflowActions, ["VIEW"]);
  assert.equal(after.permissions.HR, "VIEW");
});

test("Hai quyền duyệt KHĐT được gán và thu hồi độc lập, không cấp quyền Pháp chế hay đọc toàn bộ", async () => {
  const { admin, login, current } = await fixture();
  const created = await admin.save(form({ contractActions: ["KHDT_APPROVE"] }));
  assert.equal(created.success, true, created.message);
  const { id, version } = await current();
  const member = await login({ id });
  assert.deepEqual((await member.session()).contractActions, ["KHDT_APPROVE"]);
  assert.equal((await admin.save(form({ id, version, contractActions: ["BQLDA_APPROVE"] }))).success, true);
  assert.deepEqual((await member.session()).contractActions, ["BQLDA_APPROVE"]);
});

test("Có quyền xem vai trò và đọc mọi hợp đồng vẫn không được tạo hay thay đổi quyền", async () => {
  const { admin, roleWith, login, current, audit } = await fixture();
  const reader = await login(await roleWith([["ROLES", "VIEW"], ["CONTRACT", "READ_ALL"]]));
  const input = form({ contractActions: ["ARCHIVE"] });
  assert.equal((await reader.list()).canManage, false);
  assert.equal((await reader.save(input)).success, false);
  assert.equal((await admin.save(form({ contractActions: ["CREATE"] }))).success, true);
  const { id, version } = await current();
  assert.equal((await reader.save({ ...input, id, version })).success, false);
  assert.deepEqual((await current()).contractActions, ["CREATE"]);
  assert.equal((await audit()).length, 1);
});

test("Từ chối cập nhật khác công ty, phiên bản cũ hoặc quyền không thuộc danh mục", async () => {
  const { admin, current, audit } = await fixture();
  const foreign = await fixture();
  assert.equal((await admin.save(form({ contractActions: ["UPLOAD_SCAN"] }))).success, true);
  const { id, version } = await current();
  const edit = form({ id, version, contractActions: ["ARCHIVE"] });
  assert.equal((await foreign.admin.save(edit)).success, false);
  assert.equal((await admin.save({ ...edit, version: "2000-01-01T00:00:00.000Z" })).success, false);
  assert.equal((await admin.save({ ...edit, contractActions: ["MANAGE"] })).success, false);
  assert.deepEqual((await current()).contractActions, ["UPLOAD_SCAN"]);
  assert.equal((await audit()).length, 1);
  assert.equal((await foreign.audit()).length, 0);
});
