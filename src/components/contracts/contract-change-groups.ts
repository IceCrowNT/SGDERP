import type { ContractComment, ContractDetailData, NegotiationChanges } from "@/lib/contract";
import { reviewWordCopies } from "./contract-view";

export type ChangeOrigin = {
  version: number;
  kind: "legal" | "negotiated" | "draft";
  draftPdfId?: number;
  changes: NegotiationChanges;
};

export type ChangeGroup = {
  key: string;
  role: string;
  author: string;
  round?: number;
  time: string;
  origin?: ChangeOrigin;
  notes: ContractComment[];
};

type HistoryData = Pick<ContractDetailData, "legalWord" | "versions" | "version" | "history" | "comments" |
  "negotiationDraft" | "author" | "round" | "updatedAt">;

// Chỉ dùng các tệp và ý kiến đã qua lọc quyền. Không suy người sửa từ tên tác giả trong Word.
export function contractChangeGroups(data: HistoryData, qrVersion?: number) {
  const groups = new Map<string, ChangeGroup>();
  const turns = new Map(data.history.map(turn => [turn.id, turn]));
  const comparedTurns = new Set<number>();
  for (const item of data.versions) {
    if (qrVersion && item.version !== qrVersion) continue;
    const changes = item.negotiationChanges;
    if (changes) {
      // Lượt gửi gắn với bản đầu vào. Lần gửi lại giữ nguyên tệp không tạo thêm nhóm.
      const turn = data.history.find(t => t.stepCode === "THUONG_THAO" && t.outcomeCode === "GUI_THAM_DINH_LAI" &&
        t.version === changes.baseVersion);
      if (turn && changes.edits.length) comparedTurns.add(turn.id);
      const key = "submitted-" + item.id;
      groups.set(key, {key, role:"Người lập", author:item.author, round:turn?.round, time:item.createdAt,
        origin:{version:item.version,kind:"negotiated",changes},notes:[]});
    }
    const legal = (item.version === data.version ? data.legalWord : undefined) ?? item.legalWord;
    if (qrVersion) continue;
    for (const {draft, history:source, role, changes} of reviewWordCopies(legal)) {
      if (!draft || !changes || !source) continue;
      const key = "turn-" + source.turnId;
      groups.set(key, {key, role:role ?? "Pháp chế", author:source.author, round:source.round, time:source.createdAt,
        origin:{version:item.version,kind:"legal",draftPdfId:draft.pdfId,changes},notes:[]});
    }
  }
  if (data.negotiationDraft && !qrVersion) {
    groups.set("draft", {key:"draft",role:"Người lập",author:data.author,round:data.round,time:data.updatedAt,
      origin:{version:0,kind:"draft",changes:data.negotiationDraft},notes:[]});
  }
  for (const note of data.comments) {
    if (note.deleted || note.parentId != null || !note.suggestion || !note.anchor) continue;
    if (qrVersion && (note.version !== qrVersion || (note.pdfId &&
      note.pdfId !== data.versions.find(item => item.version === qrVersion)?.pdfId))) continue;
    // Sau khi gửi, bản đối chiếu của lượt thương thảo đã bao gồm phần ERP vừa gộp.
    const author = note.roleCode === "NGUOI_LAP";
    if (author && note.suggestion.status === "accepted" && note.turnId && comparedTurns.has(note.turnId)) continue;
    // Một người kiêm hai cấp vẫn có hai lượt độc lập. Dữ liệu cũ thiếu mã lượt thì giữ riêng.
    const key = author && note.canDelete && groups.has("draft") ? "draft"
      : note.turnId ? "turn-" + note.turnId : "note-" + note.id;
    // Việc chốt hàng loạt có thể cập nhật nhiều ý kiến cũ cùng lúc.
    const time = note.suggestion.status === "open" ? note.updatedAt ?? note.createdAt : note.createdAt;
    const group: ChangeGroup = groups.get(key) ?? {
      key, time, role:note.role || "Người xử lý", author:note.author, notes:[],
      round:note.round ?? (note.turnId ? turns.get(note.turnId)?.round : undefined),
    };
    group.notes.push(note);
    if (group.time < time) group.time = time;
    groups.set(key,group);
  }
  return [...groups.values()].sort((a,b) => b.time.localeCompare(a.time));
}
