import { z } from "zod";
import { hasPermission, type SessionUser } from "./auth";
import { lineSchema, paymentId } from "./payment-request";
import type { AiJob } from "./validations/ai-governance";

const text = z.string().trim();
const fileIds = z
  .array(paymentId)
  .max(20)
  .refine((ids) => new Set(ids).size === ids.length);
export const PaymentLookup = z
  .object({
    search: text.max(120).default(""),
    page: paymentId.max(100000).default(1),
  })
  .strict();
export const PaymentList = PaymentLookup.extend({
  scope: z.enum(["mine", "inbox", "accessible"]).default("mine"),
});
export const PaymentRecord = z.object({ id: paymentId }).strict();
export const PaymentNew = z
  .object({
    fileIds: fileIds.optional(),
    description: text.max(4000).optional(),
    amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  })
  .strict();
export const Decision = z.enum(["SUBMIT", "APPROVE", "RETURN"]);
export const PaymentDecision = PaymentRecord.extend({
  decision: Decision,
  reason: text.max(2000).default(""),
});
const sopPatch = z
  .object({
    name: text.min(1).max(255).optional(),
    group: text.max(150).optional(),
    documents: z.array(text.min(1).max(500)).max(100).optional(),
    checks: text.max(20000).optional(),
    notes: text.max(20000).optional(),
  })
  .strict();
export const PaymentSopEdit = PaymentRecord.extend({ changes: sopPatch });
const reading = z.object({
  description: text.max(4000),
  lines: z.array(lineSchema).max(500),
  sopId: paymentId.nullable(),
  supplier: text.max(255),
  bank: z.object({ name: text.max(255), bankName: text.max(255), bankAccount: text.max(100) }).nullable(),
  ambiguous: z.boolean(),
});
export const PaymentCardData = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("draft"),
    fileIds,
    files: z.array(z.string().max(200)).max(20),
    description: text.max(4000),
    amount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    reading: reading.nullable(),
    notice: text.max(600),
  }),
  z.object({ mode: z.literal("detail"), id: paymentId }),
  PaymentDecision.extend({ mode: z.literal("decision"), version: paymentId }),
  z.object({ mode: z.literal("sop"), id: paymentId }),
  PaymentSopEdit.extend({ mode: z.literal("editSop"), updatedAt: z.string().datetime() }),
]);
export const PaymentChatSource = z
  .object({ conversationId: paymentId, requestId: z.string().uuid() })
  .strict();
export type PaymentChatSource = z.infer<typeof PaymentChatSource>;
export type PaymentCardData = z.infer<typeof PaymentCardData>;

const id = { type: "integer", minimum: 1 };
const search = { search: { type: "string", maxLength: 120 }, page: id };
function tool(
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[] = [],
) {
  return {
    type: "function",
    name,
    description,
    strict: false,
    parameters: { type: "object", properties, required, additionalProperties: false },
  };
}
export const tools = [
  tool(
    "search_payment_requests",
    "Tra đề nghị thanh toán theo mã/nội dung. mine là phiếu tôi lập, inbox là chờ tôi xử lý, accessible gồm phiếu được phép đọc.",
    { ...search, scope: { type: "string", enum: ["mine", "inbox", "accessible"] } },
  ),
  tool("get_payment_request", "Mở bản phiếu ĐNTT và chứng từ trong ERP để người dùng rà soát.", { id }, [
    "id",
  ]),
  tool(
    "prepare_payment_draft",
    "Chuẩn bị ĐNTT từ hóa đơn riêng trong cuộc chat, có thể lập nháp trống. Chọn đúng ID tệp nguồn người dùng yêu cầu; bỏ fileIds dùng các tệp của lượt hiện tại. amount chỉ điền từ số tiền người lập nêu độc lập. Hệ thống đọc chứng từ và mở phiếu để người lập kiểm tra rồi bấm Lưu nháp.",
    {
      fileIds: { type: "array", items: id, maxItems: 20 },
      description: { type: "string", maxLength: 4000 },
      amount: { type: "integer", minimum: 1 },
    },
  ),
  tool(
    "prepare_payment_decision",
    "Mở đúng phiên bản phiếu cho người dùng rà soát, trình trưởng phòng (SUBMIT), duyệt (APPROVE), hoặc trả bổ sung (RETURN) có lý do. Chưa thực hiện hành động.",
    {
      id,
      decision: { type: "string", enum: Decision.options },
      reason: { type: "string", maxLength: 2000 },
    },
    ["id", "decision"],
  ),
  tool("search_accounting_sops", "Tìm SOP kế toán hiện hành theo mã, tên, nhóm nghiệp vụ.", search),
  tool(
    "get_accounting_sop",
    "Đọc hướng dẫn, chứng từ yêu cầu và lưu ý của SOP kế toán trong công ty.",
    { id },
    ["id"],
  ),
  tool(
    "prepare_accounting_sop_edit",
    "Chuẩn bị chỉnh SOP kế toán hiện hành. Chỉ đề xuất các trường người dùng muốn đổi. Mở biểu mẫu đầy đủ cho người quản lý rà soát và xác nhận phát hành.",
    {
      id,
      changes: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          group: { type: "string" },
          documents: { type: "array", items: { type: "string" } },
          checks: { type: "string" },
          notes: { type: "string" },
        },
      },
    },
    ["id", "changes"],
  ),
];
export function canUse(s: SessionUser, job: AiJob, name: string) {
  if (!tools.some((tool) => tool.name === name)) return false;
  if (name.startsWith("prepare_") && job === "LOOKUP") return false;
  if (name === "prepare_payment_draft") return hasPermission(s, "PAYMENT_CREATE", "MANAGE");
  return (
    !name.includes("accounting_sop") ||
    hasPermission(s, "ACCOUNTING_SOP", name.startsWith("prepare_") ? "MANAGE" : "VIEW")
  );
}
