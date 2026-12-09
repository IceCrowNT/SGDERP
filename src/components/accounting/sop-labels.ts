import type { SopStep, SopType } from "@/lib/accounting-sop";

export const referenceLabels = {
  "Mã SOP": "Mã SOP",
  "SLA": "SLA xử lý",
  "File Import": "File import Omega",
  "TK Nợ": "TK Nợ",
  "TK Có": "TK Có",
} as const;

export const publishedTypeLabels = {
  THANH_TOAN: "Thanh toán", TAM_UNG: "Tạm ứng", HOAN_UNG: "Hoàn ứng",
  THU_HOI: "Thu hồi", CHI_BO_SUNG: "Chi bổ sung", NGHIEP_VU_KHAC: "Nghiệp vụ kế toán khác",
} satisfies Record<Exclude<SopType, "CHUA_PHAN_LOAI">, string>;
export const typeLabels: Record<SopType, string> = { CHUA_PHAN_LOAI: "Chưa phân loại", ...publishedTypeLabels };
export const stepLabels: Record<SopStep["action"], string> = {
  KIEM_TRA: "Kiểm tra", DUYET: "Duyệt", XAC_NHAN_TIEN: "Xác nhận thu/chi",
};
