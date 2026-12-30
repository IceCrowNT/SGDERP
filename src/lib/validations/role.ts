import { TASK_ACTIONS } from "@/lib/support-task-permissions";
import { z } from "zod";
import { AI_ACTIONS, ANNUAL_PLAN_ACTIONS, CONTRACT_ACTIONS } from "@/lib/role-catalog";
const level = z.enum(["NONE", "VIEW", "MANAGE"], {
  required_error: "Chọn mức quyền",
  invalid_type_error: "Mức quyền không hợp lệ",
});
export const RoleSchema = z
  .object({
    id: z.number().int().positive().optional(),
    version: z.string().optional(),
    code: z
      .string({ required_error: "Nhập mã vai trò" })
      .trim()
      .min(1, "Nhập mã vai trò")
      .max(50, "Tối đa 50 ký tự")
      .regex(
        /^[A-Z][A-Z0-9_]*$/,
        "Dùng chữ IN HOA không dấu, số và dấu gạch dưới",
      ),
    name: z
      .string({ required_error: "Nhập tên vai trò" })
      .trim()
      .min(1, "Nhập tên vai trò")
      .max(255, "Tối đa 255 ký tự"),
    description: z.string().trim().max(2000, "Tối đa 2.000 ký tự"),
    taskActions: z.array(z.enum(TASK_ACTIONS)).max(TASK_ACTIONS.length).optional(),
    annualPlanActions: z.array(z.enum(ANNUAL_PLAN_ACTIONS)).max(ANNUAL_PLAN_ACTIONS.length).optional(),
    contractActions: z.array(z.enum(CONTRACT_ACTIONS)).max(CONTRACT_ACTIONS.length)
      .refine(actions => new Set(actions).size === actions.length, "Quyền hợp đồng bị trùng.").optional(),
    workflowActions: z
      .array(z.enum(["VIEW", "CREATE", "APPROVE", "EXECUTE", "MANAGE"]))
      .max(5)
      .optional(),
    aiActions: z.array(z.enum(AI_ACTIONS)).max(AI_ACTIONS.length).optional(),
    permissions: z
      .object({
        SUPPLIERS: z.enum(["NONE", "MANAGE"]).optional(),
        PAYMENT_ACCOUNTANT: z.enum(["NONE", "MANAGE"]).optional(),
        PAYMENT_CHIEF: z.enum(["NONE", "MANAGE"]).optional(),
        PAYMENT_CFO: z.enum(["NONE", "MANAGE"]).optional(),
        PAYMENT_DIRECTOR: z.enum(["NONE", "MANAGE"]).optional(),
        PAYMENT_CREATE: z.enum(["NONE", "MANAGE"]).optional(),
        PAYMENT_VIEW_ALL: z.enum(["NONE", "VIEW"]).optional(),
        ACCOUNTING_SOP: level.optional(),
        ASSETS: level.optional(),
        DOCUMENT_COLLAB: z.enum(["NONE", "MANAGE"]).optional(),
        DOCUMENTS: level.optional(),
        INVENTORY: level.optional(),
        LOCATIONS: level.optional(),
        HR: level,
        HR_LEAVE: z.enum(["NONE", "MANAGE"]).optional(),
        ACCOUNTS: z.enum(["NONE", "MANAGE"]),
        ROLES: level,
        AUDIT: z.enum(["NONE", "VIEW"]),
      })
      .strict(),
  })
  .strict();
export type RoleInput = z.infer<typeof RoleSchema>;
export const RoleDeleteSchema = z
  .object({ id: z.number().int().positive(), version: z.string() })
  .strict();
export const RoleAssignmentSchema = z
  .object({
    accountId: z.number().int().positive(),
    roleIds: z.array(z.number().int().positive()).max(100),
    version: z.string(),
  })
  .strict();
