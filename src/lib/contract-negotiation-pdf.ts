import type { Prisma } from "@prisma/client";
import { contractVersionPath } from "./contract-link";
import { stampContractPdfQr } from "./contract-pdf-qr";
import { readNegotiationStage } from "./contract-suggestions";

// Chọn theo lượt của chính tệp, kể cả khi hồ sơ đã chuyển sang một bản mới hơn.
export async function negotiationPdfVersion(tx: Prisma.TransactionClient, companyId: number, contractId: number, pdfId: number) {
  const version = await tx.phien_ban_hop_dong.findFirst({
    where: { company_id: companyId, hop_dong_id: contractId, tep_pdf_id: pdfId },
    select: {
      id: true,
      danh_sach_luot_xu_ly: {
        where: { buoc: "THUONG_THAO", vai_tro: "NGUOI_LAP", OR: [
          { quyet_dinh: { in: ["XAC_NHAN_ON_DINH", "GUI_THAM_DINH_LAI"] } },
          { trang_thai: "CHO_XU_LY" },
        ] },
        orderBy: { id: "asc" }, take: 1, select: { quyet_dinh: true },
      },
      hop_dong: { select: { company_id: true, id: true, so_phien_ban_hien_tai: true, dot_xu_ly: true, tep_lam_viec_id: true } },
    },
  });
  const turn = version?.danh_sach_luot_xu_ly[0];
  if (!version || !turn) return null;
  // Trước khi xác nhận chỉnh sửa, PDF đang xem vẫn là bản gốc để đối chiếu.
  if (!turn.quyet_dinh) {
    const stage = await readNegotiationStage(tx, version.hop_dong);
    if (stage === "decide" || stage === "seal") return null;
  }
  return version.id;
}

// Ghi lại địa chỉ đã in để có thể so sánh khi người lập tải về rồi nhập lại
// ở một địa chỉ ERP khác. Dòng chú thích không cấp quyền hay xác nhận nội dung.
export async function negotiationPdf(bytes: Buffer, origin: string, contractId: number, versionId: number, fileId: number) {
  const url = new URL(contractVersionPath(contractId, versionId, fileId), origin).href;
  const stamped = await stampContractPdfQr(bytes, url);
  if (stamped.equals(bytes)) return bytes; // Giữ nguyên PDF đã ký.
  const end = stamped.lastIndexOf("startxref");
  if (end < 0) throw new Error("Thiếu chỉ mục PDF.");
  return Buffer.concat([stamped.subarray(0, end), Buffer.from(`%PC01-QR:${origin}\n`), stamped.subarray(end)]);
}

export function negotiationPdfOrigin(bytes: Buffer) {
  const match = /\n%PC01-QR:(https?:\/\/[^\s]{1,512})\nstartxref\n/.exec(bytes.subarray(-640).toString("latin1"));
  if (!match) return null;
  try {
    // Chỉ tái tạo QR trong bộ nhớ. Không truy cập URL trong tệp.
    const origin = new URL(match[1]).origin;
    return origin === match[1] ? origin : null;
  } catch {
    return null;
  }
}
