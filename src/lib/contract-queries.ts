import type { Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import { contractSubmissionIssue, internalApprovalPath, missingInternalRecipient, ContractReviewError, internalReview, expertReview, legalAssignmentState, nextExpertStep, legalRecipients, otherCompanyReaders, managerLabels, reviewRole } from "@/lib/contract-approval";
import { contractPdfStatus } from "@/lib/contract-preview";
import { mandatoryChange, negotiationStage } from "@/lib/contract-suggestions";
import { db } from "@/lib/db";
import { contractScopes } from "@/lib/contract-access";
import { inParallelReview, negotiationView, reviewScope } from "@/lib/contract-negotiation";
import { CONTRACT_STATUS, type ContractDetailData, type ContractQuery, type ContractRegisterData, type ContractRow, type ContractStatus } from "@/lib/contract";
import { contractBackHref, parseContractQuery, storedContractAnchorSchema, type ContractParams } from "@/lib/validations/contract";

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
      dot_xu_ly: true, buoc: true, trang_thai: true, vai_tro:true,
      nhan_su_nhan: {select: {ho_ten:true}}, phien_ban: {select:{so_phien_ban:true}},
    },
  },
} satisfies Prisma.hop_dongSelect;
type Row = Prisma.hop_dongGetPayload<{select: typeof selectRow}>;

function toRow(h: Row, pending: boolean): ContractRow {
  const assignees = h.danh_sach_luot_xu_ly
    .filter(l => l.dot_xu_ly === h.dot_xu_ly && l.buoc === h.trang_thai &&
      l.phien_ban.so_phien_ban === h.so_phien_ban_hien_tai)
    .map(l => l.trang_thai === "CHO_NHOM" ? "Nhóm " + roles[l.vai_tro] : l.nhan_su_nhan.ho_ten);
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
      otherReaderCount: canCreate && !createBlockedReason ? await otherCompanyReaders(tx, user.companyId, user.userId) : 0,
    };
  }, {isolationLevel: "RepeatableRead"});
}

const roles: Record<string,string> = {
  NGUOI_LAP:"Người lập", ...managerLabels,
  PHAP_CHE:"Pháp chế", KE_TOAN_TRUONG:"Kế toán trưởng", TRUONG_PHONG_KE_TOAN:"Trưởng phòng Kế toán",
  VAN_THU:"Văn thư", NHAP_BAN_QUET:"Nhập bản quét", KE_TOAN:"Kế toán",
};
const outcomes: Record<string,string> = {
  CHO_XU_LY:"Chờ xử lý", CHO_NHOM:"Chờ tiếp nhận", DA_XU_LY:"Đã xử lý", DA_CHUYEN_GIAO:"Đã giao lại",
  DA_HUY:"Đã hủy", TU_DUYET:"Tự duyệt", DONG_Y:"Đồng ý", TRA_BO_SUNG:"Trả bổ sung", YEU_CAU_SUA:"Yêu cầu sửa",
  TRINH:"Đã trình", TRINH_LAI:"Đã trình lại", BO_SUNG_XONG:"Đã bổ sung",
  GIAO_VIEC:"Đã giao việc", KY_NHAY:"Đã ký nháy", XAC_NHAN_LUU:"Đã lưu", HUY:"Đã hủy",
  GIAO_LAI:"Đã giao lại", THU_HOI:"Đã thu hồi",
  CHOT_THUONG_THAO:"Đã chốt bản đi thương thảo",
  GUI_THAM_DINH_LAI:"Đã gửi thẩm định lại", XAC_NHAN_ON_DINH:"Đã xác nhận không còn thay đổi",
};
export async function loadContractDetail(user: SessionUser, id: number, back?: unknown): Promise<ContractDetailData | null> {
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) return null;
  return db.$transaction(async tx => {
    const scopes = await contractScopes(tx, user, id);
    const h = await tx.hop_dong.findFirst({
      where: { id, AND: [scopes.all] },
      select: {
        ...selectRow, company_id:true, department_id:true, tep_lam_viec_id:true, ma_so_thue_doi_tac: true, ngay_ky:true, ngay_hieu_luc:true, ngay_het_han:true,
        nhan_su_lap_id:true, tai_khoan_lap_id:true, noi_luu_ban_giay:true, hoan_thanh_luc:true, phien_ban_ghi:true,
        _count: {select: {danh_sach_tep:true, danh_sach_y_kien:true}},
        phien_ban_chot_muc_1: {select:{so_phien_ban:true}},
        tep_lam_viec: {select:{id:true,khoa_luu_tru:true,ten_tep_goc:true,loai_mime:true,kich_thuoc:true,sha256:true}},
        danh_sach_y_kien: {
          select:{id:true,parent_id:true,noi_dung:true,vi_tri:true,created_at:true,phien_ban:{select:{so_phien_ban:true}},
            nhan_su_tao:{select:{ho_ten:true}},luot_xu_ly:{select:{vai_tro:true}}},
          orderBy:[{created_at:"asc"},{id:"asc"}],
        },
        danh_sach_phien_ban: {
          select: {id:true, tep_nguon_id:true, tep_pdf_id:true, thong_tin_chot:true,
            tep_pdf:{select:{sha256:true}},
            tep_nguon:{select:{id:true,sha256:true,ten_tep_goc:true,loai_mime:true,kich_thuoc:true}},
            so_phien_ban:true, created_at:true, tom_tat_thay_doi:true, nhan_su_chot:{select:{ho_ten:true}}},
          orderBy: {so_phien_ban:"desc"},
        },
      },
    });
    if (!h) return null;
    // Ứng viên chung chưa thực hiện không phải là người đã xử lý hồ sơ.
    const history = await tx.luot_xu_ly_hop_dong.findMany({
      where: {company_id:user.companyId, hop_dong_id:h.id, trang_thai:{notIn:["DONG_NHOM","CHO_NHOM"]}},
      orderBy: {id:"desc"},
      select: {id:true, buoc:true, vai_tro:true, quyet_dinh:true, trang_thai:true, ly_do:true, pham_vi_tham_dinh_lai:true,
        nhan_su_thuc_hien:{select:{ho_ten:true}},
        dot_xu_ly:true, created_at:true, ket_thuc_luc:true, nhan_su_nhan:{select:{ho_ten:true}},
        phien_ban:{select:{so_phien_ban:true}}},
    });
    const pending = scopes.pendingIds.has(h.id);
    const negotiating = h.trang_thai === "THUONG_THAO" && !!h.phien_ban_chot_muc_1;
    const authorTurn = Boolean(user.contractActions?.includes("CREATE") && user.isActiveEmployee && user.departmentId &&
      (h.trang_thai === "NHAP" || ((h.trang_thai === "BO_SUNG" || negotiating) && pending)) &&
      h.nhan_su_lap_id === user.employeeId && h.tai_khoan_lap_id === user.userId);
    const canReview = pending && (internalReview(h.trang_thai) || expertReview(h.trang_thai) || inParallelReview(h.trang_thai));
    const {canAssign,canRecall,legalCandidates} = await legalAssignmentState(tx,user,h);
    const nextRecipientCount = canReview && user.employeeId && expertReview(h.trang_thai)
      ? (await nextExpertStep(tx,h)).recipients.length : 0;
    const file = h.tep_lam_viec;
    const canEdit = authorTurn && !negotiating;
    const canNegotiate = authorTurn && negotiating;
    const comments = h.danh_sach_y_kien.map(c => ({
      c, anchor:storedContractAnchorSchema.safeParse(c.vi_tri).data, replacement:c.noi_dung,
    }));
    const latest = h.danh_sach_phien_ban.find(v => v.so_phien_ban === h.so_phien_ban_hien_tai);
    const phase4 = latest && (negotiating || inParallelReview(h.trang_thai) || h.trang_thai === "CHO_KY_NHAY")
      ? await negotiationView(tx,h,scopes.pendingTurnIds,latest.tep_nguon.sha256 !== file?.sha256,latest.id) : undefined;
    const latestComments = comments.filter(({c}) => c.phien_ban.so_phien_ban === h.so_phien_ban_hien_tai);
    if (phase4 && negotiating) phase4.stage = negotiationStage(latest?.tep_nguon, file, h.dot_xu_ly, latestComments);
    const supplement = h.trang_thai === "BO_SUNG";
    const canReply = (canEdit && supplement) || (canNegotiate && phase4?.stage !== "external");
    const mandatoryIds = new Set((supplement || (negotiating && phase4?.stage !== "external")) ?
      latestComments.filter(({anchor}) => mandatoryChange(anchor, h.dot_xu_ly)).map(({c}) => c.id) : []);
    const hasSupplementFile = supplement && !!latest && !!file && latest.tep_nguon.sha256 !== file.sha256 &&
      negotiationStage(latest.tep_nguon, file, h.dot_xu_ly, latestComments) === "external";
    const pdfStatus = file ? await contractPdfStatus(tx,h.id,h.company_id,file) : undefined;
    let submitBlockedReason=contractSubmissionIssue(h);
    let approvalPath:ContractDetailData["approvalPath"] = [];
    const internal = (canEdit && !negotiating) || (canReview && internalReview(h.trang_thai));
    const legalRecipientCount = internal ? (await legalRecipients(tx,h.company_id)).length : 0;
    if (internal) {
      try {
        const managers = await internalApprovalPath(tx,h);
        approvalPath = managers.map(m=>({stepCode:m.step,name:m.name,role:managerLabels[m.role],auto:m.auto}));
        const next = managers.slice(managers.findIndex(m=>m.step===h.trang_thai)+1).find(m=>!m.auto);
        if (next && !next.recipients.length) submitBlockedReason ??= missingInternalRecipient(next.role);
        if (!next && !legalRecipientCount)
          submitBlockedReason ??= "Chưa có người tiếp nhận Pháp chế. Kiểm tra quyền thẩm định và giao việc.";
      } catch (e) {
        if (!(e instanceof ContractReviewError)) throw e;
        submitBlockedReason ??= e.message;
      }
    }
    const day = (d: Date | null) => d?.toISOString().slice(0,10) ?? "";
    return {
      ...toRow(h, scopes.pendingIds.has(h.id)),
      canEdit,canNegotiate,canReview,approvalPath,legalRecipientCount,submitBlockedReason,phase4,
      canAssign,canRecall,legalCandidates,nextRecipientCount,
      levelOneVersion:h.phien_ban_chot_muc_1?.so_phien_ban ?? null,
      otherReaderCount:authorTurn ? await otherCompanyReaders(tx,h.company_id,h.tai_khoan_lap_id) : 0,
      canComment:canReview || canReply, canApplyWord:false, mandatoryChanges:mandatoryIds.size, hasSupplementFile,
      // Cùng thứ tự với getTurn khi người viết có nhiều lượt đồng thời.
      commentRoleCode:canReview || canReply ? reviewRole(h.trang_thai) ??
        phase4?.turns.filter(turn => turn.mine).sort((a,b) => a.id - b.id)[0]?.role : undefined,
      workingFile:file ? {id:file.id,name:file.ten_tep_goc,mime:file.loai_mime,size:file.kich_thuoc,pdfStatus} : null,
      comments:comments.map(({c,anchor}) => {
        const proposal = anchor?.suggestion;
        const resolution = proposal?.resolution;
        const current = c.phien_ban.so_phien_ban === h.so_phien_ban_hien_tai && resolution?.round === h.dot_xu_ly;
        const inDraft = current && (resolution.status === "accepted" ||
          (resolution.status === "agreed" && resolution.confirmedFileId === file?.id));
        return {
          id:c.id,author:c.nhan_su_tao.ho_ten,createdAt:c.created_at.toISOString(),version:c.phien_ban.so_phien_ban,
          roleCode:c.luot_xu_ly?.vai_tro,role:roles[c.luot_xu_ly?.vai_tro ?? ""],
          parentId:c.parent_id,body:proposal?.reason ?? c.noi_dung,
          anchor:anchor ? {page:anchor.page,...(anchor.quote && {quote:anchor.quote}),rects:anchor.rects} : null,
          suggestion:proposal && {replacement:c.noi_dung,role:roles[c.luot_xu_ly?.vai_tro ?? ""] ?? "",
            status:resolution?.status ?? "open", mandatory:mandatoryIds.has(c.id), canUndo:false, inDraft,
            canConfirm:false,
            batchSize:resolution?.status==="accepted" ? resolution.batchSize : undefined},
        };
      }),
      taxCode:h.ma_so_thue_doi_tac ?? "", signedOn:day(h.ngay_ky), validFrom:day(h.ngay_hieu_luc), validTo:day(h.ngay_het_han),
      archiveLocation:h.noi_luu_ban_giay ?? "", completedAt:h.hoan_thanh_luc?.toISOString() ?? null,
      revision:h.phien_ban_ghi, round:h.dot_xu_ly, backHref:contractBackHref(back),
      fileCount:h._count.danh_sach_tep, commentCount:h._count.danh_sach_y_kien,
      versions:h.danh_sach_phien_ban.map(v=>({id:v.id,sourceId:v.tep_nguon_id,pdfId:v.tep_pdf_id,
        name:v.tep_nguon.ten_tep_goc,mime:v.tep_nguon.loai_mime,size:v.tep_nguon.kich_thuoc,
        snapshot:Object.fromEntries(Object.entries(v.thong_tin_chot ?? {}).filter(([k,value])=>
          ["title","number","type","partner","taxCode","amount","currency","signedOn","validFrom","validTo"].includes(k)
          && typeof value==="string")) as Record<string,string>,
        version:v.so_phien_ban, author:v.nhan_su_chot.ho_ten,
        summary:v.tom_tat_thay_doi ?? "",createdAt:v.created_at.toISOString()})),
      history:history.map((l,index)=>{
        // Lượt giao và lượt nhận đích danh kế tiếp được tạo dưới cùng khóa hồ sơ.
        const next = history[index-1];
        const target = l.trang_thai === "DA_CHUYEN_GIAO" && next?.buoc === l.buoc &&
          next.vai_tro === l.vai_tro && next.dot_xu_ly === l.dot_xu_ly &&
          next.phien_ban.so_phien_ban === l.phien_ban.so_phien_ban ? next : l;
        return {id:l.id, step:l.buoc==="TRINH_DUYET"?"Trình duyệt":CONTRACT_STATUS[l.buoc as ContractStatus] ?? "Xử lý hợp đồng",
        stepCode:l.buoc, roleCode:l.vai_tro, scope:reviewScope(l.pham_vi_tham_dinh_lai),
        outcomeCode:l.quyet_dinh ?? l.trang_thai, actor:l.nhan_su_thuc_hien?.ho_ten ?? "",
        role:roles[l.vai_tro] ?? "Người xử lý", recipient:target.nhan_su_nhan.ho_ten,
        outcome:outcomes[l.quyet_dinh ?? ""] ?? outcomes[l.trang_thai] ?? "Đã ghi nhận",
        reason:l.ly_do ?? "", version:l.phien_ban.so_phien_ban, round:l.dot_xu_ly,
        createdAt:l.created_at.toISOString(), endedAt:l.ket_thuc_luc?.toISOString() ?? null};
      }),
    };
  }, {isolationLevel: "RepeatableRead"});
}
