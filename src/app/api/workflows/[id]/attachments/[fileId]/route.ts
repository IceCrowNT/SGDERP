import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canWorkflow, workflowRecordScope } from "@/lib/workflow-access";
import { WorkflowAttachmentPrintError } from "@/lib/workflow-attachment-print";
import { getWorkflowAttachmentPrint, readWorkflowAttachment } from "@/lib/workflow-document-storage";
import { workflowFileError, workflowRecordUrl } from "@/lib/workflow-output";

export async function GET(request: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const { id, fileId } = await params;
  const session = await getSession();
  if (!session || !canWorkflow(session.workflowActions) || !/^[1-9]\d{0,9}$/.test(id) ||
      Number(id) > 2147483647 || !z.string().uuid().safeParse(fileId).success)
    return workflowFileError("Không tìm thấy tài liệu.", 404);
  const file = await db.tep_quy_trinh.findFirst({
    where: { ma_yeu_cau: fileId, ho_so_quy_trinh_id: Number(id), company_id: session.companyId, ho_so: workflowRecordScope(session) },
  });
  if (!file) return workflowFileError("Không tìm thấy tài liệu.", 404);
  const query = new URL(request.url).searchParams;
  const original = query.get("original") === "1";
  try {
    const recordUrl = workflowRecordUrl(request.headers, Number(id), request.url);
    if (!original && !recordUrl) return workflowFileError("Hãy mở bản in từ hồ sơ để xác định đúng địa chỉ QR.", 400);
    const bytes = original ? await readWorkflowAttachment(file) : await getWorkflowAttachmentPrint(file, recordUrl!);
    const name = original ? file.ten_tep_goc : file.ten_tep_goc.replace(/\.[^.]+$/, "") + "-QR.pdf";
    const encoded = encodeURIComponent(name).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16));
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": original ? file.loai_mime : "application/pdf",
      "Content-Disposition": `${original || query.get("download") === "1" ? "attachment" : "inline"}; filename*=UTF-8''${encoded}`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "frame-ancestors 'self'",
    } });
  } catch (error) {
    if (error instanceof WorkflowAttachmentPrintError) return workflowFileError(error.message, 422);
    return workflowFileError("Chưa đọc được tài liệu. Hãy mở lại để thử lại.", 503);
  }
}
