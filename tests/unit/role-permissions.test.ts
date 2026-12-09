import { test } from "node:test";
import assert from "node:assert/strict";
import { permissionLevels, isEditableGrant } from "../../src/lib/role-catalog";
import { RoleSchema } from "../../src/lib/validations/role";

test("accounting SOP grants are company-wide, independent, and optional in older role forms", () => {
  const base = {
    code: "ACCOUNTING_PILOT",
    name: "Kế toán thử nghiệm",
    description: "",
    permissions: { HR: "NONE", ACCOUNTS: "NONE", ROLES: "NONE", AUDIT: "NONE" },
  };
  assert.equal(RoleSchema.parse(base).permissions.ACCOUNTING_SOP, undefined);
  for (const level of ["NONE", "VIEW", "MANAGE"]) {
    assert.equal(RoleSchema.parse({ ...base, permissions: { ...base.permissions, ACCOUNTING_SOP: level } }).permissions.ACCOUNTING_SOP, level);
  }
  const grant = { phan_he: "ACCOUNTING_SOP", hanh_dong: "MANAGE", pham_vi: "ALL" };
  assert.equal(isEditableGrant(grant), true);
  assert.deepEqual(permissionLevels([grant]), { ACCOUNTING_SOP: "MANAGE" });
  assert.equal(isEditableGrant({ ...grant, pham_vi: "DEPARTMENT" }), false);
  assert.equal(isEditableGrant({ ...grant, hanh_dong: "APPROVE" }), false);
  assert.equal(RoleSchema.safeParse({ ...base, permissions: { ...base.permissions, ACCOUNTING_SOP: "APPROVE" } }).success, false);
});

test("the accounting inbox grant only allows company-wide viewing and can be omitted in older forms", () => {
  const draft = { code: "TIEP_NHAN", name: "Tiếp nhận", description: "",
    permissions: { HR: "NONE", ACCOUNTS: "NONE", ROLES: "NONE", AUDIT: "NONE" } };
  assert.equal(RoleSchema.parse(draft).permissions.ACCOUNTING_REQUEST, undefined);
  for (const level of ["VIEW", "NONE", "MANAGE", "APPROVE"]) {
    const parsed = RoleSchema.safeParse({ ...draft, permissions: { ...draft.permissions, ACCOUNTING_REQUEST: level } });
    assert.equal(parsed.success, ["VIEW", "NONE"].includes(level));
  }
  const grant = { phan_he: "ACCOUNTING_REQUEST", hanh_dong: "VIEW", pham_vi: "ALL" };
  assert.equal(isEditableGrant(grant), true);
  assert.equal(isEditableGrant({ ...grant, pham_vi: "DEPARTMENT" }), false);
});

test("union is order independent and MANAGE includes VIEW", () => {
  const grants = [
    { phan_he: "HR", hanh_dong: "VIEW", pham_vi: "ALL" },
    { phan_he: "HR", hanh_dong: "MANAGE", pham_vi: "ALL" },
    { phan_he: "ROLES", hanh_dong: "VIEW", pham_vi: "ALL" },
  ];
  assert.deepEqual(permissionLevels(grants), { HR: "MANAGE", ROLES: "VIEW" });
  assert.deepEqual(permissionLevels([...grants].reverse()), { HR: "MANAGE", ROLES: "VIEW" });
});
test("scoped MANAGE never amplifies company-wide VIEW", () => {
  assert.deepEqual(permissionLevels([
    { phan_he: "HR", hanh_dong: "VIEW", pham_vi: "ALL" },
    { phan_he: "HR", hanh_dong: "MANAGE", pham_vi: "DEPARTMENT" },
    { phan_he: "ROLES", hanh_dong: "MANAGE", pham_vi: "PERSONAL" },
  ]), { HR: "VIEW" });
});
test("unsupported actions do not become manage and are preserved outside the matrix", () => {
  for (const action of ["APPROVE", "CREATE", "ASSIGN"]) {
    const grant = { phan_he: "TASK", hanh_dong: action, pham_vi: "ALL" };
    assert.deepEqual(permissionLevels([grant]), {});
    assert.equal(isEditableGrant(grant), false);
  }
  assert.equal(isEditableGrant({ phan_he: "HR", hanh_dong: "MANAGE", pham_vi: "DEPARTMENT" }), false);
  assert.equal(isEditableGrant({ phan_he: "HR", hanh_dong: "MANAGE", pham_vi: "ALL" }), true);
});
