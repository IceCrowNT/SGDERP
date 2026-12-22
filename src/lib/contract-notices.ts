import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { ContractReviewError } from "./contract-approval";
import { expertRoles } from "./contract-negotiation";

const approvedExpert = {
  buoc: "DUYET_DONG_THOI",
  trang_thai: "DA_XU_LY",
  quyet_dinh: "DONG_Y",
  vai_tro: { in: [...expertRoles] },
} satisfies Prisma.luot_xu_ly_hop_dongWhereInput;

// Chạy trong giao dịch đã khóa hồ sơ và lưu báo cáo có sai khác.
// Chỉ lấy người đồng duyệt bản đã ký, kể cả khi quyền duyệt về sau thay đổi.
export async function notifyContractDifferences(
  tx: Prisma.TransactionClient,
  contractId: number,
  versionId: number,
  round: number,
  reportId: number,
) {
  const report = await tx.tep_hop_dong.findFirst({
    where: {
      id: reportId, hop_dong_id: contractId, loai_tep: "BAO_CAO_DOI_CHIEU",
      phien_ban_da_duyet_id: versionId, hop_dong: { dot_xu_ly: round },
    },
    select: {
      company_id: true,
      phien_ban_da_duyet: { select: {
        danh_sach_luot_xu_ly: {
          where: { ...approvedExpert, dot_xu_ly: round },
          select: {
            tai_khoan_thuc_hien_id: true, nhan_su_thuc_hien_id: true,
            tai_khoan_thuc_hien: { select: { employee_id: true } },
          },
        },
      } },
    },
  });
  if (!report?.phien_ban_da_duyet)
    throw new ContractReviewError("Báo cáo không khớp với bản hợp đồng và đợt đã duyệt.");

  // Một người có thể giữ hai phiếu Kế toán. Bỏ qua tài khoản đã đổi chủ.
  const accounts = new Set<number>();
  for (const vote of report.phien_ban_da_duyet.danh_sach_luot_xu_ly) {
    if (vote.tai_khoan_thuc_hien_id && vote.nhan_su_thuc_hien_id &&
        vote.tai_khoan_thuc_hien?.employee_id === vote.nhan_su_thuc_hien_id)
      accounts.add(vote.tai_khoan_thuc_hien_id);
  }
  return tx.thong_bao_cong_viec.createMany({
    data: [...accounts].map(account => ({
      company_id: report.company_id, hop_dong_id: contractId, loai: "HOP_DONG" as const,
      bao_cao_doi_chieu_id: reportId, tai_khoan_nhan_id: account,
    })),
    skipDuplicates: true,
  });
}

// Kiểm tra lại cặp tài khoản và nhân sự đã tham gia. Lượt đang chờ hoặc
// quyền đọc toàn công ty không cho người mới nhận chuông của người cũ.
export function differenceNoticeScope(session: SessionUser): Prisma.thong_bao_cong_viecWhereInput {
  return {
    bao_cao_doi_chieu: {
      company_id: session.companyId,
      loai_tep: "BAO_CAO_DOI_CHIEU",
      phien_ban_da_duyet: { danh_sach_luot_xu_ly: { some: {
        ...approvedExpert,
        tai_khoan_thuc_hien_id: session.userId,
        nhan_su_thuc_hien_id: session.employeeId ?? -1,
      } } },
    },
  };
}
