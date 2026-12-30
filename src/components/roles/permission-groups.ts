import type { PermissionLevel } from "@/lib/auth";
import {
  AI_ACTIONS,
  AI_LABELS,
  ANNUAL_PLAN_ACTIONS,
  ANNUAL_PLAN_LABELS,
  CONTRACT_ACTIONS,
  CONTRACT_LABELS,
  LEVEL_LABELS,
  ROLE_MODULES,
  WORKFLOW_ACTIONS,
  WORKFLOW_LABELS,
} from "@/lib/role-catalog";
import { TASK_ACTIONS, TASK_LABELS } from "@/lib/support-task-permissions";
import type { RoleInput } from "@/lib/validations/role";
import {
  aiHelp,
  annualPlanHelp,
  contractHelp,
  moduleHelp,
  taskHelp,
  workflowHelp,
} from "./permission-help";

type Module = (typeof ROLE_MODULES)[number];
type ActionField =
  "workflowActions" | "taskActions" | "annualPlanActions" | "contractActions" | "aiActions";
type Grants = Pick<RoleInput, ActionField> & {
  permissions: Partial<Record<Module["code"], PermissionLevel>>;
};

const sections = {
  HR: "Nhân sự",
  HR_LEAVE: "Nhân sự",
  ASSETS: "Tài sản & vật tư",
  INVENTORY: "Tài sản & vật tư",
  PAYMENT_CREATE: "Kế toán",
  PAYMENT_VIEW_ALL: "Kế toán",
  ACCOUNTING_SOP: "Kế toán",
  SUPPLIERS: "Kế toán",
  PAYMENT_ACCOUNTANT: "Kế toán",
  PAYMENT_CHIEF: "Kế toán",
  PAYMENT_CFO: "Kế toán",
  PAYMENT_DIRECTOR: "Kế toán",
  DOCUMENTS: "Tài liệu",
  DOCUMENT_COLLAB: "Tài liệu",
  LOCATIONS: "Quản trị hệ thống",
  ACCOUNTS: "Quản trị hệ thống",
  ROLES: "Quản trị hệ thống",
  AUDIT: "Quản trị hệ thống",
} satisfies Record<Module["code"], string>;

export const groups = [
  "Nhân sự",
  "Tài sản & vật tư",
  "Kế toán",
  "Hợp đồng",
  "Tài liệu",
  "Công việc",
  "Quy trình",
  "Kế hoạch năm",
  "Quản trị hệ thống",
] as const;
export const groupHints: Record<string, string> = {
  "Hợp đồng":
    "Người lập và người đã tham gia xem được mọi phiên bản của hồ sơ đó. Quyền xử lý còn phụ thuộc vào lượt được giao.",
  "Quy trình":
    "Tạo, duyệt và thực hiện cần quyền xem hồ sơ. Điều phối bao gồm quyền xem.",
  "Công việc": "Các thao tác trong nhóm cần quyền Xem công việc liên quan.",
  "Kế hoạch năm":
    "Các thao tác trong nhóm cần quyền Xem việc kế hoạch được giao.",
};

type Feature = { id: string; group: string; section: string; label: string };
type ModuleRow = Feature & { type: "module"; module: Module };
type ActionRow = Feature & {
  type: "action";
  field: ActionField;
  action: string;
  help: string;
};
export type PermissionRow = ModuleRow | ActionRow;

function actionRows<T extends string>(
  group: string,
  section: string,
  field: ActionField,
  actions: readonly T[],
  labels: Record<T, string>,
  help: Record<T, string>,
): ActionRow[] {
  return actions.map((action) => ({
    type: "action",
    id: field + "-" + action,
    group,
    section,
    field,
    action,
    label: labels[action],
    help: help[action],
  }));
}

export const rows: PermissionRow[] = [
  ...ROLE_MODULES.map((module): ModuleRow => {
    const group = sections[module.code];
    const section =
      group === "Kế toán" && !["ACCOUNTING_SOP", "SUPPLIERS"].includes(module.code)
        ? "Đề nghị thanh toán"
        : group;
    return {
      type: "module",
      id: module.code,
      group,
      section,
      label: module.label,
      module,
    };
  }),
  ...actionRows(
    "Hợp đồng",
    "Hợp đồng",
    "contractActions",
    CONTRACT_ACTIONS,
    CONTRACT_LABELS,
    contractHelp,
  ),
  ...actionRows(
    "Công việc",
    "Công việc",
    "taskActions",
    TASK_ACTIONS,
    TASK_LABELS,
    taskHelp,
  ),
  ...actionRows(
    "Quy trình",
    "Quy trình",
    "workflowActions",
    WORKFLOW_ACTIONS,
    WORKFLOW_LABELS,
    workflowHelp,
  ),
  ...actionRows(
    "Kế hoạch năm",
    "Kế hoạch năm",
    "annualPlanActions",
    ANNUAL_PLAN_ACTIONS,
    ANNUAL_PLAN_LABELS,
    annualPlanHelp,
  ),
  ...actionRows(
    "Quản trị hệ thống",
    "Cài đặt AI",
    "aiActions",
    AI_ACTIONS,
    AI_LABELS,
    aiHelp,
  ),
];

export function currentLevel(
  row: PermissionRow,
  grants: Grants,
): PermissionLevel {
  if (row.type === "action") {
    const actions: readonly string[] = grants[row.field] ?? [];
    return actions.includes(row.action) ? "MANAGE" : "NONE";
  }
  const level = grants.permissions[row.module.code] ?? "NONE";
  return row.module.levels.some((option) => option === level) ? level : "NONE";
}

export function isPaymentPermission(row: PermissionRow) {
  return row.type === "module" && row.module.code.startsWith("PAYMENT_");
}

export function levelText(row: PermissionRow, level: PermissionLevel) {
  if (level === "NONE") return "Không cấp";
  if (row.type === "action" || isPaymentPermission(row)) return "Cấp";
  return row.id === "DOCUMENT_COLLAB" && level === "MANAGE"
    ? "Chỉnh sửa"
    : LEVEL_LABELS[level];
}

export function rowHelp(row: PermissionRow) {
  return row.type === "action"
    ? row.help
    : Object.values(moduleHelp[row.module.code]).join(" ");
}

export function assignedGroups(grants: Grants) {
  return groups.filter((group) =>
    rows.some(
      (row) => row.group === group && currentLevel(row, grants) !== "NONE",
    ),
  );
}

const rank = { NONE: 0, VIEW: 1, MANAGE: 2 };
export function permissionChanges(before: Grants, draft: Grants) {
  return rows.flatMap((row) => {
    const from = currentLevel(row, before);
    const to = currentLevel(row, draft);
    return from === to
      ? []
      : [{ row, from, to, increase: rank[to] > rank[from] }];
  });
}
