"use server";

import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, type SessionUser } from "@/lib/auth";
import type { ContractSaveResult } from "@/lib/contract";
import { contractScopes } from "@/lib/contract-access";
import { prepareContractAttachment } from "@/lib/contract-attachment-preview";
import { attachmentTurn } from "@/lib/contract-attachments";
import { ContractFileError, contractFileLimit, withStoredFiles } from "@/lib/contract-files";
import { audit } from "@/lib/contract-turns";
import { db } from "@/lib/db";
import { currentAccountActor } from "@/lib/rbac-server";
import { contractActions } from "@/lib/role-catalog";

const id = z.number().int().positive().max(2147483647);
const common = z.object({
  id, turnId: id.or(z.literal(0)), requestId: z.string().uuid().toLowerCase(),
}).strict();
const uploadSchema = common.extend({ previousId: id.optional() });
const removeSchema = common.extend({ fileId: id });
const stale = "Lượt xử lý đã thay đổi. Hãy mở lại hồ sơ.";
const missing = "Tài liệu đã thay đổi. Hãy mở lại danh sách tệp.";
const fileError = "Chọn một tệp PDF, Word, Excel, JPG hoặc PNG tối đa 10 MiB.";
const fileSchema = z.instanceof(File).refine(f => f.size > 0 && f.size <= contractFileLimit);

async function currentTurn(tx: Prisma.TransactionClient, session: SessionUser, input: z.infer<typeof common>, lock = true) {
  if (lock) {
    await tx.$queryRaw`SELECT id FROM chung.tai_khoan WHERE id=${session.userId} AND company_id=${session.companyId} FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT id FROM hop_dong.hop_dong WHERE id=${input.id} AND company_id=${session.companyId} FOR UPDATE`;
  }
  const actor = await currentAccountActor(tx, session);
  if (!actor.employeeId || !actor.isActiveEmployee || actor.employeeId !== session.employeeId)
    throw new ContractFileError(stale);
  const user = {
    ...session, employeeId: actor.employeeId, departmentId: actor.departmentId,
    isActiveEmployee: actor.isActiveEmployee, contractActions: contractActions(actor.grants),
  };
  const scopes = await contractScopes(tx, user, input.id);
  const h = await tx.hop_dong.findFirst({ where: { id: input.id, company_id: user.companyId, AND: [scopes.all] } });
  if (!h || attachmentTurn(user, h, scopes.pendingTurnIds) !== input.turnId) throw new ContractFileError(stale);
  return { user, h, scope: { company_id: h.company_id, hop_dong_id: h.id } };
}

function failure(error: unknown): ContractSaveResult {
  return { success: false, error: error instanceof ContractFileError ? error.message : "Không thể cập nhật tài liệu kèm theo." };
}

export async function uploadContractAttachment(
  input: z.infer<typeof uploadSchema>, form: FormData,
): Promise<ContractSaveResult> {
  const session = await getSession();
  const parsed = uploadSchema.safeParse(input);
  if (!session || !parsed.success) return { success: false, error: stale };
  const request = parsed.data;
  const file = fileSchema.safeParse(form instanceof FormData && Array.from(form.keys()).length === 1 && form.get("file"));
  if (!file.success) return { success: false, error: fileError };
  try {
    // Chuyển đổi ngoài giao dịch. Trước khi ghi, kiểm tra lại lượt dưới khóa chuyển bước.
    await db.$transaction(tx => currentTurn(tx, session, request));
    const bytes = Buffer.from(await file.data.arrayBuffer());
    const prepared = await prepareContractAttachment(file.data.name, bytes, {
      user: session, check: tx => currentTurn(tx, session, request, false),
    });
    const result = await withStoredFiles(async store => {
      const source = await store(bytes);
      const preview = prepared.preview && await store(prepared.preview, prepared.warning);
      return db.$transaction(async tx => {
        const { user, h, scope } = await currentTurn(tx, session, request);
        const turn = request.turnId || null;
        let groupId = request.requestId;
        if (request.previousId) {
          const previous = await tx.tep_hop_dong.findFirst({
            where: { ...scope, id: request.previousId, loai_tep: "TAI_LIEU_KEM", go_luc: null },
            select: { nhom_tai_lieu: true },
          });
          if (!previous?.nhom_tai_lieu) throw new ContractFileError(missing);
          groupId = previous.nhom_tai_lieu;
        }
        const prior = await tx.tep_hop_dong.findFirst({ where: { ...scope, ma_yeu_cau: request.requestId } });
        if (prior) {
          if (prior.nhom_tai_lieu !== groupId || prior.tai_khoan_tao_id !== user.userId ||
              prior.go_luc || prior.luot_xu_ly_id !== turn || prior.sha256 !== source.sha256 ||
              prior.ten_tep_goc !== prepared.name) throw new ContractFileError(missing);
          return { fileId: prior.id, duplicate: true };
        }
        if (request.previousId) {
          const latest = await tx.tep_hop_dong.findFirst({
            where: { ...scope, nhom_tai_lieu: groupId, go_luc: null }, orderBy: { id: "desc" }, select: { id: true },
          });
          if (latest?.id !== request.previousId) throw new ContractFileError(missing);
        }
        const creator = { ...scope, tai_khoan_tao_id: user.userId };
        const pdf = preview && await tx.tep_hop_dong.create({
          data: {
            ...creator, ...preview, loai_tep: "PDF_TAI_LIEU_KEM", loai_mime: "application/pdf",
            ten_tep_goc: prepared.name.replace(/\.(docx|xlsx)$/i, ".pdf"), ma_yeu_cau: randomUUID(),
          }, select: { id: true },
        });
        const attached = await tx.tep_hop_dong.create({
          data: {
            ...creator, ...source, loai_tep: "TAI_LIEU_KEM", loai_mime: prepared.mime, ten_tep_goc: prepared.name,
            ma_yeu_cau: request.requestId, nhom_tai_lieu: groupId, luot_xu_ly_id: turn, tep_xem_truoc_id: pdf?.id,
          }, select: { id: true },
        });
        await audit(tx, user, h, "THEM_TAI_LIEU_KEM", "Thêm tài liệu kèm theo hồ sơ hợp đồng.", {
          fileId: attached.id, groupId, turnId: turn, previousId: request.previousId ?? null,
        });
        return { fileId: attached.id, duplicate: false };
      });
    });
    revalidatePath(`/contracts/${request.id}`);
    return { success: true, id: request.id, fileId: result.fileId };
  } catch (error) { return failure(error); }
}

export async function removeContractAttachment(input: z.infer<typeof removeSchema>): Promise<ContractSaveResult> {
  const session = await getSession();
  const parsed = removeSchema.safeParse(input);
  if (!session || !parsed.success) return { success: false, error: stale };
  const request = parsed.data;
  try {
    await db.$transaction(async tx => {
      const { user, h, scope } = await currentTurn(tx, session, request);
      const file = await tx.tep_hop_dong.findFirst({
        where: {
          ...scope, id: request.fileId, loai_tep: "TAI_LIEU_KEM",
          tai_khoan_tao_id: user.userId, luot_xu_ly_id: request.turnId || null,
        }, select: { id: true, go_luc: true, nhom_tai_lieu: true },
      });
      if (!file) throw new ContractFileError("Chỉ có thể gỡ tệp của bạn trong lượt đã tải lên.");
      if (file.go_luc) return;
      await tx.tep_hop_dong.update({ where: { id: file.id }, data: { go_luc: new Date() } });
      await audit(tx, user, h, "GO_TAI_LIEU_KEM", "Gỡ tài liệu kèm theo hồ sơ hợp đồng.", {
        fileId: file.id, groupId: file.nhom_tai_lieu, turnId: request.turnId || null, requestId: request.requestId,
      });
    });
    revalidatePath(`/contracts/${request.id}`);
    return { success: true, id: request.id, fileId: request.fileId };
  } catch (error) { return failure(error); }
}
