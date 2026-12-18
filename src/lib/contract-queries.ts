import type { Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { contractScopes } from "@/lib/contract-access";
import { CONTRACT_STATUS, type ContractDetailData, type ContractQuery, type ContractRegisterData, type ContractRow, type ContractStatus } from "@/lib/contract";
import { contractBackHref, parseContractQuery, type ContractParams } from "@/lib/validations/contract";

const pageSize = 20;
const selectRow = {
  id: true, ma: true, ten: true, so_hop_dong: true, ten_doi_tac: true, loai_hop_dong: true,
  trang_thai: true, so_phien_ban_hien_tai: true, dot_xu_ly: true, gia_tri: true, tien_te: true,
  created_at: true, updated_at: true,
  nhan_su_lap: {select: { ho_ten: true }},
  phong_ban: {select: { ten_phong_ban: true }},
  danh_sach_luot_xu_ly: {
    where: { trang_thai: {in: ["CHO_NHOM", "CHO_XU_LY"]}, ket_thuc_luc: null },
    select: {
      dot_xu_ly: true, buoc: true, trang_thai: true,
      nhan_su_nhan: {select: {ho_ten:true}}, phien_ban: {select:{so_phien_ban:true}},
    },
  },
} satisfies Prisma.hop_dongSelect;
type Row = Prisma.hop_dongGetPayload<{select: typeof selectRow}>;

function toRow(h: Row, pending: boolean): ContractRow {
  const assignees = h.danh_sach_luot_xu_ly
    .filter(l => l.dot_xu_ly === h.dot_xu_ly && l.buoc === h.trang_thai &&
      l.phien_ban.so_phien_ban === h.so_phien_ban_hien_tai)
    .map(l => l.trang_thai === "CHO_NHOM" ? "Nhóm Pháp chế" : l.nhan_su_nhan.ho_ten);
  return {
    id: h.id, code: h.ma, title: h.ten, number: h.so_hop_dong ?? "", partner: h.ten_doi_tac ?? "",
    type: h.loai_hop_dong ?? "", currency: h.tien_te ?? "", amount: h.gia_tri?.toFixed() ?? "",
    author: h.nhan_su_lap.ho_ten, department: h.phong_ban.ten_phong_ban, version: h.so_phien_ban_hien_tai,
    status: h.trang_thai as ContractStatus, createdAt: h.created_at.toISOString(), updatedAt: h.updated_at.toISOString(),
    pending, assignees: [...new Set(assignees)],
  };
}

function searchFilter(query: ContractQuery): Prisma.hop_dongWhereInput {
  // Lọc đến hết ngày địa phương. Dùng cận trên mở để không mất bản ghi cuối ngày.
  const start = (day: string) => new Date(day + "T00:00:00+07:00");
  const match = (value: string) => ({contains: value.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const});
  const text = match(query.q);
  return {
    trang_thai: query.status || undefined,
    ten_doi_tac: query.partner ? match(query.partner) : undefined,
    created_at: {
      gte: query.from ? start(query.from) : undefined,
      lt: query.to ? new Date(start(query.to).getTime() + 86400000) : undefined,
    },
    OR: query.q ? [{ma:text}, {ten:text}, {so_hop_dong:text}, {ten_doi_tac:text}, {ma_so_thue_doi_tac:text}] : undefined,
  };
}

export async function loadContractRegister(user: SessionUser, params: ContractParams): Promise<ContractRegisterData | null> {
  const query = parseContractQuery(params);
  return db.$transaction(async tx => {
    const scopes = await contractScopes(tx, user);
    if (!user.contractActions?.length && !await tx.hop_dong.findFirst({where: scopes.all, select:{id:true}})) return null;
    const filter = searchFilter(query);
    const where = (view: ContractQuery["view"]) => ({AND: [scopes[view], filter]});
    const counts = {
      all: await tx.hop_dong.count({where: where("all")}),
      mine: await tx.hop_dong.count({where: where("mine")}),
      pending: await tx.hop_dong.count({where: where("pending")}),
    };
    const total = counts[query.view];
    query.page = Math.min(query.page, Math.max(1, Math.ceil(total / pageSize)));
    const records = total ? await tx.hop_dong.findMany({
      where: where(query.view), select: selectRow,
      orderBy: [{ updated_at:"desc" }, { id:"desc" }], skip: (query.page - 1) * pageSize, take: pageSize,
    }) : [];
    const canCreate = user.contractActions?.includes("CREATE") === true;
    const createBlockedReason = canCreate && (!user.isActiveEmployee || !user.employeeId || !user.departmentId)
      ? "Cần nhân sự đang làm việc và phòng công tác. Vui lòng liên hệ HCNS để cập nhật hồ sơ." : null;
    return {
      rows: records.map(h => toRow(h, scopes.pendingIds.has(h.id))),
      query, counts, total, pageSize, canCreate, createBlockedReason, readAll: scopes.readAll,
    };
  }, {isolationLevel: "RepeatableRead"});
}

const roles: Record<string,string> = {
  NGUOI_LAP:"Người lập", TRUONG_BO_PHAN:"Trưởng bộ phận", TRUONG_PHONG:"Trưởng phòng",
  PHAP_CHE:"Pháp chế", KE_TOAN_TRUONG:"Kế toán trưởng", TRUONG_PHONG_KE_TOAN:"Trưởng phòng Kế toán",
  VAN_THU:"Văn thư", NHAP_BAN_QUET:"Nhập bản quét", KE_TOAN:"Kế toán",
};
const outcomes: Record<string,string> = {
  CHO_XU_LY:"Chờ xử lý", CHO_NHOM:"Chờ tiếp nhận", DA_XU_LY:"Đã xử lý", DA_CHUYEN_GIAO:"Đã giao lại",
  DA_HUY:"Đã hủy", TU_DUYET:"Tự duyệt", DONG_Y:"Đồng ý", TRA_BO_SUNG:"Trả bổ sung", YEU_CAU_SUA:"Yêu cầu sửa",
  GIAO_VIEC:"Đã giao việc", KY_NHAY:"Đã ký nháy", XAC_NHAN_LUU:"Đã lưu", HUY:"Đã hủy",
};
export async function loadContractDetail(user: SessionUser, id: number, back?: unknown): Promise<ContractDetailData | null> {
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) return null;
  return db.$transaction(async tx => {
    const scopes = await contractScopes(tx, user, id);
    const h = await tx.hop_dong.findFirst({
      where: { id, AND: [scopes.all] },
      select: {
        ...selectRow, ma_so_thue_doi_tac: true, ngay_ky:true, ngay_hieu_luc:true, ngay_het_han:true,
        nhan_su_lap_id:true, tai_khoan_lap_id:true, noi_luu_ban_giay:true, hoan_thanh_luc:true, phien_ban_ghi:true,
        _count: {select: {danh_sach_tep:true, danh_sach_y_kien:true}},
        danh_sach_phien_ban: {
          select: {so_phien_ban:true, created_at:true, tom_tat_thay_doi:true, nhan_su_chot:{select:{ho_ten:true}}},
          orderBy: {so_phien_ban:"desc"},
        },
      },
    });
    if (!h) return null;
    // Ứng viên chung chưa thực hiện không phải là người đã xử lý hồ sơ.
    const history = await tx.luot_xu_ly_hop_dong.findMany({
      where: {company_id:user.companyId, hop_dong_id:h.id, trang_thai:{notIn:["DONG_NHOM","CHO_NHOM"]}},
      orderBy: [{created_at:"desc"},{id:"desc"}],
      select: {id:true, buoc:true, vai_tro:true, quyet_dinh:true, trang_thai:true, ly_do:true,
        dot_xu_ly:true, created_at:true, ket_thuc_luc:true, nhan_su_nhan:{select:{ho_ten:true}},
        phien_ban:{select:{so_phien_ban:true}}},
    });
    const day = (d: Date | null) => d?.toISOString().slice(0,10) ?? "";
    return {
      ...toRow(h, scopes.pendingIds.has(h.id)),
      canEdit: Boolean(user.contractActions?.includes("CREATE") && user.isActiveEmployee && user.departmentId &&
        h.trang_thai === "NHAP" && h.nhan_su_lap_id === user.employeeId && h.tai_khoan_lap_id === user.userId),
      taxCode:h.ma_so_thue_doi_tac ?? "", signedOn:day(h.ngay_ky), validFrom:day(h.ngay_hieu_luc), validTo:day(h.ngay_het_han),
      archiveLocation:h.noi_luu_ban_giay ?? "", completedAt:h.hoan_thanh_luc?.toISOString() ?? null,
      revision:h.phien_ban_ghi, round:h.dot_xu_ly, backHref:contractBackHref(back),
      fileCount:h._count.danh_sach_tep, commentCount:h._count.danh_sach_y_kien,
      versions:h.danh_sach_phien_ban.map(v=>({version:v.so_phien_ban, author:v.nhan_su_chot.ho_ten,
        summary:v.tom_tat_thay_doi ?? "",createdAt:v.created_at.toISOString()})),
      history:history.map(l=>({id:l.id, step:CONTRACT_STATUS[l.buoc as ContractStatus] ?? "Xử lý hợp đồng",
        role:roles[l.vai_tro] ?? "Người xử lý", recipient:l.nhan_su_nhan.ho_ten,
        outcome:outcomes[l.quyet_dinh ?? ""] ?? outcomes[l.trang_thai] ?? "Đã ghi nhận",
        reason:l.ly_do ?? "", version:l.phien_ban.so_phien_ban, round:l.dot_xu_ly,
        createdAt:l.created_at.toISOString(), endedAt:l.ket_thuc_luc?.toISOString() ?? null})),
    };
  }, {isolationLevel: "RepeatableRead"});
}
