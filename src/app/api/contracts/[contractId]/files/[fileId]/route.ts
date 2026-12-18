import { z } from "zod";
import { getSession } from "@/lib/auth";
import { contractScopes } from "@/lib/contract-access";
import { contractWordType, getContractFilePair, readContractBytes } from "@/lib/contract-files";
import { db } from "@/lib/db";

const paramId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647));
const paramsSchema = z.object({ contractId: paramId, fileId: paramId }).strict();

export async function GET(request: Request, context: { params: Promise<{ contractId: string; fileId: string }> }) {
  const denied = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const input = paramsSchema.safeParse(await context.params);
  const user = await getSession();
  if (!user || !input.success) return denied();
  const { contractId, fileId } = input.data;
  const preview = new URL(request.url).searchParams.get("preview") === "1";
  try {
    const file = await db.$transaction(async tx => {
      const { all } = await contractScopes(tx, user, contractId);
      // Các bản nháp đã thay và chưa từng trình không được công khai qua ID đoán được.
      const row = await tx.tep_hop_dong.findFirst({ where: {
        id: fileId, company_id: user.companyId, hop_dong_id: contractId, hop_dong: all,
        OR: [{ danh_sach_ho_so_lam_viec: { some: { id: contractId } } },
          { danh_sach_ban_nguon: { some: { hop_dong_id: contractId } } },
          { danh_sach_ban_pdf: { some: { hop_dong_id: contractId } } }],
      } });
      if (preview && row?.loai_mime === contractWordType)
        return (await getContractFilePair(tx, contractId, user.companyId, fileId)).pdf;
      return row;
    }, { isolationLevel: "RepeatableRead" });
    if (!file || (preview && file.loai_mime !== "application/pdf")) return denied();
    const bytes = await readContractBytes(file);
    const filename = encodeURIComponent(file.ten_tep_goc).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16));
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": file.loai_mime, "Content-Length": String(bytes.length),
      "Content-Disposition": `${preview ? "inline" : "attachment"}; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin", "Content-Security-Policy": "frame-ancestors 'self'",
    } });
  } catch { return denied(); }
}
