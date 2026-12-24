import { z } from "zod";
import { diagramSchema, MAX_WORKFLOW_FORM_FIELDS, workflowAssignmentSchema, workflowFormFieldKeySchema } from "../workflow-diagram";
const id = z
  .number({
    required_error: "Chọn dữ liệu bắt buộc",
    invalid_type_error: "Chọn dữ liệu hợp lệ",
  })
  .int()
  .positive("Chọn dữ liệu hợp lệ");
const title = z
  .string({ required_error: "Nhập nội dung bắt buộc" })
  .trim()
  .min(1, "Không được để trống")
  .max(255, "Tối đa 255 ký tự");
export const WorkflowStepSchema = z
  .object({
    name: title,
    instructions: z.string().trim().max(2000),
    kind: z.enum(["APPROVAL", "TASK"]),
    assignment: workflowAssignmentSchema,
    employeeId: id.nullable(),
  })
  .strict()
  .refine(
    (v) => v.assignment !== "SPECIFIC_EMPLOYEE" || v.employeeId !== null,
    { path: ["employeeId"], message: "Chọn người xử lý" },
  );
export const WorkflowTemplateSchema = z
  .object({
    id: id.optional(),
    version: z.string().optional(),
    code: z
      .string()
      .trim()
      .min(1, "Nhập mã mẫu")
      .max(50)
      .regex(/^[A-Z][A-Z0-9_]*$/, "Dùng chữ IN HOA không dấu, số và gạch dưới"),
    name: title,
    description: z.string().trim().max(4000),
    ownerDepartmentId: id.nullable().optional(),
    steps: z
      .array(WorkflowStepSchema)
      .min(1, "Cần ít nhất một bước")
      .max(20, "Tối đa 20 bước"),
  })
  .strict();
export type WorkflowTemplateInput = z.infer<typeof WorkflowTemplateSchema>;
export const WorkflowDiagramTemplateSchema = WorkflowTemplateSchema.omit({ steps: true }).extend({ diagram: diagramSchema });
export const WorkflowTemplateCommandSchema = z
  .object({
    id,
    version: z.string(),
    command: z.enum(["PUBLISH", "RETIRE", "COPY", "DELETE"]),
  })
  .strict();
export type WorkflowTemplateCommand = z.infer<typeof WorkflowTemplateCommandSchema>["command"];
export const WorkflowFormAnswersSchema = z.record(
  workflowFormFieldKeySchema,
  z.string().trim().max(4000, "Mỗi câu trả lời dài tối đa 4.000 ký tự"),
).refine(answers => Object.keys(answers).length <= MAX_WORKFLOW_FORM_FIELDS, "Mỗi biểu mẫu có tối đa 32 trường");

export const WorkflowDraftSchema = z
  .object({
    id: id.optional(),
    version: z.string().optional(),
    templateId: id,
    title,
    content: z
      .string()
      .trim()
      .max(20000, "Tối đa 20.000 ký tự"),
    formAnswers: WorkflowFormAnswersSchema.optional(),
    previousId: id.optional(),
  })
  .strict();
export type WorkflowDraftInput = z.infer<typeof WorkflowDraftSchema>;
export const WorkflowCommandSchema = z
  .object({
    id,
    version: z.string(),
    stepId: id.optional(),
    stepVersion: z.string().datetime().optional(),
    edgeId: z.string().min(1).max(100).optional(),
    qrSignatureConfirmed: z.literal(true).optional(),
    nextAssignments: z.array(z.object({
      nodeId: z.string().min(1).max(100),
      employeeId: id.max(2147483647),
      departmentId: id.max(2147483647).nullable(),
    }).strict()).max(64).optional(),
    formAnswers: WorkflowFormAnswersSchema.optional(),
    command: z.enum([
      "SUBMIT",
      "APPROVE",
      "REJECT",
      "COMPLETE",
      "FOLLOW_EDGE",
      "SAVE_STEP_DRAFT",
      "REASSIGN",
      "CANCEL",
    ]),
    reason: z.string().trim().max(4000),
    employeeId: id.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.nextAssignments !== undefined) {
      if (v.command !== "SUBMIT" && v.command !== "FOLLOW_EDGE")
        ctx.addIssue({ code: "custom", path: ["nextAssignments"], message: "Chỉ phân công khi gửi hồ sơ hoặc chuyển bước." });
      if (new Set(v.nextAssignments.map(a => a.nodeId)).size !== v.nextAssignments.length)
        ctx.addIssue({ code: "custom", path: ["nextAssignments"], message: "Mỗi bước chỉ nhận một phân công." });
    }
    if ((v.command === "FOLLOW_EDGE") !== (v.edgeId !== undefined))
      ctx.addIssue({ code: "custom", path: ["edgeId"], message: "Chọn đường đi của bước hiện tại." });
    if (v.qrSignatureConfirmed && v.command !== "FOLLOW_EDGE")
      ctx.addIssue({ code: "custom", path: ["qrSignatureConfirmed"], message: "Chỉ ký khi thực hiện bước được cấu hình chữ ký QR." });
    if (v.qrSignatureConfirmed && v.employeeId !== undefined)
      ctx.addIssue({ code: "custom", path: ["employeeId"], message: "Hệ thống lấy người ký từ tài khoản đang thực hiện." });
    if (v.formAnswers !== undefined && v.command !== "SAVE_STEP_DRAFT" && v.command !== "FOLLOW_EDGE")
      ctx.addIssue({ code: "custom", path: ["formAnswers"], message: "Thao tác này không nhận câu trả lời của bước." });
    if (v.command === "SAVE_STEP_DRAFT" && (v.formAnswers === undefined || !v.stepVersion))
      ctx.addIssue({ code: "custom", path: ["formAnswers"], message: "Cần biểu mẫu và phiên bản bước đang xử lý." });
    if (["REJECT", "REASSIGN", "CANCEL"].includes(v.command) && !v.reason)
      ctx.addIssue({ code: "custom", path: ["reason"], message: "Nhập lý do" });
    if (v.command === "REASSIGN" && !v.employeeId)
      ctx.addIssue({
        code: "custom",
        path: ["employeeId"],
        message: "Chọn người nhận",
      });
    if (
      ["APPROVE", "REJECT", "COMPLETE", "REASSIGN", "FOLLOW_EDGE", "SAVE_STEP_DRAFT"].includes(v.command) &&
      !v.stepId
    )
      ctx.addIssue({
        code: "custom",
        path: ["stepId"],
        message: "Chọn bước hiện tại",
      });
  });
export type WorkflowCommandInput = z.infer<typeof WorkflowCommandSchema>;
