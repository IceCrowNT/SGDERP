import type { hop_dong } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import type { ContractAttachment } from "@/lib/contract";

// Chỉ bản nháp ban đầu chưa có phiếu xử lý. Mỗi lần trả lại có phiếu riêng.
export function attachmentTurn(
  user: SessionUser,
  contract: Pick<hop_dong, "trang_thai" | "nhan_su_lap_id" | "tai_khoan_lap_id">,
  pending: Set<number>,
): number | undefined {
  if (!user.employeeId || !user.isActiveEmployee || contract.trang_thai === "DUYET_DONG_THOI") return;
  if (contract.trang_thai === "NHAP") {
    if (user.departmentId && user.contractActions?.includes("CREATE") &&
      contract.nhan_su_lap_id === user.employeeId && contract.tai_khoan_lap_id === user.userId) return 0;
    return;
  }
  if (pending.size) return Math.min(...pending);
}

export function attachmentPreview(mime: string, pdfId: number | null): ContractAttachment["preview"] {
  if (mime === "image/jpeg" || mime === "image/png") return "image";
  return mime === "application/pdf" || pdfId ? "pdf" : null;
}
