import { z } from "zod";

export const annualStatuses = ["CHUA_THUC_HIEN", "DANG_THUC_HIEN", "HOAN_THANH"] as const;
export type AnnualStatus = (typeof annualStatuses)[number];
export type AnnualPlanStatus = "NHAP" | "CHO_DUYET" | "CO_HIEU_LUC";
export type AnnualKind = "NHOM" | "CONG_VIEC";
export type AnnualResult<T> =
  | { success: true; data: T }
  | { success: false; message: string; fieldErrors?: Record<string, string[]> };
export type AnnualChoice = { id: number; name: string };
export type AnnualPlanSummary = {
  id: number;
  departmentId: number;
  department: string;
  year: number;
  title: string;
  status: AnnualPlanStatus;
  canApprove: boolean;
  total: number;
  done: number;
  progress: { active: number; notStarted: number; unreported: number };
  latestUpdate: string | null;
  canManage: boolean;
};
export type AnnualPlanIndex = {
  plans: AnnualPlanSummary[];
  departments: AnnualChoice[];
  canReview: boolean;
  canViewAllEffective: boolean;
  attentionItems: {
    id: number;
    planId: number;
    title: string;
    assignee: string | null;
    due: string | null;
    overdue: boolean;
    blocker: string | null;
  }[] | null;
};
export type AnnualActualPeriod = { start: string | null; end: string | null };
export type AnnualWorkflowTemplate = { id: number; code: string; name: string };
export type AnnualItem = {
  planItem: boolean;
  id: number;
  parentId: number | null;
  kind: AnnualKind;
  title: string;
  order: number;
  version: number;
  description: string | null;
  target: string | null;
  solution: string | null;
  conditions: string | null;
  schedule: string | null;
  actual: AnnualActualPeriod[];
  due: string | null;
  assigneeId: number | null;
  assignee: string | null;
  status: AnnualStatus | null;
  outcome: string | null;
  blocker: string | null;
  updated: string | null;
  sourcePoints: number | null;
  points: number | null;
  archived: boolean;
  needsReassignment: boolean;
  childCount: number;
  doneChildren: number;
  access: "full" | "progress" | "ancestor";
  canUpdate: boolean;
  canSplit: boolean;
  source: string | null;
  sourceNote?: string | null;
  workflowTemplate: AnnualWorkflowTemplate | null;
};
export type AnnualPlanDetail = AnnualPlanSummary & {
  sourceLabel?: string | null;
  canSubmit: boolean;
  canReview: boolean;
  returnReason: string | null;
  submitter: string | null;
  reviewer: string | null;
  version: number;
  personId: number | null;
  people: AnnualChoice[];
  workflowTemplates: AnnualWorkflowTemplate[];
  items: AnnualItem[];
  documentId: number | null;
};
export type AnnualWorkRow = {
  completedAt?: number | null;
  id: number;
  planId: number;
  title: string;
  plan: string;
  parent: string | null;
  department: string;
  assignee: string | null;
  due: string | null;
  status: AnnualStatus | null;
  needsReassignment: boolean;
};
export type AnnualWorkList = { openTotal?: number; completedTotal?: number; rows: AnnualWorkRow[]; total: number; page: number; pageSize: number };
export type AnnualHistory = {
  id: number;
  actor: string;
  at: string;
  action: string;
  message: string;
  before: string | null;
  after: string | null;
};

const id = z.number().int().positive();
const version = z.number().int().positive();
const requestId = z.string().uuid();
const title = z.string().trim().min(1, "Nhập tiêu đề.").max(255);
const note = z.string().trim().max(10000).nullish();
const date = z.string().date().nullish();
const points = z
  .number()
  .finite()
  .min(0)
  .max(9999999999.99)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.00015, "Điểm có tối đa hai chữ số thập phân.")
  .nullable();
const meta = { description: note, target: note, solution: note, conditions: note, schedule: note, due: date };
const itemRef = { requestId, planId: id, itemId: id, version };
const suggestedPoints = points.refine(
  value => value === null || Math.round(value * 100) / 100 === value,
  "Điểm có tối đa hai chữ số thập phân.",
);
export const annualSuggestedChild = z.object({
  title,
  target: z.string().trim().min(1, "Nhập kết quả cần đạt.").max(1000),
  points: suggestedPoints.optional(),
}).strict();
export const annualSuggestedItem = z.object({
  parentId: id.nullable(),
  ...annualSuggestedChild.shape,
  children: z.array(annualSuggestedChild).max(5).optional(),
}).strict();

export function splitAnnualPoints(total: number | null, weights: readonly number[]): (number | null)[] {
  if (total === null || !suggestedPoints.safeParse(total).success ||
      weights.some(weight => !Number.isInteger(weight) || weight < 1 || weight > 100))
    return weights.map(() => null);
  if (!weights.length) return [];
  const budget = Math.round(total * 100);
  const sum = weights.reduce((a, b) => a + b, 0);
  const shares = weights.map(weight => Math.floor(budget * weight / sum));
  // Chia nốt từng phần trăm điểm theo dư lớn nhất. Khi bằng nhau, giữ thứ tự hiển thị.
  const order = weights.map((weight, index) => ({ index, remainder: (budget * weight) % sum }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const leftover = budget - shares.reduce((a, b) => a + b, 0);
  for (const { index } of order.slice(0, leftover)) shares[index]++;
  return shares.map(share => share / 100);
}

export function annualSuggestionKey(parentId: number | null, title: string) {
  return `${parentId}:${title.normalize("NFC").trim().toLocaleLowerCase("vi").replace(/\s+/gu, " ")}`;
}
export const annualCommand = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("createPlan"),
      requestId,
      departmentId: id,
      year: z.number().int().min(1900).max(2200),
      title,
    })
    .strict(),
  z.object({ kind: z.literal("submitPlan"), requestId, planId: id, planVersion: version }).strict(),
  z.object({ kind: z.literal("approvePlan"), requestId, planId: id, planVersion: version }).strict(),
  z
    .object({
      kind: z.literal("returnPlan"),
      requestId,
      planId: id,
      planVersion: version,
      reason: z.string().trim().min(1).max(4000),
    })
    .strict(),
  z.object({ kind: z.literal("editPlan"), requestId, planId: id, planVersion: version, title }).strict(),
  z.object({
    kind: z.literal("createSuggestedItems"),
    requestId,
    planId: id,
    planVersion: version,
    items: z.array(annualSuggestedItem).min(1).max(8),
  }).strict(),
  z
    .object({
      kind: z.literal("createItem"),
      requestId,
      planId: id,
      planVersion: version,
      parentId: id.nullable(),
      itemKind: z.enum(["NHOM", "CONG_VIEC"]),
      title,
      workflowTemplateId: id.nullable().optional(),
      assigneeId: id.nullable().optional(),
      points: annualSuggestedChild.shape.points,
      children: annualSuggestedItem.shape.children,
      ...meta,
    })
    .strict(),
  z
    .object({
      kind: z.literal("editItem"),
      ...itemRef,
      title,
      workflowTemplateId: id.nullable().optional(),
      parentId: id.nullable().optional(),
      points: points.optional(),
      ...meta,
    })
    .strict(),
  z.object({ kind: z.literal("assign"), ...itemRef, assigneeId: id.nullable() }).strict(),
  z
    .object({
      kind: z.literal("progress"),
      ...itemRef,
      status: z.enum(annualStatuses),
      outcome: note,
      blocker: note,
      reason: note,
    })
    .strict(),
  z.object({ kind: z.literal("archive"), ...itemRef }).strict(),
  z.object({ kind: z.literal("restore"), ...itemRef }).strict(),
  z
    .object({
      kind: z.literal("allocate"),
      requestId,
      planId: id,
      itemId: id,
      planVersion: version,
      mode: z.enum(["equal", "manual", "parent"]),
      allocations: z.array(z.object({ itemId: id, points }).strict()).optional(),
      reason: note,
    })
    .strict(),
]);
export type AnnualPlanCommand = z.input<typeof annualCommand>;
export type AnnualMutationData = { planId: number; itemId: number | null };

export const annualWorkFilters = z
  .object({
    year: z.number().int().min(1900).max(2200).optional(),
    search: z.string().trim().max(255).optional(),
    state: z.enum(["open", "done", "all"]).optional(),
    page: id.max(100000).optional(),
  })
  .strict();
export type AnnualWorkFilters = z.input<typeof annualWorkFilters>;
