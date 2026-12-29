import { contractVersionName, type ContractAnchor, type ContractComment, type ContractDetailData, type LegalWordView, type NegotiationChanges } from "@/lib/contract";
import { scoreComparisonIssue } from "@/lib/contract-compare-score";
import type { ContractComparisonIssue } from "@/lib/contract-compare-types";

export function reviewWordCopies(word?: LegalWordView) {
  return word?.draft ? [...(word.previous ?? []), word].reverse() : [];
}

export function ownsReviewDraft(word?: LegalWordView) {
  // Dữ liệu cũ chỉ có lượt Pháp chế và chưa có cờ ownDraft.
  return !!word?.draft && !!word.turnId && (word.ownDraft ?? (!word.history || word.history.turnId === word.turnId));
}

export function reviewWordName(word: LegalWordView) {
  return "Bản " + (word.role ?? "Pháp chế") + (ownsReviewDraft(word) ? " · Nháp" : "");
}

type ReviewTurn = Pick<ContractDetailData["history"][number],
  "id" | "version" | "round" | "stepCode" | "outcomeCode" | "role">;

export function reviewWordEntries(legal: LegalWordView | undefined, history: readonly ReviewTurn[],
  version: number, submittedPdfId: number, versionName: string) {
  const copies = reviewWordCopies(legal);
  // Bản cấp lại đúng PDF trước đó chỉ có một dòng. Vẫn giữ cả cặp cho thẻ Thay đổi.
  const seen = new Set([submittedPdfId]);
  for (const copy of copies) if (copy.draft) seen.add(copy.draft.pdfId);
  return copies.flatMap(word => {
    if (!word.draft) return [];
    const draft = {kind:"draft" as const, reviewPdfId:word.draft.pdfId, pdfId:word.draft.pdfId, name:reviewWordName(word)};
    if (!word.issued || seen.has(word.issued.pdfId)) return [draft];
    seen.add(word.issued.pdfId);
    // Lịch sử xếp theo ID giảm dần. Chỉ lấy quyết định thực tế trong cùng bản và đợt,
    // bỏ qua các lần giao lại và thu hồi. Đợt thẩm định lại có thể bắt đầu ở Kế toán.
    const source = word.history;
    const prior = source && history.find(t => t.version === version && t.round === source.round &&
      t.id < source.turnId && (t.outcomeCode === "DONG_Y" || t.outcomeCode === "TU_DUYET") &&
      t.stepCode !== "DUYET_DONG_THOI");
    let name = prior ? "Bản " + prior.role : versionName;
    const role = word.role ?? "Pháp chế";
    if (word.issuedWithOwnEdits) name += " · Có sửa của " + role;
    else if (prior && copies.some(c => c.history?.turnId === prior.id)) name += " · Đã gộp chỉnh sửa";
    else if (!prior) name = "Bản trước khi " + role + " sửa";
    return [draft, {kind:"issued" as const, reviewPdfId:word.draft.pdfId, pdfId:word.issued.pdfId, name}];
  });
}

export function reviewDocumentName(data: ContractDetailData) {
  if (data.legalWord?.draft) return reviewWordName(data.legalWord);
  return contractVersionName(data);
}

export function negotiationNotice(changes?: Partial<NegotiationChanges>) {
  if (!changes?.edits || changes.status === "unavailable" || (changes.source === "word" && !changes.status))
    return "Chưa có kết quả đối chiếu cho bản này.";
  if (changes.status === "partial") return "Chỉ đối chiếu được một phần văn bản. Hãy kiểm tra thêm bản gốc.";
  if (!changes.edits.length) return changes.source === "word"
    ? "Chưa thấy khác biệt trong phần văn bản đã đối chiếu."
    : "Chưa có thay đổi nào được lưu.";
}

export type ChangeMark = {id:string; rects:ContractAnchor["rects"]; removed:boolean};

// Bản mới có thể đã dồn trang. Không lấy vị trí cũ khi chưa định vị được sau khi dàn lại.
export function changeMarksByPage(edits: NegotiationChanges["edits"] = []) {
  const pages = new Map<number, ChangeMark[]>();
  for (const edit of edits) {
    for (const {page, rects} of edit.after ?? []) {
      if (!rects.length) continue;
      const mark = {id:edit.id, rects, removed:edit.replacement === ""};
      const marks = pages.get(page);
      if (marks) marks.push(mark);
      else pages.set(page, [mark]);
    }
  }
  return pages;
}

export function multiLineSelection(anchor: ContractAnchor) {
  // Khi bôi qua thẻ ý kiến, PDF.js có thể tách các dòng thành nhiều dải
  // mà không có dấu xuống dòng trong đoạn chữ trình duyệt trả về.
  const first = anchor.rects[0];
  return /[\r\n]/.test(anchor.quote ?? "") || anchor.rects.some(rect =>
    Math.abs(first.y + first.height/2 - rect.y - rect.height/2) > Math.max(first.height, rect.height)/2);
}

// Khi bôi lại, PDF.js có thể tách cùng dòng thành các mảnh khác nhau sau khi
// đổi độ phóng to. Đối chiếu cả hai chiều để tránh nhận nhầm một phần của câu.
export function reselectedSuggestion(comments: ContractComment[], selected: ContractAnchor) {
  return reselectedEdit(comments.filter(c => c.suggestion?.canEdit && c.updatedAt), selected);
}

export function reselectedEdit<T extends {anchor:ContractAnchor | null}>(edits: T[], selected: ContractAnchor) {
  if (!selected.quote || !selected.rects.length) return;
  const normalize = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ");
  const quote = normalize(selected.quote);
  const covers = (a: ContractAnchor, b: ContractAnchor) => b.rects.every(r =>
    [0.25, 0.75].every(fraction => {
      const x = r.x + r.width * fraction, y = r.y + r.height / 2;
      return a.rects.some(box => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height);
    }));
  const matches = edits.filter(({anchor}) =>
    anchor?.quote && anchor.page === selected.page &&
    normalize(anchor.quote) === quote && covers(anchor, selected) && covers(selected, anchor));
  return matches.length === 1 ? matches[0] : undefined;
}

const issueNames = {
  amount: "Số tiền", date: "Ngày tháng", text: "Nội dung", missing: "Thiếu trang", extra: "Thừa trang",
  order: "Sai thứ tự", unreadable: "Không đọc được", signature: "Chữ ký hoặc dấu", uncertain: "Chưa đọc chắc chắn",
  wrong: "Sai bộ hoặc sai phiên bản", rotation: "Trang bị xoay",
} satisfies Record<ContractComparisonIssue["kind"], string>;

function reviewItem(issue: ContractComparisonIssue) {
  const label = issueNames[issue.kind];
  const title = issue.title?.trim() || (issue.clause === "Mã QR hợp đồng" ? issue.clause : label);
  return {...issue, ...scoreComparisonIssue(issue), title, label};
}

// Một dòng mới có cả chữ và tiền chỉ cần kiểm tra một lần. Không gộp các vị trí khác nhau
// hoặc các nhận xét không có tọa độ (thiếu trang, sai bộ, sai thứ tự…).
export function pageReviewItems(issues: ContractComparisonIssue[]) {
  const items = new Map<string | number, ReturnType<typeof reviewItem>>();
  issues.forEach((issue, i) => {
    const item = reviewItem(issue);
    const {printRect, scanRect, clause, before, after, kind} = item;
    const key = (printRect || scanRect) && kind !== "signature"
      ? JSON.stringify([printRect, scanRect, clause, before, after]) : i;
    const entry = items.get(key);
    if (!entry) items.set(key, item);
    else items.set(key, {
      ...(item.score > entry.score ? item : entry),
      label: entry.label + ", " + item.label.toLocaleLowerCase("vi"),
    });
  });
  return [...items.values()];
}

// Nhóm theo người viết ý kiến gốc. Người trả lời có thể thuộc nhóm khác.
export function groupContractComments(items: ContractComment[]) {
  const replies = new Map<number, ContractComment[]>();
  const general: ContractComment[] = [];
  const anchored: ContractComment[] = [];
  for (const item of items) {
    if (item.parentId !== null) {
      const answers = replies.get(item.parentId) ?? [];
      answers.push(item);
      replies.set(item.parentId, answers);
    } else if (item.anchor) anchored.push(item);
    else general.push(item);
  }
  const groups = new Map<number, {
    author: ContractComment;
    threads: { comment: ContractComment; answers: ContractComment[] }[];
    replyCount: number;
    multipleRoles: boolean;
  }>();
  for (const comment of [...general, ...anchored]) {
    let group = groups.get(comment.authorEmployeeId);
    if (!group) {
      group = { author: comment, threads: [], replyCount: 0, multipleRoles: false };
      groups.set(comment.authorEmployeeId, group);
    }
    const answers = replies.get(comment.id) ?? [];
    group.threads.push({ comment, answers });
    group.replyCount += answers.length;
    group.multipleRoles ||= comment.roleCode !== group.author.roleCode || comment.role !== group.author.role;
  }
  return [...groups.values()];
}

// Người kiêm nhiệm có thể góp ý ở nhiều lượt. Màu bám theo vai trò tại lúc góp ý.
export function commentTone(comment: Pick<ContractComment, "roleCode">) {
  switch (comment.roleCode) {
    case "KE_TOAN_TRUONG":
    case "TRUONG_PHONG_KE_TOAN":
    case "KE_TOAN": return "info";
    case "PHAP_CHE": return "warning";
    default: return "neutral";
  }
}

export function detailHref(id: number, backHref: string) {
  return `/contracts/${id}` + (backHref === "/contracts" ? "" : `?back=${encodeURIComponent(backHref)}`);
}

const day = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh",
});
const clock = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh",
});

export function formatContractDate(iso: string, withTime = false) {
  const date = new Date(iso);
  return withTime ? `${day.format(date)} · ${clock.format(date)}` : day.format(date);
}

// Giữ nguyên từng chữ số ngay cả khi phần nguyên vượt giới hạn an toàn của Number.
export function formatAmount(amount: string) {
  const [whole, fraction] = amount.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (fraction ? `,${fraction}` : "");
}
