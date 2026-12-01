import { getWorkflowPdfPreview } from "@/lib/workflow-document-storage";
import { readWorkflowOutputForRequest, workflowFileError } from "@/lib/workflow-output";
import { renderWorkflowOutputPdf } from "@/lib/workflow-output-pdf";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const source = await readWorkflowOutputForRequest(request, id);
  if (source instanceof Response) return source;
  try {
    const pdf = await getWorkflowPdfPreview(source.companyId, source.recordId, source.bytes, renderWorkflowOutputPdf);
    const name = encodeURIComponent(source.fileName.replace(/\.docx$/i, ".pdf")).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16));
    return new Response(new Uint8Array(pdf), { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "frame-ancestors 'self'",
    } });
  } catch {
    return workflowFileError("Chưa mở được bản xem trước. Hãy tải lại trang này để thử lại, hoặc quay về hồ sơ để tải phiếu Word.", 503);
  }
}
