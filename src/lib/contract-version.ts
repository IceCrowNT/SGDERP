import type { Prisma } from "@prisma/client";
import { contractFileName, contractWordType, finalRoleLabels, versionFileName, versionStage } from "./contract";
import { managerLabels } from "./contract-approval";

// Lượt đầu của từng phiên bản xác định giai đoạn tạo bản, kể cả khi mở lại lịch sử.
export const firstVersionTurn = {
  orderBy: { id: "asc" }, take: 1, select: { buoc: true },
} satisfies Prisma.luot_xu_ly_hop_dongFindManyArgs;

const roles: Record<string, string> = { ...managerLabels, ...finalRoleLabels };

// Bản cấp mang tên nguồn đã sửa. Vai trò chỉ duyệt hoặc đang nhận lượt
// không phải là tác giả của nội dung vừa được bàn giao.
export type ReviewOrigin = { role: string | null; merged: boolean };
export function reviewOrigin(previousRole: string | undefined, edits: readonly {turnId: number | null; role?: string}[],
  ownTurnId?: number): ReviewOrigin {
  const last = edits.findLast(edit => edit.turnId !== ownTurnId && !!edit.role);
  return { role: last?.role ?? previousRole ?? null, merged: !!previousRole && !!last };
}

function roleStage(role: string) {
  return role.normalize("NFD").replace(/\p{M}/gu, "").replaceAll(" ", "-").toLowerCase()
    .replace(/^./, c => c.toUpperCase());
}

type VersionInput = {
  original: string;
  version: number;
  firstStep?: string;
  review?: ReviewOrigin & { ownRole?: string; draft?: boolean };
};

// Cùng một tệp có thể là bản sửa của lượt trước và bản chốt của phiên bản sau.
// Tên tải xuống phụ thuộc mục được chọn, không suy từ tên Word do người dùng nộp.
export function contractVersionInfo({ original, version, firstStep, review }: VersionInput) {
  const role = review?.role && Object.hasOwn(roles, review.role) ? roles[review.role] : undefined;
  const own = review?.ownRole && Object.hasOwn(roles, review.ownRole) ? roles[review.ownRole] : undefined;
  const source = versionStage(version, firstStep);
  let label = role ? "Bản " + role : source.label;
  let stage = role ? roleStage(role) : source.stage;
  if (own) {
    label += " · Có sửa của " + own;
    stage += "-Co-sua-" + roleStage(own);
  } else if (review?.merged) {
    label += " · Đã gộp chỉnh sửa";
    stage += "-Da-gop";
  }
  // Trạng thái nháp thuộc lượt xử lý, tệp đã bàn giao vẫn giữ cùng tên và nội dung.
  return {
    version, label, role, displayLabel: review?.draft ? label + " · Nháp" : label,
    wordName: review ? contractFileName(original, version, stage, "docx")
      : versionFileName(original, version, firstStep, contractWordType),
    pdfName: review ? contractFileName(original, version, stage, "pdf")
      : versionFileName(original, version, firstStep, "application/pdf"),
  };
}
