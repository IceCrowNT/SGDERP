import type { ContractComparison } from "./contract-compare-types";

export const contractWordAnchorError = "Chưa xác định được đoạn tương ứng trong Word.";
export const contractWordType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// Mã đối chiếu nội bộ. Tên trên hồ sơ phụ thuộc vào mốc xử lý của từng bản.
export function versionLabel(technical: number) {
  return `V${Math.max(0, technical - 1)}`;
}

type VersionContext = {
  version: number;
  levelOneVersion: number | null;
  history: readonly { version: number; outcomeCode: string; stepCode?:string; round?:number }[];
  phase4?: Pick<ContractPhase4, "stage">;
  stoppedBeforeSeal?: boolean;
};

function numberedName(name: string, occurrence: number) {
  return occurrence > 1 ? name + " lần " + occurrence : name;
}

// Các lần bổ sung trước khi duyệt thẩm định vẫn là soạn thảo. Khi không cần sửa,
// cùng tệp có thể là bản soạn thảo lúc trình và bản hoàn thành khi đem đi thương thảo.
export function contractVersionName(data: VersionContext, version = data.version, stepCode?: string) {
  const first = data.levelOneVersion;
  if (!version) {
    if (data.phase4?.stage === "external") return "Bản sau thương thảo";
    return "Bản soạn thảo";
  }
  const draft = numberedName("Bản soạn thảo", version);
  if (!first || version < first) return draft;
  if (version === first && stepCode && ![
    "THUONG_THAO", "THAM_DINH_LAI", "DUYET_DONG_THOI", "CHO_KY_NHAY",
    "CHO_BAN_QUET", "CHO_LUU_TRU", "CHO_XAC_NHAN_LAI", "DA_DUNG",
  ].includes(stepCode)) return draft;

  // CHOT_THUONG_THAO ghi trên bản nguồn, bản kế tiếp mới chứa toàn bộ chỉnh sửa.
  // Gửi thẩm định lại cùng tệp chỉ tăng đợt, không sinh thêm bản sau thương thảo.
  const completed = new Set<number>();
  // Khi tự chốt, lượt của người lập bắt đầu ở bản kế tiếp ngay
  // trong cùng đợt với phiếu thẩm định lại, không tạo một phiếu chốt giả.
  const reviewed = new Set(data.history.filter(t=>t.stepCode==="THAM_DINH_LAI" && t.outcomeCode==="DONG_Y" && t.round)
    .map(t=>t.round+"/"+(t.version+1)));
  let usedFirst = false;
  for (const turn of data.history) {
    if (turn.stepCode==="THUONG_THAO" && turn.version<=version && reviewed.has(turn.round+"/"+turn.version))
      completed.add(turn.version);
    if (turn.version === first && ["XAC_NHAN_ON_DINH", "GUI_THAM_DINH_LAI"].includes(turn.outcomeCode))
      usedFirst = true;
    if (turn.outcomeCode === "CHOT_THUONG_THAO" && turn.version >= first && turn.version < version)
      completed.add(turn.version + 1);
  }
  const awaitingChanges = data.stoppedBeforeSeal || data.phase4?.stage === "decide" || data.phase4?.stage === "seal";
  if (version === first)
    return usedFirst || (data.version === first && !awaitingChanges) ? "Bản hoàn thành thẩm định" : draft;
  if (completed.has(version)) return numberedName("Bản hoàn thành thẩm định", completed.size + Number(usedFirst));
  return numberedName("Bản sau thương thảo", version - first - completed.size);
}

// Luôn lấy gốc từ tệp trình đầu tiên, không nối thêm hậu tố vào tên của bản trước.
export function contractFileName(original: string, version: number, stage: string, extension: "docx" | "pdf") {
  const suffix = `-V${version}-${stage}.${extension}`;
  const stem = original.replace(/\.(docx|pdf)$/i, "").normalize("NFC");
  // Giữ trọn hậu tố trong giới hạn tên ERP (200 ký tự) và hệ thống tệp (255 byte).
  const encoder = new TextEncoder();
  let prefix = "", bytes = encoder.encode(suffix).length;
  for (const char of stem) {
    bytes += encoder.encode(char).length;
    if (bytes > 255 || prefix.length + char.length + suffix.length > 200) break;
    prefix += char;
  }
  return (prefix.trimEnd() || "Hop-dong") + suffix;
}

// Giai đoạn tạo bản không thay đổi khi người dùng mở lại bản cũ.
export function versionStage(version: number, firstStep?: string) {
  if (version > 1 && firstStep === "THUONG_THAO")
    return {label:"Bản hoàn thành thẩm định", stage:"Hoan-thanh-tham-dinh"};
  if (version > 1 && firstStep === "THAM_DINH_LAI")
    return {label:"Bản sau thương thảo", stage:"Sau-thuong-thao"};
  return {label:numberedName("Bản soạn thảo", version), stage:version === 1 ? "Soan-thao" : "Bo-sung"};
}

export function versionFileName(original: string, version: number, firstStep: string | undefined, mime: string) {
  const word = mime === contractWordType;
  if (version === 1) return word ? original : original.replace(/\.docx$/i, ".pdf");
  return contractFileName(original, version, versionStage(version, firstStep).stage, word ? "docx" : "pdf");
}

export const contractPreviewQuietMs = 5_000;
export const contractPreviewLeaseMs = 120_000;

export const CONTRACT_STATUS = {
  NHAP: "Bản nháp",
  CHO_TRUONG_BO_PHAN: "Chờ Trưởng bộ phận",
  CHO_TRUONG_PHONG: "Chờ Trưởng phòng",
  CHO_DUYET_KHDT: "Chờ Trưởng phòng KHĐT",
  CHO_DUYET_BQLDA: "Chờ Ban QLDA",
  BO_SUNG: "Chờ bổ sung",
  THAM_DINH_PHAP_CHE: "Thẩm định Pháp chế",
  KE_TOAN_TRUONG: "Chờ Kế toán trưởng",
  TRUONG_PHONG_KE_TOAN: "Chờ Trưởng phòng Kế toán",
  THUONG_THAO: "Thương thảo",
  THAM_DINH_LAI: "Thẩm định lại",
  DUYET_DONG_THOI: "Duyệt đồng thời",
  CHO_KY_NHAY: "Chờ ký nháy",
  CHO_BAN_QUET: "Chờ bản quét",
  CHO_LUU_TRU: "Chờ duyệt lưu",
  CHO_XAC_NHAN_LAI: "Chờ xác nhận lại",
  HOAN_THANH: "Hoàn thành",
  DA_HUY: "Đã hủy",
  DA_CAT: "Đã cất",
  DA_DUNG: "Đã dừng",
} as const;

export type ContractStatus = keyof typeof CONTRACT_STATUS;
export type ContractQuery = {
  view: "all" | "mine" | "pending";
  q: string;
  partner: string;
  status: ContractStatus | "";
  from: string;
  to: string;
  page: number;
};
export const contractRegisterKeys = ["title","type","number","partner","taxCode","amount","currency","signedOn","validFrom","validTo"] as const;
export type ContractRegisterFields = Record<typeof contractRegisterKeys[number], string>;
export type ContractRegisterHistory = {
  actor:string; at:string; changes:{field:keyof ContractRegisterFields | "location";before:string;after:string}[];
};
export type ContractRow = {
  canEditRegister?: boolean;
  id: number;
  code: string;
  title: string;
  number: string;
  partner: string;
  taxCode?: string;
  isAppendix?: boolean;
  canCreateAppendix?: boolean;
  type: string;
  amount: string;
  currency: string;
  author: string;
  department: string;
  status: ContractStatus;
  lifecycle?: "shelve" | "resume" | "stop";
  revision?: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  pending: boolean;
  assignees: string[];
  deadlines?: { branch: string; label: string; due: string }[];
};
export type ContractAppendixParent = Pick<ContractRow, "id" | "code" | "title" | "number" | "partner" | "taxCode">;
export const contractApprovalRoutes = ["THONG_THUONG", "QUA_BQLDA"] as const;
export type ContractApprovalRoute = typeof contractApprovalRoutes[number];
export type ContractRegisterData = {
  rows: ContractRow[];
  query: ContractQuery;
  counts: Record<ContractQuery["view"], number>;
  total: number;
  pageSize: number;
  canCreate: boolean;
  canChooseApprovalRoute: boolean;
  createBlockedReason: string | null;
  readAll: boolean;
};
export type ContractAnchor = {
  page:number;
  quote?:string;
  rects:{x:number;y:number;width:number;height:number}[];
};
export type NegotiationEdit = {
  id:string;
  anchor:ContractAnchor & {quote:string};
  replacement:string;
  reason:string;
  // Vị trí trên bản đã dàn trang. Vắng trên các nháp cũ chưa có dấu mốc.
  bookmark?:string;
  after?:ContractAnchor[];
  context?:{prefix:string; suffix:string};
};
export type NegotiationChanges = {
  baseVersion:number;
  edits:NegotiationEdit[];
  // Chỉ đối chiếu Word toàn văn mới có thể hoàn tất mà không có mục nào.
  source?:"word";
  status?:"ready"|"partial"|"unavailable";
};
export type LegalWordRequest = {id:number;revision:number;version:number;turnId:number;requestId:string};
export type LegalWordFile = {label?:string;pdfName?:string;sourceId:number;pdfId:number;name:string;size:number;mime:string};
export type LegalWordView = {
  role?:string;
  draftLabel?:string;
  issuedWithOwnEdits?:boolean;
  previous?:LegalWordView[];
  sessionRole?:string;
  canUpload?:boolean;
  ownDraft?:boolean;
  // Lượt nguồn luôn phục vụ lịch sử. turnId chỉ cấp cho người đang xử lý.
  history?:{turnId:number;round:number;author:string;createdAt:string};
  turnId?:number;
  issued?:LegalWordFile;
  draft?:LegalWordFile;
  changes?:NegotiationChanges;
};

export type ContractComment = {
  turnId?:number;
  round?:number;
  pdfId?:number;
  deleted?:boolean;
  canDelete?:boolean;
  authorEmployeeId:number;
  id:number;version:number;parentId:number|null;author:string;body:string;createdAt:string;
  updatedAt?:string;
  roleCode?:string;
  role?:string;
  anchor:ContractAnchor|null;
  suggestion?: {
    replacement:string;
    role:string;
    status:"open"|"accepted"|"agreed"|"kept";
    canEdit?:boolean;
    mandatory?:boolean;
    canConfirm?:boolean;
    canUndo:boolean;
    inDraft?:boolean;
    batchSize?:number;
  };
};
export type ContractWordChoice = {
  commentId:number;
  choices:{
    offset:number;
    occurrence:number;
    before:string;
    original:string;
    replacement:string;
    after:string;
  }[];
};
export type SuggestionDecision = "accept" | "agree" | "confirm" | "keep" | "undo";
export type ContractScope = "PHAP_CHE" | "KE_TOAN" | "CA_HAI";
export const finalRoleLabels = {
  TRUONG_PHONG: "Trưởng phòng",
  PHAP_CHE: "Pháp chế",
  KE_TOAN_TRUONG: "Kế toán trưởng",
  TRUONG_PHONG_KE_TOAN: "Trưởng phòng Kế toán",
} as const;
export type ContractReviewRole = keyof typeof finalRoleLabels;
export const expertRoles = ["PHAP_CHE", "KE_TOAN_TRUONG", "TRUONG_PHONG_KE_TOAN"] as const;
export function rolesInScope(scope: ContractScope) {
  return expertRoles.filter((role) => (role === "PHAP_CHE" ? scope !== "KE_TOAN" : scope !== "PHAP_CHE"));
}
export type ContractPhase4 = {
  stage?: "decide" | "seal" | "ready" | "external";
  changed: boolean;
  required: boolean;
  finalIssue: string | null;
  scope: ContractScope | null;
  turns: {
    id: number;
    role: ContractReviewRole;
    label: string;
    name: string;
    mine: boolean;
    state: "pending" | "approved" | "auto" | "returned" | "cancelled";
  }[];
};
export type ContractArchive = {
  locations?: { id: number; label: string; description?: string }[];
  canUpload: boolean;
  canAssign: boolean;
  canCompare: boolean;
  canDecide: boolean;
  canCancel: boolean;
  candidates: { accountId: number; employeeId: number; name: string }[];
  assignedTo: string | null;
  scan: { id: number; name: string; size: number; createdAt: string; uploadedBy: string } | null;
  report: ContractComparison | null;
  reportId: number | null;
  reports: { id: number; name: string; createdAt: string }[];
  readOnly: boolean;
  reason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  error: string | null;
};

export function archiveHasWarnings(report: ContractComparison) {
  return report.hasDifferences || report.pages.some(page => page.issues.some(issue => issue.kind === "uncertain"));
}

export type ContractAttachment = {
  legalSource?: boolean;
  legalRole?: string;
  legalTracked?: boolean;
  legalHistory?: "previous" | "replaced";
  legalNotes?: ContractComment[];
  id: number;
  groupId: string;
  name: string;
  size: number;
  mime: string;
  author: string;
  createdAt: string;
  preview: "image" | "pdf" | null;
  canRemove: boolean;
};

export type ContractDetailData = ContractRow & {
  registerHistory?: ContractRegisterHistory[];
  appendixParent?: Pick<ContractRow, "id" | "code" | "title" | "number">;
  canChooseApprovalRoute?: boolean;
  attachments?: ContractAttachment[];
  attachmentTurnId?: number;
  legalWord?:LegalWordView;
  approvalRoute?: ContractApprovalRoute;
  archive?: ContractArchive;
  phase4?: ContractPhase4;
  stoppedBeforeSeal?: boolean;
  signing?: {
    canSign: boolean;
    blockedReason: string | null;
    recipientCount: number;
    attachmentCount: number;
    signedBy: string | null;
    signedAt: string | null;
    files: { id: number; name: string; size: number; versionId: number }[];
  };
  taxCode: string;
  signedOn: string;
  validFrom: string;
  validTo: string;
  archiveLocation: string;
  completedAt: string | null;
  round: number;
  revision: number;
  canEdit: boolean;
  canNegotiate: boolean;
  canEditNegotiationWord?: boolean;
  negotiationDraft?: NegotiationChanges;
  canReview: boolean;
  canAssign: boolean;
  canRecall: boolean;
  legalCandidates: {accountId:number;employeeId:number;name:string;department:string;username:string}[];
  nextRecipientCount: number;
  levelOneVersion: number | null;
  legalRecipientCount: number;
  canComment: boolean;
  commentRoleCode?: string;
  mandatoryChanges?: number;
  hasSupplementFile?: boolean;
  canApplyWord: boolean;
  submitBlockedReason: string | null;
  approvalPath: {stepCode:ContractStatus;role:string;name:string;auto:boolean}[];
  workingFile: {id:number;pdfId?:number;name:string;mime:string;size:number;pdfStatus?:"pending"|"ready"|"error"} | null;
  comments: ContractComment[];
  backHref: string;
  fileCount: number;
  commentCount: number;
  versions: {id:number;version:number;label?:string;pdfName?:string; author:string; createdAt:string; summary:string;
    legalWord?:LegalWordView;
    negotiationChanges?:NegotiationChanges;
    sourceId:number;pdfId:number;name:string;mime:string;size:number;snapshot:Record<string,string>}[];
  history: {id:number; step:string; stepCode:string; role:string; roleCode?:string; scope?:ContractScope|null; actor:string; recipient:string; outcome:string; outcomeCode:string; reason:string; version:number; round:number; createdAt:string; endedAt:string|null}[];
};
export type ContractDraftInput = {
  requestId: string;
  parentId?: number;
  approvalRoute?: ContractApprovalRoute;
  signedOn?: string;
  validFrom?: string;
  validTo?: string;
  id?: number;
  revision?: number;
  title: string;
  number: string;
  type: string;
  partner: string;
  taxCode: string;
  amount: string;
  currency: string;
};
export type ContractSaveResult = {success:true; id:number; pdfId?:number; fileId?:number; revision?:number; updatedAt?:string} | {success:false; error:string; fieldErrors?:Record<string,string[]|undefined>; choice?:ContractWordChoice; canAgreeManually?:boolean};

export function registerHref(query: ContractQuery) {
  const params = new URLSearchParams();
  if (query.view !== "all") params.set("view", query.view);
  for (const key of ["q", "partner", "status", "from", "to"] as const) {
    if (query[key]) params.set(key, query[key]);
  }
  if (query.page > 1) params.set("page", String(query.page));
  return params.size ? `/contracts?${params}` : "/contracts";
}
