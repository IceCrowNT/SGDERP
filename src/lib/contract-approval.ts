import type { ContractAction } from "@/lib/role-catalog";
import type { SessionUser } from "@/lib/auth";
import type { ContractDetailData } from "@/lib/contract";
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;
type Source = { id: number; company_id: number; nhan_su_lap_id: number; tai_khoan_lap_id: number };
export type ContractRecipient = { account: number; employee: number };
type Manager = ContractRecipient & {
  name: string;
  auto: boolean;
  role: "TRUONG_BO_PHAN" | "TRUONG_PHONG";
  step: "CHO_TRUONG_BO_PHAN" | "CHO_TRUONG_PHONG";
};

export class ContractReviewError extends Error {}

// Một chỗ kiểm tra điều kiện trình cho cả màn hình và thao tác máy chủ.
// Với Word, thao tác trình còn kiểm tra tệp PDF đã kết xuất và phiên lưu đã đóng.
export function contractSubmissionIssue(h: { ten: string; tep_lam_viec_id: number | null }) {
  if (!h.ten.trim()) return "Cần có tên hợp đồng trước khi trình.";
  if (!h.tep_lam_viec_id) return "Cần có bản PDF. Tải PDF lên hoặc chọn Word để ERP tạo bản PDF.";
  return null;
}

export const managerLabels = {
  TRUONG_BO_PHAN: "Trưởng bộ phận",
  TRUONG_PHONG: "Trưởng phòng",
  DUYET_KHDT: "Trưởng phòng KHĐT",
  DUYET_BQLDA: "Ban QLDA",
};
export const internalReview = (step: string) =>
  ["CHO_TRUONG_BO_PHAN", "CHO_TRUONG_PHONG", "CHO_DUYET_KHDT", "CHO_DUYET_BQLDA"].includes(step);
export const expertReview = (step: string) =>
  step === "THAM_DINH_PHAP_CHE" || step === "KE_TOAN_TRUONG" || step === "TRUONG_PHONG_KE_TOAN";

export function reviewRole(step: string) {
  switch (step) {
    case "CHO_TRUONG_BO_PHAN":
      return "TRUONG_BO_PHAN";
    case "CHO_TRUONG_PHONG":
      return "TRUONG_PHONG";
    case "CHO_DUYET_KHDT":
      return "DUYET_KHDT";
    case "CHO_DUYET_BQLDA":
      return "DUYET_BQLDA";
    case "THAM_DINH_PHAP_CHE":
      return "PHAP_CHE";
    case "KE_TOAN_TRUONG":
    case "TRUONG_PHONG_KE_TOAN":
      return step;
    case "BO_SUNG":
    case "THUONG_THAO":
    case "CHO_KY_NHAY":
      return "NGUOI_LAP";
  }
}

const active = (companyId: number): Prisma.tai_khoanWhereInput => ({
  company_id: companyId,
  cho_phep_dang_nhap: true,
  nhan_su: { company_id: companyId, tinh_trang_lam_viec: "ACTIVE" },
});

function hasContractGrant(companyId: number, action: ContractAction): Prisma.tai_khoanWhereInput {
  return {
    danh_sach_vai_tro: {
      some: {
        vai_tro: {
          company_id: companyId,
          danh_sach_quyen: { some: { quyen: { phan_he: "CONTRACT", hanh_dong: action, pham_vi: "ALL" } } },
        },
      },
    },
  };
}

// Đếm tài khoản khác đang bật, kể cả tài khoản quản trị không gắn nhân sự.
// Không trả tên hoặc thông tin người có quyền đọc toàn công ty về trình duyệt.
export function otherCompanyReaders(tx: Tx, companyId: number, authorId: number) {
  return tx.tai_khoan.count({
    where: {
      company_id: companyId,
      cho_phep_dang_nhap: true,
      id: { not: authorId },
      OR: [{ employee_id: null }, { nhan_su: { tinh_trang_lam_viec: { not: "LEFT" } } }],
      ...hasContractGrant(companyId, "READ_ALL"),
    },
  });
}

export async function recipientsByGrant(
  tx: Tx,
  companyId: number,
  grants: ContractAction[],
  accountId?: number,
): Promise<ContractRecipient[]> {
  const accounts = await tx.tai_khoan.findMany({
    where: {
      ...active(companyId),
      id: accountId,
      AND: grants.map((action) => hasContractGrant(companyId, action)),
    },
    select: { id: true, employee_id: true },
    orderBy: { id: "asc" },
  });
  return accounts.flatMap((a) => (a.employee_id ? [{ account: a.id, employee: a.employee_id }] : []));
}

// Cả hai quyền phải thuộc cùng một tài khoản, kể cả khi do hai vai trò khác nhau cấp.
export const legalRecipients = (tx: Tx, companyId: number) =>
  recipientsByGrant(tx, companyId, ["LEGAL_ASSIGN", "LEGAL_REVIEW"]);

export async function nextExpertStep(tx: Tx, h: Source & { trang_thai: string }) {
  switch (h.trang_thai) {
    case "THAM_DINH_PHAP_CHE":
      return {
        step: "KE_TOAN_TRUONG" as const,
        recipients: await recipientsByGrant(tx, h.company_id, ["CHIEF_APPROVE"]),
        issue: "Chưa có Kế toán trưởng đủ quyền nhận hợp đồng.",
      };
    case "KE_TOAN_TRUONG":
      return {
        step: "TRUONG_PHONG_KE_TOAN" as const,
        recipients: await recipientsByGrant(tx, h.company_id, ["ACCOUNTING_APPROVE"]),
        issue: "Chưa có Trưởng phòng Kế toán đủ quyền nhận hợp đồng.",
      };
    case "TRUONG_PHONG_KE_TOAN":
      return {
        step: "THUONG_THAO" as const,
        recipients: (await authorCanReceive(tx, h))
          ? [{ account: h.tai_khoan_lap_id, employee: h.nhan_su_lap_id }]
          : [],
        issue: "Tài khoản người lập không còn đủ điều kiện nhận thương thảo.",
      };
    default:
      throw new ContractReviewError("Hồ sơ không còn ở bước thẩm định.");
  }
}

type LegalSource = Source & { trang_thai: string; dot_xu_ly: number; so_phien_ban_hien_tai: number };

// Xem và ghi dùng cùng điều kiện. Người nhận đích danh không được chuyển tiếp lượt của người giao.
export async function legalAssignmentState(tx: Tx, user: SessionUser, h: LegalSource) {
  const unavailable = { canAssign: false, canRecall: false, turn: null, legalCandidates: [] };
  if (
    !["THAM_DINH_PHAP_CHE", "THAM_DINH_LAI"].includes(h.trang_thai) ||
    !user.employeeId ||
    !user.isActiveEmployee ||
    !user.contractActions?.includes("LEGAL_ASSIGN") ||
    !user.contractActions.includes("LEGAL_REVIEW")
  )
    return unavailable;
  const where = {
    company_id: h.company_id,
    hop_dong_id: h.id,
    dot_xu_ly: h.dot_xu_ly,
    buoc: h.trang_thai,
    vai_tro: "PHAP_CHE",
    phien_ban: { so_phien_ban: h.so_phien_ban_hien_tai },
  };
  const turn = await tx.luot_xu_ly_hop_dong.findFirst({
    where: {
      ...where,
      ket_thuc_luc: null,
      OR: [
        { trang_thai: "CHO_NHOM", tai_khoan_nhan_id: user.userId, nhan_su_nhan_id: user.employeeId },
        { trang_thai: "CHO_XU_LY", tai_khoan_giao_id: user.userId },
        ...(h.trang_thai === "THAM_DINH_LAI" ? [{
          trang_thai: "CHO_XU_LY", tai_khoan_nhan_id: user.userId, nhan_su_nhan_id: user.employeeId,
        }] : []),
      ],
    },
    select: {
      id: true,
      phien_ban_id: true,
      pham_vi_tham_dinh_lai: true,
      trang_thai: true,
      nhan_su_nhan_id: true,
      tai_khoan_nhan_id: true,
    },
  });
  if (!turn) return unavailable;
  if (turn.trang_thai === "CHO_XU_LY") {
    // Kiểm tra cả nhân sự đã giao để tài khoản đổi chủ không thể thu hồi lượt cũ.
    const last = await tx.luot_xu_ly_hop_dong.findFirst({
      where: { ...where, trang_thai: "DA_CHUYEN_GIAO" },
      orderBy: { id: "desc" },
      select: { tai_khoan_thuc_hien_id: true, nhan_su_thuc_hien_id: true },
    });
    // Lượt thẩm định lại có thể giao thẳng cho người đã kết luận mà chưa qua phân công.
    const direct = !last && h.trang_thai === "THAM_DINH_LAI" &&
      turn.tai_khoan_nhan_id === user.userId && turn.nhan_su_nhan_id === user.employeeId;
    if (!direct && (last?.tai_khoan_thuc_hien_id !== user.userId || last.nhan_su_thuc_hien_id !== user.employeeId))
      return unavailable;
  }
  const canAssign = turn.tai_khoan_nhan_id === user.userId && turn.nhan_su_nhan_id === user.employeeId;
  const accounts = await tx.tai_khoan.findMany({
    where: {
      ...active(h.company_id),
      ...hasContractGrant(h.company_id, "LEGAL_REVIEW"),
      employee_id: { notIn: [user.employeeId, turn.nhan_su_nhan_id] },
    },
    select: {
      id: true,
      ten_dang_nhap: true,
      nhan_su: { select: { id: true, ho_ten: true, phong_ban: { select: { ten_phong_ban: true } } } },
    },
    orderBy: [{ nhan_su: { ho_ten: "asc" } }, { id: "asc" }],
  });
  const legalCandidates: ContractDetailData["legalCandidates"] = accounts.flatMap((a) =>
    a.nhan_su
      ? [
          {
            accountId: a.id,
            employeeId: a.nhan_su.id,
            name: a.nhan_su.ho_ten,
            department: a.nhan_su.phong_ban?.ten_phong_ban ?? "",
            username: a.ten_dang_nhap,
          },
        ]
      : [],
  );
  return { canAssign, canRecall: !canAssign, turn, legalCandidates };
}

export async function authorCanReceive(tx: Tx, record: Source) {
  return Boolean(
    await tx.tai_khoan.findFirst({
      where: {
        ...active(record.company_id),
        id: record.tai_khoan_lap_id,
        employee_id: record.nhan_su_lap_id,
        ...hasContractGrant(record.company_id, "CREATE"),
      },
      select: { id: true },
    }),
  );
}

const unitFields = { company_id: true, parent_id: true, nguoi_phu_trach_id: true } as const;

// Dùng cùng dữ liệu khi xem trước, giao lượt và kiểm tra lại người đang đến lượt.
export const contractManagementFields = {
  company_id: true,
  department_id: true,
  nhan_su_lap_id: true,
  nhan_su_lap: { select: { department_id: true, quan_ly_truc_tiep_id: true } },
  phong_ban: { select: { ...unitFields, phong_ban_cha: { select: unitFields } } },
} satisfies Prisma.hop_dongSelect;

type Management = Prisma.hop_dongGetPayload<{ select: typeof contractManagementFields }>;

export function internalManagers(h: Management) {
  const unit = h.phong_ban;
  const parent = unit.phong_ban_cha;
  if (
    unit.company_id !== h.company_id ||
    (unit.parent_id !== null && (!parent || parent.company_id !== h.company_id || parent.parent_id !== null))
  )
    return null;

  // Ngoại lệ quản lý trực tiếp của HR chỉ áp dụng cho cấp trực tiếp của đơn vị lập hồ sơ.
  // Không lấy người quản lý ở đơn vị mới nếu nhân sự đã chuyển công tác.
  const author = h.nhan_su_lap_id;
  const direct = h.nhan_su_lap.department_id === h.department_id ? h.nhan_su_lap.quan_ly_truc_tiep_id : null;
  const first = unit.nguoi_phu_trach_id;
  const receive = first === author || direct === author ? first : (direct ?? first);
  return {
    TRUONG_BO_PHAN: parent ? receive : null,
    TRUONG_PHONG: parent ? parent.nguoi_phu_trach_id : receive,
  };
}

export async function approvalManagers(tx: Tx, h: Source, finalOnly = false): Promise<Manager[]> {
  const org = await tx.hop_dong.findUniqueOrThrow({
    where: { id: h.id, company_id: h.company_id },
    select: contractManagementFields,
  });
  const recipients = internalManagers(org);
  if (!recipients) throw new ContractReviewError("Cần HCNS xác nhận cấp bộ phận và phòng của hồ sơ này.");
  const roles: Manager["role"][] =
    finalOnly || org.phong_ban.parent_id === null ? ["TRUONG_PHONG"] : ["TRUONG_BO_PHAN", "TRUONG_PHONG"];
  const managers: Manager[] = [];
  for (const role of roles) {
    const employee = recipients[role];
    const label = managerLabels[role];
    if (!employee) throw new ContractReviewError("Chưa có " + label + " phụ trách. Vui lòng liên hệ HCNS.");
    const auto = employee === h.nhan_su_lap_id;
    const accounts = await tx.tai_khoan.findMany({
      where: { ...active(h.company_id), employee_id: employee, id: auto ? h.tai_khoan_lap_id : undefined },
      select: { id: true, nhan_su: { select: { ho_ten: true } } },
      take: 2,
    });
    if (!accounts[0]?.nhan_su) throw new ContractReviewError(label + " chưa có tài khoản hoạt động.");
    if (accounts.length > 1)
      throw new ContractReviewError(label + " có nhiều tài khoản. Cần xác định một tài khoản nhận duyệt.");
    managers.push({
      role,
      employee,
      name: accounts[0].nhan_su.ho_ten,
      auto,
      account: accounts[0].id,
      step: role === "TRUONG_BO_PHAN" ? "CHO_TRUONG_BO_PHAN" : "CHO_TRUONG_PHONG",
    });
  }
  return managers;
}

const khdtSteps = [
  { step: "CHO_DUYET_KHDT", role: "DUYET_KHDT", grant: "KHDT_APPROVE" },
  { step: "CHO_DUYET_BQLDA", role: "DUYET_BQLDA", grant: "BQLDA_APPROVE" },
] as const;
type InternalSource = Source & { department_id: number; dot_xu_ly: number };

// Khóa lộ trình theo lượt nội bộ đầu tiên. Đổi mã phòng hay chuyển công tác
// không được đổi luồng giữa các đợt bổ sung, kể cả hồ sơ cũ duyệt theo HR.
export async function usesKhdtApproval(tx: Tx, h: InternalSource) {
  if (!h.dot_xu_ly) {
    const unit = await tx.phong_ban.findUniqueOrThrow({
      where: { id: h.department_id, company_id: h.company_id },
      select: { ma_phong_ban: true },
    });
    return unit.ma_phong_ban === "KHDT";
  }
  return Boolean(await tx.luot_xu_ly_hop_dong.findFirst({
    where: {
      company_id: h.company_id, hop_dong_id: h.id, dot_xu_ly: 1,
      buoc: { in: khdtSteps.map(s => s.step) },
    },
    select: { id: true },
  }));
}

// Riêng hai lượt trước Pháp chế. Phiếu quản lý cuối vẫn tìm Trưởng phòng theo HR.
export async function internalApprovalPath(tx: Tx, h: InternalSource) {
  if (!(await usesKhdtApproval(tx, h))) {
    return (await approvalManagers(tx, h)).map(m => ({ ...m, recipients: [m], shared: false }));
  }
  const unit = await tx.phong_ban.findUniqueOrThrow({
    where: { id: h.department_id, company_id: h.company_id },
    select: { nguoi_phu_trach_id: true },
  });
  return Promise.all(khdtSteps.map(async ({ step, role, grant }) => {
    const recipients = await recipientsByGrant(tx, h.company_id, [grant]);
    const auto = role === "DUYET_KHDT" && unit.nguoi_phu_trach_id === h.nhan_su_lap_id &&
      recipients.some(r => r.account === h.tai_khoan_lap_id && r.employee === h.nhan_su_lap_id);
    const name = auto ? "Người lập" : recipients.length ? recipients.length + " tài khoản đủ quyền" : "Chưa có người nhận";
    return { step, role, auto, name, recipients, shared: true };
  }));
}

export function missingInternalRecipient(role: keyof typeof managerLabels) {
  return "Chưa có người nhận lượt " + managerLabels[role] + ". Hãy kiểm tra quyền duyệt nội bộ và tài khoản đang hoạt động.";
}
