import type { getRoles } from "@/actions/role";
import { canWorkflow, type PermissionLevel } from "@/lib/role-catalog";
import { matchesSearchText } from "@/lib/search-text";
import { currentLevel, groups, isPaymentPermission, levelText, rows, type PermissionRow } from "./permission-groups";

export type RoleData = Extract<Awaited<ReturnType<typeof getRoles>>, { success: true }>;
export type Role = RoleData["roles"][number];
export type Account = RoleData["accounts"][number];

export function grantLabel(row: PermissionRow, level: PermissionLevel) {
  if (row.type === "action" || isPaymentPermission(row) || row.id === "SUPPLIERS" || row.id === "HR_LEAVE")
    return row.label;
  return row.label + ": " + levelText(row, level);
}

function grant(row: PermissionRow, level: PermissionLevel) {
  return {
    value: row.id + ":" + level,
    label: grantLabel(row, level),
    description: row.group,
    keywords: row.id,
    row,
    level,
  };
}

export const grantOptions = rows.flatMap((row) => {
  const levels: readonly PermissionLevel[] = row.type === "module" ? row.module.levels : ["MANAGE"];
  return levels.filter((level) => level !== "NONE").map((level) => grant(row, level));
});

// So sánh từng ô trong ma trận, không dựa vào tên vai trò hay thứ tự tích chọn.
export function matrixKey(value: Parameters<typeof currentLevel>[1]) {
  return rows.map((row) => currentLevel(row, value)).join("|");
}

export function indexRole(role: Role) {
  const grants = rows.flatMap((row) => {
    const level = currentLevel(row, role);
    return level === "NONE" ? [] : [grant(row, level)];
  });
  const areas = groups.filter((group) => grants.some((g) => g.row.group === group));
  return {
    role,
    grants,
    areas,
    count: grants.length + role.retainedPermissions.length,
    text: [role.name, role.code, ...areas, ...grants.map((g) => g.label), ...role.retainedPermissions].join(" "),
  };
}

export type RoleEntry = ReturnType<typeof indexRole>;
export const allRoles = "Tất cả vai trò";
export const quickGroups = ["Nhiều phân hệ", "Chưa gán", "Vai trò hệ thống"] as const;
export const defaultFilter = { group: allRoles, query: "", permission: "" };

export function inGroup(entry: RoleEntry, group: string) {
  switch (group) {
    case allRoles:
      return true;
    case "Nhiều phân hệ":
      return entry.areas.length > 1;
    case "Chưa gán":
      return entry.role.accountCount === 0;
    case "Vai trò hệ thống":
      return entry.role.system;
    default:
      return entry.areas.some((area) => area === group);
  }
}

export function findRoles(entries: RoleEntry[], filter: typeof defaultFilter) {
  const target = grantOptions.find((g) => g.value === filter.permission);
  const results = entries.flatMap((entry) => {
    if (!inGroup(entry, filter.group) || !matchesSearchText(entry.text, filter.query)) return [];
    const direct = entry.grants.find((g) => g.value === target?.value);
    // Một số quyền quản lý bao gồm xem. Không coi mọi thao tác MANAGE là toàn quyền.
    const broader =
      !direct &&
      target &&
      entry.grants.find((g) =>
        target.row.type === "module"
          ? target.level === "VIEW" && g.row === target.row && g.level === "MANAGE"
          : target.row.field === "workflowActions" &&
            target.row.action === "VIEW" &&
            g.row.type === "action" &&
            g.row.field === "workflowActions" &&
            g.row.action === "MANAGE" &&
            canWorkflow(entry.role.workflowActions, "VIEW"),
      );
    const match = direct || broader;
    if (target && !match) return [];
    const first = match || entry.grants.find((g) => g.row.group === filter.group);
    return [{ ...entry, first, broader: Boolean(broader) }];
  });
  if (target) results.sort((a, b) => Number(a.broader) - Number(b.broader) || a.count - b.count);
  return results;
}
