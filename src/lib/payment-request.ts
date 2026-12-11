import { z } from "zod";
import type { SupplierChoice } from "./accounting-supplier";

export const transferMinimum = 5_000_000;
export const transferRequiredMessage = "Đề nghị từ 5.000.000 đồng phải thanh toán bằng chuyển khoản.";

export const paymentId = z.number().int().positive().max(2_147_483_647);
const isoDate = z.string().refine(value => {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "0001-01-01") return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Ngày không hợp lệ.");

export const paymentMethodSchema = z.enum(["", "TIEN_MAT", "CHUYEN_KHOAN"]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export const paymentPriorities = {
  THONG_THUONG: {label: "Thông thường", days: 7},
  GAP: {label: "Gấp", days: 5},
  KHAN_CAP: {label: "Khẩn cấp", days: 3},
} as const;
export const paymentPrioritySchema = z.enum(["THONG_THUONG", "GAP", "KHAN_CAP"]);
export type PaymentPriority = z.infer<typeof paymentPrioritySchema>;

// PostgreSQL DATE stores the Vietnamese calendar date, represented at UTC midnight by Prisma.
export function paymentDueDate(approval: Date, priority: PaymentPriority) {
  const localDate = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Ho_Chi_Minh",
  }).format(approval);
  const due = new Date(localDate + "T00:00:00Z");
  due.setUTCDate(due.getUTCDate() + paymentPriorities[priority].days);
  return due;
}

export const approvalSteps = ["TRUONG_PHONG","KE_TOAN","KE_TOAN_TRUONG","GIAM_DOC_TAI_CHINH","GIAM_DOC"] as const;
export type ApprovalStep = typeof approvalSteps[number];
export type PaymentRequestStatus = "NHAP" | "CHO_KIEM_TRA" | "BO_SUNG" | "DA_DUYET" | ApprovalStep;
export const editablePayment = (status: string) => status === "NHAP" || status === "BO_SUNG";
export const paymentGrants = { KE_TOAN: "PAYMENT_ACCOUNTANT", KE_TOAN_TRUONG: "PAYMENT_CHIEF", GIAM_DOC_TAI_CHINH: "PAYMENT_CFO", GIAM_DOC: "PAYMENT_DIRECTOR" } as const;
export const paymentStatusLabels: Record<PaymentRequestStatus, string> = {
  NHAP: "Nháp", TRUONG_PHONG: "Chờ trưởng phòng ban", KE_TOAN: "Chờ kế toán",
  KE_TOAN_TRUONG: "Chờ kế toán trưởng", GIAM_DOC_TAI_CHINH: "Chờ Giám Đốc Tài Chính", GIAM_DOC: "Chờ Tổng Giám Đốc", BO_SUNG: "Cần bổ sung", DA_DUYET: "Đã duyệt",
  CHO_KIEM_TRA: "Đã gửi kế toán",
};

const signerTitles = {
  NGUOI_LAP: "Người đề nghị", TRUONG_PHONG: "Trưởng phòng ban", KE_TOAN: "Kế toán",
  KE_TOAN_TRUONG: "Kế toán trưởng", GIAM_DOC_TAI_CHINH: "Giám Đốc Tài Chính", GIAM_DOC: "Tổng Giám Đốc",
} as const;

type PaymentProgress = Pick<PaymentRequestDetail, "status"> & Partial<Pick<PaymentRequestDetail, "decisions" | "submissionCount">>;

export function usesFinanceDirector(progress: PaymentProgress) {
  // Requests already at final approval when the new stage was introduced keep their original signature block.
  return (progress.status !== "GIAM_DOC" && progress.status !== "DA_DUYET") ||
    Boolean(progress.decisions?.some(d => d.round === progress.submissionCount && d.step === "GIAM_DOC_TAI_CHINH" && d.decision === "APPROVE"));
}

export function paymentSigners(progress: PaymentProgress) {
  const steps = ["NGUOI_LAP", ...approvalSteps] as const;
  return steps.filter(step => step !== "GIAM_DOC_TAI_CHINH" || usesFinanceDirector(progress))
    .map(step => [step, signerTitles[step]] as const);
}

export const lineSchema = z.object({
  quantity: z.string().trim().max(60).optional(),
  unitPrice: z.string().trim().max(60).optional(),
  description: z.string().trim().max(2000),
  documentNumber: z.string().trim().max(150),
  documentDate: isoDate,
  amount: z.number().int("Nhập số tiền nguyên theo đồng.").min(0).max(Number.MAX_SAFE_INTEGER),
}).strict();

export const paymentRequestInputSchema = z.object({
  id: paymentId.optional(),
  version: paymentId.optional(),
  token: z.string().uuid(),
  intent: z.enum(["draft", "submit"]),
  sopId: paymentId.nullish(),
  supplierId: paymentId.nullish(),
  priority: paymentPrioritySchema.optional(),
  description: z.string().trim().max(4000),
  beneficiary: z.string().trim().max(255),
  method: paymentMethodSchema,
  bankAccount: z.string().trim().max(100),
  bankName: z.string().trim().max(255),
  project: z.string().trim().max(255).optional(),
  dueDate: isoDate.optional(), // Accepted from older clients; the server computes the deadline.
  amount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  proposalId: paymentId.nullable().optional(),
  lines: z.array(lineSchema).max(500, "Bảng kê vượt quá 500 dòng."),
}).strict().superRefine((value, ctx) => {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({code:"custom", path, message});
  if ((value.amount ?? 0) >= transferMinimum && value.method !== "CHUYEN_KHOAN") issue(["method"], transferRequiredMessage);
  if (Boolean(value.id) !== Boolean(value.version)) issue(["version"], "Hãy mở lại hồ sơ để tiếp tục.");
  if (!Number.isSafeInteger(value.lines.reduce((total, line) => total + line.amount, 0)))
    issue(["lines"], "Tổng tiền vượt giới hạn biểu diễn chính xác của phiếu.");
  if (value.intent === "submit") {
    const message=submissionIssue(value.amount,value.lines,value.method,value.bankAccount,value.bankName);
    if(message) issue(["lines"],message);
  }
});

export function submissionIssue(amount: number | undefined, lines: {description:string; amount:number}[],
  method: string | null, bankAccount: string | null, bankName: string | null) {
  if (!amount || !Number.isSafeInteger(amount) || amount < 0) return "Nhập số tiền đề nghị lớn hơn 0 đồng.";
  if (amount >= transferMinimum && method !== "CHUYEN_KHOAN") return transferRequiredMessage;
  if (!lines.length) return "Đọc hóa đơn hoặc bổ sung hạng mục để đối chiếu số tiền.";
  if (lines.some(l=>!l.description.trim() || l.amount<=0)) return "Kiểm tra diễn giải và thành tiền của từng hạng mục.";
  if (lines.reduce((sum,l)=>sum+l.amount,0)!==amount) return "Tổng bảng kê phải khớp với số tiền đề nghị.";
  if (method==="CHUYEN_KHOAN" && (!bankAccount || !bankName)) return "Bổ sung số tài khoản và ngân hàng thụ hưởng.";
  return "";
}

export type PaymentRequestInput = z.infer<typeof paymentRequestInputSchema>;
export type PaymentRequestLine = z.infer<typeof lineSchema>;
export type PaymentSopOption = { id: number; code: string; name: string; version: number; documents: string[]; notes: string };
export type PaymentRequestFile = { id: number; name: string; size: number; mime: string };
export type PaymentRequestFormContext = { authorName: string; departmentName: string; sops: PaymentSopOption[]; proposals: PaymentProposal[]; suppliers: SupplierChoice[] };
export type PaymentProposal = { id: number; ma: string; tieu_de: string };
export type PaymentDecision = { step: string; decision: string; name: string; employeeId: number | null; at: string; round: number; reason: string };
export type PaymentRequestSummary = {
  id: number; code: string; status: PaymentRequestStatus; description: string; beneficiary: string;
  priority: PaymentPriority; dueDate: string;
  authorName: string; total: number; createdAt: string; updatedAt: string;
};
export type PaymentRequestDetail = PaymentRequestSummary & {
  version: number; supplierId: number | null; sop: PaymentSopOption | null; method: PaymentMethod; bankAccount: string; bankName: string;
  project: string; requestedDate: string; isOwner: boolean; departmentName: string; companyName: string;
  proposal?: PaymentProposal | null; decisions?: PaymentDecision[]; canReview?: boolean;
  submittedAt: string | null; submissionCount: number; lines: PaymentRequestLine[]; files: PaymentRequestFile[];
};
export type PaymentRequestResult = {success:true; id:number; version:number} |
  {success:false; message:string; fieldErrors?: Record<string,string[]|undefined>};

export type SupplierBank = {name: string; bankName: string; bankAccount: string};
export type InvoiceReading = {
  description: string; lines: PaymentRequestLine[]; sopId: number | null;
  supplier: string; bank: SupplierBank | null; ambiguous: boolean;
};
