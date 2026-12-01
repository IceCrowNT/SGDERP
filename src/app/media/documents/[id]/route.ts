import { getSession, hasPermission } from "@/lib/auth";
import { documentFilename, documentReadScope } from "@/lib/document-library";
import { db } from "@/lib/db";
import { readDocument } from "@/lib/document-storage";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  const { id } = await params;
  const missing = () => new Response("Không tìm thấy tài liệu.", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  if (!session || !hasPermission(session, "DOCUMENTS") || !/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) return missing();
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  const row = await db.tai_lieu.findFirst({ where: { id: Number(id), ...documentReadScope(session, trash) },
    select: { phien_ban: { orderBy: { id: "desc" }, take: 1, select: { khoa_luu_tru: true } }, khoa_luu_tru: true, ten: true, ten_tep_goc: true, loai_mime: true } });
  if (!row) return missing();
  try {
    const bytes = await readDocument(row.phien_ban[0]?.khoa_luu_tru ?? row.khoa_luu_tru);
    const filename = encodeURIComponent(documentFilename(row.ten, row.ten_tep_goc)).replace(/['()*]/g, char => "%" + char.charCodeAt(0).toString(16));
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": row.loai_mime, "Content-Disposition": (trash && ["application/pdf", "image/png", "image/jpeg"].includes(row.loai_mime) ? "inline" : "attachment") + "; filename*=UTF-8''" + filename,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return missing(); }
}
