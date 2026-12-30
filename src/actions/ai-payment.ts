"use server";

import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { PaymentChatSource } from "@/lib/ai-payment";
import { loadPaymentCard } from "@/lib/ai-payment-confirmation";
import { editablePayment } from "@/lib/payment-request";
import { getPaymentRequest, getPaymentRequestFormContext } from "./payment-request";
import { getAccountingSopCatalog } from "./accounting-sop";

export async function openPaymentExtension(input: unknown) {
  const source = PaymentChatSource.safeParse(input);
  const session = await getSession();
  if (!source.success || !session)
    return { type: "error" as const, message: "Vui lòng mở lại cuộc chat của bạn." };
  try {
    const { data, result } = await loadPaymentCard(db, session, source.data);
    if (data.mode === "draft" && result?.id) {
      const detail = await getPaymentRequest(result.id);
      if (!detail) return { type: "error" as const, message: "Phiếu đã lưu không còn trong phạm vi bạn được xem." };
      const context = detail.isOwner && editablePayment(detail.status) ? await getPaymentRequestFormContext(detail.id) : null;
      return { type: "savedDraft" as const, result, detail, context };
    }
    if (result) return { type: "result" as const, result };
    if (data.mode === "draft")
      return { type: "draft" as const, data, context: await getPaymentRequestFormContext() };
    if (data.mode === "detail" || data.mode === "decision") {
      const detail = await getPaymentRequest(data.id);
      if (!detail || (data.mode === "decision" && detail.version !== data.version))
        return {
          type: "error" as const,
          message: "Phiếu đã thay đổi. Hãy yêu cầu trợ lý mở lại phiên bản mới.",
        };
      return { type: "payment" as const, data, detail };
    }
    const catalog = await getAccountingSopCatalog();
    if (!catalog.success) return { type: "error" as const, message: catalog.message };
    const row = catalog.rows.find((r) => r.id === data.id);
    if (!row || (data.mode === "editSop" && (!catalog.canManage || data.updatedAt !== row.updatedAt)))
      return {
        type: "error" as const,
        message: "SOP hoặc quyền của bạn đã thay đổi. Hãy yêu cầu trợ lý mở lại SOP.",
      };
    return { type: "sop" as const, data, catalog, row };
  } catch {
    return {
      type: "error" as const,
      message: "Không thể mở thẻ kế toán. Kiểm tra quyền truy cập hồ sơ và mở lại cuộc chat.",
    };
  }
}
