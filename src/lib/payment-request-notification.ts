import type { Prisma } from "@prisma/client";
import {
  paymentGrants,
  paymentStatusLabels,
  type PaymentRequestStatus,
} from "./payment-request";

export async function notifyPaymentStage(
  tx: Prisma.TransactionClient,
  companyId: number,
  record: {
    id: number;
    tai_khoan_lap_id: number;
    phong_ban: { nguoi_phu_trach_id: number | null } | null;
  },
  next: PaymentRequestStatus,
) {
  const recipient: Prisma.tai_khoanWhereInput = {};
  if (next === "BO_SUNG" || next === "DA_DUYET")
    recipient.id = record.tai_khoan_lap_id;
  else {
    recipient.id = { not: record.tai_khoan_lap_id };
    if (next === "TRUONG_PHONG")
      recipient.employee_id = record.phong_ban?.nguoi_phu_trach_id ?? -1;
    else if (next in paymentGrants)
      recipient.danh_sach_vai_tro = {
        some: {
          vai_tro: {
            company_id: companyId,
            danh_sach_quyen: {
              some: {
                quyen: {
                  phan_he: paymentGrants[next as keyof typeof paymentGrants],
                  hanh_dong: "MANAGE",
                  pham_vi: "ALL",
                },
              },
            },
          },
        },
      };
    else throw Error("Bước xử lý không hợp lệ.");
  }
  const accounts = await tx.tai_khoan.findMany({
    where: {
      ...recipient,
      company_id: companyId,
      cho_phep_dang_nhap: true,
      nhan_su: { tinh_trang_lam_viec: { not: "LEFT" } },
    },
    select: { id: true },
  });
  if (!accounts.length && next !== "BO_SUNG" && next !== "DA_DUYET")
    return (
      "Chưa có người xử lý cho bước “" +
      paymentStatusLabels[next] +
      "”. Kiểm tra người phụ trách phòng và quyền duyệt."
    );
  // A new receipt needs a new ID for the bell cursor when a request returns to the same reviewer.
  const ids = accounts.map((a) => a.id);
  await tx.thong_bao_cong_viec.deleteMany({
    where: {
      company_id: companyId,
      de_nghi_ke_toan_id: record.id,
      tai_khoan_nhan_id: { in: ids },
    },
  });
  if (ids.length)
    await tx.thong_bao_cong_viec.createMany({
      data: ids.map((id) => ({
        company_id: companyId,
        de_nghi_ke_toan_id: record.id,
        tai_khoan_nhan_id: id,
        loai: "DE_NGHI_THANH_TOAN" as const,
      })),
    });
}
