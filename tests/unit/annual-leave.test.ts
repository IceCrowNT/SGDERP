import { test } from "node:test";
import assert from "node:assert/strict";
import { getVisibleMenuGroups } from "../../src/components/layout/Sidebar";
import { isEditableGrant, permissionLevels } from "../../src/lib/role-catalog";
import { filterAnnualLeaveRows, leavePeriod, leaveTotals, projectedAllowance, updateAnnualLeaveSchema } from "../../src/lib/annual-leave";

test("Quản lý nghỉ phép là quyền độc lập với HR, chỉ trong phạm vi công ty", () => {
  function menu(phan_he: string, hanh_dong: string, pham_vi = "ALL") {
    const grant = { phan_he, hanh_dong, pham_vi };
    return getVisibleMenuGroups({
      userId: 1, companyId: 1, username: "test", fullName: "Test", employeeCode: "", roleCodes: [],
      permissions: permissionLevels([grant]),
    }).find(group => group.id === "hr")?.items.map(item => item.href) ?? [];
  }
  assert.equal(isEditableGrant({ phan_he: "HR_LEAVE", hanh_dong: "MANAGE", pham_vi: "ALL" }), true);
  assert.deepEqual(menu("HR_LEAVE", "MANAGE"), ["/hr/leave"]);
  assert.deepEqual(menu("HR_LEAVE", "MANAGE", "DEPARTMENT"), []);
  assert.deepEqual(menu("HR_LEAVE", "VIEW"), []);
  assert(!menu("HR", "MANAGE").includes("/hr/leave"));
});

test("Năm báo cáo Việt Nam, phép dự kiến theo cuối năm và tháng lẻ chưa xác định", () => {
  assert.deepEqual(leavePeriod(new Date("2025-12-31T17:00:00Z")), { currentYear: 2026, currentMonth: 1 });
  assert.equal(projectedAllowance(null, 2026), null);
  assert.equal(projectedAllowance("2027-01-01", 2026), 0);
  assert.equal(projectedAllowance("2026-02-01", 2026), 11);
  assert.equal(projectedAllowance("2026-02-02", 2026), null);
  assert.equal(projectedAllowance("2021-12-31", 2025), 12);
  assert.equal(projectedAllowance("2021-12-31", 2026), 13);
  assert.equal(projectedAllowance("2016-03-04", 2026), 14);
});

test("Chưa đủ dữ liệu thì không suy ra ngày không lương", () => {
  assert.deepEqual(leaveTotals(12, [null, null]), { used: null, remaining: null, unpaid: null });
  assert.deepEqual(leaveTotals(12, [null, 0]), { used: 0, remaining: 12, unpaid: 0 });
  assert.deepEqual(leaveTotals(null, [0.5, 1]), { used: 1.5, remaining: null, unpaid: null });
});

test("Trừ hết phép năm rồi mới tính không lương, chỉ tính phần vượt trong kỳ", () => {
  const months = [7, 2, 3, 0.5, 2.5];
  assert.deepEqual(leaveTotals(12, months.slice(0, 2)), { used: 9, remaining: 3, unpaid: 0 });
  assert.deepEqual(leaveTotals(12, months.slice(0, 3)), { used: 12, remaining: 0, unpaid: 0 });
  assert.deepEqual(leaveTotals(12, months.slice(0, 4)), { used: 12.5, remaining: 0, unpaid: 0.5 });
  assert.deepEqual(leaveTotals(12, months), { used: 15, remaining: 0, unpaid: 3 });
  assert.deepEqual(leaveTotals(0, [1.5]), { used: 1.5, remaining: 0, unpaid: 1.5 });
  assert.deepEqual(leaveTotals(16, months), { used: 15, remaining: 1, unpaid: 0 });
});

test("Chỉ sửa ô đầu vào, giữ đúng ngày lịch và bước 0,5", () => {
  const cell = { employeeId: 8, year: 2026, field: "month", month: 2, value: "1,5", version: "1" };
  const valid = (changes: Record<string, unknown>) => updateAnnualLeaveSchema.safeParse({ ...cell, ...changes }).success;
  for (const value of ["0", "1,5", "0.5", "28", null]) assert(valid({ value }));
  for (const value of ["", "1.3", "1e2", "-1", "29"]) assert(!valid({ value }));
  for (const field of ["allowance", "used", "remaining", "unpaid"]) assert(!valid({ field, month: undefined }));
  assert(!valid({ field: "unpaid", value: null }));
  assert(!valid({ month: undefined, value: null }));
  assert(!valid({ month: 13 }));
  assert(!valid({ companyId: 2 }));
  assert(valid({ field: "startDate", month: undefined, value: "2024-02-29" }));
  assert(!valid({ field: "startDate", month: undefined, value: "2025-02-29" }));
});

test("Bộ lọc dùng chung cho bảng và Excel gồm đơn vị con, tên không dấu và ngày trống", () => {
  const base = { department: "Kế toán", position: "", version: "1", months: [], unpaid: null, allowance: null, used: null, remaining: null };
  const data = { year: 2026, currentYear: 2026, currentMonth: 1, rows: [
    { ...base, id: 1, name: "Đỗ Thu", code: "NS-01", departmentId: 2, startDate: null },
    { ...base, id: 2, name: "Thu Hà", code: "NS-02", departmentId: 1, startDate: "2020-02-01" },
    { ...base, id: 3, name: "Đỗ Thu", code: "NS-03", departmentId: null, startDate: null },
  ], departments: [{ id: 1, name: "Khối", parentId: null }, { id: 2, name: "Tổ", parentId: 1 }] };
  assert.deepEqual(filterAnnualLeaveRows(data, { departmentId: 1, q: "do thu", missing: true }), [data.rows[0]]);
  assert.deepEqual(filterAnnualLeaveRows(data, { q: "NS-02" }), [data.rows[1]]);
});
