import { z } from "zod";
import { contractRegisterKeys } from "./contract";
import { DOCUMENT_LIMITS } from "./shared/document-limits";

export class ContractCompareError extends Error {}

// Tọa độ theo khổ trang sau khi xoay, gốc trên trái như vùng ý kiến PC01.
const ratio = z.number().min(0).max(1);
const rect = z.object({ x: ratio, y: ratio, width: ratio, height: ratio }).strict();
export type ContractRect = z.infer<typeof rect>;

export const comparisonEvidence = z.enum(["clear", "overprint", "obscured", "blurred", "lowQuality",
  "similar", "accent", "noise", "formatting"]);
const issue = z.object({
  kind: z.enum(["amount", "date", "text", "missing", "extra", "order", "wrong", "rotation",
    "unreadable", "signature", "uncertain"]),
  clause: z.string().max(180),
  // Báo cáo cũ, cảnh báo bộ trang và OCR không có các trường do AI cung cấp.
  title: z.string().max(80).optional(),
  evidence: comparisonEvidence.optional(),
  confidence: z.number().int().min(0).max(100).optional(),
  before: z.string().max(600),
  after: z.string().max(600),
  printRect: rect.nullable(),
  scanRect: rect.nullable(),
}).strict();
export type ContractComparisonIssue = z.infer<typeof issue>;

const pageNo = z.number().int().positive().max(DOCUMENT_LIMITS.pdf.maxPages).nullable();
const page = z.object({
  printId: z.number().int().positive().nullable(),
  printPage: pageNo,
  scanPage: pageNo,
  issues: z.array(issue),
  priority: z.boolean(),
}).strict().refine(p => (p.printId === null) === (p.printPage === null) &&
  (p.printPage !== null || p.scanPage !== null) &&
  (p.printPage === null) === p.issues.some(i => i.kind === "extra") &&
  (p.scanPage === null) === p.issues.some(i => i.kind === "missing"));
export type ContractComparisonPage = z.infer<typeof page>;

// Không gửi cảnh báo thay đổi điều khoản chỉ vì OCR thiếu chắc chắn hoặc thấy nét ký.
export function comparisonFlags(pages: ContractComparisonPage[]) {
  const issues = pages.flatMap(page => page.issues);
  return {
    blocked: issues.some(i => ["missing", "extra", "order", "wrong", "rotation", "unreadable"].includes(i.kind)),
    hasDifferences: issues.some(i => !["signature", "uncertain", "unreadable", "rotation"].includes(i.kind)),
  };
}

export const registerSuggestion = z.object({
  field:z.enum(contractRegisterKeys), value:z.string().min(1).max(255),
  page:pageNo.unwrap(), quote:z.string().min(1).max(400), auto:z.boolean(),
}).strict();
export type RegisterSuggestion = z.infer<typeof registerSuggestion>;
export const ContractComparisonSchema = z.object({
  method: z.enum(["ai", "ocr", "structure"]).optional(),
  suggestions: z.array(registerSuggestion).max(contractRegisterKeys.length).optional(),
  pages: z.array(page).min(1).max(2 * DOCUMENT_LIMITS.pdf.maxPages),
  hasDifferences: z.boolean(),
  blocked: z.boolean(),
}).strict().refine(report => {
  const flags = comparisonFlags(report.pages);
  return flags.blocked === report.blocked && flags.hasDifferences === report.hasDifferences;
});
export type ContractComparison = z.infer<typeof ContractComparisonSchema>;
