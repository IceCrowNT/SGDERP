"use server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { annualCommand, annualSuggestedItem } from "@/lib/annual-plan";
import { applyAnnualChange } from "@/lib/annual-plan-mutations";
import { AnnualError, readAnnualActor } from "@/lib/annual-plan-access";
import { assertChatSources } from "@/lib/ai-chat-server";
import { ChatMetadataSchema } from "@/lib/ai-chat";
import { commandTitles, deskSuggestionCard, deskId } from "@/lib/ai-desk";

const inputSchema = z
  .object({
    conversationId: deskId,
    requestId: z.string().uuid(),
    review: z
      .array(z.object({ index: z.number().int().min(0).max(7), item: annualSuggestedItem }).strict())
      .min(1)
      .max(8)
      .optional(),
  })
  .strict();

export async function confirmAiDeskProposal(input: unknown) {
  const s = await getSession();
  const q = inputSchema.safeParse(input);
  if (!s || !q.success)
    return { success: false as const, message: "Đề xuất không hợp lệ hoặc phiên đăng nhập đã hết." };
  const { conversationId, requestId, review } = q.data;
  try {
    const saved = await db.$transaction(
      async (tx) => {
        const actor = await readAnnualActor(tx, s, true);
        if (!actor) throw new AnnualError("Quyền kế hoạch của tài khoản đã thay đổi.");
        await tx.$queryRaw`SELECT id FROM ai.hoi_thoai_ai WHERE id=${conversationId} AND company_id=${s.companyId} AND account_id=${s.userId} FOR UPDATE`;
        const row = await tx.tin_nhan_ai.findFirst({
          where: {
            hoi_thoai_id: conversationId,
            ma_yeu_cau: requestId,
            company_id: s.companyId,
            vai_tro: "TRO_LY",
            trang_thai: "HOAN_TAT",
            hoi_thoai: { company_id: s.companyId, account_id: s.userId },
          },
          select: { id: true, du_lieu_kem_theo: true, hoi_thoai: { select: { trang_thai: true } } },
        });
        const meta = ChatMetadataSchema.safeParse(row?.du_lieu_kem_theo).data;
        const card = meta?.extensionCard;
        if (!row || !meta || card?.domain !== "desk" || !["suggestions", "action"].includes(String(card.data.type)))
          throw new AnnualError("Không tìm thấy đề xuất trong cuộc chat.");
        const sources = await tx.tin_nhan_ai.findMany({
          where: { company_id: s.companyId, hoi_thoai_id: conversationId },
          select: { du_lieu_kem_theo: true, trang_thai: true, vai_tro: true },
        });
        await assertChatSources(tx, s, sources);
        if (meta.extensionResult) return meta.extensionResult;
        if (row.hoi_thoai.trang_thai !== "DANG_MO") throw new AnnualError("Khôi phục cuộc chat để xác nhận đề xuất.");
        let cmd;
        if (card.data.type === "suggestions") {
          const { suggestions } = deskSuggestionCard.parse(card.data);
          if (!review || new Set(review.map((r) => r.index)).size !== review.length)
            throw new AnnualError("Chọn lại các hạng mục cần lưu.");
          for (const { index, item } of review) {
            const source = suggestions[index];
            if (!source || item.parentId !== source.parentId || (item.children?.length ?? 0) > source.children.length)
              throw new AnnualError("Danh sách hạng mục đã thay đổi.");
          }
          cmd = annualCommand.parse({
            kind: "createSuggestedItems",
            requestId,
            planId: card.data.planId,
            planVersion: card.data.planVersion,
            items: review.map((r) => r.item),
          });
        } else {
          cmd = annualCommand.parse(card.data.command);
          if (!Object.hasOwn(commandTitles, cmd.kind) || cmd.requestId !== requestId || review)
            throw new AnnualError("Đề xuất kế hoạch không hợp lệ.");
        }
        const applied = await applyAnnualChange(tx, actor, cmd);
        const result = {
          id: applied.planId,
          ...(applied.itemId && { itemId: applied.itemId }),
          message:
            cmd.kind === "createSuggestedItems"
              ? `Đã thêm ${cmd.items.length} hạng mục vào bản nháp.`
              : `Đã lưu thao tác “${card.title}”.`,
        };
        await tx.tin_nhan_ai.update({
          where: { id: row.id },
          data: { du_lieu_kem_theo: { ...meta, extensionResult: result } },
        });
        return result;
      },
      { timeout: 20000 },
    );
    for (const path of ["/", "/plans", "/plans/" + saved.id, "/tasks", "/tasks/department", "/tasks/overview"])
      revalidatePath(path);
    return { success: true as const, ...saved };
  } catch (error) {
    if (error instanceof AnnualError || (error instanceof Error && error.message.startsWith("Quyền ")))
      return { success: false as const, message: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      return { success: false as const, message: "Phòng đã có kế hoạch cho năm này hoặc yêu cầu đã được xử lý." };
    return {
      success: false as const,
      message: "Chưa lưu được đề xuất. Hãy mở lại kế hoạch để kiểm tra quyền và phiên bản.",
    };
  }
}
