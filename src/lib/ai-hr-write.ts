import { z } from "zod";
import type { SessionUser } from "./auth";
import type { AiJob } from "./validations/ai-governance";
import { EmployeeFieldsSchema } from "./validations/user";
import { CreateDepartmentSchema } from "./validations/department";

const id = z.number().int().positive().max(2147483647);
const version = z.string().datetime();
const identity = { id: id.optional(), version: version.optional() };
function checkIdentity(v: { id?: number; version?: string }, ctx: z.RefinementCtx) {
  if (Boolean(v.id) !== Boolean(v.version))
    ctx.addIssue({ code: "custom", message: "Khi sửa cần ID và phiên bản từ lần đọc hồ sơ gần nhất." });
}
const editable = EmployeeFieldsSchema.omit({
  createAccount: true,
  accountUsername: true,
  accountPassword: true,
  accountRoleIds: true,
  locationVersion: true,
  confirmLocationMove: true,
})
  .partial()
  .extend(identity);
export const AiHrEmployeePatch = editable.superRefine(checkIdentity);
export const AiHrEmployeeAccountPatch = editable
  .extend({
    accountUsername: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_.-]{3,100}$/)
      .optional(),
    accountRoleIds: z.array(id).max(100).optional(),
  })
  .superRefine(checkIdentity);
export const AiHrDepartmentPatch = CreateDepartmentSchema.partial().extend(identity).superRefine(checkIdentity);
export const AiHrDeleteDepartment = z.object({ id, version }).strict();
export const AiHrManagerChange = AiHrDeleteDepartment.extend({ managerId: id.nullable() });
export const AiHrLocationChange = AiHrDeleteDepartment.extend({ locationId: id.nullable() });

const preview = z
  .object({
    title: z.string().min(1).max(350),
    label: z.string().min(1).max(120),
    warning: z.string().max(1000).optional(),
    changes: z
      .array(
        z
          .object({ label: z.string().max(100), before: z.string().nullable(), after: z.string().nullable() })
          .strict(),
      )
      .max(30),
  })
  .strict();
export const AiHrProposalSchema = z.discriminatedUnion("kind", [
  preview.extend({ kind: z.literal("employee"), values: AiHrEmployeePatch }),
  preview.extend({ kind: z.literal("account"), values: AiHrEmployeeAccountPatch }),
  preview.extend({ kind: z.literal("department"), values: AiHrDepartmentPatch }),
  preview.extend({ kind: z.literal("deleteDepartment"), values: AiHrDeleteDepartment }),
  preview.extend({ kind: z.literal("manager"), values: AiHrManagerChange }),
  preview.extend({ kind: z.literal("location"), values: AiHrLocationChange }),
]);
export const AiHrResultSchema = z.object({ id, message: z.string().max(500) }).strict();
export type AiHrProposal = z.infer<typeof AiHrProposalSchema>;
export type AiHrResult = z.infer<typeof AiHrResultSchema>;

const identifier = { type: "integer", minimum: 1, maximum: 2147483647 };
const nullableId = { ...identifier, type: ["integer", "null"] };
const text = { type: "string" };
const nullableText = { type: ["string", "null"] };
const identityFields = { id: identifier, version: { type: "string", format: "date-time" } };
const employeeFields = {
  ...identityFields,
  fullName: text,
  gender: {
    ...nullableText,
    enum: ["NAM", "NU", null],
    description: "Giới tính do người dùng cung cấp rõ ràng: NAM (Nam), NU (Nữ), null để bỏ giá trị. Không suy từ tên, ảnh hoặc chức vụ; không gửi trường này nếu người dùng không yêu cầu đổi.",
  },
  departmentId: identifier,
  employmentStatus: { type: "string", enum: ["ACTIVE", "LEFT", "UNKNOWN"] },
  position: nullableText,
  phone: nullableText,
  email: nullableText,
  notes: nullableText,
  workLocationId: nullableId,
  dateOfBirth: { ...nullableText, format: "date" },
  joinDate: { ...nullableText, format: "date" },
};
function tool(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return {
    type: "function",
    name,
    description,
    strict: false,
    parameters: { type: "object", properties, required, additionalProperties: false },
  };
}
export const AI_HR_WRITE_TOOLS = [
  tool(
    "prepare_hr_employee",
    "Soạn hồ sơ nhân sự mới hoặc thay đổi thông tin nhân sự, phòng công tác, tình trạng làm việc. Hồ sơ mới cần fullName, departmentId, employmentStatus. Khi sửa, đọc get_hr_employee lấy id/version rồi chỉ gửi các trường người dùng muốn đổi. Giá trị null xóa trường tùy chọn. Mã nhân sự do ERP cấp.",
    employeeFields,
  ),
  tool(
    "prepare_hr_employee_account",
    "Chỉ dùng khi người dùng yêu cầu cấp tài khoản cùng hồ sơ nhân sự mới hoặc cho nhân sự đã có hồ sơ (kể cả cấp thêm một tài khoản nếu người dùng yêu cầu). Nhận các trường như prepare_hr_employee. Mặc định vai trò DEFAULT; nếu yêu cầu vai trò khác, tra lookup_hr_account_roles trước. Máy chủ sinh mật khẩu tạm khi người dùng xác nhận. Không yêu cầu hoặc nhận mật khẩu qua chat.",
    {
      ...employeeFields,
      accountUsername: text,
      accountRoleIds: { type: "array", items: identifier, maxItems: 100 },
    },
  ),
  tool(
    "prepare_hr_department",
    "Soạn tạo/sửa phòng ban, đổi phòng cha hoặc chỉ định/bỏ người phụ trách. Tạo cần code và name. Sửa cần id/version từ get_hr_department; chỉ gửi trường yêu cầu đổi. parentId hoặc headEmployeeId bằng null để bỏ liên kết.",
    {
      ...identityFields,
      code: text,
      name: text,
      description: nullableText,
      parentId: nullableId,
      headEmployeeId: nullableId,
    },
  ),
  tool(
    "prepare_hr_department_delete",
    "Đề xuất xóa phòng trống khi người dùng yêu cầu. Dùng id/version từ get_hr_department.",
    identityFields,
    ["id", "version"],
  ),
  tool(
    "prepare_hr_direct_manager",
    "Đề xuất chỉ định quản lý trực tiếp riêng hoặc dùng lại quản lý theo cơ cấu (managerId=null). Dùng id/version của nhân sự được sửa và ID người quản lý đã tra.",
    { ...identityFields, managerId: nullableId },
    ["id", "version", "managerId"],
  ),
  tool(
    "prepare_hr_work_location",
    "Đề xuất gán, chuyển hoặc bỏ vị trí làm việc (locationId=null). Dùng id/version từ get_hr_employee, chọn vị trí từ lookup_hr_work_locations.",
    { ...identityFields, locationId: nullableId },
    ["id", "version", "locationId"],
  ),
];
export function canUseHrWriteTool(session: SessionUser, job: AiJob, name: string) {
  return (
    job !== "LOOKUP" &&
    session.permissions.HR === "MANAGE" &&
    AI_HR_WRITE_TOOLS.some((t) => t.name === name) &&
    (name !== "prepare_hr_employee_account" || session.permissions.ACCOUNTS === "MANAGE")
  );
}
