import type { Prisma } from "@prisma/client";
import { hasPermission, type SessionUser } from "@/lib/auth";
import { paymentGrants } from "./payment-request";
import { canWorkflow, workflowRecordScope } from "./workflow-access";

export const paymentSopScope = {
  OR: [{sop_id: null}, {sop: {loai_nghiep_vu: "THANH_TOAN"}}],
} satisfies Prisma.de_nghi_ke_toanWhereInput;

export function availablePaymentProposals(
  session: SessionUser,
): Prisma.ho_so_quy_trinhWhereInput {
  return {
    ...workflowRecordScope(session),
    trang_thai: "COMPLETED",
    ...(!canWorkflow(session.workflowActions) && { id: -1 }),
  };
}

export function pendingPaymentReview(
  session: SessionUser,
): Prisma.de_nghi_ke_toanWhereInput {
  const stages = Object.entries(paymentGrants)
    .filter(([, grant]) => hasPermission(session, grant, "MANAGE"))
    .map(([stage]) => stage);
  return {
    company_id: session.companyId,
    OR: [
      { trang_thai: { in: stages } },
      {
        trang_thai: "TRUONG_PHONG",
        phong_ban: { nguoi_phu_trach_id: session.employeeId ?? -1 },
      },
    ],
  };
}

// Phiếu đã trả bổ sung và phiếu gửi trực tiếp theo luồng cũ đều đã được trình.
export const submittedPaymentScope = {
  trang_thai: { not: "NHAP" },
} satisfies Prisma.de_nghi_ke_toanWhereInput;

export function personalPaymentRequest(
  session: SessionUser,
): Prisma.de_nghi_ke_toanWhereInput {
  return {
    company_id: session.companyId,
    AND: [paymentSopScope],
    OR: [
      { tai_khoan_lap_id: session.userId },
      pendingPaymentReview(session),
      { trang_thai: { notIn: ["NHAP","BO_SUNG"] }, lich_su_duyet: { some: { tai_khoan_id: session.userId } } },
      // Người đã trả phiếu giữ quyền đọc từ liên kết cũ trong thời gian người lập bổ sung.
      { trang_thai: "BO_SUNG", lich_su_duyet: { some: { tai_khoan_id: session.userId, quyet_dinh: "RETURN" } } },
      ...(hasPermission(session, "ACCOUNTING_REQUEST")
        ? [{ trang_thai: "CHO_KIEM_TRA" }]
        : []),
    ],
  };
}

export function readablePaymentRequest(session: SessionUser): Prisma.de_nghi_ke_toanWhereInput {
  if (!hasPermission(session, "PAYMENT_VIEW_ALL")) return personalPaymentRequest(session);
  return {
    company_id: session.companyId,
    AND: [paymentSopScope],
    OR: [{ tai_khoan_lap_id: session.userId }, submittedPaymentScope],
  };
}
