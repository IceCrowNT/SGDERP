import { getSession } from "@/lib/auth";
import { extractPaymentInvoices } from "@/lib/payment-invoice-extraction";
import { paymentId } from "@/lib/payment-request";

const maxBody = 41 * 1024 * 1024; // 40 MiB of documents plus multipart headers.

export async function POST(request: Request) {
  if (request.headers.get("x-dntt-read") !== "1")
    return Response.json({error: "Yêu cầu đọc chứng từ không hợp lệ."}, {status: 403});
  const session = await getSession();
  if (!session) return Response.json({error: "Vui lòng đăng nhập lại."}, {status: 401});
  const oversized = () => Response.json({error: "Mỗi lượt đọc AI nhận tối đa 40 MiB chứng từ."}, {status: 413});
  if (Number(request.headers.get("content-length")) > maxBody) return oversized();
  if (!request.body) return Response.json({error: "Chưa nhận được chứng từ."}, {status: 400});
  let size = 0;
  try {
    const stream = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.length;
        if (size > maxBody) throw new RangeError();
        controller.enqueue(chunk);
      },
    }));
    const form = await new Response(stream, {headers: request.headers}).formData();
    const id = form.get("id"), version = form.get("version");
    const source = id !== null || version !== null ? {id: Number(id), version: Number(version)} : null;
    const omitted = form.getAll("omit").map(Number);
    const files = form.getAll("file");
    if (files.some(file => typeof file === "string") || omitted.some(id => !paymentId.safeParse(id).success))
      return Response.json({error: "Danh sách chứng từ không hợp lệ."}, {status: 400});
    const selectedSop = form.has("sopId") ? Number(form.get("sopId")) : undefined;
    const result = await extractPaymentInvoices(session, source, files as File[], omitted, selectedSop);
    return Response.json(result, {status: result.data ? 200 : 422});
  } catch {
    if (size > maxBody) return oversized();
    return Response.json({error: "Chưa đọc được chứng từ. Hãy thử lại."}, {status: 400});
  }
}
