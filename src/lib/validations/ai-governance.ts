import { z } from "zod";
import { AiModelSchema } from "./ai-settings";

export const AI_JOBS = ["GENERAL", "LOOKUP", "DRAFT"] as const;
export type AiJob = (typeof AI_JOBS)[number];
export const AiJobSchema = z.enum(AI_JOBS);
// Tác vụ nghiệp vụ chỉ mở từ đúng hồ sơ. Chat và các công cụ chat vẫn dùng danh sách riêng ở trên.
export const CONTRACT_AI_JOBS = ["CONTRACT_EXTRACT", "CONTRACT_COMPARE"] as const;
export type ContractAiJob = (typeof CONTRACT_AI_JOBS)[number];
export const ManagedAiJobSchema = z.enum([...AI_JOBS, ...CONTRACT_AI_JOBS]);
export type ManagedAiJob = z.infer<typeof ManagedAiJobSchema>;
export const AI_JOB_LABELS: Record<ManagedAiJob, string> = {
  GENERAL: "Trợ lý tổng hợp", LOOKUP: "Tra cứu dữ liệu", DRAFT: "Soạn hồ sơ và công việc",
  CONTRACT_EXTRACT: "Đọc thông tin hợp đồng", CONTRACT_COMPARE: "Đối chiếu bản ký",
};
export function isContractAiJob(job: ManagedAiJob): job is ContractAiJob {
  return job === "CONTRACT_EXTRACT" || job === "CONTRACT_COMPARE";
}
// Hướng dẫn có sẵn giúp quản trị viên đặt tiêu chí mà không cần đưa ví dụ, tên bên ký hay số tiền thật ra ngoài.
export const CONTRACT_AI_GUIDES: Record<ContractAiJob, readonly string[]> = {
  CONTRACT_EXTRACT: [
    "Chỉ đề xuất tổng giá trị khi hợp đồng nêu rõ giá đã gồm thuế.",
    "Chỉ đề xuất đối tác nếu xác định được mã số thuế của cả hai bên.",
    "Chỉ đề xuất thời hạn khi có đủ ngày hiệu lực và ngày hết hạn.",
  ],
  CONTRACT_COMPARE: [
    "Ưu tiên kiểm tra khác biệt về số tiền và tiền tệ.",
    "Ưu tiên kiểm tra thay đổi về ngày tháng và thời hạn.",
  ],
};
export function contractAiGuides(job: ContractAiJob, stored?: string | null) {
  // Chỉ chọn câu mẫu nguyên vẹn. Không đưa phần quản trị viên tự nhập vào yêu cầu AI.
  const lines = new Set(instructionLines(stored));
  return CONTRACT_AI_GUIDES[job].filter(guide => lines.has(guide));
}
function instructionLines(text?: string | null) {
  return (text ?? "").split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean);
}
export const UsdSchema = z.string().trim().regex(/^(0|[1-9]\d{0,8})(\.\d{1,6})?$/, "Nhập số USD không âm, tối đa 6 số thập phân.");
export const AiPricesSchema = z.object({ version: z.literal(1), model: AiModelSchema, input: UsdSchema, cached: UsdSchema, output: UsdSchema }).strict()
  .refine(v => Number(v.cached) <= Number(v.input), { path: ["cached"], message: "Giá cache không được lớn hơn giá đầu vào." });
export type AiPrices = z.infer<typeof AiPricesSchema>;
export const SaveAiPolicySchema = z.object({ id: z.number().int().positive(), version: z.string().datetime(), limit: UsdSchema.nullable(), prices: AiPricesSchema.nullable() }).strict();
const routingSchema = z.object({
  connectionId: z.number().int().positive().nullable(),
  model: AiModelSchema.nullable(),
  prices: AiPricesSchema.nullable(),
});
type AiRouting = z.infer<typeof routingSchema>;
const validPrices = (v: AiRouting) => !v.prices || v.prices.model === v.model;
const priceError = { path: ["model"], message: "Model riêng cần bảng giá cùng model. Dùng mặc định thì kế thừa bảng giá." };
const jobVersion = z.string().datetime().nullable();

// Màn hình cũ và thẻ chat chỉ sửa được tác vụ chat. Cập nhật riêng một nhánh sẽ làm lệch cấu hình PC01.
export const SaveAiJobSchema = routingSchema.extend({ job: AiJobSchema, version: jobVersion }).strict()
  .refine(validPrices, priceError);
export const CONTRACT_INSTRUCTIONS_MAX = 1500;
export const SaveContractAiSettingsSchema = routingSchema.extend({
  extractVersion: jobVersion,
  compareVersion: jobVersion,
  instructions: z.string().max(CONTRACT_INSTRUCTIONS_MAX, "Hướng dẫn tối đa 1.500 ký tự.")
    .refine(text => !text.includes("\0"), "Hướng dẫn chứa ký tự không hợp lệ.")
    .transform(text => instructionLines(text).join("\n")),
  confirmMerge: z.boolean().optional(),
}).strict().refine(validPrices, priceError);
export type ContractAiSettingsInput = z.infer<typeof SaveContractAiSettingsSchema>;
type JobSettings = AiRouting & { job: ManagedAiJob; instructions: string; version: string };

export function contractAiSettings(jobs: readonly JobSettings[]) {
  const extract = jobs.find(row => row.job === "CONTRACT_EXTRACT");
  const compare = jobs.find(row => row.job === "CONTRACT_COMPARE");
  // Nếu trước đây chỉ bật đối chiếu bản ký, không ngầm bật đọc khi lập hợp đồng.
  const conflict = !!compare && (
    (extract?.connectionId ?? null) !== compare.connectionId ||
    (extract?.model ?? null) !== compare.model ||
    extract?.prices?.model !== compare.prices?.model ||
    extract?.prices?.input !== compare.prices?.input ||
    extract?.prices?.cached !== compare.prices?.cached ||
    extract?.prices?.output !== compare.prices?.output
  );
  const routing = conflict ? null : extract ?? compare;
  const lines = [...instructionLines(extract?.instructions), ...instructionLines(compare?.instructions)];
  const initial: ContractAiSettingsInput = {
    extractVersion: extract?.version ?? null,
    compareVersion: compare?.version ?? null,
    connectionId: routing?.connectionId ?? null,
    model: routing?.model ?? null,
    prices: routing?.prices ?? null,
    instructions: extract && extract.instructions === compare?.instructions
      ? extract.instructions : [...new Set(lines)].join("\n"),
  };
  return { extract, compare, conflict, initial };
}
export const SaveAiLimitSchema = z.object({ accountId: z.number().int().positive(), version: z.string().datetime(), limit: UsdSchema.nullable() }).strict();
export const AiUsageFilterSchema = z.object({ month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/), accountId: z.number().int().positive().optional(), connectionId: z.number().int().positive().optional(), model: AiModelSchema.optional(), page: z.number().int().min(1).max(10000).default(1) }).strict();
export const ReconcileAiCallSchema = z.object({ id: z.number().int().positive(), cost: UsdSchema, reason: z.string().trim().min(10, "Nêu căn cứ đối chiếu, tối thiểu 10 ký tự.").max(1000) }).strict();
export type AiPolicyInput = z.infer<typeof SaveAiPolicySchema>;
export type AiJobInput = z.infer<typeof SaveAiJobSchema>;
export type AiLimitInput = z.infer<typeof SaveAiLimitSchema>;
export type AiUsageFilter = z.infer<typeof AiUsageFilterSchema>;

export function aiMonth(now = new Date()) { return new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 7); }
export function aiMonthBounds(month: string) {
  const [year, value] = month.split("-").map(Number);
  return { gte: new Date(Date.UTC(year, value - 1, 1) - 7 * 3600000), lt: new Date(Date.UTC(year, value, 1) - 7 * 3600000) };
}
