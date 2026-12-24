import { CONTRACT_STATUS, finalRoleLabels, rolesInScope, type ContractDetailData, type ContractPhase4, type ContractScope } from "@/lib/contract";
import { formatContractDate } from "./contract-view";

export const scopeLabels = {
  PHAP_CHE: "Pháp chế",
  KE_TOAN: "Kế toán",
  CA_HAI: "Pháp chế và Kế toán",
} satisfies Record<ContractScope, string>;

export function approved(turn: ContractPhase4["turns"][number]) {
  return turn.state === "approved" || turn.state === "auto";
}

export function nextReassessmentRole(phase: ContractPhase4, current: ContractPhase4["turns"][number]) {
  if (!phase.scope) return;
  const next = rolesInScope(phase.scope).find(role => role !== current.role &&
    !phase.turns.some(turn => turn.role === role && approved(turn)));
  return next && finalRoleLabels[next];
}

export function changeRequest(data: Pick<ContractDetailData, "phase4" | "history" | "status" | "round">) {
  if (data.status === "THUONG_THAO" && data.phase4?.required)
    // Chốt bản Word tạo phiên bản mới nhưng giữ yêu cầu sửa đến khi trình đợt mới.
    return data.history.find(t => t.round === data.round && t.outcomeCode === "YEU_CAU_SUA");
}

export const assessmentSteps = [
  { status: "THAM_DINH_PHAP_CHE", role: "Pháp chế", action: "Hoàn tất thẩm định", nextRole: "Kế toán trưởng" },
  { status: "KE_TOAN_TRUONG", role: "Kế toán trưởng", action: "Duyệt", nextRole: "Trưởng phòng Kế toán" },
  { status: "TRUONG_PHONG_KE_TOAN", role: "Trưởng phòng Kế toán", action: "Duyệt thẩm định", nextRole: null },
] as const;

export type ProgressState = "done" | "active" | "pending" | "returned" | "cancelled";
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
  & Partial<Pick<ContractDetailData, "approvalPath" | "signing" | "archive">>;
type Turn = ContractDetailData["history"][number];

// Không dựng sơ đồ các bước dự kiến sau khi đã dừng hoặc cất nháp.
export function inactiveContractStep(data: Pick<ContractDetailData, "status" | "history">) {
  if (data.status === "DA_CAT") return { title: "Bản nháp đã cất" };
  if (data.status === "DA_DUNG") {
    const event = data.history.find(t => t.outcomeCode === "DUNG_HO_SO");
    return { title: "Hồ sơ đã dừng", actor: event?.actor, time: event?.endedAt, reason: event?.reason };
  }
}

function person(turn: Turn) {
  return turn.actor || turn.recipient;
}

// Tự gộp giữ phiếu trên bản nguồn và mở lượt thương thảo trên bản kế tiếp
// trong cùng đợt. Nếu tệp không đổi, hai lượt vẫn dùng chung một bản.
function reviewedVersion(history: Turn[], target: number, decision: Turn) {
  return decision.version === target || (decision.version + 1 === target &&
    history.some(t => t.stepCode === "THUONG_THAO" && t.version === target && t.round === decision.round));
}

function completedReassessment(data: ProgressSource) {
  // Lịch sử xếp mới nhất trước. Chỉ đếm đủ kết luận cùng phạm vi, bản và đợt.
  const turns = data.history.filter(t => t.stepCode === "THAM_DINH_LAI");
  const last = turns[0];
  if (!last?.scope || !reviewedVersion(data.history, data.version, last)) return;
  const decisions = new Set(turns.filter(t => t.version === last.version && t.round === last.round && t.scope === last.scope &&
    t.outcomeCode === "DONG_Y").map(t => t.roleCode));
  if (!rolesInScope(last.scope).every(role => decisions.has(role))) return;
  return scopeLabels[last.scope] + " · Đợt " + last.round;
}

export function negotiationLabel(stage: ContractPhase4["stage"]) {
  if (stage === "decide" || stage === "seal") return "Chờ xác nhận thẩm định và thương thảo";
  return stage === "external" ? "Chờ trình bản sau thương thảo" : "Đang thương thảo";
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
  const closed = status === "HOAN_THANH" || status === "DA_HUY";
  const archiving = status === "CHO_LUU_TRU" || status === "CHO_XAC_NHAN_LAI";
  const comparing = status === "CHO_BAN_QUET" && !!data.archive?.scan;
  const handedOver = status === "CHO_BAN_QUET" || archiving || closed;
  const approvedVersion = signing || handedOver;
  const request = changeRequest(data);
  const locked = !!levelOneVersion && (version === levelOneVersion || negotiating || reassessing || voting || approvedVersion);
  // Sau thương thảo, bản mới và đợt mới vẫn tham chiếu đúng ba kết luận của lần thẩm định đầu.
  const lock = locked && data.history.find(t => t.stepCode === "TRUONG_PHONG_KE_TOAN" &&
    t.outcomeCode === "DONG_Y" && reviewedVersion(data.history, levelOneVersion, t));
  const initial = lock ? data.history.filter(t => t.version === lock.version && t.round === lock.round) : turns;
  const current: ProgressNode = {
    label: negotiating ? negotiationLabel(phase4?.stage) : comparing ? "Chờ đối chiếu bản quét" : CONTRACT_STATUS[status],
    state: status === "DA_HUY" ? "cancelled" : closed ? "done" : "active",
    detail: closed ? data.archive?.decidedBy ?? undefined
      : data.assignees.join(", ") || open?.recipient || (drafting || negotiating || signing ? author : undefined),
    time: closed && data.archive?.decidedAt ? formatContractDate(data.archive.decidedAt, true)
      : open ? "Nhận " + formatContractDate(open.createdAt, true) : undefined,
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
  const roles = voting || approvedVersion ? phase4?.turns : undefined;
  const finalRoles = Object.entries(finalRoleLabels).map(([role, label]): ProgressNode => {
    const turn = roles?.find(t => t.role === role);
    if (!turn) return pending(label);
    return { label, state: approved(turn) ? "done" : "active",
      detail: (turn.state === "auto" ? "Tự duyệt · " : "") + turn.name };
  });
  const approval: ProgressNode = voting || approvedVersion
    ? {label: "Duyệt đồng thời", state: approvedVersion ? "done" : "active", detail: finalRoles.filter(r => r.state === "done").length + "/4 đã duyệt"}
    : request?.stepCode === "DUYET_DONG_THOI"
    ? {label: "Duyệt đồng thời", state: "returned", detail: "Từ chối"}
    : pending("Duyệt đồng thời", "4 vai trò");
  const mustReassess = negotiating && !!(phase4?.required || (phase4?.stage ? phase4.stage === "external" : phase4?.changed));
  const last = !mustReassess && completedReassessment(data);
  const repeat: ProgressNode = reassessing
    ? { ...current, detail: phase4?.turns.find(turn => turn.state === "pending")?.label
      ?? (phase4?.scope ? scopeLabels[phase4.scope] : current.detail) }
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
    negotiation: negotiating ? current : reassessing || voting || approvedVersion
      ? {label: "Thương thảo", state: "done", detail: author} : pending("Thương thảo", "Người lập"),
    repeat, mustReassess, approval, finalRoles,
    sign: handedOver ? {label: "Đã ký nháy", state: "done", detail: data.signing?.signedBy || author}
      : signing ? current : pending("Ký nháy", "Người lập"),
    paper: handedOver && data.archive?.scan ? {label: "Đã nhập bản quét", state: "done", detail: data.archive.scan.uploadedBy}
      : handedOver && !closed ? {label: "Chờ bản giấy đã ký", state: "active"} : pending("TGĐ ký giấy"),
    digital: handedOver ? {label: "Đã chuyển bản số đến Kế toán", state: "done"} : pending("Kế toán nhận bản số"),
    archive: status === "HOAN_THANH" ? { ...current, label: "Đã lưu trữ" }
      : status === "DA_HUY" || archiving || comparing ? current : pending("Lưu trữ", "Kế toán"),
  };
}
