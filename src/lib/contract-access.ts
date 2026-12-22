import type { Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import type { ContractAction } from "@/lib/role-catalog";
import { contractManagementFields, internalManagers, reviewRole } from "@/lib/contract-approval";
import { db } from "@/lib/db";

type Scope = Prisma.hop_dongWhereInput;

export function createdContracts(user: SessionUser): Scope {
  return {
    company_id: user.companyId,
    tai_khoan_lap_id: user.userId,
    nhan_su_lap_id: user.employeeId ?? -1,
  };
}

// Một tài khoản có thể đổi chủ. Lượt của chủ cũ không mở hồ sơ cho chủ mới.
// Dòng ứng viên chỉ xem rồi bị đóng nhóm không phải là lịch sử tham gia.
export function participatedContracts(user: SessionUser): Scope {
  return {
    company_id: user.companyId,
    OR: [
      createdContracts(user),
      { danh_sach_y_kien: { some: {
        company_id: user.companyId, tai_khoan_tao_id: user.userId, nhan_su_tao_id: user.employeeId ?? -1,
      } } },
      { danh_sach_luot_xu_ly: { some: {
        company_id: user.companyId,
        tai_khoan_nhan_id: user.userId,
        nhan_su_nhan_id: user.employeeId ?? -1,
        trang_thai: { in: ["CHO_XU_LY", "DA_XU_LY", "DA_CHUYEN_GIAO", "DA_HUY"] },
      } } },
    ],
  };
}

export async function hasContractRecords(user: SessionUser) {
  if (user.mustChangePassword || !user.employeeId) return false;
  return Boolean(await db.hop_dong.findFirst({ where: participatedContracts(user), select: { id: true } }));
}

const workSelection = {
  id: true, hop_dong_id: true, dot_xu_ly: true, buoc: true, trang_thai: true, vai_tro: true,
  phien_ban: { select: { so_phien_ban: true } },
  hop_dong: { select: {
    trang_thai: true, dot_xu_ly: true, so_phien_ban_hien_tai: true,
    tai_khoan_lap_id: true, ...contractManagementFields,
  } },
} satisfies Prisma.luot_xu_ly_hop_dongSelect;
type WorkItem = Prisma.luot_xu_ly_hop_dongGetPayload<{select: typeof workSelection}>;

function isPendingFor(user: SessionUser, item: WorkItem) {
  const h = item.hop_dong;
  const has = (action: ContractAction) => user.contractActions?.includes(action) === true;
  // Không tính lượt còn sót của đợt cũ, kể cả khi hai đợt dùng cùng một bản.
  if (item.dot_xu_ly !== h.dot_xu_ly || item.phien_ban.so_phien_ban !== h.so_phien_ban_hien_tai ||
      item.buoc !== h.trang_thai || ["NHAP", "DA_HUY", "HOAN_THANH"].includes(h.trang_thai)) return false;
  const role = reviewRole(item.buoc);
  if (role && item.vai_tro !== role) return false;
  if (item.buoc === "DUYET_DONG_THOI" && (item.trang_thai !== "CHO_XU_LY" ||
      !["TRUONG_PHONG","PHAP_CHE","KE_TOAN_TRUONG","TRUONG_PHONG_KE_TOAN"].includes(item.vai_tro))) return false;
  if (item.buoc === "THAM_DINH_LAI" && !["PHAP_CHE","KE_TOAN_TRUONG","TRUONG_PHONG_KE_TOAN"].includes(item.vai_tro)) return false;
  if (item.trang_thai === "CHO_NHOM") {
    if (item.buoc === "CHO_BAN_QUET" || item.buoc === "CHO_LUU_TRU")
      return item.vai_tro === "VAN_THU" && has("ARCHIVE");
    const level = item.buoc === "THAM_DINH_LAI" ? item.vai_tro : item.buoc;
    if (level === "CHO_DUYET_KHDT") return has("KHDT_APPROVE");
    if (level === "CHO_DUYET_BQLDA") return has("BQLDA_APPROVE");
    if (level === "KE_TOAN_TRUONG") return has("CHIEF_APPROVE");
    if (level === "TRUONG_PHONG_KE_TOAN") return has("ACCOUNTING_APPROVE");
    return item.vai_tro === "PHAP_CHE" && ["THAM_DINH_PHAP_CHE", "THAM_DINH_LAI"].includes(item.buoc)
      && has("LEGAL_ASSIGN") && has("LEGAL_REVIEW");
  }
  switch (item.vai_tro) {
    case "NGUOI_LAP":
      return h.nhan_su_lap_id === user.employeeId && h.tai_khoan_lap_id === user.userId && has("CREATE");
    case "TRUONG_BO_PHAN":
    case "TRUONG_PHONG":
      return internalManagers(h)?.[item.vai_tro] === user.employeeId;
    case "PHAP_CHE": return has("LEGAL_REVIEW");
    case "KE_TOAN_TRUONG": return has("CHIEF_APPROVE");
    case "TRUONG_PHONG_KE_TOAN": return has("ACCOUNTING_APPROVE");
    case "NHAP_BAN_QUET": return ["CHO_BAN_QUET", "CHO_LUU_TRU"].includes(item.buoc) && has("UPLOAD_SCAN");
    case "VAN_THU": return item.buoc === "CHO_XAC_NHAN_LAI" && has("ARCHIVE");
    default: return false;
  }
}

// Đọc danh sách, ba số đếm và chi tiết trong cùng ảnh chụp DB với các lượt tạm.
// Có quyền đọc toàn công ty không đồng nghĩa với việc đến lượt xử lý.
export async function contractScopes(tx: Prisma.TransactionClient, user: SessionUser, id?: number) {
  const items = user.employeeId && user.isActiveEmployee ? await tx.luot_xu_ly_hop_dong.findMany({
    where: {
      company_id: user.companyId, tai_khoan_nhan_id: user.userId, nhan_su_nhan_id: user.employeeId,
      hop_dong_id: id, trang_thai: { in: ["CHO_NHOM", "CHO_XU_LY"] }, ket_thuc_luc: null,
    },
    select: workSelection,
  }) : [];
  // Một tài khoản có thể nhận nhiều phiếu trên cùng hồ sơ. Quyền phải khớp từng phiếu.
  const allowed = items.filter(item => isPendingFor(user, item));
  const pendingIds = new Set(allowed.map(item => item.hop_dong_id));
  const pendingTurnIds = new Set(allowed.map(item => item.id));
  const scanIds = new Set(allowed.filter(item => item.vai_tro === "NHAP_BAN_QUET").map(item => item.hop_dong_id));
  const pending: Scope = { company_id: user.companyId, id: { in: [...pendingIds] } };
  const readAll = user.contractActions?.includes("READ_ALL") === true;
  const all: Scope = readAll ? { company_id: user.companyId } :
    { company_id: user.companyId, OR: [participatedContracts(user), pending] };
  return { all, pending, mine: createdContracts(user), readAll, pendingIds, pendingTurnIds, scanIds };
}
