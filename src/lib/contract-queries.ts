import { contractVersionInfo } from "./contract-version";
import { registerHistory } from "./contract-register";
import type { Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import { contractSubmissionIssue, internalApprovalPath, isKhdtDepartment, missingInternalRecipient, ContractReviewError, internalReview, expertReview, legalAssignmentState, nextExpertStep, legalRecipients, managerLabels, recipientsByGrant, reviewRole } from "@/lib/contract-approval";
import { contractPdfStatus } from "@/lib/contract-preview";
import { findContractPdf, firstVersionTurn, getContractFilePair, readContractBytes } from "@/lib/contract-files";
import { contractOfficeConfigured } from "@/lib/contract-office";
import { recoverNegotiationEdits } from "@/lib/contract-negotiation-anchors";
import { mandatoryChange, negotiationStage } from "@/lib/contract-suggestions";
import { db } from "@/lib/db";
import { legalWordViews } from "@/lib/contract-legal-state";
import { hasContractBusinessGrant } from "@/lib/role-catalog";
import { canCreateAppendix, canEditContractRegister, contractScopes, isContractCreator, lifecycleAction } from "@/lib/contract-access";
import { attachmentPreview, attachmentTurn } from "@/lib/contract-attachments";
import { archiveSteps, archiveView } from "@/lib/contract-archive";
import { usesTurnDecision, negotiationView, reviewScope } from "@/lib/contract-negotiation";
import { CONTRACT_STATUS, contractWordType, contractVersionName, type ContractComment, type ContractDetailData, type ContractQuery, type ContractRegisterData, type ContractRow, type ContractStatus } from "@/lib/contract";
import { contractBackHref, isWordComparison, negotiationChanges, parseContractQuery, storedContractAnchorSchema, type ContractParams } from "@/lib/validations/contract";

const pageSize = 20;
const selectRow = {
  id: true, ma: true, ten: true, so_hop_dong: true, ten_doi_tac: true, loai_hop_dong: true,
  parent_id: true, ma_so_thue_doi_tac: true, tep_luu_tru_id: true,
  trang_thai: true, so_phien_ban_hien_tai: true, dot_xu_ly: true, gia_tri: true, tien_te: true,
  created_at: true, updated_at: true,
  nhan_su_lap_id: true, tai_khoan_lap_id: true, phien_ban_ghi: true,
  nhan_su_lap: {select: { ho_ten: true }},
  phong_ban: {select: { ten_phong_ban: true }},
  danh_sach_luot_xu_ly: {
    where: { trang_thai: {in: ["CHO_NHOM", "CHO_XU_LY"]}, ket_thuc_luc: null },
    select: {
      dot_xu_ly: true, buoc: true, trang_thai: true, vai_tro:true,
      han_xu_ly: { select: { nhanh: true, den_han_luc: true } },
      nhan_su_nhan: {select: {ho_ten:true}}, phien_ban: {select:{so_phien_ban:true}},
    },
  },
} satisfies Prisma.hop_dongSelect;
type Row = Prisma.hop_dongGetPayload<{select: typeof selectRow}>;

function toRow(h: Row, pending: boolean, user: SessionUser): ContractRow {
  const allowAppendix = canCreateAppendix(user, h);
  const turns = h.danh_sach_luot_xu_ly
    .filter(l => l.dot_xu_ly === h.dot_xu_ly && l.buoc === h.trang_thai &&
      l.phien_ban.so_phien_ban === h.so_phien_ban_hien_tai);
  const deadlines = new Map<string, { branch: string; label: string; due: string }>();
  for (const turn of turns) {
    const limit = turn.han_xu_ly;
    if (limit) deadlines.set(limit.nhanh, {
      branch: limit.nhanh, label: h.trang_thai === "THAM_DINH_LAI" ? roles[turn.vai_tro] : "",
      due: limit.den_han_luc.toISOString(),
    });
  }
  const assignees = turns.map(l => l.trang_thai === "CHO_NHOM" ? "Nhóm " + roles[l.vai_tro] : l.nhan_su_nhan.ho_ten);
  return {
    id: h.id, code: h.ma, title: h.ten, number: h.so_hop_dong ?? "", partner: h.ten_doi_tac ?? "",
    canEditRegister: canEditContractRegister(user, h),
    isAppendix: h.parent_id !== null, canCreateAppendix: allowAppendix,
    taxCode: allowAppendix ? h.ma_so_thue_doi_tac ?? "" : undefined,
    type: h.loai_hop_dong ?? "", currency: h.tien_te ?? "", amount: h.gia_tri?.toFixed() ?? "",
    author: h.nhan_su_lap.ho_ten, department: h.phong_ban.ten_phong_ban, version: h.so_phien_ban_hien_tai,
    status: h.trang_thai as ContractStatus, createdAt: h.created_at.toISOString(), updatedAt: h.updated_at.toISOString(),
    lifecycle: lifecycleAction(user, h), revision: h.phien_ban_ghi,
    pending, assignees: [...new Set(assignees)], deadlines: [...deadlines.values()],
  };
}

function searchFilter(query: ContractQuery): Prisma.hop_dongWhereInput {
  // Lọc đến hết ngày địa phương. Dùng cận trên mở để không mất bản ghi cuối ngày.
  const start = (day: string) => new Date(day + "T00:00:00+07:00");
  const match = (value: string) => ({contains: value.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const});
  const text = match(query.q);
  return {
    trang_thai: query.status || {notIn: ["DA_CAT", "DA_DUNG"]},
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
    if (!hasContractBusinessGrant(user) && !await tx.hop_dong.findFirst({where: scopes.all, select:{id:true}})) return null;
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
      rows: records.map(h => toRow(h, scopes.pendingIds.has(h.id), user)),
      query, counts, total, pageSize, canCreate, createBlockedReason, readAll: scopes.readAll,
      canChooseApprovalRoute: canCreate && !createBlockedReason && !!user.departmentId &&
        await isKhdtDepartment(tx, user.companyId, user.departmentId),
    };
  }, {isolationLevel: "RepeatableRead"});
}

const roles: Record<string,string> = {
  NGUOI_LAP:"Người lập", QUAN_LY_HOP_DONG:"Quản lý hợp đồng", ...managerLabels,
  PHAP_CHE:"Pháp chế", KE_TOAN_TRUONG:"Kế toán trưởng", TRUONG_PHONG_KE_TOAN:"Trưởng phòng Kế toán",
  VAN_THU:"Kế toán", NHAP_BAN_QUET:"Nhập bản quét", KE_TOAN:"Kế toán",
};
const outcomes: Record<string,string> = {
  DUNG_HO_SO:"Dừng hồ sơ", KET_THUC_LUOT:"Kết thúc do dừng hồ sơ",
  CHO_XU_LY:"Chờ xử lý", CHO_NHOM:"Chờ tiếp nhận", DA_XU_LY:"Đã xử lý", DA_CHUYEN_GIAO:"Đã giao lại",
  DA_HUY:"Đã hủy", TU_DUYET:"Tự duyệt", DONG_Y:"Đồng ý", TRA_BO_SUNG:"Trả bổ sung", YEU_CAU_SUA:"Yêu cầu sửa",
  TRINH:"Đã trình", TRINH_LAI:"Đã trình lại", BO_SUNG_XONG:"Đã bổ sung",
  GIAO_VIEC:"Đã giao việc", KY_NHAY:"Đã ký nháy", XAC_NHAN_LUU:"Đã lưu", HUY:"Đã hủy",
  GIAO_LAI:"Đã giao lại", THU_HOI:"Đã thu hồi",
  CHOT_THUONG_THAO:"Đã chốt bản đi thương thảo",
  GUI_THAM_DINH_LAI:"Đã gửi thẩm định lại", XAC_NHAN_ON_DINH:"Đã xác nhận không còn thay đổi",
  NHAP_BAN_QUET:"Đã nhập bản quét", DOI_CHIEU:"Đã đối chiếu", GIAO_NHAP:"Đã giao nhập bản quét",
  CHO_KIEM_TRA:"Cần kiểm tra lại", KET_THUC_NHAP:"Đã kết thúc lượt nhập", LOI_DOI_CHIEU:"Chưa đối chiếu được",
};
export async function loadContractDetail(user: SessionUser, id: number, back?: unknown, reportId?: number): Promise<ContractDetailData | null> {
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) return null;
  const legacyUploads = new Map<number,()=>Promise<boolean>>();
  const detail = await db.$transaction<ContractDetailData | null>(async tx => {
    const scopes = await contractScopes(tx, user, id);
    const h = await tx.hop_dong.findFirst({
      where: { id, AND: [scopes.all] },
      select: {
        ...selectRow, company_id:true, department_id:true, luong_duyet_noi_bo:true, tep_lam_viec_id:true, ngay_ky:true, ngay_hieu_luc:true, ngay_het_han:true,
        noi_luu_ban_giay:true, hoan_thanh_luc:true, lich_su_thong_tin:true,
        _count: {select: {danh_sach_tep:{where:{go_luc:null,loai_tep:{not:"PDF_TAI_LIEU_KEM"}}}}},
        danh_sach_tep: {
          where: {loai_tep:"TAI_LIEU_KEM", go_luc:null}, orderBy: {id:"desc"},
          select: {
            id:true, nhom_tai_lieu:true, ten_tep_goc:true, kich_thuoc:true, loai_mime:true, created_at:true,
            tep_xem_truoc_id:true, luot_xu_ly_id:true, tai_khoan_tao_id:true,
            luot_xu_ly:{select:{nhan_su_nhan:{select:{ho_ten:true}}}},
          },
        },
        phien_ban_chot_muc_1: {select:{so_phien_ban:true}},
        tep_lam_viec: {select:{id:true,khoa_luu_tru:true,ten_tep_goc:true,loai_mime:true,kich_thuoc:true,sha256:true,thay_doi_thuong_thao:true}},
        danh_sach_y_kien: {
          where: { OR: [{ trang_thai: { not: "DA_XOA" } }, { danh_sach_phan_hoi: { some: {} } }] },
          select:{id:true,parent_id:true,noi_dung:true,vi_tri:true,created_at:true,updated_at:true,phien_ban:{select:{so_phien_ban:true,tep_pdf_id:true}},tep:{select:{loai_tep:true}},
            trang_thai:true,tai_khoan_tao_id:true,nhan_su_tao_id:true,luot_xu_ly_id:true,tep_id:true,phien_ban_id:true,
            nhan_su_tao:{select:{ho_ten:true}},luot_xu_ly:{select:{vai_tro:true,dot_xu_ly:true,buoc:true,quyet_dinh:true}}},
          orderBy:[{created_at:"asc"},{id:"asc"}],
        },
        danh_sach_phien_ban: {
          select: {id:true, tep_nguon_id:true, tep_pdf_id:true, thong_tin_chot:true,
            danh_sach_luot_xu_ly: firstVersionTurn,
            tep_pdf:{select:{sha256:true}},
            tep_nguon:{select:{id:true,sha256:true,ten_tep_goc:true,loai_mime:true,kich_thuoc:true,thay_doi_thuong_thao:true}},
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
    const attachmentTurnId = attachmentTurn(user, h, scopes.pendingTurnIds);
    const negotiating = h.trang_thai === "THUONG_THAO" && !!h.phien_ban_chot_muc_1;
    const authorTurn = Boolean(user.contractActions?.includes("CREATE") && user.isActiveEmployee && user.departmentId &&
      (h.trang_thai === "NHAP" || ((h.trang_thai === "BO_SUNG" || negotiating) && pending)) &&
      h.nhan_su_lap_id === user.employeeId && h.tai_khoan_lap_id === user.userId);
    const canReview = pending && (internalReview(h.trang_thai) || expertReview(h.trang_thai) || usesTurnDecision(h.trang_thai));
    const {canAssign,canRecall,legalCandidates} = await legalAssignmentState(tx,user,h);
    const nextRecipientCount = canReview && user.employeeId && expertReview(h.trang_thai)
      ? (await nextExpertStep(tx,h)).recipients.length : 0;
    const file = h.tep_lam_viec;
    const original = h.danh_sach_phien_ban.at(-1)?.tep_nguon.ten_tep_goc;
    const versionNames = new Map(h.danh_sach_phien_ban.map(v => {
      const info = contractVersionInfo({original:original ?? v.tep_nguon.ten_tep_goc,version:v.so_phien_ban,
        firstStep:v.danh_sach_luot_xu_ly[0]?.buoc});
      return [v.id, {name:v.tep_nguon.loai_mime === contractWordType ? info.wordName : info.pdfName, pdfName:info.pdfName}];
    }));
    const workingVersion = h.danh_sach_phien_ban.find(v=>v.tep_nguon_id === file?.id);
    const canEdit = authorTurn && !negotiating;
    const canNegotiate = authorTurn && negotiating;
    const latest = h.danh_sach_phien_ban.find(v => v.so_phien_ban === h.so_phien_ban_hien_tai);
    const archiveStep = archiveSteps.includes(h.trang_thai) || ["HOAN_THANH", "DA_HUY"].includes(h.trang_thai);
    const signingStep = h.trang_thai === "CHO_KY_NHAY" || archiveStep;
    let signing: ContractDetailData["signing"];
    if (signingStep && latest) {
      const mine = h.trang_thai === "CHO_KY_NHAY" && pending &&
        h.nhan_su_lap_id === user.employeeId && h.tai_khoan_lap_id === user.userId;
      const record = { company_id: h.company_id, hop_dong_id: h.id };
      const signed = history.find(t => t.buoc === "CHO_KY_NHAY" && t.quyet_dinh === "KY_NHAY" &&
        t.dot_xu_ly === h.dot_xu_ly && t.phien_ban.so_phien_ban === latest.so_phien_ban);
      const files = signed ? await tx.tep_hop_dong.findMany({
        where: { ...record, phien_ban_da_duyet_id: latest.id, loai_tep: "KY_NHAY", loai_mime: "application/pdf" },
        select: { id: true, ten_tep_goc: true, kich_thuoc: true }, orderBy: { id: "asc" },
      }) : [];
      const recipientCount = mine ? (await recipientsByGrant(tx, h.company_id, ["ARCHIVE"])).length :
        h.danh_sach_luot_xu_ly.filter(t => t.buoc === h.trang_thai && t.vai_tro === "VAN_THU" &&
          t.dot_xu_ly === h.dot_xu_ly && t.phien_ban.so_phien_ban === latest.so_phien_ban).length;
      signing = {
        canSign: mine && recipientCount > 0,
        blockedReason: mine && !recipientCount
          ? "Chưa có tài khoản Kế toán nhận bản số. Cần cấp quyền Quản lý lưu trữ hợp đồng cho người nhận." : null,
        recipientCount,
        attachmentCount: signed ? Math.max(0, files.length - 1) : await tx.tep_hop_dong.count({
          where: { ...record, phien_ban_id: latest.id, loai_tep: { in: ["PHU_LUC", "CHUNG_TU"] } },
        }),
        signedBy: signed?.nhan_su_thuc_hien?.ho_ten ?? null,
        signedAt: signed?.ket_thuc_luc?.toISOString() ?? null,
        files: files.map(f => ({ id: f.id, versionId: latest.id, name: f.ten_tep_goc, size: f.kich_thuoc })),
      };
    }
    const archive = archiveStep && latest && signing?.files.length ? await archiveView(tx, {
      company_id:h.company_id,hop_dong_id:h.id,phien_ban_id:latest.id,dot_xu_ly:h.dot_xu_ly,
    }, h.trang_thai, scopes.pendingTurnIds, reportId, isContractCreator(user, h) ? user.userId : undefined) : undefined;
    if (reportId !== undefined && !archive) return null;
    const {versions:legalVersions, handed, attachments:legalFiles} = await legalWordViews(tx,h,latest?.id,scopes.pendingTurnIds,legacyUploads,original);
    // Ý kiến trên nháp chưa bàn giao có cùng quyền đọc với nháp. Tách
    // cả lời đáp và số đếm của bản trước khỏi nội dung cần xử lý lần này.
    const authorPdf = canNegotiate && file?.loai_mime === contractWordType && latest?.tep_nguon_id !== file.id
      ? await findContractPdf(tx,h.id,h.company_id,file.khoa_luu_tru) : null;
    const reviewPdfs = new Map([...legalVersions].map(([id,view]) =>
      [id,new Set([...(view.previous ?? []),view].map(v => v.draft?.pdfId))]));
    const allComments = h.danh_sach_y_kien.flatMap(c => {
      const history = c.tep_id ? legalFiles.get(c.tep_id) : undefined;
      const authorNote = c.luot_xu_ly?.buoc==="THUONG_THAO";
      const sent = authorNote && c.luot_xu_ly?.quyet_dinh==="GUI_THAM_DINH_LAI";
      const visible = (authorNote && (sent || c.tep_id===authorPdf?.id)) || !c.tep_id || c.tep_id === c.phien_ban.tep_pdf_id || c.tep?.loai_tep === "PHU_LUC" ||
        reviewPdfs.get(c.phien_ban_id)?.has(c.tep_id);
      if (!visible && !history?.legalHistory) return [];
      // Nếu còn lời đáp thì chỉ gửi dấu giữ chỗ, không để lộ câu đã xóa,
      // vùng neo hay nội dung thay thế trong dữ liệu trả về và bản xuất.
      const deleted = c.trang_thai === "DA_XOA";
      return [{c, visible, deleted, anchor:deleted ? undefined : storedContractAnchorSchema.safeParse(c.vi_tri).data,
        replacement:deleted ? "" : c.noi_dung}];
    });
    const comments = allComments.filter(item => item.visible);
    const legalWord = latest && legalVersions.get(latest.id);
    const reviewSource = handed ?? latest?.tep_nguon;
    const reviewPdfId = legalWord?.draft?.pdfId ?? authorPdf?.id ?? latest?.tep_pdf_id;
    const phase4 = latest && (negotiating || usesTurnDecision(h.trang_thai) || signingStep)
      ? await negotiationView(tx,h,scopes.pendingTurnIds,reviewSource?.sha256 !== file?.sha256,latest.id) : undefined;
    const latestComments = comments.filter(({c}) => c.phien_ban.so_phien_ban === h.so_phien_ban_hien_tai);
    const currentComments = latestComments.filter(({c}) => c.luot_xu_ly?.buoc !== "THUONG_THAO" &&
      (!handed || c.tep_id === reviewPdfId));
    const authorEdits = canNegotiate && latestComments.some(({c,anchor}) => c.tep_id === reviewPdfId &&
      !!c.luot_xu_ly_id && scopes.pendingTurnIds.has(c.luot_xu_ly_id) && !!anchor?.suggestion && !anchor.suggestion.resolution);
    // Dừng hồ sơ không tự xác nhận những chỉnh sửa còn chờ người lập chốt.
    const stoppedNegotiation = h.trang_thai === "DA_DUNG" && history.some(l =>
      l.buoc === "THUONG_THAO" && l.quyet_dinh === "KET_THUC_LUOT" && l.dot_xu_ly === h.dot_xu_ly);
    const stage = negotiating || stoppedNegotiation
      ? negotiationStage(reviewSource, file, h.dot_xu_ly, currentComments, !!handed) : undefined;
    if (phase4 && negotiating) {
      phase4.stage = stage;
      if (authorEdits) phase4.changed = phase4.required = true;
    }
    const supplement = h.trang_thai === "BO_SUNG";
    const canReply = (canEdit && supplement) || (canNegotiate && (phase4?.stage !== "external" ||
      (file?.loai_mime === contractWordType && !!authorPdf && isWordComparison(file.thay_doi_thuong_thao))));
    const canComment = (canReview && h.trang_thai !== "DUYET_DONG_THOI") || canReply;
    const mandatoryIds = new Set((supplement || (negotiating && phase4?.stage !== "external")) ?
      latestComments.filter(({anchor,c}) => c.luot_xu_ly?.buoc !== "THUONG_THAO" && mandatoryChange(anchor, h.dot_xu_ly)).map(({c}) => c.id) : []);
    const hasSupplementFile = supplement && !!latest && !!file && reviewSource?.sha256 !== file.sha256 &&
      negotiationStage(reviewSource, file, h.dot_xu_ly, currentComments, !!handed) === "external";
    const draftChanges = phase4?.stage === "external" && file?.thay_doi_thuong_thao;
    const showFile = !file?.thay_doi_thuong_thao || latest?.tep_nguon_id === file.id || canNegotiate;
    const canEditNegotiationWord = canNegotiate && !authorEdits && file?.loai_mime === contractWordType &&
      (phase4?.stage === "ready" || (phase4?.stage === "external" && (!draftChanges || isWordComparison(draftChanges)))) &&
      contractOfficeConfigured();
    const pdfStatus = showFile && file ? await contractPdfStatus(tx,h.id,h.company_id,file) : undefined;
    let submitBlockedReason=contractSubmissionIssue(h);
    let approvalPath:ContractDetailData["approvalPath"] = [];
    const internal = (canEdit && !negotiating) || (canReview && internalReview(h.trang_thai));
    const legalRecipientCount = internal ? (await legalRecipients(tx,h.company_id)).length : 0;
    if (internal) {
      try {
        const managers = await internalApprovalPath(tx,h);
        // Chỉ người lập đang xem nháp cần biết tên các thành viên nhận lượt chung KHĐT và Ban QLDA.
        const groups = canEdit && h.trang_thai === "NHAP" ? managers.filter(m => m.shared && !m.auto) : [];
        const employeeIds = groups.flatMap(m => m.recipients.map(r => r.employee));
        const employees = employeeIds.length ? await tx.nhan_su.findMany({
          where: {company_id:h.company_id, id:{in:employeeIds}},
          select: {id:true, ho_ten:true},
        }) : [];
        const names = new Map(employees.map(person => [person.id, person.ho_ten]));
        approvalPath = managers.map(m => {
          const recipients = groups.includes(m) ? m.recipients.map(r => names.get(r.employee)).filter(Boolean) : [];
          return {stepCode:m.step, role:managerLabels[m.role], auto:m.auto, name:recipients.join(", ") || m.name};
        });
        const next = managers.slice(managers.findIndex(m=>m.step===h.trang_thai)+1).find(m=>!m.auto);
        if (next && !next.recipients.length) submitBlockedReason ??= missingInternalRecipient(next.role);
        if (!next && !legalRecipientCount)
          submitBlockedReason ??= "Chưa có người tiếp nhận Pháp chế. Kiểm tra quyền thẩm định và giao việc.";
      } catch (e) {
        if (!(e instanceof ContractReviewError)) throw e;
        submitBlockedReason ??= e.message;
      }
    }
    const visibleComments:ContractComment[] = [];
    for (const {c,anchor,visible,deleted} of allComments) {
      const proposal = anchor?.suggestion;
      const resolution = proposal?.resolution;
      const current = c.phien_ban.so_phien_ban === h.so_phien_ban_hien_tai && resolution?.round === h.dot_xu_ly;
      const inDraft = current && (resolution.status === "accepted" ||
        (resolution.status === "agreed" && resolution.confirmedFileId === file?.id));
      const canDelete = canComment && !resolution && c.parent_id === null && c.trang_thai === "MO" &&
        c.tai_khoan_tao_id === user.userId && c.nhan_su_tao_id === user.employeeId &&
        c.phien_ban_id === latest?.id && (c.tep_id ?? c.phien_ban.tep_pdf_id) === reviewPdfId &&
        c.luot_xu_ly_id !== null && scopes.pendingTurnIds.has(c.luot_xu_ly_id);
      const comment:ContractComment = {
        deleted, canDelete,
        turnId:c.luot_xu_ly_id ?? undefined,round:c.luot_xu_ly?.dot_xu_ly,
        authorEmployeeId:c.nhan_su_tao_id,
        id:c.id,pdfId:c.tep_id ?? undefined,author:c.nhan_su_tao.ho_ten,createdAt:c.created_at.toISOString(),version:c.phien_ban.so_phien_ban,
        updatedAt:c.updated_at.toISOString(),
        roleCode:c.luot_xu_ly?.vai_tro,role:roles[c.luot_xu_ly?.vai_tro ?? ""],
        parentId:c.parent_id,body:deleted ? "Ý kiến đã được xóa" : proposal?.reason ?? c.noi_dung,
        anchor:anchor ? {page:anchor.page,...(anchor.quote && {quote:anchor.quote}),rects:anchor.rects} : null,
        suggestion:proposal && {replacement:c.noi_dung,role:roles[c.luot_xu_ly?.vai_tro ?? ""] ?? "",
          canEdit:(canReview || canNegotiate) && canDelete && !!anchor?.quote,
          status:resolution?.status ?? "open", mandatory:mandatoryIds.has(c.id), canUndo:false, inDraft,
          canConfirm:false,
          batchSize:resolution?.status==="accepted" ? resolution.batchSize : undefined},
      };
      if (c.luot_xu_ly?.buoc==="THUONG_THAO" && c.luot_xu_ly.quyet_dinh==="GUI_THAM_DINH_LAI" &&
          c.tep_id !== c.phien_ban.tep_pdf_id) {
        const presented = h.danh_sach_phien_ban.find(v=>v.tep_pdf_id===c.tep_id);
        if (presented) comment.version=presented.so_phien_ban;
        else {
          // Đã dàn trang lại sau khi gộp. Không dùng tọa độ nháp để tô lên bản khác.
          comment.anchor=null;
          if (proposal) comment.body=[anchor?.quote,c.noi_dung,proposal.reason].filter(Boolean).join(" → ");
        }
      }
      if (visible) visibleComments.push(comment);
      else {
        const attachment = legalFiles.get(c.tep_id!);
        if (attachment) (attachment.legalNotes ??= []).push(comment);
      }
    }
    const day = (d: Date | null) => d?.toISOString().slice(0,10) ?? "";
    // Người tham gia phụ lục chưa chắc có quyền xem hợp đồng gốc.
    const parent = h.parent_id === null ? null : await tx.hop_dong.findFirst({
      where: { id: h.parent_id, AND: [scopes.all] },
      select: { id: true, ma: true, ten: true, so_hop_dong: true },
    });
    const row = toRow(h, pending, user);
    return {
      ...row,
      appendixParent: parent ? { id: parent.id, code: parent.ma, title: parent.ten, number: parent.so_hop_dong ?? "" } : undefined,
      // Luồng của phụ lục theo phòng hiện tại của người lập, kể cả khi khác phòng lập bản gốc.
      canChooseApprovalRoute: !!row.canCreateAppendix && !!user.departmentId &&
        await isKhdtDepartment(tx, user.companyId, user.departmentId),
      attachmentTurnId,
      attachments: [...legalFiles.values(), ...h.danh_sach_tep.map(t => ({
        id:t.id, groupId:t.nhom_tai_lieu!, name:t.ten_tep_goc, size:t.kich_thuoc, mime:t.loai_mime,
        author:t.luot_xu_ly?.nhan_su_nhan.ho_ten ?? h.nhan_su_lap.ho_ten, createdAt:t.created_at.toISOString(),
        preview:attachmentPreview(t.loai_mime,t.tep_xem_truoc_id),
        canRemove:t.tai_khoan_tao_id === user.userId && attachmentTurnId === (t.luot_xu_ly_id ?? 0),
      }))],
      approvalRoute: canEdit && h.trang_thai === "NHAP" && !h.dot_xu_ly &&
        await isKhdtDepartment(tx, h.company_id, h.department_id)
        ? (h.luong_duyet_noi_bo === "QUA_BQLDA" ? "QUA_BQLDA" : "THONG_THUONG") : undefined,
      legalWord,canEdit,canNegotiate,canReview,approvalPath,legalRecipientCount,submitBlockedReason,phase4,signing,archive,
      canAssign,canRecall,legalCandidates,nextRecipientCount,
      levelOneVersion:h.phien_ban_chot_muc_1?.so_phien_ban ?? null,
      stoppedBeforeSeal: stoppedNegotiation && (stage === "decide" || stage === "seal"),
      canComment, canApplyWord:false, mandatoryChanges:mandatoryIds.size, hasSupplementFile,
      // Cùng thứ tự với getTurn khi người viết có nhiều lượt đồng thời.
      commentRoleCode:canComment ? reviewRole(h.trang_thai) ??
        phase4?.turns.filter(turn => turn.mine).sort((a,b) => a.id - b.id)[0]?.role : undefined,
      canEditNegotiationWord,
      negotiationDraft: canNegotiate && draftChanges ? negotiationChanges(draftChanges) : undefined,
      workingFile:showFile && file ? {id:file.id,pdfId:authorPdf?.id,name:workingVersion ? versionNames.get(workingVersion.id)!.name
        : legalWord?.draft?.sourceId === file.id ? legalWord.draft.name : file.ten_tep_goc,mime:file.loai_mime,size:file.kich_thuoc,pdfStatus} : null,
      comments:visibleComments,
      taxCode:h.ma_so_thue_doi_tac ?? "", signedOn:day(h.ngay_ky), validFrom:day(h.ngay_hieu_luc), validTo:day(h.ngay_het_han),
      registerHistory: h.trang_thai === "HOAN_THANH" ? registerHistory(h) : undefined,
      archiveLocation:h.noi_luu_ban_giay ?? "", completedAt:h.hoan_thanh_luc?.toISOString() ?? null,
      revision:h.phien_ban_ghi, round:h.dot_xu_ly, backHref:contractBackHref(back),
      fileCount:h._count.danh_sach_tep, commentCount:visibleComments.filter(c => !c.deleted).length,
      versions:h.danh_sach_phien_ban.map(v=>({id:v.id,sourceId:v.tep_nguon_id,pdfId:v.tep_pdf_id,
        legalWord:legalVersions.get(v.id),
        negotiationChanges:negotiationChanges(v.tep_nguon.thay_doi_thuong_thao),
        ...versionNames.get(v.id)!,mime:v.tep_nguon.loai_mime,size:v.tep_nguon.kich_thuoc,
        snapshot:Object.fromEntries(Object.entries(v.thong_tin_chot ?? {}).filter(([k,value])=>
          ["title","number","type","partner","taxCode","amount","currency","signedOn","validFrom","validTo"].includes(k)
          && typeof value==="string")) as Record<string,string>,
        version:v.so_phien_ban, author:v.nhan_su_chot.ho_ten,
        summary:v.tom_tat_thay_doi ?? "",createdAt:v.created_at.toISOString()})),
      history:history.map((l,index)=>{
        // Lượt giao và lượt nhận đích danh kế tiếp được tạo dưới cùng khóa hồ sơ.
        const next = history[index-1];
        const target = l.quyet_dinh === "GIAO_NHAP" && next?.vai_tro === "NHAP_BAN_QUET" ? next :
          l.trang_thai === "DA_CHUYEN_GIAO" && !archiveSteps.includes(l.buoc) && next?.buoc === l.buoc &&
          next.vai_tro === l.vai_tro && next.dot_xu_ly === l.dot_xu_ly &&
          next.phien_ban.so_phien_ban === l.phien_ban.so_phien_ban ? next : l;
        return {id:l.id, step:l.buoc==="TRINH_DUYET"?"Trình duyệt":CONTRACT_STATUS[l.buoc as ContractStatus] ?? "Xử lý hợp đồng",
        stepCode:l.buoc, roleCode:l.vai_tro, scope:reviewScope(l.pham_vi_tham_dinh_lai),
        outcomeCode:l.quyet_dinh ?? l.trang_thai, actor:l.nhan_su_thuc_hien?.ho_ten ?? "",
        role:roles[l.vai_tro] ?? "Người xử lý", recipient:target.nhan_su_nhan.ho_ten,
        outcome:l.buoc === "DUYET_DONG_THOI" && l.quyet_dinh === "YEU_CAU_SUA" ? "Từ chối"
          : outcomes[l.quyet_dinh ?? ""] ?? outcomes[l.trang_thai] ?? "Đã ghi nhận",
        reason:l.ly_do ?? "", version:l.phien_ban.so_phien_ban, round:l.dot_xu_ly,
        createdAt:l.created_at.toISOString(), endedAt:l.ket_thuc_luc?.toISOString() ?? null};
      }),
    };
  }, {isolationLevel: "RepeatableRead", timeout:15000});
  // Tên giai đoạn có thể đổi sau khi chốt dù bản trình giữ nguyên tệp gốc.
  if (detail) for (const item of detail.versions) item.label = contractVersionName(detail,item.version);
  // Tệp cũ chưa có cờ Track Changes. Đọc DOCX sau khi nhả kết nối DB,
  // lần lượt để hồ sơ nhiều bản không phải giải nén tất cả cùng lúc.
  if (detail?.attachments && legacyUploads.size) {
    const files:ContractDetailData["attachments"] = [];
    for (const file of detail.attachments) {
      const check = legacyUploads.get(file.id);
      if (check) {
        try { file.legalTracked = await check(); }
        catch { continue; }
        if (!file.legalTracked && !file.legalHistory) continue;
      }
      files.push(file);
    }
    detail.attachments = files;
  }
  // Nháp và bản trình cũ chưa có vùng sau. Chỉ đọc cặp tệp người dùng được
  // phép xem, sau khi đóng giao dịch. Không sửa lịch sử hay ghi lại tệp cũ.
  if (detail && !reportId) {
    const latest = detail.versions.find(v => v.version === detail.version);
    const changes = detail.negotiationDraft ?? latest?.negotiationChanges;
    const sourceId = detail.negotiationDraft ? detail.workingFile?.id : latest?.sourceId;
    if (sourceId && changes?.source !== "word" && changes?.edits.some(edit => !edit.after && !edit.bookmark)) {
      const base = detail.versions.find(v => v.version === changes.baseVersion);
      if (base) {
        try {
          const previous = await db.tep_hop_dong.findFirstOrThrow({
            where: { id:base.pdfId, hop_dong_id:id, company_id:user.companyId },
          });
          const current = await getContractFilePair(db, id, user.companyId, sourceId);
          if (detail.negotiationDraft || current.pdf.id === latest?.pdfId) {
            changes.edits = await recoverNegotiationEdits(
              await readContractBytes(previous), await readContractBytes(current.pdf), changes.edits,
            );
          }
        } catch { /* Vẫn xem được danh sách, yêu cầu bôi lại nếu không xác minh được vị trí. */ }
      }
    }
  }
  return detail;
}
