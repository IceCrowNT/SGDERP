"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { validateUploadedFile } from "@/lib/shared/file-upload";
import { canWorkflow, lockWorkflowChanges, workflowActor, workflowRecordScope } from "@/lib/workflow-access";
import { WorkflowAttachmentPrintError } from "@/lib/workflow-attachment-print";
import { discardWorkflowAttachment, getWorkflowAttachmentPrint, storeWorkflowAttachment } from "@/lib/workflow-document-storage";
import { workflowRecordUrl } from "@/lib/workflow-output";

const positiveId = z.coerce.number().int().positive().max(2147483647);
const uploadSchema = z.object({
  recordId: positiveId,
  stepId: positiveId.nullable(),
  version: z.string().datetime(),
  requestId: z.string().uuid(),
}).strict();
class AttachmentError extends Error {}

export async function uploadWorkflowAttachment(data: FormData): Promise<{ ok: true; printError?: string } | { error: string }> {
  const session = await getSession();
  if (!session || !canWorkflow(session.workflowActions)) return { error: "Bạn cần quyền xem và xử lý hồ sơ này." };
  const parsed = uploadSchema.safeParse({
    recordId: data.get("recordId"), stepId: data.get("stepId"), version: data.get("version"), requestId: data.get("requestId"),
  });
  const file = data.get("file");
  if (!parsed.success || !(file instanceof File)) return { error: "Chọn tệp và mở lại lượt xử lý cần đính kèm." };
  const { recordId, stepId, requestId, version } = parsed.data;
  const scope = { ...workflowRecordScope(session), id: recordId };
  if (!await db.ho_so_quy_trinh.findFirst({ where: scope, select: { id: true } })) return { error: "Không tìm thấy hồ sơ." };
  const url = workflowRecordUrl(await headers(), recordId);
  if (!url) return { error: "Hãy mở lại hồ sơ từ địa chỉ ERP để tạo QR đúng cho tài liệu." };

  let validated: Awaited<ReturnType<typeof validateUploadedFile>>;
  try { validated = await validateUploadedFile(file, { allowExcelPrintSettings: true }); }
  catch { return { error: "Chọn PDF, Word (.docx), Excel (.xlsx), PNG hoặc JPEG hợp lệ, tối đa 10 MiB, không có mật khẩu hoặc macro." }; }

  const key = randomUUID();
  try {
    await storeWorkflowAttachment(session.companyId, key, validated.bytes);
    const stored = await db.$transaction(async tx => {
      await lockWorkflowChanges(tx, session);
      await tx.$queryRaw`SELECT id FROM quy_trinh.ho_so_quy_trinh WHERE id=${recordId} AND company_id=${session.companyId} FOR UPDATE`;
      const actor = await workflowActor(tx, session, "VIEW");
      const person = actor.account.nhan_su;
      const record = await tx.ho_so_quy_trinh.findFirst({
        where: { ...workflowRecordScope({ ...session, employeeId: person?.id ?? null, workflowActions: actor.actions }), id: recordId },
        select: { trang_thai: true, nguoi_gui_id: true, updated_at: true },
      });
      if (!record || person?.tinh_trang_lam_viec !== "ACTIVE") throw new AttachmentError("Bạn không có quyền thêm tệp vào hồ sơ này.");
      const existing = await tx.tep_quy_trinh.findUnique({
        where: { ho_so_quy_trinh_id_ma_yeu_cau: { ho_so_quy_trinh_id: recordId, ma_yeu_cau: requestId } },
      });
      if (existing) {
        // Người dùng có thể gửi lại sau khi đã lưu thành công nhưng trình duyệt mất phản hồi.
        if (existing.tai_khoan_tao_id !== session.userId || existing.sha256 !== validated.sha ||
            existing.ten_tep_goc !== validated.name || existing.buoc_xu_ly_quy_trinh_id !== stepId ||
            existing.phien_ban_luc_them.toISOString() !== version)
          throw new AttachmentError("Lượt gửi này đã được dùng cho tệp khác. Hãy chọn lại tệp.");
        return existing;
      }
      if (stepId === null) {
        if (record.trang_thai !== "DRAFT" || person.id !== record.nguoi_gui_id || !canWorkflow(actor.actions, "CREATE"))
          throw new AttachmentError("Chỉ người tạo đơn có quyền thêm tệp vào hồ sơ nháp của mình.");
        if (record.updated_at.toISOString() !== version) throw new AttachmentError("Phiếu đã thay đổi. Tải lại hồ sơ trước khi thêm tệp.");
      } else {
        const step = await tx.buoc_xu_ly_quy_trinh.findFirst({
          where: { id: stepId, company_id: session.companyId, ho_so_quy_trinh_id: recordId, nguoi_duoc_giao_id: person.id, trang_thai: "PENDING" },
          select: { updated_at: true, buoc_mau: { select: { loai_buoc: true } } },
        });
        if (record.trang_thai !== "IN_PROGRESS" || !step || !canWorkflow(actor.actions, step.buoc_mau.loai_buoc === "APPROVAL" ? "APPROVE" : "EXECUTE"))
          throw new AttachmentError("Chỉ người đang được giao xử lý bước này mới có thể thêm tệp.");
        if (step.updated_at.toISOString() !== version) throw new AttachmentError("Lượt xử lý đã thay đổi. Tải lại hồ sơ trước khi thêm tệp.");
      }
      const row = await tx.tep_quy_trinh.create({ data: {
        company_id: session.companyId, ho_so_quy_trinh_id: recordId, buoc_xu_ly_quy_trinh_id: stepId,
        phien_ban_luc_them: new Date(version), tai_khoan_tao_id: session.userId, ma_yeu_cau: requestId,
        khoa_luu_tru: key, ten_tep_goc: validated.name, loai_mime: validated.mime, kich_thuoc: validated.bytes.length, sha256: validated.sha,
      } });
      await tx.nhat_ky_hoat_dong.create({ data: {
        company_id: session.companyId, account_id: session.userId, ten_dang_nhap: session.username, ho_ten: session.fullName,
        phan_he: "WORKFLOW", hanh_dong: "CREATE", doi_tuong_id: String(recordId), mo_ta: `Thêm tệp ${row.id} vào hồ sơ quy trình ${recordId}.`,
      } });
      return row;
    });
    if (stored.khoa_luu_tru !== key) await discardWorkflowAttachment(session.companyId, key);
    revalidatePath(`/workflows/${recordId}`);
    try {
      await getWorkflowAttachmentPrint(stored, url);
      return { ok: true };
    } catch (error) {
      return { ok: true, printError: error instanceof WorkflowAttachmentPrintError ? error.message : "Chưa tạo được bản in QR. Bạn có thể mở lại bản in để thử lại." };
    }
  } catch (error) {
    // Nếu mất kết nối đúng khi commit, chỉ dọn tệp khi chắc chắn DB chưa dùng khóa này.
    try {
      if (!await db.tep_quy_trinh.findUnique({ where: { khoa_luu_tru: key }, select: { id: true } }))
        await discardWorkflowAttachment(session.companyId, key);
    } catch { /* Giữ tệp để phục hồi nếu DB chưa phản hồi. */ }
    return { error: error instanceof AttachmentError ? error.message : "Chưa lưu được tệp. Hãy kiểm tra quyền và thử lại." };
  }
}
