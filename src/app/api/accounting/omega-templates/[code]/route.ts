import { readFile } from "node:fs/promises";
import path from "node:path";
import { getSession, hasPermission } from "@/lib/auth";
import { OMEGA_TEMPLATES } from "@/lib/accounting-omega-templates";
import { omegaTemplateDirectory } from "@/lib/accounting-omega-storage";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Cần đăng nhập để tải biểu mẫu.", { status: 401, headers });
  if (!hasPermission(session, "ACCOUNTING_SOP"))
    return new Response("Bạn cần quyền xem SOP kế toán.", { status: 403, headers });

  const { code } = await params;
  const template = OMEGA_TEMPLATES.find(t => t.code === code);
  if (!template) return new Response("Không tìm thấy mã mẫu Omega.", { status: 404, headers });
  try {
    const content = await readFile(path.join(omegaTemplateDirectory(session.companyId), `${template.code}.xlsx`));
    return new Response(new Uint8Array(content), { headers: {
      ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${template.sheetName}.xlsx"`,
    } });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return new Response("Công ty chưa có tệp mẫu Omega này.", { status: 404, headers });
    return new Response("Chưa đọc được tệp mẫu Omega. Hãy thử lại.", { status: 503, headers });
  }
}
