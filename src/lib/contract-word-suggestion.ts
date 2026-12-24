import { contractWordPreview } from "./contract-word-preview";
import { XMLSerializer, type Document, type Element } from "@xmldom/xmldom";
import JSZip from "jszip";
import { contractWordAnchorError, type ContractWordChoice } from "./contract";
import { find as findPdfQuote, openPdf, projectPdfPage } from "./contract-pdf-suggestion";
import type { WordParagraphs } from "./contract-negotiation-anchors";
import { listMarker } from "./contract-word-list";
import type { StoredAnchor } from "./contract-suggestions";
import { DOCUMENT_LIMITS } from "./shared/document-limits";
import { validateEditableOffice } from "./shared/document-runtime";
import { readWordPart, wordNamespaces } from "./shared/word-qr";

export class ContractWordSuggestionError extends Error {
  constructor(message: string, readonly changeIndex = -1) { super(message); }
}

export class ContractWordChoiceError extends ContractWordSuggestionError {
  constructor(message: string, changeIndex: number, readonly choices: ContractWordChoice["choices"]) {
    super(message, changeIndex);
  }
}

const { word } = wordNamespaces;
const main = "word/document.xml";
const unchanged = "Bản hiện tại được giữ nguyên.";
const plain = new Set(["document", "body", "tbl", "tr", "tc", "p", "r", "t"]);
type Span = { node: Element; start: number; end: number; group: number };
type Change = { original: string; replacement: string; offset?: number };
type ReviewedChange = { anchor: StoredAnchor; replacement: string; bookmark?: string };
type Review = { pdf: Buffer; changes: ReviewedChange[]; paragraphs?: WordParagraphs };
type Bookmarks = { ids: Set<number>; names: Set<string> };
const erpBookmark = /^SDG[0-9a-f]{32}$/i;
type Match = { index: number; offset: number; limit: number; spans: Span[]; quote: string; replacement: string };
const multiple = "Đoạn gốc xuất hiện ở nhiều vị trí trong Word. ";
const overlap = "Các đề xuất có vùng chữ chồng lên nhau. Cần bên thẩm định xác định lại nội dung. " + unchanged;
const mismatch = contractWordAnchorError + " Hãy chọn thêm vài từ trước hoặc sau vị trí cần sửa.";

// Mốc ERP có thể bao nhiều đoạn sau khi tách. Cho phép thẩm định lại
// cả câu qua mép mốc, còn dấu trang của người soạn vẫn chia nhóm như cũ.
function readBookmarks(doc: Document, used: Bookmarks) {
  const starts = new Map<string, Element>();
  const markers = new Set<Element>();
  for (const node of Array.from(doc.getElementsByTagNameNS(word, "bookmarkStart"))) {
    const id = node.getAttributeNS(word, "id"), name = node.getAttributeNS(word, "name") ?? "";
    used.names.add(name.toUpperCase());
    used.ids.add(Number(id));
    if (id && erpBookmark.test(name) && node.parentElement?.localName === "p") starts.set(id, node);
  }
  for (const node of Array.from(doc.getElementsByTagNameNS(word, "bookmarkEnd"))) {
    const id = node.getAttributeNS(word, "id");
    used.ids.add(Number(id));
    const start = id && starts.get(id);
    if (start && node.parentElement?.localName === "p" && start.parentElement?.parentNode === node.parentElement.parentNode) {
      markers.add(start);
      markers.add(node);
    }
  }
  return markers;
}

function numbered(paragraph: Element) {
  const props = paragraph.children[0];
  const numPr = props?.localName === "pPr" ? props.getElementsByTagNameNS(word, "numPr")[0] : undefined;
  return Number(numPr?.getElementsByTagNameNS(word, "numId")[0]?.getAttributeNS(word, "val")) > 0;
}

// Tìm cả chữ trong các đối tượng để phát hiện trùng. Lưu riêng ranh giới
// đoạn vì trên lớp chữ PDF cả Enter và xuống dòng tự động đều là khoảng trắng.
function project(doc: Document, used: Bookmarks) {
  const markers = readBookmarks(doc, used);
  const spans: Span[] = [];
  const listStarts = new Set<number>();
  const boundaries = new Set<number>();
  let raw = "", group = 0, inListPrefix = false;
  function visit(node: Element, editable: boolean) {
    const name = node.localName ?? "";
    const isWord = node.namespaceURI === word;
    if (markers.has(node) || (isWord && ["rPr", "pPr", "proofErr"].includes(name))) return;
    editable = editable && isWord && plain.has(name);
    // Word lưu dấu đầu dòng tự động tại thuộc tính đoạn, không nằm trong w:t.
    // Chỉ đánh dấu ranh giới này để đối chiếu, không chèn ký tự vào văn bản gốc.
    if (isWord && name === "p") {
      boundaries.add(raw.length);
      inListPrefix = numbered(node);
    }
    if (name === "t" || name === "delText") {
      const start = raw.length;
      const value = node.textContent ?? "";
      const first = inListPrefix ? value.search(/\S/u) : -1;
      if (first >= 0) {
        listStarts.add(start + first);
        inListPrefix = false;
      }
      raw += value;
      if (start === raw.length) return;
      const canEdit = editable && node.parentElement?.localName === "r" && node.parentElement.parentElement?.localName === "p";
      spans.push({ node, start, end: raw.length, group: canEdit ? group : -1 });
      return;
    }
    if (["p", "tab", "ptab", "br", "cr"].includes(name)) raw += " ";
    if (name !== "r") group++;
    for (const child of Array.from(node.children)) visit(child, editable);
    if (name !== "r") group++;
  }
  if (doc.documentElement) visit(doc.documentElement, true);
  if (raw.length > DOCUMENT_LIMITS.files.wordChars)
    throw new ContractWordSuggestionError("Văn bản quá dài để nhận sửa tự động. " + unchanged);

  // PDF có thể xuống dòng giữa câu hoặc ghép dấu tiếng Việt khác Word.
  // Giữ ánh xạ về từng vị trí gốc, không chuẩn hóa lại phần chữ không sửa.
  const offsets: number[] = [];
  const breaks = new Set<number>();
  const text = raw.replace(/\s+|\p{L}\p{M}+|\S/gu, (value, index) => {
    const normalized = /^\s/u.test(value) ? " " : value.normalize("NFC");
    if (normalized === " ") {
      for (let i = index; i < index + value.length; i++) {
        if (boundaries.has(i)) { breaks.add(offsets.length); break; }
      }
    }
    for (let i = 0; i < normalized.length; i++) offsets.push(index);
    return normalized;
  });
  offsets.push(raw.length);
  return { text, spans, offsets, listStarts, breaks };
}

function paragraphOf(span: Span) {
  return span.node.parentElement!.parentElement!;
}

function withParagraphBreaks(body: WordBody, index: number, quote: string) {
  return quote.replace(/ /g, (space, i) => body.breaks.has(index + i) ? "\n" : space);
}

// Mỗi cặp đóng/mở w:p liên tiếp tăng group đúng hai lần. Mọi cấu trúc
// khác ở giữa (ô bảng, trường, ảnh, ngắt trang...) vẫn ngăn việc gộp.
function contiguous(spans: Span[], reviewed: boolean) {
  return spans.length && spans.every((span, i) => {
    if (span.group < 0) return false;
    if (!i || span.group === spans[i - 1].group) return true;
    if (!reviewed || span.group !== spans[i - 1].group + 2) return false;
    const prev = paragraphOf(spans[i - 1]), next = paragraphOf(span);
    return prev !== next && prev.parentNode === next.parentNode && !prev.getElementsByTagNameNS(word, "sectPr").length;
  });
}

function matchAt(body: WordBody, index: number, quote: string, replacement: string, reviewed = false): Match {
  const { text, offsets } = body;
  const limit = index + quote.length;
  // Chỉ mở rộng đúng một số 0 bị bỏ sót khi bôi 11 chữ số cuối.
  // Kiểm tra và xác nhận cả dãy, nhưng giữ số 0 trong run Word gốc để giữ định dạng.
  const leadingZero = text[index - 1] === "0" && /^\d{11}$/.test(quote) && /^0?\d{11}$/.test(replacement);
  const offset = leadingZero ? index - 1 : index;
  if (leadingZero) replacement = replacement.slice(-11);
  const structured = reviewed ? withParagraphBreaks(body, index, quote) : quote;
  if (structured === replacement.replace(/[^\S\n]+/gu, " "))
    throw new ContractWordSuggestionError("Nội dung thay thế trùng với đoạn gốc.");
  if (offsets[offset] === offsets[offset - 1] || offsets[limit] === offsets[limit - 1])
    throw new ContractWordSuggestionError("Không tìm thấy đúng đoạn gốc trong phần nội dung Word. " + unchanged);
  const start = offsets[offset], end = offsets[limit];
  const spans = body.spans.filter(span => span.end > start && span.start < end);
  if (!contiguous(spans, reviewed))
    throw new ContractWordSuggestionError("Vùng chọn đi qua ô bảng, ngắt trang hoặc đối tượng Word không thể sửa cùng lúc. " + unchanged);
  // Tránh nhận “30 ngày” vào giữa “130 ngày” hoặc thay một phần số tiền.
  const left = text.slice(Math.max(0, offset - 2), offset), right = text.slice(limit, limit + 2);
  // Khoảng trắng thường hoặc không ngắt dòng có thể là dấu tách hàng nghìn.
  // Hai số nằm ở hai ô bảng hoặc hai đoạn khác nhau không tạo thành một số.
  const sameGroup = (i: number) => body.spans.some(span =>
    span.group === (i < offset ? spans[0] : spans[spans.length - 1]).group && span.start <= offsets[i] && offsets[i] < span.end);
  const splitThousands =
    (/\d $/.test(left) && /^\d{3}(?!\d)/.test(text.slice(offset, offset + 4)) && sameGroup(offset - 2)) ||
    (/\d$/.test(quote) && /^ \d{3}(?!\d)/.test(text.slice(limit, limit + 5)) && sameGroup(limit + 1));
  if ((/^\d/.test(quote) && /\d[.,]?$/.test(left)) || (/\d$/.test(quote) && /^[.,]?\d/.test(right)) ||
      splitThousands ||
      (leadingZero && (/[\p{L}\p{N}\p{M}_]$/u.test(left) || /^[\p{L}\p{N}\p{M}_]/u.test(right))))
    throw new ContractWordSuggestionError("Vùng chọn chỉ chứa một phần của số trong Word. " + unchanged);
  return { index, offset, limit, spans, quote: structured, replacement };
}

function contexts(text: string, matches: Match[]) {
  // Hai dòng cùng địa chỉ có thể cùng nhãn "Nơi cư trú". Mở rộng về trước
  // để thấy tên người khi nhãn lặp, không đưa cả văn bản vào kết quả chọn.
  const labels = matches.map(({ offset }) => text.slice(Math.max(0, offset - 24), offset));
  const length = new Set(labels).size === matches.length ? 64 : 188;
  const choices = matches.map(({ offset, index, limit, replacement }, i) => ({
    offset, occurrence: i + 1,
    original: text.slice(offset, limit),
    replacement: text.slice(offset, index) + replacement,
    before: offset > length ? text.slice(offset - length, offset).replace(/^\S*/u, "…") : text.slice(0, offset),
    after: limit + 52 < text.length ? text.slice(limit, limit + 52).replace(/\S*$/u, "…") : text.slice(limit),
  }));
  const distinct = new Set(choices.map(c => JSON.stringify([c.before.trim(), c.original, c.after.trim()])));
  if (distinct.size !== choices.length)
    throw new ContractWordSuggestionError(multiple + "Không phân biệt được các đoạn trùng. " + unchanged);
  return choices;
}

function prepareChange(other: string[], change: Change, reviewed = false) {
  const quote = change.original.trim().normalize("NFC").replace(/\s+/gu, " ");
  const replacement = change.replacement.trim().normalize("NFC").replace(/\r\n?/g, "\n");
  if (!quote || !replacement || (!reviewed && quote === replacement.replace(/\s+/gu, " ")) || quote.length > 2000 || replacement.length > 3000 ||
      /[\p{Cc}\p{Cs}\uFFFE\uFFFF]/u.test(quote + replacement.replace(/[\n\t]/g, "")))
    throw new ContractWordSuggestionError("Nội dung thay thế không hợp lệ hoặc trùng với đoạn gốc.");
  if (other.some(text => text.includes(quote))) throw new ContractWordSuggestionError(multiple + unchanged);

  return { quote, replacement };
}

function locate(body: ReturnType<typeof project>, other: string[], change: Change, changeIndex: number) {
  const { quote, replacement } = prepareChange(other, change);
  // Dựng lại mọi vị trí trên bản trình gốc, kể cả khi trình duyệt gửi offset.
  // Không bỏ qua một lần khớp trong đối tượng không sửa được rồi chọn nhầm đoạn khác.
  const matches: Match[] = [];
  for (let i = body.text.indexOf(quote); i !== -1; i = body.text.indexOf(quote, i + 1)) {
    const match = matchAt(body, i, quote, replacement);
    if (matches.length >= 12 || (matches.length && matches[matches.length - 1].limit > match.offset))
      throw new ContractWordSuggestionError(multiple + unchanged);
    matches.push(match);
  }
  if (!matches.length)
    throw new ContractWordSuggestionError("Không tìm thấy đúng đoạn gốc trong phần nội dung Word. " + unchanged);
  const requiresChoice = matches.length > 1 || matches[0].offset !== matches[0].index;
  const choices = requiresChoice ? contexts(body.text, matches) : [];
  if (change.offset !== undefined) {
    const found = matches.find(m => m.offset === change.offset);
    if (!found) throw new ContractWordSuggestionError("Vị trí đã chọn không khớp đoạn gốc. Hãy chọn lại.");
    return found;
  }
  if (!requiresChoice) return matches[0];
  const message = matches.length > 1 ? multiple + "Chọn đúng đoạn cần sửa."
    : "Vùng chọn thiếu số 0 ở đầu. Hãy xác nhận đủ 12 chữ số trước khi thay.";
  return { changeIndex, message, choices };
}

type Pending = Extract<ReturnType<typeof locate>, { choices: unknown }>;

type WordBody = ReturnType<typeof project>;
type Selected = Match & { changeIndex: number };

// Đọc từ mép vùng chọn ra phía ngoài. Chỉ bỏ qua dấu do PDF vẽ thêm tại
// đầu đoạn có w:numPr. Giữ nguyên dấu câu, chữ số và dấu • gõ tay trong Word.
function matchesContext(body: WordBody, edge: number, context: string, step: 1 | -1) {
  const { text, offsets, listStarts } = body;
  let cursor = step === 1 ? edge : edge - 1;
  let skippedAt = -1;
  for (let n = 0; n < context.length; n++) {
    const pos = step === 1 ? n : context.length - 1 - n;
    const ch = context[pos];
    if (ch === " ") continue;
    if (step === 1 && text[cursor] === " ") cursor++;
    const boundary = step === 1 ? cursor : cursor + 1;
    if (boundary !== skippedAt && listStarts.has(offsets[boundary])) {
      skippedAt = boundary;
      const token = step === 1 ? context.slice(pos) : context.slice(context.lastIndexOf(" ", pos) + 1, pos + 1) + " ";
      const label = listMarker(token);
      if (label && !text.startsWith(label, boundary)) {
        n += label.trimEnd().length - 1;
        if (step === -1 && text[cursor] === " ") cursor--;
        continue;
      }
    }
    if (step === -1 && text[cursor] === " ") cursor--;
    if (text[cursor] !== ch) return false;
    cursor += step;
  }
  return true;
}

type Candidate = { from: number; to: number; markers: Map<number, string> };

// Chỉ tiêu thụ dấu hiển thị của PDF khi con trỏ Word vừa tới đầu một mục
// có w:numPr. Giữ cả ứng viên khớp chữ nguyên văn để không bỏ sót chỗ trùng.
function wordCandidates(body: WordBody, quote: string) {
  const { text, listStarts, offsets } = body;
  const result: Candidate[] = [];
  const labels = new Map<number, string>();
  if (listStarts.size) {
    for (let i = 0; i < quote.length; i++) {
      if (i && quote[i - 1] !== " ") continue;
      const label = listMarker(quote.slice(i));
      if (label) labels.set(i, label);
    }
  }
  const head = labels.size ? quote.split(" ", 1)[0] : quote;
  const literal = new Map<number, string>();
  function automatic(label: string, at: number, cursor: number) {
    // Một mục có thể vừa được Word đánh số vừa bắt đầu bằng cùng số gõ tay.
    return listStarts.has(offsets[cursor]) &&
      (!text.startsWith(label, cursor) || quote.startsWith(label, at + label.length));
  }
  function scan(from: number, first = "") {
    const markers = new Map<number, string>();
    if (first) markers.set(from, first);
    let to = from;
    for (let i = first.length; i < quote.length; i++, to++) {
      const label = labels.get(i);
      if (i && label && automatic(label, i, to)) {
        markers.set(to, label);
        i += label.length;
      }
      if (text[to] !== quote[i]) return;
    }
    result.push({ from, to, markers });
  }
  for (let i = text.indexOf(head); i !== -1; i = text.indexOf(head, i + 1)) {
    if (labels.size) scan(i);
    else result.push({ from: i, to: i + quote.length, markers: literal });
  }
  const first = labels.get(0);
  if (first) {
    for (let i = 0; i < text.length; i++) {
      if (automatic(first, 0, i)) scan(i, first);
    }
  }
  return result;
}

function alignSelection(body: WordBody, page: string, start: number, end: number) {
  const quote = page.slice(start, end);
  const leadingZero = /^\d{11}$/.test(quote) && page[start - 1] === "0";
  const original = leadingZero ? "0" + quote : quote;
  // Xét cả những vị trí nằm trong số dài hoặc vùng không sửa được. Chỉ kiểm tra
  // cấu trúc Word sau khi đã xác định duy nhất vị trí người dùng chọn.
  let candidates = wordCandidates(body, original);
  if (candidates.length > 1) {
    const left = page.slice(Math.max(0, start - 720), leadingZero ? start - 1 : start);
    const right = page.slice(end, end + 720);
    for (const size of [16, 40, 100, 220, 360]) {
      const prefix = left.slice(-size), suffix = right.slice(0, size);
      candidates = candidates.filter(({ from, to }) => matchesContext(body, from, prefix, -1) &&
        matchesContext(body, to, suffix, 1));
      if (candidates.length <= 1 || (left.length <= size && right.length <= size)) break;
    }
  }
  if (candidates.length !== 1) throw new ContractWordSuggestionError(mismatch);
  const { from, to, markers } = candidates[0];
  const index = from + Number(leadingZero);
  // Tách theo đoạn thực, không lấy các dòng do trình đọc PDF tự ngắt.
  const labels = [markers.get(index)];
  for (let i = index; i < to; i++) {
    if (body.breaks.has(i)) labels.push(markers.get(i + 1));
  }
  return { from, index, to, labels };
}

// Lúc mở ô nhập chỉ cần trả lại đúng chữ đã chọn, thêm Enter ở ranh
// giới thật. Lúc ghi vẫn định vị lại từ hai tệp gốc của phiên bản.
export async function wordSelectionText(bytes: Buffer, preview: Buffer, anchor: StoredAnchor) {
  await validateEditableOffice(await contractWordPreview(bytes), "docx", false, { allowFooterPageNumber: "complex" });
  const doc = await readWordPart(await JSZip.loadAsync(bytes), main);
  const body = project(doc, { ids: new Set(), names: new Set() });
  const pdf = await openPdf(preview);
  try {
    const page = await pdf.doc.getPage(anchor.page);
    const projected = await projectPdfPage(pdf, page);
    const { start, end } = findPdfQuote(projected, anchor, true);
    const { index, to, labels } = alignSelection(body, projected.text, start, end);
    const lines = withParagraphBreaks(body, index, body.text.slice(index, to));
    const quote = lines.split("\n").map((line, i) => (labels[i] ?? "") + line).join("\n");
    return quote.replace(/\n/g, " ") === projected.text.slice(start, end) ? quote : null;
  } finally { await pdf.task.destroy(); }
}

function reviewedMatch(body: WordBody, page: string, start: number, end: number, replacement: string) {
  const { from, index, to, labels } = alignSelection(body, page, start, end);
  // Chỉ lược nhãn tự động khi người dùng giữ nguyên nhãn đầu mục
  // trong ô nhập. Các số giữa câu và các dấu gõ tay vẫn là nội dung.
  const value = replacement.split("\n").map((line, i) => {
    const label = labels[i];
    return label && line.startsWith(label) ? line.slice(label.length) : line;
  }).join("\n");
  if (!value.trim()) throw new ContractWordSuggestionError("Nhập nội dung thay thế.");
  const match = matchAt(body, index, body.text.slice(index, to), value, true);
  if (match.offset !== from) throw new ContractWordSuggestionError(mismatch);
  return match;
}

// Kiểm tra tọa độ trên PDF của đúng phiên bản kể cả khi Word chỉ có một kết quả.
// Mỗi trang được đọc một lần cho toàn bộ chỉnh sửa, trước khi ghi bất kỳ thay đổi nào.
async function resolvePositions(body: WordBody, other: string[], changes: Change[], review: Review) {
  const results: Selected[] = [];
  let index = 0;
  try {
    if (review.pdf.length > DOCUMENT_LIMITS.files.maxBytes) throw Error();
    const pdf = await openPdf(review.pdf);
    try {
      if (pdf.doc.numPages > DOCUMENT_LIMITS.pdf.maxPages) throw Error();
      const pages = new Map<number, number[]>();
      for (const [i, { anchor: { page: number } }] of review.changes.entries()) {
        if (!pages.has(number)) pages.set(number, []);
        pages.get(number)!.push(i);
      }
      for (const [number, requests] of pages) {
        index = requests[0];
        const page = await pdf.doc.getPage(number);
        const projected = await projectPdfPage(pdf, page);
        for (const changeIndex of requests) {
          const { anchor } = review.changes[changeIndex];
          index = changeIndex;
          const { start, end, selected } = findPdfQuote(projected, anchor, true);
          if (selected.some(g => !g.scale && g.char.trim())) throw Error();
          const { replacement } = prepareChange(other, changes[index], true);
          const match = reviewedMatch(body, projected.text, start, end, replacement);
          if (other.some(text => text.includes(body.text.slice(match.index, match.limit))))
            throw new ContractWordSuggestionError(multiple + unchanged);
          results.push({ ...match, changeIndex });
        }
        page.cleanup();
      }
    } finally { await pdf.task.destroy(); }
  } catch (error) {
    throw new ContractWordSuggestionError(error instanceof ContractWordSuggestionError ? error.message : mismatch, index);
  }
  return results;
}

async function selectChanges(body: ReturnType<typeof project>, other: string[], changes: Change[], review?: Review) {
  const selected: Selected[] = review ? await resolvePositions(body, other, changes, review) : [];
  const pending: Pending[] = [];
  if (!review) {
    for (const [i, change] of changes.entries()) {
      try {
        const result = locate(body, other, change, i);
        if ("choices" in result) pending.push(result);
        else selected.push({...result, changeIndex:i});
      } catch (err) {
        if (err instanceof ContractWordSuggestionError) throw new ContractWordSuggestionError(err.message, i);
        throw err;
      }
    }
  }
  selected.sort((a, b) => b.offset - a.offset);
  for (let i = 1; i < selected.length; i++) {
    const a = selected[i - 1], b = selected[i];
    if (b.limit > a.offset)
      throw new ContractWordSuggestionError(overlap, Math.max(a.changeIndex, b.changeIndex));
  }

  if (review) return selected;

  // Chỉ API cũ còn trả danh sách vị trí. Loại những đoạn bị đề xuất khác chiếm.
  for (const request of pending) {
    request.choices = request.choices.filter(({ offset, original }) =>
      !selected.some(m => offset < m.limit && offset + original.length > m.offset));
    if (!request.choices.length) throw new ContractWordSuggestionError(overlap, request.changeIndex);
  }
  if (pending.length) {
    const { message, changeIndex, choices } = pending[0];
    throw new ContractWordChoiceError(message, changeIndex, choices);
  }
  return selected;
}

// Tìm chuỗi từ chung dài nhất để chỉ thay phần khác. Các từ được giữ lại
// vẫn nằm trong đúng run, kể cả khi giữa hai thay đổi có chữ đậm hoặc nghiêng.
function edits(before: string, after: string) {
  const tokens = (s: string) => [...s.matchAll(/[\p{L}\p{M}\p{N}]+|[\s\S]/gu)];
  const a = tokens(before), b = tokens(after);
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths[i][j] = a[i][0] === b[j][0] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);

  const changes = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (a[i]?.[0] === b[j]?.[0]) { i++; j++; continue; }
    const from = a[i]?.index ?? before.length, insertAt = b[j]?.index ?? after.length;
    while (a[i]?.[0] !== b[j]?.[0]) {
      if (j === b.length || (i < a.length && lengths[i + 1][j] >= lengths[i][j + 1])) i++;
      else j++;
    }
    changes.push({ from, to: a[i]?.index ?? before.length, value: after.slice(insertAt, b[j]?.index) });
  }
  return changes;
}

function setText(node: Element, value: string, breaks?: Element[]) {
  const run = node.parentElement!;
  const anchor = node.nextSibling;
  let current = node;
  // Word dùng thẻ riêng cho xuống dòng và tab. Ghi bằng DOM để nội dung
  // của người dùng (kể cả dấu < và &) luôn được lưu dưới dạng văn bản.
  const parts = value.split(/([\n\t])/);
  for (let i = 0; i < parts.length; i += 2) {
    if (i) {
      const name = parts[i - 1] === "\n" ? "br" : "tab";
      const separator = node.ownerDocument!.createElementNS(word, node.prefix ? node.prefix + ":" + name : name);
      run.insertBefore(separator, anchor);
      if (name === "br") breaks?.push(separator);
      current = node.cloneNode(false) as Element;
      run.insertBefore(current, anchor);
    }
    current.textContent = parts[i];
    current.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
  }
}

// Trong Word, hai mốc là con của w:p và nằm ngoài w:r. Tách đúng chỗ
// trong run, sao chép định dạng nhưng chỉ di chuyển nội dung bên phải.
function insertMarker(node: Element, at: number, marker: Element) {
  const run = node.parentElement!, paragraph = run.parentElement!;
  const text = node.textContent ?? "";
  const children = Array.from(run.children);
  const props = children[0]?.localName === "rPr" ? children[0] : null;
  if (!at && children[props ? 1 : 0] === node) {
    paragraph.insertBefore(marker, run);
    return node;
  }
  paragraph.insertBefore(marker, run.nextSibling);
  if (at === text.length && children.at(-1) === node) return node;
  const right = run.cloneNode(false) as Element;
  if (props) right.appendChild(props.cloneNode(true));
  paragraph.insertBefore(right, marker.nextSibling);
  let tail = node;
  if (at > 0 && at < text.length) {
    tail = node.cloneNode(false) as Element;
    right.appendChild(tail);
    setText(node, text.slice(0, at));
    setText(tail, text.slice(at));
  }
  let next = at ? node.nextSibling : node;
  while (next) {
    const following = next.nextSibling;
    right.appendChild(next);
    next = following;
  }
  return tail;
}

function putBookmark(doc: Document, used: Bookmarks, body: WordBody, match: Selected, name: string, input: string) {
  if (!erpBookmark.test(name) || used.names.has(name.toUpperCase()))
    throw new ContractWordSuggestionError("Tên dấu trang của chỉnh sửa không hợp lệ hoặc đã tồn tại.", match.changeIndex);
  let id = 1;
  while (used.ids.has(id)) id++;
  used.ids.add(id);
  used.names.add(name.toUpperCase());
  const start = doc.createElementNS(word, "w:bookmarkStart");
  const end = doc.createElementNS(word, "w:bookmarkEnd");
  start.setAttributeNS(word, "w:name", name);
  start.setAttributeNS(word, "w:id", String(id));
  end.setAttributeNS(word, "w:id", String(id));

  // Chỉ bao cả số 0 đầu khi người dùng nhập lại đủ 12 chữ số.
  const from = body.offsets[match.offset < match.index && input.trim().length === 12 ? match.offset : match.index];
  const spans = match.spans;
  const first = spans.findIndex(span => span.end > from);
  const left = spans[first], right = spans[spans.length - 1];
  // Đặt mốc cuối trước để chỉ số bên trái và các chỉnh sửa trước đó còn đúng.
  insertMarker(right.node, body.offsets[match.limit] - right.start, end);
  const node = insertMarker(left.node, from - left.start, start);
  spans.splice(0, first + 1, { ...left, node, start: from });
}

// Giữ nguyên các run (kể cả chữ ở hai mép vùng chọn và mốc đã có). Chỉ
// gộp những đoạn đã kiểm tra liền kề, sau đó tách tại các Enter vừa nhập.
function reshapeParagraphs(paragraphs: Element[], breaks: Element[]) {
  const [first] = paragraphs;
  const container = first.parentElement!;
  const styles = paragraphs.map(p => p.children[0]?.localName === "pPr" ? p.children[0] : undefined);
  const section = styles.at(-1)?.getElementsByTagNameNS(word, "sectPr")[0];
  if (section) section.parentNode!.removeChild(section);
  for (const paragraph of paragraphs.slice(1)) {
    for (const child of Array.from(paragraph.children)) {
      if (child.localName !== "pPr") first.appendChild(child);
    }
    container.removeChild(paragraph);
  }
  let last = first;
  // Tách từ cuối lên để mỗi run chỉ phải di chuyển một lần, kể cả khi
  // một thay đổi tạo hàng chục mục và đẩy phần sau sang trang khác.
  for (let i = breaks.length - 1; i >= 0; i--) {
    const line = breaks[i];
    // Tạo w:p mới thay vì nhân đôi mã w14:paraId của đoạn gốc.
    const next = first.ownerDocument!.createElementNS(word, first.nodeName);
    const style = styles[Math.min(i + 1, styles.length - 1)];
    if (style) next.appendChild(style.cloneNode(true));
    insertMarker(line, 0, next);
    line.parentNode!.removeChild(line);
    while (next.nextSibling) next.appendChild(next.nextSibling);
    container.insertBefore(next, first.nextSibling);
    if (last === first) last = next;
  }
  // Ngắt section thuộc cuối khối, không lặp lại ở mỗi đoạn mới.
  if (section) {
    if (last.children[0]?.localName !== "pPr")
      last.insertBefore(first.ownerDocument!.createElementNS(word, "w:pPr"), last.firstChild);
    last.children[0].appendChild(section);
  }
}

export function applyContractWordSuggestions(bytes: Buffer, changes: Change[]): Promise<Buffer> {
  return applyWord(bytes, changes);
}

export function applyReviewedWordSuggestions(
  bytes: Buffer, pdf: Buffer, changes: ReviewedChange[], paragraphs?: WordParagraphs,
): Promise<Buffer> {
  return applyWord(bytes, changes.map(({ anchor, replacement }) => ({ original: anchor.quote ?? "", replacement })),
    { pdf, changes, paragraphs });
}

async function applyWord(bytes: Buffer, changes: Change[], review?: Review): Promise<Buffer> {
  try {
    if (!changes.length || bytes.length > DOCUMENT_LIMITS.files.maxBytes) throw Error();
    await validateEditableOffice(await contractWordPreview(bytes), "docx", false, { allowFooterPageNumber: "complex" });
    const zip = await JSZip.loadAsync(bytes);
    const doc = await readWordPart(zip, main);
    if (["ins", "del", "moveFrom", "moveTo", "vanish"].some(name => doc.getElementsByTagNameNS(word, name).length))
      throw new ContractWordSuggestionError("Word có chữ ẩn hoặc đang theo dõi sửa đổi. " + unchanged);
    const used: Bookmarks = { ids: new Set(), names: new Set() };
    const body = project(doc, used);
    const other: string[] = [];
    for (const part of zip.file(/^word\/(header|footer|footnotes|endnotes|comments)[^/]*\.xml$/i))
      other.push(project(await readWordPart(zip, part.name), used).text);

    // Định vị tất cả đề xuất trên cùng bản đã trình, không tìm lại trên
    // chữ vừa thay. Ghi từ phải sang trái để các vị trí phía trước còn đúng.
    const selected = await selectChanges(body, other, changes, review);
    for (const match of selected) {
      const { index, spans, quote, replacement, changeIndex } = match;
      const change = review?.changes[changeIndex];
      const paragraphs = [...new Set(spans.map(paragraphOf))];
      if (change?.bookmark !== undefined) putBookmark(doc, used, body, match, change.bookmark, change.replacement);
      if (change?.bookmark && review?.paragraphs) {
        const value = match.index !== match.offset ? change.replacement.trim() : replacement;
        review.paragraphs.set(change.bookmark, value.split("\n").map((text, i) => ({
          text, list: numbered(paragraphs[Math.min(i, paragraphs.length - 1)]),
        })));
      }
      const updated = new Map<Element, string>();
      // Ranh giới w:p không có ký tự trong w:t. Luôn đưa nó vào phần
      // khác biệt để chèn đúng khoảng trắng hoặc Enter của nội dung mới.
      for (const edit of edits(quote.replace(/\n/g, "\0"), replacement).reverse()) {
        const from = body.offsets[index + edit.from], to = body.offsets[index + edit.to];
        const first = spans.find(span => span.end > from) ?? spans[spans.length - 1];
        for (const span of spans) {
          if (span !== first && (span.end <= from || span.start >= to)) continue;
          const text = updated.get(span.node) ?? span.node.textContent ?? "";
          updated.set(span.node, text.slice(0, Math.max(0, from - span.start)) +
            (span === first ? edit.value : "") + text.slice(Math.max(0, to - span.start)));
        }
      }
      // Hoàn tất phần bên phải trước khi một mốc ở bên trái tách cùng run.
      const breaks: Element[] = [];
      for (const { node } of spans) {
        const value = updated.get(node);
        if (value !== undefined) setText(node, value, review ? breaks : undefined);
      }
      if (paragraphs.length > 1 || breaks.length) reshapeParagraphs(paragraphs, breaks);
    }
    zip.file(main, new XMLSerializer().serializeToString(doc), { date: zip.file(main)!.date, createFolders: false });
    return await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  } catch (error) {
    if (review) {
      // Thao tác xác nhận chung đã có thông báo bảo toàn bản gốc cho cả Word và PDF.
      if (error instanceof ContractWordSuggestionError)
        throw new ContractWordSuggestionError(error.message.replace(unchanged, "").trim(), error.changeIndex);
      throw new ContractWordSuggestionError("Không thể tạo bản sao Word từ các chỉnh sửa thẩm định.");
    }
    if (error instanceof ContractWordSuggestionError) throw error;
    throw new ContractWordSuggestionError("Không thể cập nhật an toàn tệp Word này. " + unchanged);
  }
}
