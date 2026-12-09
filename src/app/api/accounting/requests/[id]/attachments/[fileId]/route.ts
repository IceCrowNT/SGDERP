import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { paymentId } from "@/lib/payment-request";
import { readablePaymentRequest } from "@/lib/payment-request-access";
import { readPaymentFile } from "@/lib/payment-request-storage";


export const runtime = "nodejs";
export async function GET(request: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });
  const { id, fileId } = await params;
  if (![id, fileId].every(value => /^\d+$/.test(value) && paymentId.safeParse(Number(value)).success))
    return new Response(null, { status: 404 });
  const file = await db.tep_de_nghi_ke_toan.findFirst({
    where: {
      id: Number(fileId), de_nghi_id: Number(id), company_id: session.companyId,
      de_nghi: readablePaymentRequest(session),
    },
    select: { khoa_luu_tru: true, ten_tep_goc: true, loai_mime: true },
  });
  if (!file) return new Response(null, { status: 404 });
  if (new URL(request.url).searchParams.has("download")) return new Response(null, { status: 404 });
  const image = file.loai_mime.startsWith("image/");
  let bytes: Buffer;
  try {
    if (image || file.loai_mime === "application/pdf") {
      bytes = await readPaymentFile(file.khoa_luu_tru);
    } else {
      const { evidencePdf } = await import("@/lib/payment-request-pdf");
      bytes = await evidencePdf(file);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Response(null, { status: 404 });
    return new Response("Không thể xem trước chứng từ này.", { status: 422 });
  }
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": image ? file.loai_mime : "application/pdf", "Content-Length": String(bytes.length),
    "Content-Disposition": "inline",
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox",
  } });
}
