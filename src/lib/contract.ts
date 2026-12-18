export const CONTRACT_STATUS = {
  NHAP: "Bản nháp",
  CHO_TRUONG_BO_PHAN: "Chờ Trưởng bộ phận",
  CHO_TRUONG_PHONG: "Chờ Trưởng phòng",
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
  createBlockedReason: string | null;
  readAll: boolean;
};
export type ContractDetailData = ContractRow & {
  taxCode: string;
  signedOn: string;
  validFrom: string;
  validTo: string;
  archiveLocation: string;
  completedAt: string | null;
  round: number;
  revision: number;
  canEdit: boolean;
  backHref: string;
  fileCount: number;
  commentCount: number;
  versions: {version:number; author:string; createdAt:string; summary:string}[];
  history: {id:number; step:string; role:string; recipient:string; outcome:string; reason:string; version:number; round:number; createdAt:string; endedAt:string|null}[];
};
export type ContractDraftInput = {
  requestId: string;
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
export type ContractSaveResult = {success:true; id:number} | {success:false; error:string; fieldErrors?:Record<string,string[]|undefined>};

export function registerHref(query: ContractQuery) {
  const params = new URLSearchParams();
  if (query.view !== "all") params.set("view", query.view);
  for (const key of ["q", "partner", "status", "from", "to"] as const) {
    if (query[key]) params.set(key, query[key]);
  }
  if (query.page > 1) params.set("page", String(query.page));
  return params.size ? `/contracts?${params}` : "/contracts";
}
