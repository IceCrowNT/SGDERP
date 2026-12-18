import { z } from "zod";
import { hasPermission, type SessionUser } from "./auth";
import {
  AI_LABELS,
  ANNUAL_PLAN_LABELS,
  CONTRACT_LABELS,
  WORKFLOW_LABELS,
  canAi,
  ROLE_MODULES,
} from "./role-catalog";
import { TASK_LABELS } from "./support-task-permissions";
import { AiModelSchema } from "./validations/ai-settings";
import { AI_JOBS, type AiJob } from "./validations/ai-governance";
const number = { type: "integer", minimum: 1 };
const text = { type: "string", maxLength: 120 };
const search = { search: text, page: number };
function tool(
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[] = [],
) {
  return {
    type: "function",
    name,
    description,
    strict: false,
    parameters: {
      type: "object",
      properties,
      required,
      additionalProperties: false,
    },
  };
}
export const actionModules = {
  AI: { label: "AI", field: "aiActions", actions: AI_LABELS },
  CONTRACT: {
    label: "Hợp đồng",
    field: "contractActions",
    actions: CONTRACT_LABELS,
  },
  ANNUAL_PLAN: {
    label: "Kế hoạch năm",
    field: "annualPlanActions",
    actions: ANNUAL_PLAN_LABELS,
  },
  SUPPORT_TASK: {
    label: "Công việc",
    field: "taskActions",
    actions: TASK_LABELS,
  },
  WORKFLOW: {
    label: "Quy trình",
    field: "workflowActions",
    actions: WORKFLOW_LABELS,
  },
} as const;
export const tools = [
  tool(
    "list_my_notifications",
    "Đọc chuông cá nhân và mở hồ sơ liên quan. Giữ nguyên trạng thái đã đọc.",
    { page: number, actionable: { type: "boolean" } },
  ),
  tool(
    "search_audit_events",
    "Tra nhật ký công ty theo quyền AUDIT, tên người, phân hệ hoặc thao tác.",
    { ...search, module: text, action: text },
  ),
  tool(
    "search_admin_accounts",
    "Tìm tài khoản của công ty để chuẩn bị khóa/mở tài khoản.",
    search,
  ),
  tool(
    "search_admin_roles",
    "Tìm vai trò và tài khoản để chuẩn bị gán vai trò hoặc điều chỉnh quyền.",
    search,
  ),
  tool(
    "inspect_ai_configuration",
    "Xem kết nối và model theo tác vụ. Chỉ nhận tên và mã tham chiếu.",
    {},
  ),
  tool(
    "prepare_account_access",
    "Chuẩn bị xác nhận việc cho phép hoặc khóa đăng nhập của một tài khoản.",
    { accountId: number, active: { type: "boolean" } },
    ["accountId", "active"],
  ),
  tool(
    "prepare_role_assignment",
    "Chuẩn bị thay đổi toàn bộ danh sách vai trò của tài khoản đã chọn. Hiện trước/sau và chờ xác nhận.",
    {
      accountId: number,
      roleIds: { type: "array", items: number, maxItems: 100 },
    },
    ["accountId", "roleIds"],
  ),
  tool(
    "prepare_role_permission",
    "Chuẩn bị thay đổi một quyền trên vai trò. Nêu rõ số tài khoản bị ảnh hưởng và chờ xác nhận.",
    {
      roleId: number,
      module: { type: "string", enum: ROLE_MODULES.map((m) => m.code) },
      level: { type: "string", enum: ["NONE", "VIEW", "MANAGE"] },
    },
    ["roleId", "module", "level"],
  ),
  tool(
    "prepare_role_action",
    "Chuẩn bị cấp hoặc gỡ một quyền thao tác cụ thể cho vai trò.",
    {
      roleId: number,
      module: { type: "string", enum: Object.keys(actionModules) },
      permission: {
        type: "string",
        enum: [
          ...new Set(
            Object.values(actionModules).flatMap((m) => Object.keys(m.actions)),
          ),
        ],
      },
      enabled: { type: "boolean" },
    },
    ["roleId", "module", "permission", "enabled"],
  ),
  tool(
    "prepare_ai_connection",
    "Mở biểu mẫu chính thức để tạo hoặc sửa kết nối OpenAI. Bỏ connectionId để tạo mới. Không yêu cầu người dùng dán khóa vào chat. Nhập khóa trong ô bảo mật.",
    { connectionId: number },
  ),
  tool(
    "prepare_ai_job_configuration",
    "Mở cấu hình kết nối/model của một tác vụ, cho phép quản trị viên kiểm tra và lưu.",
    {
      job: { type: "string", enum: AI_JOBS },
      connectionId: { type: ["integer", "null"], minimum: 1 },
      model: { type: ["string", "null"], maxLength: 200 },
    },
    ["job"],
  ),
];
const id = z.number().int().positive().max(2147483647);
const query = {
  search: z.string().trim().max(120).default(""),
  page: z.number().int().min(1).max(10000).default(1),
};
export const adminInput = {
  notice: z
    .object({ page: query.page, actionable: z.boolean().default(false) })
    .strict(),
  audit: z
    .object({
      ...query,
      module: z.string().trim().max(80).optional(),
      action: z.string().trim().max(80).optional(),
    })
    .strict(),
  search: z.object(query).strict(),
  account: z.object({ accountId: id, active: z.boolean() }).strict(),
  roles: z.object({ accountId: id, roleIds: z.array(id).max(100) }).strict(),
  grant: z
    .object({
      roleId: id,
      module: z.enum(ROLE_MODULES.map((m) => m.code) as [string, ...string[]]),
      level: z.enum(["NONE", "VIEW", "MANAGE"]),
    })
    .strict(),
  operation: z
    .object({
      roleId: id,
      module: z.enum(["AI", "ANNUAL_PLAN", "CONTRACT", "SUPPORT_TASK", "WORKFLOW"]),
      permission: z.string().max(40),
      enabled: z.boolean(),
    })
    .strict()
    .refine(
      (p) => Object.hasOwn(actionModules[p.module].actions, p.permission),
      "Quyền không thuộc phân hệ.",
    ),
  connection: z.object({ connectionId: id.optional() }).strict(),
  job: z
    .object({
      job: z.enum(AI_JOBS),
      connectionId: id.nullable().optional(),
      model: AiModelSchema.refine(
        (value) => !/^sk-/i.test(value),
        "Chỉ nhập mã model.",
      )
        .nullable()
        .optional(),
    })
    .strict(),
};
export function canUse(s: SessionUser, job: AiJob, name: string) {
  if (name === "list_my_notifications") return true;
  if (name === "search_audit_events") return hasPermission(s, "AUDIT");
  if (name === "search_admin_accounts")
    return hasPermission(s, "ACCOUNTS", "MANAGE");
  if (name === "search_admin_roles") return hasPermission(s, "ROLES");
  if (name === "inspect_ai_configuration")
    return canAi(s, "MANAGE_CONNECTIONS");
  if (job === "LOOKUP") return false;
  if (name === "prepare_account_access")
    return hasPermission(s, "ACCOUNTS", "MANAGE");
  if (
    [
      "prepare_role_assignment",
      "prepare_role_permission",
      "prepare_role_action",
    ].includes(name)
  )
    return hasPermission(s, "ROLES", "MANAGE");
  return (
    ["prepare_ai_connection", "prepare_ai_job_configuration"].includes(name) &&
    canAi(s, "MANAGE_CONNECTIONS")
  );
}
