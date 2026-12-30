import { test } from "node:test";
import assert from "node:assert/strict";
import { CONTRACT_ACTIONS, contractActions, permissionLevels, isEditableGrant } from "../../src/lib/role-catalog";
import { canAssignRoleGrants } from "../../src/lib/rbac-server";
import { actionModules, adminInput } from "../../src/lib/ai-admin-extension";
import { assignedGroups, permissionChanges, rows } from "../../src/components/roles/permission-groups";
import { RoleSchema } from "../../src/lib/validations/role";
import { canTask, taskActions } from "../../src/lib/support-task-permissions";

test("quyền Công việc chỉ nhận đúng phân hệ, phạm vi và cần quyền xem", () => {
  const view = { phan_he: "SUPPORT_TASK", hanh_dong: "VIEW", pham_vi: "ALL" };
  const actions = taskActions([
    view, view, { ...view, hanh_dong: "MANAGE", pham_vi: "DEPARTMENT" },
    { ...view, hanh_dong: "EXECUTE", phan_he: "WORKFLOW" },
    { ...view, hanh_dong: "UNKNOWN" }, { ...view, hanh_dong: "CREATE" },
  ]);
  assert.deepEqual(actions, ["VIEW", "CREATE"]);
  assert.equal(canTask(actions, "CREATE"), true);
  assert.equal(canTask(actions, "MANAGE"), false);
  assert.equal(canTask(["MANAGE"], "MANAGE"), false);
  assert.equal(canTask(undefined), false);
});

test("PC01 giữ từng quyền độc lập, chỉ nhận đúng phân hệ và phạm vi", () => {
  const actions = ["CREATE", "READ_ALL", "MANAGE", "KHDT_APPROVE", "BQLDA_APPROVE", "LEGAL_REVIEW", "LEGAL_ASSIGN", "CHIEF_APPROVE",
    "ACCOUNTING_APPROVE", "UPLOAD_SCAN", "ARCHIVE", "MANAGE_DEADLINES"];
  assert.deepEqual(CONTRACT_ACTIONS, actions);
  const grant = (hanh_dong: string) => ({
    id: 1, phan_he: "CONTRACT", hanh_dong, pham_vi: "ALL", ten_quyen: hanh_dong,
    mo_ta: null, created_at: new Date(0), updated_at: new Date(0),
  });
  for (const action of actions) {
    const p = grant(action);
    assert.equal(isEditableGrant(p), true);
    assert.deepEqual(contractActions([p, p]), [action]);
    assert.deepEqual(contractActions([{ ...p, phan_he: "WORKFLOW" }]), []);
    const scoped = { ...p, pham_vi: "DEPARTMENT" };
    assert.equal(isEditableGrant(scoped), false);
    assert.deepEqual(contractActions([scoped]), []);
    assert.equal(canAssignRoleGrants({ grants: [scoped], permissions: {} }, [{ quyen: p }]), false);
  }
  const reader = { permissions: {}, grants: [grant("READ_ALL")] };
  assert.equal(canAssignRoleGrants(reader, [{ quyen: grant("READ_ALL") }]), true);
  assert.equal(canAssignRoleGrants(reader, [{ quyen: grant("ARCHIVE") }]), false);
  assert.equal(canAssignRoleGrants(reader, [{ quyen: grant("CREATE") }]), false);
  assert.deepEqual(contractActions([grant("MANAGE"), grant("VIEW")]), ["MANAGE"]);
  assert.deepEqual(permissionLevels([grant("MANAGE"), grant("READ_ALL")]), {});
  assert.equal(canAssignRoleGrants(reader, [{ quyen: grant("MANAGE") }]), false);
});

test("PC01 phân biệt biểu mẫu cũ, thu hồi và cấp mới trong ma trận", () => {
  const draft = {
    code: "PC01",
    name: "Hợp đồng",
    description: "",
    permissions: { HR: "NONE", ACCOUNTS: "NONE", ROLES: "NONE", AUDIT: "NONE" },
  };
  const legacy = RoleSchema.parse(draft);
  assert.equal(legacy.contractActions, undefined);
  const remove = RoleSchema.parse({ ...draft, contractActions: [] });
  assert.deepEqual(remove.contractActions, []);
  const all = RoleSchema.parse({ ...draft, contractActions: CONTRACT_ACTIONS });
  assert.equal(rows.filter(row => row.group === "Hợp đồng").length, CONTRACT_ACTIONS.length);
  assert.deepEqual(assignedGroups(all), ["Hợp đồng"]);
  assert.equal(permissionChanges(legacy, all).filter(change => change.increase).length, CONTRACT_ACTIONS.length);
  assert.equal(permissionChanges(all, remove).filter(change => !change.increase).length, CONTRACT_ACTIONS.length);
  for (const invalid of [["UPDATE"], ["VIEW_ALL"], ["CREATE", "CREATE"]]) {
    assert.equal(RoleSchema.safeParse({ ...draft, contractActions: invalid }).success, false);
  }
  assert.equal(RoleSchema.safeParse({ ...draft, permissions: { ...draft.permissions, CONTRACT: "MANAGE" } }).success, false);
});

test("PC01 chỉ có thể được chọn theo từng thao tác trên thẻ đổi quyền", () => {
  const base = { roleId: 1, module: "CONTRACT", enabled: true };
  assert.equal(actionModules.CONTRACT.field, "contractActions");
  for (const permission of CONTRACT_ACTIONS) {
    assert.equal(adminInput.operation.safeParse({ ...base, permission }).success, true);
  }
  assert.equal(adminInput.operation.safeParse({ ...base, permission: "APPROVE" }).success, false);
  assert.equal(adminInput.operation.safeParse({ ...base, module: "WORKFLOW", permission: "READ_ALL" }).success, false);
  assert.equal(adminInput.grant.safeParse({ roleId: 1, module: "CONTRACT", level: "MANAGE" }).success, false);
});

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

test("ĐNTT tách tạo mới và xem toàn bộ, giữ quyền tiếp nhận cũ ngoài ma trận", () => {
  const draft = { code: "DNTT", name: "ĐNTT", description: "",
    permissions: { HR: "NONE", ACCOUNTS: "NONE", ROLES: "NONE", AUDIT: "NONE" } };
  const older = RoleSchema.parse(draft);
  assert.equal(older.permissions.PAYMENT_CREATE, undefined);
  assert.equal(older.permissions.PAYMENT_VIEW_ALL, undefined);
  for (const [code, allowed] of [["PAYMENT_CREATE", "MANAGE"], ["PAYMENT_VIEW_ALL", "VIEW"]]) {
    for (const level of ["VIEW", "NONE", "MANAGE", "APPROVE"]) {
      const parsed = RoleSchema.safeParse({ ...draft, permissions: { ...draft.permissions, [code]: level } });
      assert.equal(parsed.success, [allowed, "NONE"].includes(level));
    }
    assert.equal(isEditableGrant({ phan_he: code, hanh_dong: allowed, pham_vi: "ALL" }), true);
    assert.equal(isEditableGrant({ phan_he: code, hanh_dong: allowed, pham_vi: "DEPARTMENT" }), false);
  }
  const grant = { phan_he: "ACCOUNTING_REQUEST", hanh_dong: "VIEW", pham_vi: "ALL" };
  assert.equal(isEditableGrant(grant), false);
  assert.equal(rows.some(row => row.id === grant.phan_he), false);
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
