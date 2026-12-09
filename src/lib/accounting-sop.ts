import { z } from "zod";

const sopTypes = ["CHUA_PHAN_LOAI", "THANH_TOAN", "TAM_UNG", "HOAN_UNG", "THU_HOI", "CHI_BO_SUNG", "NGHIEP_VU_KHAC"] as const;
export type SopType = typeof sopTypes[number];
export type SopStatus = "NHAP" | "DA_PHAT_HANH" | "NGUNG_SU_DUNG";

const optionalId = z.number().int().positive().nullable();
const step = z.object({
  action: z.enum(["KIEM_TRA", "DUYET", "XAC_NHAN_TIEN"]),
  assignment: z.enum(["TRUONG_PHONG", "DICH_DANH"]),
  accountId: optionalId,
}).strict().refine(v => (v.assignment === "DICH_DANH") === (v.accountId !== null), {
  message: "Chọn một tài khoản cho bước giao đích danh.",
});
export type SopStep = z.infer<typeof step>;

const referenceText = z.string().trim().max(500, "Nhập tối đa 500 ký tự.");
const sopReference = z.object({
  "Mã SOP": referenceText,
  "SLA": referenceText,
  "File Import": referenceText,
  "TK Nợ": referenceText,
  "TK Có": referenceText,
}).partial().strict();

export function mergeSopReference(stored: Record<string, string>, changes: z.infer<typeof sopReference>) {
  const result = { ...stored };
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    if (value === "") delete result[key];
    else result[key] = value;
  }
  return result;
}

const sopInput = z.object({
  code: z.string().trim().min(1, "Nhập mã nghiệp vụ.").max(60).regex(/^[A-Za-z0-9._/-]+$/, "Mã chỉ gồm chữ không dấu, số, dấu chấm, gạch hoặc gạch chéo.").toUpperCase(),
  name: z.string().trim().min(1, "Nhập tên nghiệp vụ.").max(255),
  group: z.string().trim().max(150),
  type: z.enum(sopTypes),
  documents: z.array(z.string().trim().min(1).max(500)).max(100),
  checks: z.string().trim().max(20000),
  notes: z.string().trim().max(20000),
  reference: sopReference.optional(),
  steps: z.array(step).max(50),
  allowPartial: z.boolean(),
  settlementId: optionalId,
  refundId: optionalId,
  supplementId: optionalId,
}).strict();
export type SopInput = z.infer<typeof sopInput>;
export type SopRow = SopInput & {
  id: number;
  version: number;
  status: SopStatus;
  updatedAt: string;
  reference: Record<string, string>;
};

export const saveSopSchema = sopInput.extend({
  id: z.number().int().positive().optional(),
  updatedAt: z.string().datetime().optional(),
}).strict().superRefine((v, ctx) => {
  if (Boolean(v.id) !== Boolean(v.updatedAt))
    ctx.addIssue({ code: "custom", path: ["updatedAt"], message: "Mở lại phiên bản muốn chỉnh sửa." });
  if (v.type === "CHUA_PHAN_LOAI")
    ctx.addIssue({ code: "custom", path: ["type"], message: "Chọn loại nghiệp vụ." });
  if (v.type !== "TAM_UNG" && v.settlementId !== null)
    ctx.addIssue({ code: "custom", path: ["settlementId"], message: "Chỉ SOP tạm ứng có liên kết hoàn ứng." });
  if (v.type !== "HOAN_UNG" && (v.refundId !== null || v.supplementId !== null || v.allowPartial))
    ctx.addIssue({ code: "custom", path: ["type"], message: "Chỉ SOP hoàn ứng cấu hình cách quyết toán và thu/chi chênh lệch." });
  const issue = routeIssue(v);
  if (issue) ctx.addIssue({ code: "custom", path: ["steps"], message: issue });
});

function routeIssue(v: SopInput): string | null {
  if (!v.steps.length || v.type === "NGHIEP_VU_KHAC") return null;
  const needsApproval = ["THANH_TOAN", "TAM_UNG", "HOAN_UNG"].includes(v.type);
  const approvals = v.steps.filter(s => s.action !== "XAC_NHAN_TIEN");
  if (needsApproval && approvals.at(-1)?.action !== "DUYET") return "Chọn bước Duyệt làm bước xét duyệt cuối cùng.";
  const cashSteps = v.steps.filter(s => s.action === "XAC_NHAN_TIEN");
  if (v.type === "HOAN_UNG" && cashSteps.length) return "Khai báo người xác nhận tiền ở SOP thu hồi hoặc chi bổ sung liên kết.";
  if (v.type !== "HOAN_UNG" && (cashSteps.length !== 1 || v.steps.at(-1)?.action !== "XAC_NHAN_TIEN"))
    return "Đặt một bước Xác nhận thu/chi ở cuối SOP.";
  return null;
}
