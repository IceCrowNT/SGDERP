import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultFilter,
  findRoles,
  grantOptions,
  indexRole,
  matrixKey,
  type Role,
} from "../../src/components/roles/role-browser-data";
import { assignmentPreview, toggleAssignment } from "../../src/components/roles/assignment-preview";

function role(id: number, patch: Partial<Role> = {}): Role {
  return {
    id,
    name: "Vai trò " + id,
    code: "VT_" + id,
    version: "",
    system: false,
    accountCount: 0,
    permissions: {},
    taskActions: [],
    workflowActions: [],
    annualPlanActions: [],
    contractActions: [],
    aiActions: [],
    retainedPermissions: [],
    description: "",
    ...patch,
  };
}
const legal = role(1, { name: "Chuyên viên pháp chế", contractActions: ["LEGAL_REVIEW"] });
const mixed = role(2, { permissions: { HR: "VIEW" }, accountCount: 1, contractActions: ["LEGAL_REVIEW"] });
const retained = role(3, {
  contractActions: ["LEGAL_REVIEW"],
  retainedPermissions: ["CUSTOM / VIEW / DEPARTMENT"],
});
const fixtures = [
  mixed,
  retained,
  legal,
  ...Array.from({ length: 247 }, (_, i) =>
    role(i + 4, {
      description: "Không cấp thẩm định pháp chế",
      system: i === 0,
    }),
  ),
].map(indexRole);

test("250 vai trò, đếm một lần, tìm theo tên, mã và quyền không dấu", () => {
  const find = (query: string, group = defaultFilter.group) =>
    findRoles(fixtures, { ...defaultFilter, query, group });
  assert.equal(find("").length, 250);
  assert.equal(find("", "Hợp đồng").length, 3);
  assert.equal(find("", "Nhân sự")[0].role.id, mixed.id);
  assert.equal(find("", "Nhiều phân hệ").length, 1);
  assert.equal(find("", "Vai trò hệ thống").length, 1);
  assert.equal(find("", "Chưa gán").length, 249);
  assert.equal(find("tham dinh phap che").length, 3);
  assert.equal(find("chuyen vien")[0].role.id, legal.id);
  assert.equal(find("vt_250")[0].role.id, 250);
  assert.equal(find("tham dinh", "Kế toán").length, 0);
});

test("ưu tiên vai trò hẹp, tính cả quyền ngoài ma trận, không sắp xếp lại dữ liệu đầu vào", () => {
  const [permission] = grantOptions.filter((g) => g.label === "Thẩm định pháp chế");
  const matched = findRoles(fixtures, { ...defaultFilter, permission: permission.value });
  assert.deepEqual(
    matched.map((e) => e.role.id),
    [1, 2, 3],
  );
  assert.deepEqual(
    matched.map((e) => e.count),
    [1, 2, 2],
  );
  assert.equal(fixtures[0].role.id, 2);
  assert.equal(new Set(grantOptions.map((g) => g.value)).size, grantOptions.length);
});

test("quyền Xem bao hàm trong Quản lý theo phân hệ, không tự suy diễn cho Công việc", () => {
  const management = role(4, {
    permissions: { HR: "MANAGE" },
    workflowActions: ["MANAGE"],
    taskActions: ["MANAGE"],
  });
  const search = (permission: string) =>
    findRoles([management, mixed].map(indexRole), { ...defaultFilter, permission });
  assert.deepEqual(
    search("HR:VIEW").map((e) => e.broader),
    [false, true],
  );
  assert.equal(search("workflowActions-VIEW:MANAGE")[0].broader, true);
  assert.equal(search("taskActions-VIEW:MANAGE").length, 0);
  assert.equal(search("HR:MANAGE").length, 1);
});

test("so sánh ma trận độc lập tên, mã và thứ tự tích nhưng phân biệt mức quyền", () => {
  const one = role(5, { permissions: { HR: "VIEW" }, contractActions: ["LEGAL_REVIEW", "ARCHIVE"] });
  const two = role(6, { permissions: { HR: "VIEW" }, contractActions: ["ARCHIVE", "LEGAL_REVIEW"] });
  assert.equal(matrixKey(one), matrixKey(two));
  assert.notEqual(matrixKey(one), matrixKey(mixed));
  assert.notEqual(matrixKey(one), matrixKey({ ...two, permissions: { HR: "MANAGE" } }));
});

test("gỡ và chọn lại giữ thứ tự ban đầu, vai trò thêm mới nối cuối", () => {
  const initial = [7, 5, 2];
  let draft = initial;
  for (const id of [7, 5, 4, 5, 7]) draft = toggleAssignment(initial, draft, id);
  assert.deepEqual(initial, [7, 5, 2]);
  assert.deepEqual(draft, [7, 5, 2, 4]);
});

test("gỡ quản lý vẫn có Xem từ vai trò khác, hiển thị nguồn và quyền ngoài ma trận", () => {
  const manager = role(7, { permissions: { HR: "MANAGE" } });
  const result = assignmentPreview([manager, mixed], [mixed, retained]);
  assert.deepEqual(
    result.removed.map((g) => g.key),
    ["HR:MANAGE"],
  );
  assert.deepEqual(
    result.retained.map((g) => g.sources),
    [[mixed.name]],
  );
  assert.equal(result.added.length, 1);
  assert.equal(result.added[0].outside, true);
  assert.equal(assignmentPreview([retained], [legal]).removed[0].outside, true);
});

test("quyền cần đi kèm được xét trên toàn bộ vai trò, không tự thêm quyền", () => {
  const execute = role(8, { taskActions: ["EXECUTE"], workflowActions: ["APPROVE"] });
  const view = role(9, { taskActions: ["VIEW"], workflowActions: ["MANAGE"] });
  assert.equal(assignmentPreview([], [execute]).warnings.length, 2);
  assert.equal(assignmentPreview([], [execute, view]).warnings.length, 0);
  assert.deepEqual(execute.taskActions, ["EXECUTE"]);
});
