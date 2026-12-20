import { CONTRACT_STATUS, finalRoleLabels, versionLabel, type ContractDetailData, type ContractPhase4, type ContractScope } from "@/lib/contract";
import { formatContractDate } from "./contract-view";

export const scopeLabels = {
  PHAP_CHE: "Pháp chế",
  KE_TOAN: "Kế toán",
  CA_HAI: "Pháp chế và Kế toán",
} satisfies Record<ContractScope, string>;

export function approved(turn: ContractPhase4["turns"][number]) {
  return turn.state === "approved" || turn.state === "auto";
}

export function changeRequest(data: Pick<ContractDetailData, "phase4" | "history" | "status" | "version" | "round">) {
  if (data.status === "THUONG_THAO" && data.phase4?.required)
    return data.history.find(t => t.version === data.version && t.round === data.round && t.outcomeCode === "YEU_CAU_SUA");
}

export const assessmentSteps = [
  { status: "THAM_DINH_PHAP_CHE", role: "Pháp chế", action: "Hoàn tất thẩm định", nextRole: "Kế toán trưởng" },
  { status: "KE_TOAN_TRUONG", role: "Kế toán trưởng", action: "Duyệt", nextRole: "Trưởng phòng Kế toán" },
  { status: "TRUONG_PHONG_KE_TOAN", role: "Trưởng phòng Kế toán", action: "Duyệt và chốt mức 1", nextRole: null },
] as const;

export type ProgressState = "done" | "active" | "pending" | "returned";
export type ProgressNode = {
  label: string;
  state: ProgressState;
  detail?: string;
  time?: string;
};
export type ContractProgress = {
  start: ProgressNode;
  internal: ProgressNode;
  khdt?: ProgressNode[];
  assessment: ProgressNode;
  reviews: ProgressNode[];
  approvedCount: number;
  locked: boolean;
  lockedVersion?: number;
  negotiation: ProgressNode;
  repeat: ProgressNode;
  mustReassess: boolean;
  approval: ProgressNode;
  finalRoles: ProgressNode[];
  sign: ProgressNode;
  paper: ProgressNode;
  digital: ProgressNode;
  archive: ProgressNode;
  current: ProgressNode;
  returnedBy?: string;
  reason?: string;
};

type ProgressSource = Pick<ContractDetailData, "version" | "round" | "status" | "assignees" | "author" | "history" | "levelOneVersion" | "phase4">
  & Partial<Pick<ContractDetailData, "approvalPath">>;
type Turn = ContractDetailData["history"][number];

function person(turn: Turn) {
  return turn.actor || turn.recipient;
}

function completedReassessment(data: ProgressSource) {
  // Lịch sử xếp mới nhất trước. Chỉ đếm đủ kết luận cùng phạm vi, bản và đợt.
  const turns = data.history.filter(t => t.version === data.version && t.stepCode === "THAM_DINH_LAI");
  const last = turns[0];
  if (!last?.scope) return;
  const decisions = new Set(turns.filter(t => t.round === last.round && t.scope === last.scope &&
    t.outcomeCode === "DONG_Y").map(t => t.roleCode));
  if (last.scope !== "KE_TOAN" && !decisions.has("PHAP_CHE")) return;
  if (last.scope !== "PHAP_CHE" && (!decisions.has("KE_TOAN_TRUONG") || !decisions.has("TRUONG_PHONG_KE_TOAN"))) return;
  return scopeLabels[last.scope] + " · Đợt " + last.round;
}

// Một lần giải trình có thể mở đợt mới trên cùng bản. Không mang phiếu từ đợt cũ sang.
export function getContractProgress(data: ProgressSource): ContractProgress {
  const { status, version, round, author, phase4, levelOneVersion } = data;
  const turns = data.history.filter(t => t.version === version && t.round === round);
  const open = turns.find(t => t.stepCode === status && !t.endedAt);
  const returned = status === "BO_SUNG" ? turns.find(t => t.outcomeCode === "TRA_BO_SUNG") : undefined;
  const drafting = status === "NHAP" || status === "BO_SUNG";
  const negotiating = status === "THUONG_THAO";
  const reassessing = status === "THAM_DINH_LAI";
  const voting = status === "DUYET_DONG_THOI";
  const signing = status === "CHO_KY_NHAY";
  const request = changeRequest(data);
  const locked = !!levelOneVersion && (version === levelOneVersion || negotiating || reassessing || voting || signing);
  // Sau thương thảo, bản mới và đợt mới vẫn tham chiếu đúng ba kết luận của lần chốt mức 1.
  const lock = locked && data.history.find(t => t.version === levelOneVersion &&
    t.stepCode === "TRUONG_PHONG_KE_TOAN" && t.outcomeCode === "DONG_Y");
  const initial = lock ? data.history.filter(t => t.version === levelOneVersion && t.round === lock.round) : turns;
  const negotiationLabel = phase4?.stage === "decide" || phase4?.stage === "seal" ? "Chờ xác nhận chỉnh sửa và xuất PDF"
    : phase4?.stage === "external" ? "Chờ trình " + versionLabel(version + 1) + " sau thương thảo"
    : "Đang thương thảo";
  const current: ProgressNode = {
    label: negotiating ? negotiationLabel : CONTRACT_STATUS[status],
    state: "active",
    detail: data.assignees.join(", ") || open?.recipient || (drafting || negotiating || signing ? author : undefined),
    time: open ? "Nhận " + formatContractDate(open.createdAt, true) : undefined,
  };

  const khdtSteps = [
    { code: "CHO_DUYET_KHDT", label: "Trưởng phòng KHĐT" },
    { code: "CHO_DUYET_BQLDA", label: "Ban QLDA" },
  ];
  const isKhdt = khdtSteps.some(s => s.code === status || initial.some(t => t.stepCode === s.code) ||
    data.approvalPath?.some(m => m.stepCode === s.code));
  const khdt = isKhdt ? khdtSteps.map(({ code, label }): ProgressNode => {
    if (code === status) return { label, state: "active" };
    if (code === returned?.stepCode) return { label, state: "returned", detail: person(returned) };
    const turn = initial.find(t => t.stepCode === code && (t.outcomeCode === "DONG_Y" || t.outcomeCode === "TU_DUYET"));
    return turn ? { label, state: "done", detail: (turn.outcomeCode === "TU_DUYET" ? "Tự duyệt · " : "") + person(turn) }
      : { label, state: "pending" };
  }) : undefined;
  const internalCodes = khdt ? khdtSteps.map(s => s.code) : ["CHO_TRUONG_BO_PHAN", "CHO_TRUONG_PHONG"];
  const manager = initial.find(t => t.stepCode === internalCodes[1] &&
    (t.outcomeCode === "DONG_Y" || t.outcomeCode === "TU_DUYET"));
  const internal: ProgressNode = { label: "Duyệt nội bộ", state: "pending" };
  if (internalCodes.includes(status)) {
    internal.state = "active";
    internal.detail = current.detail;
  } else if (returned && internalCodes.includes(returned.stepCode)) {
    internal.state = "returned";
    internal.detail = person(returned);
  } else if (manager) {
    internal.state = "done";
    internal.detail = (manager.outcomeCode === "TU_DUYET" ? "Tự duyệt · " : "") + person(manager);
  }

  // Vai trò là đơn vị đếm. Cùng một người có thể kết luận riêng hai cấp Kế toán.
  const reviews = assessmentSteps.map(({ status: step, role: label }): ProgressNode => {
    if (step === status) return { ...current, label };
    if (returned?.stepCode === step) return { label, state: "returned", detail: person(returned) };
    const decision = initial.find(t => t.stepCode === step && t.outcomeCode === "DONG_Y");
    return decision ? { label, state: "done", detail: person(decision) } : { label, state: "pending" };
  });
  const approvedCount = reviews.filter(step => step.state === "done").length;
  const reviewState = reviews.find(step => step.state === "active" || step.state === "returned")?.state;
  const pending = (label: string, detail?: string): ProgressNode => ({ label, state: "pending", detail });
  const roles = voting || signing ? phase4?.turns : undefined;
  const finalRoles = Object.entries(finalRoleLabels).map(([role, label]): ProgressNode => {
    const turn = roles?.find(t => t.role === role);
    if (!turn) return pending(label);
    return { label, state: approved(turn) ? "done" : "active",
      detail: (turn.state === "auto" ? "Tự duyệt · " : "") + turn.name };
  });
  const approval: ProgressNode = voting || signing
    ? {label: "Duyệt đồng thời", state: signing ? "done" : "active", detail: finalRoles.filter(r => r.state === "done").length + "/4 đã duyệt"}
    : request?.stepCode === "DUYET_DONG_THOI"
    ? {label: "Duyệt đồng thời", state: "returned", detail: "Yêu cầu sửa"}
    : pending("Duyệt đồng thời", "4 vai trò");
  const mustReassess = negotiating && !!(phase4?.required || (phase4?.stage ? phase4.stage === "external" : phase4?.changed));
  const last = !mustReassess && completedReassessment(data);
  const repeat: ProgressNode = reassessing
    ? { ...current, detail: phase4?.scope ? scopeLabels[phase4.scope] : current.detail }
    : request?.stepCode === "THAM_DINH_LAI"
    ? {label: "Thẩm định lại", state: "returned", detail: "Yêu cầu sửa"}
    : last
    ? {label: "Thẩm định lại", state: "done", detail: last}
    : pending("Thẩm định lại", "Pháp chế, Kế toán hoặc cả hai");
  return {
    start: { label: status === "BO_SUNG" ? "Bổ sung hồ sơ" : "Lập hồ sơ", state: drafting ? "active" : "done", detail: author },
    internal, khdt,
    assessment: { label: "Thẩm định", state: reviewState ?? (approvedCount === reviews.length ? "done" : "pending") },
    reviews, approvedCount, locked, lockedVersion: locked ? levelOneVersion : undefined, current,
    returnedBy: returned && [returned.role, person(returned)].filter(Boolean).join(" · "),
    reason: returned?.reason,
    negotiation: negotiating ? current : reassessing || voting || signing
      ? {label: "Thương thảo", state: "done", detail: author} : pending("Thương thảo", "Người lập"),
    repeat, mustReassess, approval, finalRoles,
    sign: signing ? current : pending("Ký nháy", "Người lập"),
    paper: pending("TGĐ ký giấy"),
    digital: pending("Văn thư nhận bản số"),
    archive: status === "HOAN_THANH" ? { label: "Đã lưu trữ", state: "done" } : pending("Lưu trữ", "Văn thư"),
  };
}
