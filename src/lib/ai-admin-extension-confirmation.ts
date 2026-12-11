import type { Prisma } from "@prisma/client";
import { z } from "zod";
import type { SessionUser } from "./auth";
import { ChatMetadataSchema } from "./ai-chat";
import { assertChatSources } from "./ai-chat-server";
import { AiConnectionError } from "./validations/ai-settings";

const scope = z
  .object({
    conversationId: z.number().int().positive(),
    requestId: z.string().uuid(),
  })
  .strict();
export type AdminConfirmation = z.infer<typeof scope>;
export async function adminCard(
  tx: Prisma.TransactionClient,
  s: SessionUser,
  input: unknown,
) {
  const p = scope.parse(input);
  const rows = await tx.tin_nhan_ai.findMany({
    where: {
      company_id: s.companyId,
      hoi_thoai_id: p.conversationId,
      hoi_thoai: { account_id: s.userId, trang_thai: "DANG_MO" },
    },
    select: {
      id: true,
      vai_tro: true,
      trang_thai: true,
      ma_yeu_cau: true,
      du_lieu_kem_theo: true,
    },
  });
  const row = rows.find(
    (m) =>
      m.vai_tro === "TRO_LY" &&
      m.trang_thai === "HOAN_TAT" &&
      m.ma_yeu_cau === p.requestId,
  );
  const meta = ChatMetadataSchema.safeParse(row?.du_lieu_kem_theo).data;
  if (!row || !meta || meta.extensionCard?.domain !== "admin")
    throw new AiConnectionError("Mở lại đề xuất trong cuộc chat của bạn.");
  await assertChatSources(tx, s, rows);
  return { row, meta, data: meta.extensionCard.data };
}
// Called inside the native transaction, after its company lock. The key and password
// never enter the expected fields or the chat receipt.
export async function confirmAdminCard(
  tx: Prisma.TransactionClient,
  s: SessionUser,
  input: AdminConfirmation | undefined,
  expected: Record<string, string | number | boolean | null | number[]>,
  message: string,
) {
  if (input === undefined) return;
  const p = scope.parse(input);
  await tx.$queryRaw`SELECT id FROM ai.hoi_thoai_ai WHERE id=${p.conversationId} AND account_id=${s.userId} AND company_id=${s.companyId} FOR UPDATE`;
  const { row, meta, data } = await adminCard(tx, s, p);
  if (meta.extensionResult)
    throw new AiConnectionError(
      "Đề xuất đã được xác nhận. Mở lại để xem kết quả.",
    );
  if (
    Object.entries(expected).some(
      ([key, value]) => JSON.stringify(data[key]) !== JSON.stringify(value),
    )
  )
    throw new AiConnectionError("Đề xuất hoặc dữ liệu nguồn đã thay đổi.");
  await tx.tin_nhan_ai.update({
    where: { id: row.id },
    data: {
      du_lieu_kem_theo: {
        ...meta,
        extensionResult: { message },
      } as Prisma.InputJsonValue,
    },
  });
}
