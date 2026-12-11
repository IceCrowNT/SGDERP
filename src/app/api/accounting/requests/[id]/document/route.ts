import { getPaymentRequest } from "@/actions/payment-request";
import { db } from "@/lib/db";
import { renderPaymentWord } from "@/lib/payment-request-word";
import { assemblePaymentPdf, cachedPaymentPdf, EvidencePrintError } from "@/lib/payment-request-pdf";
import { renderWorkflowOutputPdf } from "@/lib/workflow-output-pdf";
import { workflowRecordUrl } from "@/lib/workflow-output";
import { paymentId } from "@/lib/payment-request";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  if (!/^\d+$/.test(id) || !paymentId.safeParse(+id).success || url.searchParams.get("format") !== "pdf")
    return new Response(null, { status: 404 });
  const record = await getPaymentRequest(+id);
  if (record?.status !== "DA_DUYET") return new Response(null, { status: 404 });
  const version = url.searchParams.get("v");
  if (version && String(record.version) !== version)
    return new Response("Phiếu đã thay đổi. Tải lại hồ sơ.", { status: 409 });
  const origin = workflowRecordUrl(request.headers, +id, request.url);
  if (!origin) return new Response("Không xác định được địa chỉ ERP.", { status: 400 });

  try {
    const bytes = await cachedPaymentPdf(`final:v2:${origin}:${id}:${record.version}`, async () => {
      const files = await db.tep_de_nghi_ke_toan.findMany({
        where: { de_nghi_id: record.id }, orderBy: { id: "asc" },
        select: { id: true, khoa_luu_tru: true, ten_tep_goc: true, loai_mime: true },
      });
      if (files.length !== record.files.length || files.some((file, i) => file.id !== record.files[i].id))
        throw new EvidencePrintError("Danh sách chứng từ đã thay đổi. Vui lòng mở lại hồ sơ.");
      const slip = await renderWorkflowOutputPdf(await renderPaymentWord(record, origin));
      return assemblePaymentPdf(slip, files);
    });
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="' + record.code + '.pdf"',
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    return new Response(error instanceof EvidencePrintError ? error.message : "Chưa tạo được bản in. Vui lòng thử lại.", {
      status: error instanceof EvidencePrintError ? 422 : 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
    });
  }
}
