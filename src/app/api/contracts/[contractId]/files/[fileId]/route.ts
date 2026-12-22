import { z } from "zod";
import { getSession } from "@/lib/auth";
import { contractScopes, createdContracts } from "@/lib/contract-access";
import { Prisma } from "@prisma/client";
import { contractWordType, getContractFilePair, readContractBytes } from "@/lib/contract-files";
import { db } from "@/lib/db";
import { negotiationPdf, negotiationPdfVersion } from "@/lib/contract-negotiation-pdf";
import { ContractPdfQrError } from "@/lib/contract-pdf-qr";
import { requestOrigin } from "@/lib/shared/request-origin";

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
    const { file, versionId } = await db.$transaction(async tx => {
      const { all } = await contractScopes(tx, user, contractId);
      // Các bản nháp đã thay và chưa từng trình không được công khai qua ID đoán được.
      const row = await tx.tep_hop_dong.findFirst({ where: {
        id: fileId, company_id: user.companyId, hop_dong_id: contractId, hop_dong: all,
        OR: [{ danh_sach_ho_so_lam_viec: { some: { id: contractId } }, OR: [
            { thay_doi_thuong_thao: { equals: Prisma.DbNull } },
            { hop_dong: createdContracts(user) },
          ] },
          { danh_sach_ban_nguon: { some: { hop_dong_id: contractId } } },
          { danh_sach_ban_pdf: { some: { hop_dong_id: contractId } } },
          { loai_tep: { in: ["KY_NHAY", "BAN_KY"] }, loai_mime: "application/pdf", phien_ban_da_duyet: {
            hop_dong_id: contractId, company_id: user.companyId, danh_sach_luot_xu_ly: { some: {
              buoc: "CHO_KY_NHAY", vai_tro: "NGUOI_LAP", trang_thai: "DA_XU_LY", quyet_dinh: "KY_NHAY",
            } },
          } }],
      } });
      const file = preview && row?.loai_mime === contractWordType
        ? (await getContractFilePair(tx, contractId, user.companyId, fileId)).pdf : row;
      const versionId = file?.loai_mime === "application/pdf" && !["KY_NHAY", "BAN_KY"].includes(file.loai_tep)
        ? await negotiationPdfVersion(tx, user.companyId, contractId, file.id) : null;
      return { file, versionId };
    }, { isolationLevel: "RepeatableRead" });
    if (!file || (preview && file.loai_mime !== "application/pdf")) return denied();
    const source = await readContractBytes(file);
    const origin = requestOrigin(request.headers, request.url);
    let bytes = source;
    let warning = "";
    if (versionId) {
      try {
        if (!origin) throw new ContractPdfQrError("Không xác định được địa chỉ ERP để tạo QR.");
        bytes = await negotiationPdf(source, origin, contractId, versionId, file.id);
        if (bytes === source) warning = "PDF có trường chữ ký. ERP giữ nguyên tệp và không chèn QR.";
      } catch (error) {
        if (!(error instanceof ContractPdfQrError)) throw error;
        // Thiếu lề không được làm mất quyền đọc/tải bản đã lưu.
        warning = error.message + " ERP giữ nguyên tệp.";
      }
    }
    const filename = encodeURIComponent(file.ten_tep_goc).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16));
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": file.loai_mime, "Content-Length": String(bytes.length),
      ...(warning && { "X-Contract-QR-Warning": encodeURIComponent(warning) }),
      "Content-Disposition": `${preview ? "inline" : "attachment"}; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin", "Content-Security-Policy": "frame-ancestors 'self'",
    } });
  } catch { return denied(); }
}
