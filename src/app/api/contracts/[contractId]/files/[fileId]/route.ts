import { reviewedContent, renderContractChanges } from "@/lib/contract-review-copy";
import { expertReview, internalReview } from "@/lib/contract-approval";
import { z } from "zod";
import { legalFileAccess } from "@/lib/contract-legal-state";
import { getSession } from "@/lib/auth";
import { contractScopes, createdContracts } from "@/lib/contract-access";
import { attachmentPreview } from "@/lib/contract-attachments";
import { Prisma } from "@prisma/client";
import { contractWordType, firstContractFileName, firstVersionTurn, getContractFilePair, readContractBytes, readPreviewWarning } from "@/lib/contract-files";
import { contractFileName } from "@/lib/contract";
import { contractVersionInfo, reviewOrigin } from "@/lib/contract-version";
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
  const params = new URL(request.url).searchParams;
  const preview = params.get("preview") === "1";
  const merge = params.get("merge") === "1";
  try {
    const result = await db.$transaction(async tx => {
      const { all, pendingTurnIds } = await contractScopes(tx, user, contractId);
      const legalFile = await legalFileAccess(tx, {id:contractId,company_id:user.companyId}, pendingTurnIds, fileId, preview);
      // Bản thẩm định có thể dùng chung tệp với V tiếp theo. Chỉ nhận ngữ
      // cảnh đã được kiểm tra theo quyền, không nhận tên từ trình duyệt.
      const review = typeof legalFile === "object" ? legalFile : undefined;
      const reviewId = params.get("review");
      if (reviewId !== null && (!review || reviewId !== String(review.turnId))) return null;
      // Các bản nháp đã thay và chưa từng trình không được công khai qua ID đoán được.
      const row = await tx.tep_hop_dong.findFirst({ where: {
        id: fileId, company_id: user.companyId, hop_dong_id: contractId, hop_dong: all,
        OR: [...(legalFile ? [{id:fileId}] : []), { danh_sach_ho_so_lam_viec: { some: { id: contractId } }, OR: [
            { thay_doi_thuong_thao: { equals: Prisma.DbNull } },
            { hop_dong: createdContracts(user) },
          ] },
          { loai_tep: "TAI_LIEU_KEM", go_luc: null },
          { danh_sach_ban_nguon: { some: { hop_dong_id: contractId } } },
          { danh_sach_ban_pdf: { some: { hop_dong_id: contractId } } },
          { loai_tep: { in: ["KY_NHAY", "BAN_KY"] }, loai_mime: "application/pdf", phien_ban_da_duyet: {
            hop_dong_id: contractId, company_id: user.companyId, danh_sach_luot_xu_ly: { some: {
              buoc: "CHO_KY_NHAY", vai_tro: "NGUOI_LAP", trang_thai: "DA_XU_LY", quyet_dinh: "KY_NHAY",
            } },
          } }],
      } });
      if (merge) {
        const revision = paramId.safeParse(params.get("revision"));
        const turnId = [...pendingTurnIds][0];
        if (!revision.success || !turnId || preview || row?.loai_mime !== contractWordType) return null;
        const h = await tx.hop_dong.findFirst({where:{id:contractId,company_id:user.companyId,phien_ban_ghi:revision.data}});
        if (!h || !(internalReview(h.trang_thai) || expertReview(h.trang_thai) ||
          h.trang_thai==="THAM_DINH_LAI" || h.trang_thai==="THUONG_THAO")) return null;
        const content = await reviewedContent(tx,h,turnId);
        if (content.source.id!==fileId) return null;
        const original = await firstContractFileName(tx, user.companyId, contractId);
        const name = h.trang_thai === "THUONG_THAO"
          ? contractFileName(original,h.so_phien_ban_hien_tai,"Dang-thuong-thao","docx")
          : contractVersionInfo({original,version:h.so_phien_ban_hien_tai,firstStep:content.naming.firstStep,
              review:reviewOrigin(content.naming.previousRole,content.naming.edits)}).wordName;
        return {file:row,versionId:null,content,name};
      }
      if (row?.loai_tep === "TAI_LIEU_KEM") {
        // Chỉ mở bản PDF qua tệp gốc còn hiệu lực trong chính hồ sơ này.
        if (row.go_luc || (preview && !attachmentPreview(row.loai_mime, row.tep_xem_truoc_id)))
          return { file: null, versionId: null };
        const file = preview && row.tep_xem_truoc_id ? await tx.tep_hop_dong.findFirst({ where: {
          id: row.tep_xem_truoc_id, company_id: user.companyId, hop_dong_id: contractId,
          loai_tep: "PDF_TAI_LIEU_KEM", loai_mime: "application/pdf",
        } }) : row;
        return { file, versionId: null };
      }
      const file = preview && row?.loai_mime === contractWordType
        ? (await getContractFilePair(tx, contractId, user.companyId, fileId)).pdf : row;
      const versionId = file?.loai_mime === "application/pdf" && !["KY_NHAY", "BAN_KY"].includes(file.loai_tep)
        ? await negotiationPdfVersion(tx, user.companyId, contractId, file.id) : null;
      if (file && (file.loai_tep === "LAM_VIEC" || file.loai_tep === "PDF_TRINH")) {
        const reviewName = file.loai_mime === contractWordType ? review?.info?.wordName : review?.info?.pdfName;
        if (reviewId && reviewName) return { file, versionId, name: reviewName };
        const version = await tx.phien_ban_hop_dong.findFirst({
          where: { company_id: user.companyId, hop_dong_id: contractId,
            OR: [{ tep_nguon_id: file.id }, { tep_pdf_id: file.id }] },
          select: { so_phien_ban: true, danh_sach_luot_xu_ly: firstVersionTurn },
        });
        if (version) {
          const original = await firstContractFileName(tx, user.companyId, contractId);
          const info = contractVersionInfo({original,version:version.so_phien_ban,
            firstStep:version.danh_sach_luot_xu_ly[0]?.buoc});
          return {file, versionId, name:file.loai_mime === contractWordType ? info.wordName : info.pdfName};
        }
        if (reviewName) return {file,versionId,name:reviewName};
      }
      return { file, versionId };
    }, { isolationLevel: "RepeatableRead" });
    if (!result) return denied();
    const {file,versionId}=result;
    if (!file || (preview && file.loai_mime !== "application/pdf" &&
      !(file.loai_tep === "TAI_LIEU_KEM" && attachmentPreview(file.loai_mime, null) === "image"))) return denied();
    // Ghép vào bộ nhớ khi tải, không lưu thêm Word hoặc tạo PDF.
    const source = "content" in result && result.content?.edits.length
      ? await renderContractChanges(result.content,"THUONG_THAO") : await readContractBytes(file);
    const origin = requestOrigin(request.headers, request.url);
    const code = file.loai_mime === "application/pdf" ? await readPreviewWarning(file.khoa_luu_tru) : undefined;
    const previewWarning = code && (await import("@/lib/contract-preview-layout")).previewWarnings[code];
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
    const filename = encodeURIComponent(result.name ?? file.ten_tep_goc).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16));
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": file.loai_mime, "Content-Length": String(bytes.length),
      ...(warning && { "X-Contract-QR-Warning": encodeURIComponent(warning) }),
      ...(previewWarning && { "X-Contract-Preview-Warning": encodeURIComponent(previewWarning) }),
      "Content-Disposition": `${preview ? "inline" : "attachment"}; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin", "Content-Security-Policy": "frame-ancestors 'self'",
    } });
  } catch { return denied(); }
}
