import { REQUESTED_MONTH_KEY } from "./workflow-period";
import { z } from "zod";
import { analyzeParallelGroups } from "./workflow-parallel";
import type { WorkflowStepSchema } from "./validations/workflow";
import { DIAGRAM_COLUMN_GAP, DIAGRAM_ROW_GAP } from "./workflow-diagram-layout";

type WorkflowStep = z.infer<typeof WorkflowStepSchema> & { qrSignature?: boolean };

const identifier = z.string().min(1).max(100);
const coordinate = z.number().finite().min(0).max(24000);
export const workflowAssignmentSchema = z.enum(["REQUESTER", "REQUESTER_DEPARTMENT_HEAD", "SPECIFIC_EMPLOYEE", "PREVIOUS_ACTOR"]);
export const MAX_WORKFLOW_FORM_FIELDS = 32;
export const workflowFormFieldKeySchema = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/, "Mã trường không hợp lệ.")
  .refine(key => key !== "constructor" && key !== "prototype", "Mã trường không hợp lệ.");
const formFieldSchema = z.object({
  key: workflowFormFieldKeySchema,
  label: z.string().trim().min(1, "Nhập tên trường biểu mẫu.").max(160),
  type: z.enum(["text", "textarea", "month"]),
  required: z.boolean(),
}).strict().refine(field => field.type !== "month" || (field.key === REQUESTED_MONTH_KEY && field.required),
  "Tháng đề nghị cấp phải dùng trường tháng bắt buộc của biểu mẫu.");
export type WorkflowFormField = z.infer<typeof formFieldSchema>;

const nodeSchema = z.object({
  id: identifier,
  kind: z.enum(["START", "END", "TASK", "APPROVAL", "CONDITION", "PARALLEL_SPLIT", "PARALLEL_JOIN"]),
  joinId: identifier.optional(),
  name: z.string().max(255),
  instructions: z.string().max(2000),
  output: z.string().max(2000),
  qrSignature: z.boolean().optional(),
  formFields: z.array(formFieldSchema).max(MAX_WORKFLOW_FORM_FIELDS, "Mỗi biểu mẫu có tối đa 32 trường.")
    .refine(fields => new Set(fields.map(field => field.key)).size === fields.length, "Có mã trường trùng trong biểu mẫu.").optional(),
  endStatus: z.enum(["COMPLETED", "REJECTED"]).optional(),
  x: coordinate,
  y: coordinate,
  assignment: workflowAssignmentSchema,
  employeeId: z.number().int().positive().nullable(),
}).strict();

const edgeSchema = z.object({
  id: identifier,
  from: identifier,
  to: identifier,
  label: z.string().max(160),
  requiredNoteLabel: z.string().trim().min(1).max(160).optional(),
  skipRequiredFields: z.boolean().optional(),
  isDefault: z.boolean().optional(),
}).strict();

// Drafts may be incomplete. A published graph must also pass execution checks.
export const diagramSchema = z.object({
  orientation: z.literal("vertical").optional(),
  returnRouting: z.literal("near-branch").optional(),
  nodes: z.array(nodeSchema).max(64),
  edges: z.array(edgeSchema).max(256),
}).strict();

// Old drafts and v1 exports could name a form field without identifying an employee.
// Leave those steps unassigned until the designer selects a person from the directory.
const storedNodeSchema = nodeSchema.extend({
  assignment: z.union([workflowAssignmentSchema, z.literal("FORM_EMPLOYEE")]),
  assignmentField: z.string().max(255).optional(),
}).transform(({ assignment, ...node }): DiagramNode => {
  delete node.assignmentField;
  if (assignment === "FORM_EMPLOYEE") return { ...node, assignment: "SPECIFIC_EMPLOYEE" as const, employeeId: null };
  return { ...node, assignment };
});
const storedDiagramSchema = diagramSchema.extend({ nodes: z.array(storedNodeSchema).max(64) });

export const workflowDesignFileSchema = z.object({
  format: z.literal("sdg-workflow-diagram"),
  version: z.literal(1),
  code: z.string().max(50),
  name: z.string().max(255),
  description: z.string().max(4000),
  diagram: storedDiagramSchema,
}).strict();
export type WorkflowDesignFile = z.infer<typeof workflowDesignFileSchema>;

export type WorkflowDiagram = z.infer<typeof diagramSchema>;
export type DiagramNode = z.infer<typeof nodeSchema>;
export type DiagramEdge = z.infer<typeof edgeSchema>;
export type DiagramKind = DiagramNode["kind"];

export const diagramKindLabels: Record<DiagramKind, string> = {
  START: "Bắt đầu",
  END: "Kết thúc",
  TASK: "Thực hiện",
  APPROVAL: "Phê duyệt",
  CONDITION: "Điều kiện",
  PARALLEL_SPLIT: "Tách song song",
  PARALLEL_JOIN: "Chờ tất cả",
};

export function createDiagramNode(kind: DiagramKind, x: number, y: number): DiagramNode {
  // The ERP can be served over an office LAN without a secure browser context.
  const id = globalThis.crypto?.randomUUID?.() ?? `node-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return {
    id, kind, x, y,
    name: diagramKindLabels[kind],
    instructions: "",
    output: "",
    assignment: "REQUESTER_DEPARTMENT_HEAD",
    employeeId: null,
  };
}

export function legacyStepNodeId(position: number) {
  return `node-${position}`;
}

function sequentialEdge(position: number, kind: DiagramKind) {
  return {
    id: `edge-${position}`, from: legacyStepNodeId(position), to: legacyStepNodeId(position + 1),
    label: kind === "APPROVAL" ? "Duyệt" : "",
  };
}

export function diagramFromSteps(steps: WorkflowStep[]): WorkflowDiagram {
  function nodeAt(kind: DiagramKind, index: number): DiagramNode {
    return {
      ...createDiagramNode(kind, 32, 40 + index * DIAGRAM_ROW_GAP),
      id: legacyStepNodeId(index),
    };
  }

  const nodes = [
    nodeAt("START", 0),
    ...steps.map(({ kind, name, instructions, assignment, employeeId, qrSignature }, index) => ({
      ...nodeAt(kind, index + 1), name, instructions, assignment, employeeId, ...(qrSignature && { qrSignature }),
    })),
    nodeAt("END", steps.length + 1),
  ];
  const edges = nodes.slice(0, -1).map((node, index) => sequentialEdge(index, node.kind));
  return { orientation: "vertical", nodes, edges };
}

export function diagramChoices(graph: WorkflowDiagram, nodeId: string): DiagramEdge[] {
  return graph.edges.filter(edge => edge.from === nodeId);
}

export function completesParallelJoin(
  rounds: { closed: boolean; branches: { id: number; arrived: boolean }[] }[],
  branchId?: number | null,
) {
  return branchId != null && rounds.some(round => !round.closed &&
    round.branches.some(b => b.id === branchId && !b.arrived) &&
    round.branches.every(b => b.id === branchId || b.arrived));
}

// Chỉ hỏi người nhận cho các bước sắp mở. Dừng ở bước có người xử lý,
// kể cả khi bước đó đã được gán sẵn và phía sau còn bước cần chỉ định.
export function nextAssignmentTargets(graph: WorkflowDiagram, edgeId: string, completesJoin = false) {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const edge = graph.edges.find(e => e.id === edgeId);
  let target = edge && nodes.get(edge.to);
  if (target?.kind === "PARALLEL_JOIN" && completesJoin) {
    const next = diagramChoices(graph, target.id)[0];
    target = next && nodes.get(next.to);
  }
  const candidates = target?.kind === "PARALLEL_SPLIT"
    ? diagramChoices(graph, target.id).map(e => nodes.get(e.to)) : [target];
  return candidates.filter((node): node is DiagramNode & { kind: "TASK" | "APPROVAL" } =>
    node?.assignment === "PREVIOUS_ACTOR" && (node.kind === "TASK" || node.kind === "APPROVAL"));
}

// The relational ordinal identifies a node in this immutable revision. Edges control execution.
export function diagramStepNodes(graph: WorkflowDiagram) {
  return graph.nodes.filter((node): node is DiagramNode & { kind: "TASK" | "APPROVAL" } =>
    node.kind === "TASK" || node.kind === "APPROVAL");
}

// A drawn edge may have any business meaning. Only style defined outcomes and the
// standard step actions provided by the editor or by the old sequential template.
type DiagramActionOutcome = "REJECT" | "COMPLETE" | "APPROVE" | "FOLLOW_EDGE";
function diagramActionOutcome(
  source: DiagramNode, edge: DiagramEdge, target: DiagramNode | undefined, sequentialApproval: DiagramEdge | undefined,
): DiagramActionOutcome {
  if (target?.kind === "END") return target.endStatus === "REJECTED" ? "REJECT" : "COMPLETE";
  if (source.kind === "TASK" && !edge.label.trim()) return "COMPLETE";
  if (sequentialApproval && edge.id === sequentialApproval.id && edge.from === sequentialApproval.from &&
    edge.to === sequentialApproval.to && edge.label === sequentialApproval.label) return "APPROVE";
  return "FOLLOW_EDGE";
}

export function diagramActionChoices(graph: WorkflowDiagram, source: DiagramNode) {
  const steps = diagramStepNodes(graph);
  const position = steps.findIndex(node => node.id === source.id) + 1;
  const sequentialApproval = source.kind === "APPROVAL" && position > 0 && steps[position]?.id === legacyStepNodeId(position + 1)
    ? sequentialEdge(position, source.kind) : undefined;
  const choices = diagramChoices(graph, source.id).map(edge => {
    const target = graph.nodes.find(node => node.id === edge.to);
    return { edge, target, outcome: diagramActionOutcome(source, edge, target, sequentialApproval) };
  });
  const positive = choices.filter(({ outcome }) => outcome === "APPROVE" || outcome === "COMPLETE");
  return choices.map(choice => ({ ...choice, primary: positive.length === 1 && choice === positive[0] }));
}

export function readWorkflowDiagram(stored: unknown): WorkflowDiagram | null {
  if (stored === null) return null;
  const result = storedDiagramSchema.safeParse(stored);
  if (!result.success) throw Error("Không đọc được sơ đồ đã lưu của phiên bản mẫu.");
  return result.data;
}

export function diagramForLegacyTemplate(steps: WorkflowStep[]): WorkflowDiagram {
  const graph = diagramFromSteps(steps);
  const approvals = graph.nodes.filter(node => node.kind === "APPROVAL");
  if (approvals.length) {
    const end = graph.nodes[graph.nodes.length - 1];
    const rejected = { ...createDiagramNode("END", end.x + DIAGRAM_COLUMN_GAP, end.y),
      id: "legacy-rejected", name: "Hồ sơ bị từ chối", endStatus: "REJECTED" as const };
    graph.nodes.push(rejected);
    for (const node of approvals) graph.edges.push({ id: `reject-${node.id}`, from: node.id, to: rejected.id, label: "Từ chối" });
  }
  return graph;
}

function walk(roots: DiagramNode[], neighbors: Map<string, string[]>) {
  const visited = new Set<string>();
  const pending = roots.map(node => node.id);
  while (pending.length) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    pending.push(...(neighbors.get(id) ?? []));
  }
  return visited;
}

export function validateDiagram(graph: WorkflowDiagram): string[] {
  const parsed = diagramSchema.safeParse(graph);
  if (!parsed.success) {
    const fieldIssue = parsed.error.issues.find(issue => issue.path.includes("formFields"));
    if (fieldIssue) return [`Biểu mẫu của “${graph.nodes[Number(fieldIssue.path[1])]?.name}”: ${fieldIssue.message}`];
    return ["Dữ liệu sơ đồ không hợp lệ hoặc vượt giới hạn 64 khối, 256 đường nối."];
  }

  const errors = new Set<string>();
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const starts = graph.nodes.filter(node => node.kind === "START");
  const ends = graph.nodes.filter(node => node.kind === "END");
  if (starts.length !== 1) errors.add("Sơ đồ cần đúng một điểm bắt đầu.");
  if (!ends.length) errors.add("Sơ đồ cần ít nhất một điểm kết thúc.");
  if (!graph.nodes.some(node => node.kind === "TASK" || node.kind === "APPROVAL")) {
    errors.add("Thêm ít nhất một tác vụ thực hiện hoặc phê duyệt.");
  }
  if (nodes.size !== graph.nodes.length) errors.add("Có khối trùng mã trong sơ đồ.");
  if (new Set(graph.edges.map(edge => edge.id)).size !== graph.edges.length) {
    errors.add("Có đường nối trùng mã trong sơ đồ.");
  }

  const next = new Map<string, string[]>();
  const previous = new Map<string, string[]>();
  for (const node of graph.nodes) {
    next.set(node.id, []);
    previous.set(node.id, []);
  }
  for (const edge of graph.edges) {
    if (!nodes.has(edge.from) || !nodes.has(edge.to)) {
      errors.add("Có đường nối thiếu khối nguồn hoặc khối đích.");
      continue;
    }
    next.get(edge.from)!.push(edge.to);
    previous.get(edge.to)!.push(edge.from);
  }

  const reachable = walk(starts, next);
  const canFinish = walk(ends, previous);
  for (const node of graph.nodes) {
    const name = node.name.trim() || diagramKindLabels[node.kind];
    const outgoing = diagramChoices(graph, node.id);
    const humanStep = node.kind === "TASK" || node.kind === "APPROVAL";
    if (node.assignment === "PREVIOUS_ACTOR" && (!humanStep || node.employeeId !== null))
      errors.add(`“${name}” phải là bước Thực hiện hoặc Phê duyệt và để người ở bước trước chọn nhân sự.`);
    if (node.kind !== "START" && node.formFields?.some(field => field.type === "month"))
      errors.add(`Tháng đề nghị cấp thuộc phiếu khởi tạo. Kiểm tra “${name}”.`);
    if (!humanStep && node.qrSignature)
      errors.add(`Chỉ bước Thực hiện hoặc Phê duyệt mới có người ký xác nhận bằng QR. Kiểm tra “${name}”.`);
    if (node.kind !== "START" && !humanStep && node.formFields?.length)
      errors.add(`Chỉ khối Bắt đầu, Thực hiện và Phê duyệt có thể chứa biểu mẫu. Kiểm tra “${name}”.`);
    if (!humanStep && outgoing.some(edge => edge.requiredNoteLabel || edge.skipRequiredFields))
      errors.add(`Chỉ bước do người xử lý mới có thể yêu cầu nhập dữ liệu khi chuyển bước. Kiểm tra “${name}”.`);
    if (!node.name.trim()) errors.add(`Nhập tên cho khối ${diagramKindLabels[node.kind]}.`);
    if (!reachable.has(node.id)) errors.add(`“${name}” chưa nối với điểm bắt đầu.`);
    if (!canFinish.has(node.id)) errors.add(`“${name}” chưa có đường đến kết thúc.`);
    if (node.kind === "START" && (previous.get(node.id)!.length || outgoing.length !== 1)) {
      errors.add("Điểm bắt đầu cần đúng một đường ra và không có đường vào.");
    }
    if (node.kind === "END" && outgoing.length) errors.add(`Điểm kết thúc “${name}” có đường đi ra.`);
    if (node.kind === "CONDITION") {
      if (outgoing.length < 2) errors.add(`Điều kiện “${name}” cần ít nhất hai nhánh.`);
      if (outgoing.filter(edge => edge.isDefault).length !== 1) {
        errors.add(`Điều kiện “${name}” cần một nhánh mặc định.`);
      }
    } else if (outgoing.some(edge => edge.isDefault)) {
      errors.add(`Chỉ đặt nhánh mặc định cho khối điều kiện, kiểm tra “${name}”.`);
    }
    if (outgoing.length > 1) {
      const labels = outgoing.map(edge => edge.label.trim().toLocaleLowerCase("vi"));
      if (labels.includes("") || new Set(labels).size !== labels.length) {
        errors.add(`Đặt tên riêng cho từng nhánh đi ra từ “${name}”.`);
      }
    }
    if ((node.kind === "TASK" || node.kind === "APPROVAL") && node.assignment === "SPECIFIC_EMPLOYEE" && node.employeeId === null) {
      errors.add(`Chọn nhân sự phụ trách “${name}”.`);
    }
  }
  for (const error of analyzeParallelGroups(graph).errors) errors.add(error);
  return [...errors];
}

export function diagramPublicationIssues(graph: WorkflowDiagram): string[] {
  const errors = validateDiagram(graph);
  for (const node of graph.nodes) {
    if (node.kind === "CONDITION")
      errors.push(`“${node.name}” dùng điều kiện tự động chưa có bộ đánh giá khi chạy. Có thể dùng bước người xử lý chọn nhánh.`);
  }
  return errors;
}
