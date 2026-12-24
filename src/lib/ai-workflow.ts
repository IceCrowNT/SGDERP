import { z } from "zod";
import type { SessionUser } from "./auth";
import type { AiJob } from "./validations/ai-governance";
import { WorkflowCommandSchema, WorkflowDiagramTemplateSchema, WorkflowDraftSchema, WorkflowTemplateCommandSchema } from "./validations/workflow";
import { diagramSchema, workflowAssignmentSchema as assignment } from "./workflow-diagram";
import { canDesignWorkflowTemplates, canWorkflow } from "./workflow-access";

const id = z.number().int().positive().max(2147483647);
const name = z.string().trim().min(1).max(255);
const page = z.number().int().min(1).max(100000).default(1);
const search = z.string().trim().max(120).default("");
const stepKind = z.enum(["APPROVAL", "TASK"]);
const recordStatus = z.enum(["DRAFT", "IN_PROGRESS", "COMPLETED", "REJECTED", "CANCELLED"]);
const templateStatus = z.enum(["DRAFT", "PUBLISHED", "RETIRED"]);
const scope = z.enum(["assigned", "requested", "visible"]);
const commands = ["SUBMIT", "APPROVE", "REJECT", "COMPLETE", "FOLLOW_EDGE", "REASSIGN", "CANCEL"] as const;
const toolStep = z.object({
  name, kind: stepKind, assignment, employeeId: id.nullable().default(null),
  instructions: z.string().trim().max(2000).default(""),
  qrSignature: z.boolean().optional(),
}).strict();
// Coordinates and non-business defaults come from the ERP diagram layout, not the model.
const node = diagramSchema.shape.nodes.element.omit({ x: true, y: true }).extend({
  instructions: z.string().max(2000).default(""), output: z.string().max(2000).default(""),
  assignment: assignment.optional(), employeeId: id.nullable().default(null),
});

export const AiWorkflowReadSchema = z.object({ id }).strict();
export const AiWorkflowRecordRead = AiWorkflowReadSchema.extend({ historyPage: page });
export const AiWorkflowTemplateSearch = z.object({ search, page, status: templateStatus.optional() }).strict();
export const AiWorkflowRecordSearch = z.object({ search, page, scope: scope.default("visible"), status: recordStatus.optional(), stepKind: stepKind.optional() }).strict();
export const AiWorkflowAssigneeSearch = z.object({ search, page, kind: stepKind, departmentHeadOnly: z.boolean().default(false) }).strict();
export const AiWorkflowDesign = WorkflowDiagramTemplateSchema.omit({ diagram: true, ownerDepartmentId: true }).extend({
  id: id.optional(), version: z.string().datetime().optional(), description: z.string().trim().max(4000).default(""),
  steps: z.array(toolStep).min(1).max(20).optional(),
  diagram: z.object({ nodes: z.array(node).min(3).max(64), edges: diagramSchema.shape.edges }).strict().optional(),
}).strict().superRefine((value, ctx) => {
  if (Boolean(value.steps) === Boolean(value.diagram))
    ctx.addIssue({ code: "custom", message: "Chọn một trong hai cách mô tả: danh sách bước hoặc sơ đồ." });
  if (Boolean(value.id) !== Boolean(value.version))
    ctx.addIssue({ code: "custom", message: "Khi sửa mẫu, cần ID và phiên bản từ chi tiết mẫu nháp." });
  const steps = value.steps ?? value.diagram?.nodes ?? [];
  for (const step of steps) {
    if (step.kind !== "TASK" && step.kind !== "APPROVAL" && step.employeeId !== null)
      ctx.addIssue({ code: "custom", message: "Chỉ gán nhân sự cho bước thực hiện hoặc phê duyệt." });
    if ((step.kind === "TASK" || step.kind === "APPROVAL") && !step.assignment)
      ctx.addIssue({ code: "custom", message: `Chọn cách phân công cho bước “${step.name}”.` });
    if ((step.assignment === "SPECIFIC_EMPLOYEE") !== (step.employeeId !== null))
      ctx.addIssue({ code: "custom", message: `Kiểm tra nhân sự chỉ định của bước “${step.name}”.` });
  }
});
export const AiWorkflowRecordDraft = WorkflowDraftSchema.pick({ templateId: true, title: true, content: true }).extend({
  id: id.optional(), version: z.string().datetime().optional(),
}).refine(v => Boolean(v.id) === Boolean(v.version), { message: "Khi sửa hồ sơ nháp, cần ID và phiên bản từ chi tiết hồ sơ." });
export const AiWorkflowAction = z.object({
  id, command: z.enum(commands), stepId: id.optional(), edgeId: z.string().min(1).max(100).optional(),
  employeeId: id.optional(), reason: z.string().trim().max(4000).default(""),
}).strict();
const person = z.object({ id, name }).strict();

export const AiWorkflowProposalSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("template"), values: WorkflowDiagramTemplateSchema, people: z.array(person).max(64) }).strict(),
  z.object({
    kind: z.literal("publish"), templateName: name, code: WorkflowDiagramTemplateSchema.shape.code.optional(),
    revision: id.optional(), replacesRevision: id.nullable().optional(),
    values: WorkflowTemplateCommandSchema.extend({ command: z.literal("PUBLISH") }),
  }).strict(),
  z.object({ kind: z.literal("record"), templateName: name, values: AiWorkflowRecordDraft }).strict(),
  z.object({
    kind: z.literal("action"), recordTitle: name, actionLabel: name, values: WorkflowCommandSchema,
    stepName: name.optional(), targetName: name.optional(), employeeName: name.optional(),
  }).strict(),
]);
export type AiWorkflowProposal = z.infer<typeof AiWorkflowProposalSchema>;

const text = { type: "string" };
const identifier = { type: "integer", minimum: 1, maximum: 2147483647 };
const paging = { search: { type: "string", maxLength: 120 }, page: { type: "integer", minimum: 1, maximum: 100000 } };
const enumProperty = (values: readonly string[]) => ({ type: "string", enum: values });
const object = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const tool = (name: string, description: string, parameters: ReturnType<typeof object>) => ({ type: "function", name, description, parameters, strict: false });
const stepProperties = { name: text, kind: enumProperty(stepKind.options), assignment: enumProperty(assignment.options), employeeId: { type: ["integer", "null"], minimum: 1 }, instructions: text,
  qrSignature: { type: "boolean", description: "Bật trên bước TASK hoặc APPROVAL khi mẫu cần người xử lý ký xác nhận bằng QR nhân sự." } };
const formFields = { type: "array", maxItems: 32, items: object({
  key: text, label: text, type: { ...enumProperty(["text", "textarea", "month"]), description: "month dùng ở START với key thang_de_nghi_cap và required=true." }, required: { type: "boolean" },
}, ["key", "label", "type", "required"]) };
const nodeProperties = { ...stepProperties, id: text, kind: enumProperty(diagramSchema.shape.nodes.element.shape.kind.options), joinId: text, output: text, endStatus: enumProperty(["COMPLETED", "REJECTED"]), formFields };
const edgeProperties = { id: text, from: text, to: text, label: text, requiredNoteLabel: text, isDefault: { type: "boolean" },
  skipRequiredFields: { type: "boolean", description: "Miễn nhập đủ biểu mẫu và miễn ký QR trên nhánh này khi trả lại để bổ sung." } };

export const AI_WORKFLOW_TOOLS = [
  tool("search_workflow_templates", "Tìm mẫu quy trình theo tên hoặc mã trong các phiên bản được xem. Tìm mẫu đang phát hành trước khi lập hồ sơ.", object({ ...paging, status: enumProperty(templateStatus.options) })),
  tool("get_workflow_template", "Đọc đúng phiên bản mẫu, thiết kế và người phụ trách trong phạm vi quyền.", object({ id: identifier }, ["id"])),
  tool("lookup_workflow_assignees", "Tìm người đủ quyền nhận bước TASK hoặc APPROVAL theo tên, mã nhân sự hoặc tên/mã/viết tắt phòng (ví dụ HCNS). Khi cần trưởng phòng cụ thể, truyền tên phòng vào search và departmentHeadOnly=true. managedDepartments là các phòng người đó được phân công phụ trách. Nếu thiếu người phù hợp hoặc có nhiều lựa chọn, hỏi lại ngay trong quy trình. Không dùng danh sách tiếp nhận ticket để gán người cho bước.", object({ ...paging, kind: enumProperty(stepKind.options), departmentHeadOnly: { type: "boolean" } }, ["kind"])),
  tool("search_workflow_records", "Tìm hồ sơ quy trình theo mã/tiêu đề/tên mẫu, trạng thái. scope=assigned cho bước đến lượt tôi, requested cho hồ sơ tôi lập, visible cho phạm vi được xem. stepKind=APPROVAL lọc bước chờ duyệt.", object({ ...paging, scope: enumProperty(scope.options), status: enumProperty(recordStatus.options), stepKind: enumProperty(stepKind.options) })),
  tool("get_workflow_record", "Xem nội dung, bước đang chờ, người phụ trách, lịch sử và availableActions cho một hồ sơ. historyPage=1 là 20 sự kiện gần nhất; nextHistoryPage lấy sự kiện cũ hơn.", object({ id: identifier, historyPage: paging.page }, ["id"])),
  tool("prepare_workflow_template", "Soạn mẫu quy trình để người dùng xem và xác nhận lưu nháp. Dùng steps cho mẫu tuần tự mới. Dùng diagram.nodes/edges cho rẽ nhánh, trả bổ sung, tách/hợp song song. Các bước TASK/APPROVAL cần assignment. REQUESTER là người tạo đơn. REQUESTER_DEPARTMENT_HEAD là quản lý người tạo đơn, lấy người phụ trách phòng của người tạo đơn. SPECIFIC_EMPLOYEE là nhân sự cụ thể, dùng ID đã tra từ danh bạ. PREVIOUS_ACTOR để người chuyển bước chọn nhân sự lúc gửi hoặc chọn nhánh, để employeeId bằng null. Khi sửa, đọc get_workflow_template lấy id và version. Nếu mẫu đã có diagram, gửi đủ sơ đồ, giữ nguyên ID của khối và đường nối hiện có, kể cả khi đổi tên. Chỉ cấp ID mới cho phần thêm. ERP tự đặt vị trí. Không tự phát hành.", object({
    code: text, name: text, description: text, id: identifier, version: text,
    steps: { type: "array", minItems: 1, maxItems: 20, items: object(stepProperties, ["name", "kind", "assignment"]) },
    diagram: object({ nodes: { type: "array", maxItems: 64, items: object(nodeProperties, ["id", "kind", "name"]) },
      edges: { type: "array", maxItems: 256, items: object(edgeProperties, ["id", "from", "to", "label"]) } }, ["nodes", "edges"]),
  }, ["code", "name"])),
  tool("prepare_workflow_publication", "Chuẩn bị phát hành phiên bản mẫu nháp đã lưu. Chỉ xác nhận của người dùng mới phát hành.", object({ id: identifier }, ["id"])),
  tool("prepare_workflow_record", "Soạn hồ sơ NHÁP theo mẫu đang phát hành. Khi sửa hồ sơ đã lưu, lấy id và version từ get_workflow_record, giữ nguyên những thông tin người dùng không yêu cầu đổi. Chỉ sửa được nháp của chính mình. Chưa lưu, chưa gửi cho người duyệt.", object({ id: identifier, version: text, templateId: identifier, title: text, content: text }, ["templateId", "title", "content"])),
  tool("prepare_workflow_action", "Chuẩn bị thao tác đúng availableActions của get_workflow_record. Dùng đúng stepId, edgeId cho nhánh người dùng chọn, lấy employeeId theo tra cứu nếu chuyển giao. Hỏi phần lý do hoặc kết quả còn thiếu. Chưa thay đổi trạng thái cho tới khi người dùng xác nhận.", object({
    id: identifier, command: enumProperty(commands), stepId: identifier, edgeId: text, reason: text, employeeId: identifier,
  }, ["id", "command"])),
];

export function canUseWorkflowTool(session: SessionUser, job: AiJob, toolName: string): boolean {
  const actions = session.workflowActions;
  if (!canWorkflow(actions)) return false;
  switch (toolName) {
    case "get_workflow_template": case "search_workflow_templates":
    case "get_workflow_record": case "search_workflow_records":
      return true;
    case "lookup_workflow_assignees":
      return canWorkflow(actions, "MANAGE");
    case "prepare_workflow_template": case "prepare_workflow_publication":
      return job !== "LOOKUP" && canDesignWorkflowTemplates(session.permissions, actions);
    case "prepare_workflow_record":
      return job !== "LOOKUP" && Boolean(session.isActiveEmployee && session.departmentId) && canWorkflow(actions, "CREATE");
    case "prepare_workflow_action":
      return job !== "LOOKUP" && (canWorkflow(actions, "MANAGE") || Boolean(session.isActiveEmployee && actions?.some(a => a !== "VIEW")));
    default:
      return false;
  }
}
