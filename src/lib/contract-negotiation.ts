import type { Prisma } from "@prisma/client";
import {
  approvalManagers,
  ContractReviewError,
  legalRecipients,
  recipientsByGrant,
  type ContractRecipient,
} from "./contract-approval";
import {
  finalRoleLabels,
  type ContractPhase4,
  type ContractReviewRole,
  type ContractScope,
} from "./contract";

type Tx = Prisma.TransactionClient;
type Dossier = {
  id: number;
  company_id: number;
  tai_khoan_lap_id: number;
  nhan_su_lap_id: number;
  trang_thai: string;
  dot_xu_ly: number;
  so_phien_ban_hien_tai: number;
};
type Expert = Exclude<ContractReviewRole, "TRUONG_PHONG">;
export const expertRoles = ["PHAP_CHE", "KE_TOAN_TRUONG", "TRUONG_PHONG_KE_TOAN"] as const;
export const finalRoles = ["TRUONG_PHONG", ...expertRoles] as const;
const grants = {
  PHAP_CHE: "LEGAL_REVIEW",
  KE_TOAN_TRUONG: "CHIEF_APPROVE",
  TRUONG_PHONG_KE_TOAN: "ACCOUNTING_APPROVE",
} as const;
export const inParallelReview = (step: string) => step === "THAM_DINH_LAI" || step === "DUYET_DONG_THOI";
export function reviewScope(value: string | null) {
  return value === "PHAP_CHE" || value === "KE_TOAN" || value === "CA_HAI" ? value : null;
}
export function rolesInScope(scope: ContractScope): Expert[] {
  return expertRoles.filter((role) => (role === "PHAP_CHE" ? scope !== "KE_TOAN" : scope !== "PHAP_CHE"));
}

type NamedRecipient = ContractRecipient & { role: ContractReviewRole; name: string; auto: boolean };

// Chỉ lấy người trực tiếp đồng ý ở lần thẩm định gần nhất của từng vai trò.
// Không lấy phiếu đồng duyệt cũ, người chỉ được giao xem hay người từng giao việc.
async function latestExpert(tx: Tx, h: Dossier, role: Expert): Promise<NamedRecipient | null> {
  const last = await tx.luot_xu_ly_hop_dong.findFirst({
    where: {
      company_id: h.company_id,
      hop_dong_id: h.id,
      vai_tro: role,
      trang_thai: "DA_XU_LY",
      quyet_dinh: "DONG_Y",
      buoc: { in: [role === "PHAP_CHE" ? "THAM_DINH_PHAP_CHE" : role, "THAM_DINH_LAI"] },
      dot_xu_ly: { lte: h.dot_xu_ly },
      phien_ban: { so_phien_ban: { lte: h.so_phien_ban_hien_tai } },
    },
    orderBy: [{ dot_xu_ly: "desc" }, { id: "desc" }],
    select: {
      tai_khoan_nhan_id: true,
      nhan_su_nhan_id: true,
      tai_khoan_thuc_hien_id: true,
      nhan_su_thuc_hien_id: true,
      nhan_su_nhan: { select: { ho_ten: true } },
    },
  });
  if (
    !last ||
    last.tai_khoan_nhan_id !== last.tai_khoan_thuc_hien_id ||
    last.nhan_su_nhan_id !== last.nhan_su_thuc_hien_id
  )
    return null;
  const allowed = await recipientsByGrant(tx, h.company_id, [grants[role]], last.tai_khoan_nhan_id);
  const exact = allowed.find((person) => person.employee === last.nhan_su_nhan_id);
  return exact ? { ...exact, role, name: last.nhan_su_nhan.ho_ten, auto: false } : null;
}

export async function reassessmentRecipients(tx: Tx, h: Dossier, role: Expert) {
  const last = await latestExpert(tx, h, role);
  if (last) return { recipients: [last], shared: false };
  const recipients =
    role === "PHAP_CHE"
      ? await legalRecipients(tx, h.company_id)
      : await recipientsByGrant(tx, h.company_id, [grants[role]]);
  if (!recipients.length)
    throw new ContractReviewError(
      "Chưa có người đủ quyền nhận thẩm định lại ở cấp " + finalRoleLabels[role] + ".",
    );
  return { recipients, shared: true };
}

export async function finalRecipients(tx: Tx, h: Dossier): Promise<NamedRecipient[]> {
  const [manager] = await approvalManagers(tx, h, true);
  const result: NamedRecipient[] = [{ ...manager, role: "TRUONG_PHONG" }];
  for (const role of expertRoles) {
    const person = await latestExpert(tx, h, role);
    if (!person)
      throw new ContractReviewError(
        "Người kết luận " +
          finalRoleLabels[role] +
          " không còn đủ điều kiện đồng duyệt. Hãy liên hệ quản trị viên để kiểm tra nhân sự và quyền duyệt.",
      );
    result.push(person);
  }
  return result;
}

export async function needsReassessment(tx: Tx, h: Dossier) {
  return !!(await tx.luot_xu_ly_hop_dong.findFirst({
    where: {
      company_id: h.company_id,
      hop_dong_id: h.id,
      // Chốt bản đi thương thảo trong cùng đợt không xóa yêu cầu sửa đã nhận.
      dot_xu_ly: h.dot_xu_ly,
      buoc: { in: ["THAM_DINH_LAI", "DUYET_DONG_THOI"] },
      trang_thai: "DA_XU_LY",
      quyet_dinh: "YEU_CAU_SUA",
    },
    select: { id: true },
  }));
}

export const parallelVoteFields = {
  vai_tro: true,
  pham_vi_tham_dinh_lai: true,
  trang_thai: true,
  quyet_dinh: true,
  tai_khoan_nhan_id: true,
  nhan_su_nhan_id: true,
  tai_khoan_thuc_hien_id: true,
  nhan_su_thuc_hien_id: true,
} satisfies Prisma.luot_xu_ly_hop_dongSelect;

export function assertParallelVotes(
  h: Dossier,
  turns: Prisma.luot_xu_ly_hop_dongGetPayload<{ select: typeof parallelVoteFields }>[],
  scope: ContractScope | null,
) {
  // Không cộng số người hoặc dùng lại kết luận của đợt khác, kể cả trên cùng một tệp.
  const roles = scope ? rolesInScope(scope) : finalRoles;
  const complete =
    turns.length === roles.length &&
    roles.every((role) =>
      turns.some(
        (t) =>
          t.trang_thai === "DA_XU_LY" &&
          t.vai_tro === role &&
          t.pham_vi_tham_dinh_lai === scope &&
          t.tai_khoan_thuc_hien_id === t.tai_khoan_nhan_id &&
          t.nhan_su_thuc_hien_id === t.nhan_su_nhan_id &&
          (t.quyet_dinh === "DONG_Y" ||
            (role === "TRUONG_PHONG" &&
              t.quyet_dinh === "TU_DUYET" &&
              t.tai_khoan_nhan_id === h.tai_khoan_lap_id &&
              t.nhan_su_nhan_id === h.nhan_su_lap_id)),
      ),
    );
  if (!complete) throw new ContractReviewError("Chưa đủ kết luận hợp lệ trên cùng phiên bản và đợt xử lý.");
}

export async function negotiationView(
  tx: Tx,
  h: Dossier,
  pending: ReadonlySet<number>,
  changed: boolean,
  versionId: number,
): Promise<ContractPhase4> {
  const view: ContractPhase4 = { changed, required: false, finalIssue: null, scope: null, turns: [] };
  if (h.trang_thai === "THUONG_THAO") {
    view.required = await needsReassessment(tx, h);
    try {
      const recipients = await finalRecipients(tx, h);
      view.turns = recipients.map(({ role, name, auto }) => ({
        id: 0,
        role,
        name,
        mine: false,
        label: finalRoleLabels[role],
        state: auto ? "auto" : "pending",
      }));
    } catch (e) {
      if (!(e instanceof ContractReviewError)) throw e;
      view.finalIssue = e.message;
    }
    return view;
  }
  // Sau phiếu cuối, vẫn cho xem đủ 4/4 của chính đợt đã chuyển ký.
  const turns = await tx.luot_xu_ly_hop_dong.findMany({
    where: {
      company_id: h.company_id,
      hop_dong_id: h.id,
      phien_ban_id: versionId,
      dot_xu_ly: h.dot_xu_ly,
      buoc: inParallelReview(h.trang_thai) ? h.trang_thai : "DUYET_DONG_THOI",
      trang_thai: { in: ["CHO_XU_LY", "CHO_NHOM", "DA_XU_LY", "DA_HUY"] },
    },
    select: {
      id: true,
      vai_tro: true,
      quyet_dinh: true,
      trang_thai: true,
      pham_vi_tham_dinh_lai: true,
      nhan_su_nhan: { select: { ho_ten: true } },
    },
    orderBy: { id: "asc" },
  });
  view.scope = reviewScope(turns[0]?.pham_vi_tham_dinh_lai);
  for (const role of finalRoles) {
    const turn =
      turns.find((t) => t.vai_tro === role && pending.has(t.id)) ?? turns.find((t) => t.vai_tro === role);
    if (!turn) continue;
    const label = finalRoleLabels[role];
    view.turns.push({
      id: turn.id,
      role,
      label,
      mine: pending.has(turn.id),
      name: turn.trang_thai === "CHO_NHOM" ? "Nhóm " + label : turn.nhan_su_nhan.ho_ten,
      state:
        turn.quyet_dinh === "TU_DUYET"
          ? "auto"
          : turn.quyet_dinh === "DONG_Y"
            ? "approved"
            : turn.quyet_dinh === "YEU_CAU_SUA"
              ? "returned"
              : turn.trang_thai === "DA_HUY"
                ? "cancelled"
                : "pending",
    });
  }
  return view;
}
