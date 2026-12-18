import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { ChatMetadataSchema } from "./ai-chat";
import { assertChatSources } from "./ai-chat-server";
import { PaymentCardData, PaymentChatSource } from "./ai-payment";
import { currentAccountActor } from "./rbac-server";
import { paymentChatFiles, paymentSourceBytes } from "./ai-payment-server";
import { validateUploadedFile } from "./shared/file-upload";
import { storePaymentFile, unlinkPaymentFile } from "./payment-request-storage";
import { db } from "./db";

export class PaymentCardError extends Error {}

const sourceTools = {
  draft: "prepare_payment_draft",
  detail: "get_payment_request",
  decision: "prepare_payment_decision",
  sop: "get_accounting_sop",
  editSop: "prepare_accounting_sop_edit",
} as const;

export async function loadPaymentCard(
  tx: Prisma.TransactionClient,
  session: SessionUser,
  source: PaymentChatSource,
  mutate = false,
) {
  const parsed = PaymentChatSource.safeParse(source);
  if (!parsed.success) throw new PaymentCardError("Không tìm thấy thẻ kế toán.");
  const { conversationId, requestId } = parsed.data;
  if (mutate)
    await tx.$queryRaw`SELECT id FROM ai.hoi_thoai_ai WHERE id=${conversationId} AND account_id=${session.userId} AND company_id=${session.companyId} FOR UPDATE`;
  const row = await tx.tin_nhan_ai.findFirst({
    where: {
      hoi_thoai_id: conversationId,
      company_id: session.companyId,
      ma_yeu_cau: requestId,
      vai_tro: "TRO_LY",
      trang_thai: "HOAN_TAT",
      hoi_thoai: { account_id: session.userId, company_id: session.companyId },
    },
    select: { id: true, du_lieu_kem_theo: true, hoi_thoai: { select: { trang_thai: true } } },
  });
  const metadata = ChatMetadataSchema.safeParse(row?.du_lieu_kem_theo).data;
  if (!row || !metadata || metadata.extensionCard?.domain !== "payment")
    throw new PaymentCardError("Không tìm thấy thẻ kế toán của bạn.");
  if (mutate && row.hoi_thoai.trang_thai !== "DANG_MO")
    throw new PaymentCardError("Khôi phục cuộc chat trước khi xác nhận.");
  const data = PaymentCardData.parse(metadata.extensionCard.data);
  const origin = metadata.ngu_canh.findLast((trace) => trace.tool === sourceTools[data.mode]);
  if (!origin) throw new PaymentCardError("Thiếu nguồn của thẻ kế toán. Hãy tạo lại đề xuất.");
  if (data.mode === "draft") {
    const fileIds = new Set(origin.references.filter((ref) => ref.kind === "files").flatMap((ref) => ref.ids));
    if (fileIds.size !== data.fileIds.length || data.fileIds.some((id) => !fileIds.has(id)))
      throw new PaymentCardError("Danh sách chứng từ đã thay đổi. Hãy mở lại đề xuất.");
  } else {
    const kind = data.mode === "sop" || data.mode === "editSop" ? "sop" : "payment";
    if (!origin.extensionRefs?.some((ref) => ref.kind === kind && ref.id === data.id))
      throw new PaymentCardError("Hồ sơ không khớp với đề xuất của lượt chat.");
  }
  const actor = await currentAccountActor(tx, session);
  const live = { ...session, employeeId: actor.employeeId, permissions: actor.permissions };
  if (data.mode === "draft" && !metadata.extensionResult && data.fileIds.length)
    await paymentChatFiles(tx, live, conversationId, data.fileIds);
  const sources = await tx.tin_nhan_ai.findMany({
    where: { company_id: live.companyId, hoi_thoai_id: conversationId },
    select: { vai_tro: true, trang_thai: true, du_lieu_kem_theo: true },
  });
  await assertChatSources(tx, live, sources);
  return {
    id: row.id,
    data,
    result: metadata.extensionResult,
    record: async (id: number, message: string) => {
      await tx.tin_nhan_ai.update({
        where: { id: row.id },
        data: { du_lieu_kem_theo: { ...metadata, extensionResult: { id, message } } },
      });
    },
  };
}

export async function copyPaymentEvidence(
  tx: Prisma.TransactionClient,
  s: SessionUser,
  conversationId: number,
  fileIds: number[],
  requestId: number,
  staged: string[],
) {
  for (const source of await paymentChatFiles(tx, s, conversationId, fileIds)) {
    const file = await validateUploadedFile(await paymentSourceBytes(source), { allowExcelPrintSettings: true });
    const key = await storePaymentFile(file.bytes);
    staged.push(key);
    await tx.tep_de_nghi_ke_toan.create({
      data: {
        company_id: s.companyId,
        de_nghi_id: requestId,
        tai_khoan_tao_id: s.userId,
        ma_yeu_cau: source.ma_tai_len,
        khoa_luu_tru: key,
        ten_tep_goc: file.name,
        kich_thuoc: file.bytes.length,
        loai_mime: file.mime,
        sha256: file.sha,
      },
    });
  }
}

// Chỉ dọn tệp khi DB xác nhận giao dịch chưa ghi tham chiếu.
export async function cleanupPaymentEvidence(keys: string[]) {
  for (const key of keys) {
    const saved = await db.tep_de_nghi_ke_toan
      .findUnique({ where: { khoa_luu_tru: key }, select: { id: true } })
      .catch(() => undefined);
    if (saved === null) await unlinkPaymentFile(key).catch(() => {});
  }
}
