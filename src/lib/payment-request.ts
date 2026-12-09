import { z } from "zod";

export const paymentId = z.number().int().positive().max(2_147_483_647);
const isoDate = z.string().refine(value => {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "0001-01-01") return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Ngày không hợp lệ.");

export const paymentMethodSchema = z.enum(["", "TIEN_MAT", "CHUYEN_KHOAN"]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export const approvalSteps = ["TRUONG_PHONG","KE_TOAN","KE_TOAN_TRUONG","GIAM_DOC"] as const;
export type ApprovalStep = typeof approvalSteps[number];
export type PaymentRequestStatus = "NHAP" | "CHO_KIEM_TRA" | "BO_SUNG" | "DA_DUYET" | ApprovalStep;
export const editablePayment = (status: string) => status === "NHAP" || status === "BO_SUNG";
export const paymentGrants = { KE_TOAN: "PAYMENT_ACCOUNTANT", KE_TOAN_TRUONG: "PAYMENT_CHIEF", GIAM_DOC: "PAYMENT_DIRECTOR" } as const;
export const paymentStatusLabels: Record<PaymentRequestStatus, string> = {
  NHAP: "Nháp", TRUONG_PHONG: "Chờ trưởng phòng ban", KE_TOAN: "Chờ kế toán",
  KE_TOAN_TRUONG: "Chờ kế toán trưởng", GIAM_DOC: "Chờ giám đốc", BO_SUNG: "Cần bổ sung", DA_DUYET: "Đã duyệt",
  CHO_KIEM_TRA: "Đã gửi kế toán",
};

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
  sopId: z.number({ required_error: "Chọn nghiệp vụ thanh toán.", invalid_type_error: "Chọn nghiệp vụ thanh toán." }).pipe(paymentId),
  description: z.string().trim().max(4000),
  beneficiary: z.string().trim().max(255),
  method: paymentMethodSchema,
  bankAccount: z.string().trim().max(100),
  bankName: z.string().trim().max(255),
  project: z.string().trim().max(255),
  dueDate: isoDate,
  amount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  proposalId: paymentId.nullable().optional(),
  lines: z.array(lineSchema).max(500, "Bảng kê vượt quá 500 dòng."),
}).strict().superRefine((value, ctx) => {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({code:"custom", path, message});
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
export type PaymentRequestFormContext = { authorName: string; departmentName: string; sops: PaymentSopOption[]; proposals: PaymentProposal[] };
export type PaymentProposal = { id: number; ma: string; tieu_de: string };
export type PaymentDecision = { step: string; decision: string; name: string; employeeId: number | null; at: string; round: number; reason: string };
export type PaymentRequestSummary = {
  id: number; code: string; status: PaymentRequestStatus; description: string; beneficiary: string;
  authorName: string; total: number; createdAt: string; updatedAt: string;
};
export type PaymentRequestDetail = PaymentRequestSummary & {
  version: number; sop: PaymentSopOption; method: PaymentMethod; bankAccount: string; bankName: string;
  project: string; dueDate: string; requestedDate: string; isOwner: boolean; departmentName: string; companyName: string;
  proposal?: PaymentProposal | null; decisions?: PaymentDecision[]; canReview?: boolean;
  submittedAt: string | null; submissionCount: number; lines: PaymentRequestLine[]; files: PaymentRequestFile[];
};
export type PaymentRequestResult = {success:true; id:number; version:number} |
  {success:false; message:string; fieldErrors?: Record<string,string[]|undefined>};
