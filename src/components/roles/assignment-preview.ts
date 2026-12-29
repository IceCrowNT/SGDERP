import { canAnnualPlan, canWorkflow, type PermissionLevel } from "@/lib/role-catalog";
import { canTask } from "@/lib/support-task-permissions";
import { currentLevel, rows } from "./permission-groups";
import { grantLabel, type Role } from "./role-browser-data";

// Máy chủ dùng phần tử đầu làm vai trò chính. Lọc và sắp xếp bảng không được đổi thứ tự gửi.
export function toggleAssignment(original: number[], selected: number[], roleId: number) {
  if (selected.includes(roleId)) return selected.filter((id) => id !== roleId);
  if (!original.includes(roleId)) return [...selected, roleId];
  // Khôi phục một vai trò cũ vào đúng vị trí, trước những vai trò mới thêm.
  return [
    ...original.filter((id) => id === roleId || selected.includes(id)),
    ...selected.filter((id) => !original.includes(id)),
  ];
}

export type PreviewGrant = { key: string; label: string; sources: string[]; outside: boolean };

function grantsFor(roles: Role[]) {
  const grants = new Map<string, PreviewGrant>();
  const visible: PreviewGrant[] = [];
  function add(key: string, label: string, source: Role[], show: boolean, outside = false) {
    if (!source.length) return;
    const grant = { key, label, sources: source.map((role) => role.name), outside };
    grants.set(key, grant);
    if (show) visible.push(grant);
  }

  for (const row of rows) {
    const from = (level: PermissionLevel) => roles.filter((role) => currentLevel(row, role) === level);
    const direct = from("MANAGE");
    if (row.type === "module") {
      add(row.id + ":MANAGE", grantLabel(row, "MANAGE"), direct, true);
      if (!row.module.levels.some((level) => level === "VIEW")) continue;
      // Chỉ hiện mức cao nhất, nhưng giữ nguồn của quyền Xem để giải thích khi gỡ Quản lý.
      add(row.id + ":VIEW", grantLabel(row, "VIEW"), [...from("VIEW"), ...direct], !direct.length);
    } else {
      const implied =
        row.field === "workflowActions" && row.action === "VIEW"
          ? roles.filter((role) => !direct.includes(role) && canWorkflow(role.workflowActions))
          : [];
      add(row.id, grantLabel(row, "MANAGE"), [...direct, ...implied], !!direct.length);
    }
  }

  // Giữ nguyên cả phân hệ, thao tác và phạm vi của từng quyền cũ ngoài ma trận.
  const others = new Set(roles.flatMap((role) => role.retainedPermissions));
  for (const permission of others) {
    add(
      "other:" + permission,
      permission,
      roles.filter((role) => role.retainedPermissions.includes(permission)),
      true,
      true,
    );
  }
  return { grants, visible };
}

// Đây là gợi ý đọc quyền của cả tài khoản. Không tự chọn thêm vai trò hay chặn lưu.
function prerequisiteHints(roles: Role[]) {
  const warnings: string[] = [];
  const tasks = roles.flatMap((role) => role.taskActions);
  const plans = roles.flatMap((role) => role.annualPlanActions);
  const flows = roles.flatMap((role) => role.workflowActions);
  if (tasks.length && !canTask(tasks)) warnings.push("Công việc cần thêm quyền Xem công việc liên quan.");
  if (plans.length && !canAnnualPlan(plans))
    warnings.push("Kế hoạch năm cần thêm quyền Xem việc kế hoạch được giao.");
  if (flows.length && !canWorkflow(flows)) warnings.push("Quy trình cần thêm quyền Xem hồ sơ liên quan.");
  if (
    roles.some((role) => role.permissions.DOCUMENT_COLLAB === "MANAGE") &&
    !roles.some((role) => role.permissions.DOCUMENTS === "VIEW" || role.permissions.DOCUMENTS === "MANAGE")
  ) {
    warnings.push("Cộng tác tài liệu phòng cần thêm quyền Xem tài liệu.");
  }
  return warnings;
}

export function assignmentPreview(before: Role[], after: Role[]) {
  const previous = grantsFor(before);
  const next = grantsFor(after);
  const withdrawn = grantsFor(before.filter((role) => !after.some((current) => current.id === role.id)));
  const retained = new Map<string, PreviewGrant>();
  // Quyền Xem có thể do vai trò vừa gỡ hoặc vai trò còn lại cấp kèm với Quản lý.
  for (const grant of [...withdrawn.visible, ...next.visible]) {
    const kept = next.grants.get(grant.key);
    if (kept && withdrawn.grants.has(grant.key)) retained.set(grant.key, kept);
  }
  return {
    all: next.visible,
    added: next.visible.filter((grant) => !previous.grants.has(grant.key)),
    removed: previous.visible.filter((grant) => !next.grants.has(grant.key)),
    retained: [...retained.values()],
    warnings: prerequisiteHints(after),
  };
}
