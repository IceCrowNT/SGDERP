export const contractWordType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// Số kỹ thuật 0 dành cho nháp chưa trình. Không đổi khóa hoặc đánh lại số bản đã lưu.
export function versionLabel(technical: number) {
  return `V${Math.max(0, technical - 1)}`;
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
export type ContractRow = {
  id: number;
  code: string;
  title: string;
  number: string;
  partner: string;
  type: string;
  amount: string;
  currency: string;
  author: string;
  department: string;
  status: ContractStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  pending: boolean;
  assignees: string[];
};
export type ContractRegisterData = {
  rows: ContractRow[];
  query: ContractQuery;
  counts: Record<ContractQuery["view"], number>;
  total: number;
  pageSize: number;
  canCreate: boolean;
  otherReaderCount: number;
  createBlockedReason: string | null;
  readAll: boolean;
};
export type ContractAnchor = {
  page:number;
  quote?:string;
  rects:{x:number;y:number;width:number;height:number}[];
};
export type ContractComment = {
  id:number;version:number;parentId:number|null;author:string;body:string;createdAt:string;
  roleCode?:string;
  role?:string;
  anchor:ContractAnchor|null;
  suggestion?: {
    replacement:string;
    role:string;
    status:"open"|"accepted"|"agreed"|"kept";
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
export type ContractDetailData = ContractRow & {
  phase4?: ContractPhase4;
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
  canReview: boolean;
  canAssign: boolean;
  canRecall: boolean;
  legalCandidates: {accountId:number;employeeId:number;name:string;department:string;username:string}[];
  nextRecipientCount: number;
  levelOneVersion: number | null;
  legalRecipientCount: number;
  otherReaderCount: number;
  canComment: boolean;
  commentRoleCode?: string;
  mandatoryChanges?: number;
  hasSupplementFile?: boolean;
  canApplyWord: boolean;
  submitBlockedReason: string | null;
  approvalPath: {stepCode:ContractStatus;role:string;name:string;auto:boolean}[];
  workingFile: {id:number;name:string;mime:string;size:number;pdfStatus?:"pending"|"ready"|"error"} | null;
  comments: ContractComment[];
  backHref: string;
  fileCount: number;
  commentCount: number;
  versions: {id:number;version:number; author:string; createdAt:string; summary:string;
    sourceId:number;pdfId:number;name:string;mime:string;size:number;snapshot:Record<string,string>}[];
  history: {id:number; step:string; stepCode:string; role:string; roleCode?:string; scope?:ContractScope|null; actor:string; recipient:string; outcome:string; outcomeCode:string; reason:string; version:number; round:number; createdAt:string; endedAt:string|null}[];
};
export type ContractDraftInput = {
  requestId: string;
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
export type ContractSaveResult = {success:true; id:number; pdfId?:number} | {success:false; error:string; fieldErrors?:Record<string,string[]|undefined>; choice?:ContractWordChoice; canAgreeManually?:boolean};

export function registerHref(query: ContractQuery) {
  const params = new URLSearchParams();
  if (query.view !== "all") params.set("view", query.view);
  for (const key of ["q", "partner", "status", "from", "to"] as const) {
    if (query[key]) params.set(key, query[key]);
  }
  if (query.page > 1) params.set("page", String(query.page));
  return params.size ? `/contracts?${params}` : "/contracts";
}
