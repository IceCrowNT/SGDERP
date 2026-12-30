import type { CheDoNghiemThuCongViec, TrangThaiCongViecHoTro } from "@prisma/client";
import type { AnnualStatus } from "./annual-plan";
import { paymentSigners, type PaymentRequestStatus } from "./payment-request";
import { stepProgress } from "./shared/step-progress";

export function taskProgress(status: TrangThaiCongViecHoTro, acceptance: CheDoNghiemThuCongViec) {
  const total = acceptance === "KHONG_CAN" ? 3 : 4;
  // Gửi, nhận, báo xong và nghiệm thu nếu có. Bổ sung phải làm lại phần báo xong.
  switch (status) {
    case "CHO_NHAN": return stepProgress(1, total);
    case "DANG_THUC_HIEN":
    case "CAN_BO_SUNG": return stepProgress(2, total);
    case "CHO_NGHIEM_THU": return total === 4 ? stepProgress(3, total) : null;
    case "HOAN_THANH": return stepProgress(total, total);
    default: return null;
  }
}

export function paymentProgress(status: PaymentRequestStatus, submissionCount: number, financeApprovals: { lan_trinh: number }[]) {
  // Dùng cùng danh sách ký với phiếu in, kể cả phiếu cũ không có Giám đốc tài chính.
  const decisions = financeApprovals.map(d => ({ round: d.lan_trinh, step: "GIAM_DOC_TAI_CHINH", decision: "APPROVE" }));
  const steps = paymentSigners({ status, submissionCount, decisions });
  const done = status === "DA_DUYET" ? steps.length : status === "BO_SUNG" ? 0 : steps.findIndex(([step]) => step === status);
  return stepProgress(done, steps.length);
}

export function planProgress(status: AnnualStatus | null) {
  // Mỗi đầu việc có hai mốc là bắt đầu và hoàn thành. Không dùng điểm kế hoạch làm phần trăm.
  return stepProgress(status === "HOAN_THANH" ? 2 : status === "DANG_THUC_HIEN" ? 1 : 0, 2);
}
