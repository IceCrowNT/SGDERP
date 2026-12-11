import { z } from "zod";

const title = z.string().trim().min(1, "Nhập tên đầu việc.").max(255);
const target = z.string().trim().min(1).max(1000);
const children = z.array(z.object({
  title,
  target,
  weight: z.number().int().min(1).max(100),
}).strict()).max(5);

export const annualPlanSuggestionInput = z.object({
  planId: z.number().int().positive(),
  goal: z.string().trim().min(1, "Nhập mục tiêu của phòng.").max(2000, "Mục tiêu tối đa 2.000 ký tự.").optional(),
  itemDraft: z.object({ title, target: z.string().trim().max(10000).nullish() }).strict().optional(),
  requestId: z.string().uuid().optional(),
}).strict().refine(input => Boolean(input.goal) !== Boolean(input.itemDraft), {
  path: ["goal"], message: "Chọn gợi ý theo mục tiêu của phòng hoặc theo đầu việc đang soạn.",
});

export const annualNamedSuggestion = z.object({ target, children }).strict();
export const annualPlanSuggestions = z.object({
  suggestions: z.array(annualNamedSuggestion.extend({
    title,
    reason: z.string().trim().min(1).max(500),
    parentId: z.number().int().positive().nullable(),
  })).max(8),
}).strict();

export type AnnualPlanSuggestion = z.infer<typeof annualPlanSuggestions>["suggestions"][number];

// Bản nháp có thể tổ chức nhánh bằng một công việc cha thay cho dòng nhóm.
// Cả lúc gợi ý và lúc lưu đều lấy các mục đang dùng của chính bản nháp.
export function annualSuggestionParentIds(items: { id: number; parent_id: number | null; loai: string }[]) {
  const branches = new Set(items.map(item => item.parent_id));
  return new Set(items.filter(item => item.loai === "NHOM" || branches.has(item.id)).map(item => item.id));
}
