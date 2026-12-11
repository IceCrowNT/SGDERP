/* eslint-disable @typescript-eslint/no-require-imports -- Kiểm tra Server Actions thật trên DB dùng một lần. */
const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const Module = require("node:module");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_hr_gender_test_\d+$/);
const session = new AsyncLocalStorage();
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: session.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return originalLoad.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { readAccountSession } = require("../../src/lib/account-session.ts");
const { createEmployee, updateEmployee, getEmployeeById } = require("../../src/actions/employee.ts");
const { getMyProfile, saveMyProfile } = require("../../src/actions/profile.ts");
const { lockHr, writeHrEmployee } = require("../../src/lib/hr-mutations.ts");
const { CreateEmployeeSchema } = require("../../src/lib/validations/user.ts");
const { AiHrEmployeePatch } = require("../../src/lib/ai-hr-write.ts");
const { getAiHrPrivateProfile } = require("../../src/actions/ai-hr-read.ts");
const run = randomUUID().slice(0, 8);
let company, department, manager, viewer, outsider, self, person;
const ok = result => { assert.equal(result.success, true, result.message); return result; };
const as = async (user, action) => session.run(user ? await createSessionToken({ userId: user.id, companyId: user.company_id, sessionVersion: user.phien_ban_dang_nhap }) : undefined, action);
const input = () => ({ fullName: "Giới tính kiểm thử " + run, departmentId: department.id, employmentStatus: "ACTIVE" });
async function account(label, permission, tenant = company.id, employeeId) {
  const grants = permission ? [await db.quyen.upsert({ where: { phan_he_hanh_dong: { phan_he: "HR", hanh_dong: permission } }, update: {}, create: { phan_he: "HR", hanh_dong: permission, ten_quyen: "HR test" } })] : [];
  const role = await db.vai_tro.create({ data: { company_id: tenant, ma_vai_tro: run + label, ten_vai_tro: label, danh_sach_quyen: { create: grants.map(p => ({ permission_id: p.id })) } } });
  return db.tai_khoan.create({ data: { company_id: tenant, employee_id: employeeId, ten_dang_nhap: run + label, ten_hien_thi: label, mat_khau_bam: "test-disabled", bat_buoc_doi_mat_khau: false, danh_sach_vai_tro: { create: { role_id: role.id } } } });
}
before(async () => {
  company = await db.cong_ty.create({ data: { ten_cong_ty: "Gender test " + run } });
  department = await db.phong_ban.create({ data: { company_id: company.id, ma_phong_ban: "HR", ten_phong_ban: "Phòng kiểm thử" } });
  manager = await account("manager", "MANAGE"); viewer = await account("viewer", "VIEW");
  const other = await db.cong_ty.create({ data: { ten_cong_ty: "Gender other " + run } });
  outsider = await account("outsider", "MANAGE", other.id);
});
after(async () => { Module._load = originalLoad; await db.$disconnect(); });

test("hồ sơ tạo mới cho phép chưa cập nhật và lưu NAM/NU với audit", async () => {
  ok(await as(manager, () => createEmployee(input())));
  person = await db.nhan_su.findFirstOrThrow({ where: { company_id: company.id, ho_ten: input().fullName } });
  assert.equal(person.gioi_tinh, null);
  for (const gender of ["NAM", "NU"]) {
    ok(await as(manager, () => updateEmployee({ ...input(), id: person.id, gender })));
    assert.equal(ok(await as(viewer, () => getEmployeeById(person.id))).data.gioi_tinh, gender);
    const audit = await db.nhat_ky_hoat_dong.findFirstOrThrow({ where: { company_id: company.id, phan_he: "HR", doi_tuong_id: String(person.id), hanh_dong: "UPDATE" }, orderBy: { id: "desc" } });
    assert.equal(audit.du_lieu_moi.gioi_tinh, gender);
  }
  ok(await as(manager, () => createEmployee({ ...input(), fullName: input().fullName + " nữ", gender: "NU" })));
  assert.equal((await db.nhan_su.findFirstOrThrow({ where: { company_id: company.id, ho_ten: input().fullName + " nữ" } })).gioi_tinh, "NU");
});

test("client cũ giữ giới tính, null chủ động xóa; form và AI cùng whitelist", async () => {
  ok(await as(manager, () => updateEmployee({ ...input(), id: person.id, position: "Chuyên viên" })));
  assert.equal((await db.nhan_su.findUniqueOrThrow({ where: { id: person.id } })).gioi_tinh, "NU");
  assert.equal(CreateEmployeeSchema.parse(input()).gender, undefined);
  assert.equal(AiHrEmployeePatch.parse({ gender: null }).gender, null);
  ok(await as(manager, () => updateEmployee({ ...input(), id: person.id, gender: null })));
  assert.equal((await db.nhan_su.findUniqueOrThrow({ where: { id: person.id } })).gioi_tinh, null);
});

test("giá trị sai bị chặn ở action và DB, không phát sinh audit", async () => {
  const before = await db.nhat_ky_hoat_dong.count({ where: { company_id: company.id } });
  for (const gender of ["", "nam", "UNKNOWN", 1, true]) {
    const result = await as(manager, () => updateEmployee({ ...input(), id: person.id, gender }));
    assert.equal(result.success, false);
    assert(result.fieldErrors.gender.length);
    assert.equal(AiHrEmployeePatch.safeParse({ gender }).success, false);
  }
  await assert.rejects(db.$executeRaw`UPDATE chung.nhan_su SET gioi_tinh = 'BAD' WHERE id = ${person.id}`);
  assert.equal(await db.nhat_ky_hoat_dong.count({ where: { company_id: company.id } }), before);
});

test("quyền xem/khác công ty/ẩn danh không được sửa; profile cá nhân chỉ đọc", async () => {
  for (const user of [viewer, outsider, null]) {
    assert.equal((await as(user, () => updateEmployee({ ...input(), id: person.id, gender: "NAM" }))).success, false);
  }
  assert.equal((await as(outsider, () => getEmployeeById(person.id))).success, false);
  ok(await as(manager, () => updateEmployee({ ...input(), id: person.id, gender: "NAM" })));
  self = await account("self", null, company.id, person.id);
  assert.equal((await as(self, getMyProfile)).person.gioi_tinh, "NAM");
  assert.equal((await as(self, () => saveMyProfile({ phone: "", email: "", address: "", gender: "NU" }))).success, false);
  const privateProfile = ok(await as(viewer, () => getAiHrPrivateProfile(person.id)));
  assert(privateProfile.fields.some(field => field.label === "Giới tính" && field.value === "Nam"));
  assert.equal((await as(self, () => getAiHrPrivateProfile(person.id))).success, false);
});

test("lỗi cuối transaction rollback cả giới tính và audit", async () => {
  const actor = await readAccountSession(manager.id);
  const before = await db.nhat_ky_hoat_dong.count({ where: { company_id: company.id } });
  await assert.rejects(db.$transaction(async tx => {
    await lockHr(tx, actor);
    await writeHrEmployee(tx, actor, { ...input(), id: person.id, gender: "NU" });
    throw Error("Giả lập lỗi sau ghi để kiểm tra rollback");
  }), /Giả lập lỗi/);
  assert.equal((await db.nhan_su.findUniqueOrThrow({ where: { id: person.id } })).gioi_tinh, "NAM");
  assert.equal(await db.nhat_ky_hoat_dong.count({ where: { company_id: company.id } }), before);
});
