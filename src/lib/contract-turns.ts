import type { hop_dong, Prisma } from "@prisma/client";
import { openDeadline, type DeadlineSource } from "./contract-deadlines-server";
import type { SessionUser } from "./auth";
import { contractVersionName, type ContractScope, type ContractStatus } from "./contract";
import { ContractReviewError, expertReview, type ContractRecipient } from "./contract-approval";

type Tx = Prisma.TransactionClient;
export type Actor = SessionUser & { employeeId: number };
type RecordKey = { company_id: number; hop_dong_id: number };
export type Round = RecordKey & { phien_ban_id: number; dot_xu_ly: number };
export const key = (h: hop_dong): RecordKey => ({ company_id: h.company_id, hop_dong_id: h.id });

// Chuông và bản in chỉ cần các mốc tạo bản, không cần đọc nội dung hay ý kiến.
export const versionTurnFields = {
  where: { OR:[{buoc:"THUONG_THAO"},{buoc:"THAM_DINH_LAI",quyet_dinh:"DONG_Y"}] },
  select: { buoc:true,dot_xu_ly:true,quyet_dinh: true, phien_ban: { select: { so_phien_ban: true } } },
  orderBy: { id: "asc" },
} satisfies Prisma.luot_xu_ly_hop_dongFindManyArgs;

export function submittedVersionName(h: {
  so_phien_ban_hien_tai: number;
  phien_ban_chot_muc_1: { so_phien_ban: number } | null;
  danh_sach_luot_xu_ly: Prisma.luot_xu_ly_hop_dongGetPayload<typeof versionTurnFields>[];
}, version = h.so_phien_ban_hien_tai) {
  return contractVersionName({
    version: h.so_phien_ban_hien_tai,
    levelOneVersion: h.phien_ban_chot_muc_1?.so_phien_ban ?? null,
    history: h.danh_sach_luot_xu_ly.map(t => ({ stepCode:t.buoc,round:t.dot_xu_ly,version: t.phien_ban.so_phien_ban, outcomeCode: t.quyet_dinh ?? "" })),
  }, version);
}

export async function audit(
  tx: Tx,
  user: Actor,
  h: hop_dong,
  action: string,
  message: string,
  details: Prisma.InputJsonObject,
) {
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: h.company_id,
      account_id: user.userId,
      ten_dang_nhap: user.username,
      ho_ten: user.fullName,
      phan_he: "CONTRACT",
      hanh_dong: action,
      doi_tuong_id: String(h.id),
      ten_doi_tuong: h.ma,
      mo_ta: message,
      du_lieu_moi: details,
    },
  });
}

export const outcome = (user: Actor, decision: string, requestId: string, note?: string) => ({
  trang_thai: "DA_XU_LY",
  quyet_dinh: decision,
  ly_do: note || null,
  ket_thuc_luc: new Date(),
  tai_khoan_thuc_hien_id: user.userId,
  nhan_su_thuc_hien_id: user.employeeId,
  ma_yeu_cau: requestId,
});

export async function openRole(
  tx: Tx,
  user: Actor,
  round: Round,
  step: ContractStatus,
  role: string,
  recipients: ContractRecipient[],
  shared: boolean,
  scope?: ContractScope,
  source?: DeadlineSource,
) {
  if (!recipients.length) throw new ContractReviewError("Chưa có người nhận lượt xử lý.");
  const deadlineId = await openDeadline(tx, round, step, role, recipients[0].employee, source);
  // Khi giao lại, ngày tạo mặc định của PostgreSQL là đầu giao dịch, có thể trước lúc chờ khóa.
  const reassignedAt = source && "reuse" in source ? new Date() : undefined;
  await tx.luot_xu_ly_hop_dong.createMany({
    data: recipients.map((r) => ({
      ...round,
      buoc: step,
      han_xu_ly_id: deadlineId,
      created_at: reassignedAt,
      vai_tro: role,
      pham_vi_tham_dinh_lai: scope,
      tai_khoan_giao_id: user.userId,
      tai_khoan_nhan_id: r.account,
      nhan_su_nhan_id: r.employee,
      trang_thai: shared ? "CHO_NHOM" : "CHO_XU_LY",
    })),
  });
  return deadlineId;
}

// Một chuông cho mỗi tài khoản, kể cả khi người nhận có hai phiếu.
// Khi một nhánh chuyển cấp, giữ trạng thái đã đọc của những nhánh không đổi.
export async function setStep(
  tx: Tx,
  h: hop_dong,
  round: Round,
  version: number,
  step: ContractStatus,
  pending: number[],
  newlyAssigned: number[] = pending,
) {
  await tx.hop_dong.update({
    where: { id: h.id, company_id: h.company_id, phien_ban_ghi: h.phien_ban_ghi },
    data: {
      trang_thai: step,
      phien_ban_chot_muc_1_id:
        step === "THUONG_THAO" && !h.phien_ban_chot_muc_1_id ? round.phien_ban_id : undefined,
      so_phien_ban_hien_tai: version,
      dot_xu_ly: round.dot_xu_ly,
      phien_ban_ghi: { increment: 1 },
    },
  });
  // Chỉ đóng hạn sau khi đã ghi đủ lượt thay thế và các phiếu còn chờ.
  await tx.han_xu_ly_hop_dong.updateMany({
    where: {
      ...key(h), ket_thuc_luc: null,
      danh_sach_luot: { none: { trang_thai: { in: ["CHO_NHOM", "CHO_XU_LY"] }, ket_thuc_luc: null } },
    },
    data: { ket_thuc_luc: new Date() },
  });
  await syncPendingNotices(tx, h, pending, newlyAssigned);
}

export async function syncPendingNotices(tx: Tx, h: hop_dong, pending: number[], newlyAssigned: number[]) {
  const accounts = [...new Set(pending)];
  await tx.thong_bao_cong_viec.deleteMany({
    where: {
      ...key(h),
      bao_cao_doi_chieu_id: null,
      OR: [{ tai_khoan_nhan_id: { notIn: accounts } }, { tai_khoan_nhan_id: { in: newlyAssigned } }],
    },
  });
  await tx.thong_bao_cong_viec.createMany({
    data: accounts.map((account) => ({ ...key(h), loai: "HOP_DONG" as const, tai_khoan_nhan_id: account })),
    skipDuplicates: true,
  });
}

export async function openStep(
  tx: Tx,
  user: Actor,
  h: hop_dong,
  round: Round,
  version: number,
  step: ContractStatus,
  role: string,
  recipients: ContractRecipient[],
  shared = expertReview(step),
  source?: DeadlineSource,
) {
  await openRole(tx, user, round, step, role, recipients, shared, undefined, source);
  await setStep(
    tx,
    h,
    round,
    version,
    step,
    recipients.map((r) => r.account),
  );
}
