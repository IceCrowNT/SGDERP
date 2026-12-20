import { XMLSerializer, type Document, type Element } from "@xmldom/xmldom";
import JSZip from "jszip";
import type { ContractWordChoice } from "./contract";
import { find as findPdfQuote, openPdf, position } from "./contract-pdf-suggestion";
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
type Review = { pdf: Buffer; anchors: StoredAnchor[] };
type Match = { index: number; offset: number; limit: number; spans: Span[]; quote: string; replacement: string };
const multiple = "Đoạn gốc xuất hiện ở nhiều vị trí trong Word. ";
const overlap = "Các đề xuất có vùng chữ chồng lên nhau. Cần bên thẩm định xác định lại nội dung. " + unchanged;
const mismatch = "Không xác định được duy nhất vị trí trong Word theo vùng đã đánh dấu trên PDF. " + unchanged;

// Tìm cả chữ trong các đối tượng để phát hiện trùng, nhưng chỉ ghi vào các
// w:t cùng đoạn văn bản thường. Tab, ngắt dòng, dấu trang… chia nhóm riêng.
function project(doc: Document) {
  const spans: Span[] = [];
  let raw = "", group = 0;
  function visit(node: Element, editable: boolean) {
    const name = node.localName ?? "";
    const isWord = node.namespaceURI === word;
    if (isWord && ["rPr", "pPr", "proofErr"].includes(name)) return;
    editable = editable && isWord && plain.has(name);
    if (name === "t" || name === "delText") {
      const start = raw.length;
      raw += node.textContent ?? "";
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
  const text = raw.replace(/\s+|\p{L}\p{M}+|\S/gu, (value, index) => {
    const normalized = /^\s/u.test(value) ? " " : value.normalize("NFC");
    for (let i = 0; i < normalized.length; i++) offsets.push(index);
    return normalized;
  });
  offsets.push(raw.length);
  return { text, spans, offsets };
}

function matchAt(body: ReturnType<typeof project>, index: number, quote: string, replacement: string): Match {
  const { text, offsets } = body;
  const limit = index + quote.length;
  // Chỉ mở rộng đúng một số 0 bị bỏ sót khi bôi 11 chữ số cuối.
  // Kiểm tra và xác nhận cả dãy, nhưng giữ số 0 trong run Word gốc để giữ định dạng.
  const leadingZero = text[index - 1] === "0" && /^\d{11}$/.test(quote) && /^0?\d{11}$/.test(replacement);
  const offset = leadingZero ? index - 1 : index;
  if (leadingZero) replacement = replacement.slice(-11);
  if (quote === replacement)
    throw new ContractWordSuggestionError("Nội dung thay thế trùng với số gốc.");
  if (offsets[offset] === offsets[offset - 1] || offsets[limit] === offsets[limit - 1])
    throw new ContractWordSuggestionError("Không tìm thấy đúng đoạn gốc trong phần nội dung Word. " + unchanged);
  const start = offsets[offset], end = offsets[limit];
  const spans = body.spans.filter(span => span.end > start && span.start < end);
  if (!spans.length || spans.some(span => span.group < 0 || span.group !== spans[0].group))
    throw new ContractWordSuggestionError("Chỉ có thể nhận sửa tự động trong một đoạn chữ thông thường của Word. " + unchanged);
  // Tránh nhận “30 ngày” vào giữa “130 ngày” hoặc thay một phần số tiền.
  const left = text.slice(Math.max(0, offset - 2), offset), right = text.slice(limit, limit + 2);
  // Khoảng trắng thường hoặc không ngắt dòng có thể là dấu tách hàng nghìn.
  // Hai số nằm ở hai ô bảng hoặc hai đoạn khác nhau không tạo thành một số.
  const sameGroup = (i: number) => body.spans.some(span =>
    span.group === spans[0].group && span.start <= offsets[i] && offsets[i] < span.end);
  const splitThousands =
    (/\d $/.test(left) && /^\d{3}(?!\d)/.test(text.slice(offset, offset + 4)) && sameGroup(offset - 2)) ||
    (/\d$/.test(quote) && /^ \d{3}(?!\d)/.test(text.slice(limit, limit + 5)) && sameGroup(limit + 1));
  if ((/^\d/.test(quote) && /\d[.,]?$/.test(left)) || (/\d$/.test(quote) && /^[.,]?\d/.test(right)) ||
      splitThousands ||
      (leadingZero && (/[\p{L}\p{N}\p{M}_]$/u.test(left) || /^[\p{L}\p{N}\p{M}_]/u.test(right))))
    throw new ContractWordSuggestionError("Vùng chọn chỉ chứa một phần của số trong Word. " + unchanged);
  return { index, offset, limit, spans, quote, replacement };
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

function locate(body: ReturnType<typeof project>, other: string[], change: Change, changeIndex: number) {
  const quote = change.original.trim().normalize("NFC").replace(/\s+/gu, " ");
  const replacement = change.replacement.trim().normalize("NFC").replace(/\r\n?/g, "\n");
  if (!quote || !replacement || quote === replacement.replace(/\s+/gu, " ") || quote.length > 2000 || replacement.length > 3000 ||
      /[\p{Cc}\p{Cs}\uFFFE\uFFFF]/u.test(quote + replacement.replace(/[\n\t]/g, "")))
    throw new ContractWordSuggestionError("Nội dung thay thế không hợp lệ hoặc trùng với đoạn gốc.");
  if (other.some(text => text.includes(quote))) throw new ContractWordSuggestionError(multiple + unchanged);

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
  return { changeIndex, message, choices, matches };
}

type Pending = Extract<ReturnType<typeof locate>, { choices: unknown }>;

// Các bên thẩm định bôi chữ trên PDF. Khi có nhiều đoạn trùng trong Word,
// dùng vùng trên đúng trang để tìm câu, rồi đối chiếu chữ ở cả hai đầu câu.
// Không suy theo thứ tự xuất hiện vì ngắt trang, bảng và đầu trang có thể làm lệch thứ tự.
function reviewedOffset(text: string, choices: Pending["choices"], page: string, start: number, end: number) {
  const leadingZero = /^\d{11}$/.test(page.slice(start, end)) && page[start - 1] === "0";
  const original = page.slice(leadingZero ? start - 1 : start, end);
  if (choices.length === 1 && choices[0].original === original && leadingZero) return choices[0].offset;
  const compact = (s: string) => s.replace(/\s+/gu, "");
  const left = compact(page.slice(Math.max(0, start - 360), leadingZero ? start - 1 : start));
  const right = compact(page.slice(end, end + 360));
  if (!left && !right) throw new ContractWordSuggestionError(mismatch);
  for (const size of [12, 32, 80, 188]) {
    const matches = choices.filter(({ offset, original: value }) => {
      const after = offset + value.length;
      return value === original &&
        compact(text.slice(Math.max(0, offset - 360), offset)).endsWith(left.slice(-size)) &&
        compact(text.slice(after, after + 360)).startsWith(right.slice(0, size));
    });
    if (matches.length === 1) return matches[0].offset;
    if (!matches.length) break;
  }
  throw new ContractWordSuggestionError(mismatch);
}

async function resolvePositions(text: string, pending: Pending[], review: Review) {
  const results = new Map<number, number>();
  let index = pending[0].changeIndex;
  try {
    if (review.pdf.length > DOCUMENT_LIMITS.files.maxBytes) throw Error();
    const pdf = await openPdf(review.pdf);
    try {
      if (pdf.doc.numPages > DOCUMENT_LIMITS.pdf.maxPages) throw Error();
      const pages = new Map<number, Pending[]>();
      for (const request of pending) {
        const number = review.anchors[request.changeIndex].page;
        if (!pages.has(number)) pages.set(number, []);
        pages.get(number)!.push(request);
      }
      for (const [number, requests] of pages) {
        index = requests[0].changeIndex;
        const page = await pdf.doc.getPage(number);
        if (page.rotate) throw Error();
        const ops = await page.getOperatorList({ annotationMode: pdf.AnnotationMode.DISABLE });
        const glyphs = [];
        for (const [i, op] of ops.fnArray.entries()) {
          if (op !== pdf.OPS.showText) continue;
          for (const glyph of ops.argsArray[i][0]) {
            if (typeof glyph === "number") continue;
            if (!glyph?.unicode || !Number.isFinite(glyph.width) || glyphs.length >= DOCUMENT_LIMITS.pdf.pageChars)
              throw Error();
            glyphs.push({ char: String(glyph.unicode), width: Number(glyph.width), x: 0, y: 0, size: 0, scale: 0 });
          }
        }
        const projected = await position(page, glyphs);
        for (const { changeIndex, choices } of requests) {
          const anchor = review.anchors[changeIndex];
          index = changeIndex;
          const { start, end, selected } = findPdfQuote(projected, anchor, true);
          if (selected.some(g => !g.scale && g.char.trim())) throw Error();
          results.set(index, reviewedOffset(text, choices, projected.text, start, end));
        }
        page.cleanup();
      }
    } finally { await pdf.task.destroy(); }
  } catch {
    throw new ContractWordSuggestionError(mismatch, index);
  }
  return results;
}

async function selectChanges(body: ReturnType<typeof project>, other: string[], changes: Change[], review?: Review) {
  const selected: (Match & {changeIndex:number})[] = [];
  const pending: Pending[] = [];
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
  if (review && pending.length) {
    // Kiểm tra lại chồng lấn sau khi đã định vị toàn bộ trên cùng một bản nguồn.
    const offsets = await resolvePositions(body.text, pending, review);
    for (const { changeIndex, matches } of pending) {
      const match = matches.find(m => m.offset === offsets.get(changeIndex));
      if (!match) throw new ContractWordSuggestionError(mismatch, changeIndex);
      selected.push({ ...match, changeIndex });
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

function setText(node: Element, value: string) {
  const run = node.parentElement!;
  const anchor = node.nextSibling;
  let current = node;
  // Word dùng thẻ riêng cho xuống dòng và tab. Ghi bằng DOM để nội dung
  // của người dùng (kể cả dấu < và &) luôn được lưu dưới dạng văn bản.
  const parts = value.split(/([\n\t])/);
  for (let i = 0; i < parts.length; i += 2) {
    if (i) {
      const name = parts[i - 1] === "\n" ? "br" : "tab";
      run.insertBefore(node.ownerDocument!.createElementNS(word, node.prefix ? node.prefix + ":" + name : name), anchor);
      current = node.cloneNode(false) as Element;
      run.insertBefore(current, anchor);
    }
    current.textContent = parts[i];
    current.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
  }
}

export function applyContractWordSuggestions(bytes: Buffer, changes: Change[]): Promise<Buffer> {
  return applyWord(bytes, changes);
}

export function applyReviewedWordSuggestions(
  bytes: Buffer, pdf: Buffer, changes: { anchor: StoredAnchor; replacement: string }[],
): Promise<Buffer> {
  return applyWord(bytes, changes.map(({ anchor, replacement }) => ({ original: anchor.quote ?? "", replacement })),
    { pdf, anchors: changes.map(c => c.anchor) });
}

async function applyWord(bytes: Buffer, changes: Change[], review?: Review): Promise<Buffer> {
  try {
    if (!changes.length || bytes.length > DOCUMENT_LIMITS.files.maxBytes) throw Error();
    await validateEditableOffice(bytes, "docx", false, { allowFooterPageNumber: "complex" });
    const zip = await JSZip.loadAsync(bytes);
    const doc = await readWordPart(zip, main);
    if (["ins", "del", "moveFrom", "moveTo", "vanish"].some(name => doc.getElementsByTagNameNS(word, name).length))
      throw new ContractWordSuggestionError("Word có chữ ẩn hoặc đang theo dõi sửa đổi. " + unchanged);
    const body = project(doc);
    const other: string[] = [];
    for (const part of zip.file(/^word\/(header|footer|footnotes|endnotes|comments)[^/]*\.xml$/i))
      other.push(project(await readWordPart(zip, part.name)).text);

    // Định vị tất cả đề xuất trên cùng bản đã trình, không tìm lại trên
    // chữ vừa thay. Ghi từ phải sang trái để các vị trí phía trước còn đúng.
    const selected = await selectChanges(body, other, changes, review);
    const updated = new Map<Element, string>();
    for (const { index, spans, quote, replacement } of selected) {
      for (const edit of edits(quote, replacement).reverse()) {
        const from = body.offsets[index + edit.from], to = body.offsets[index + edit.to];
        const first = spans.find(span => span.end > from) ?? spans[spans.length - 1];
        for (const span of spans) {
          if (span !== first && (span.end <= from || span.start >= to)) continue;
          const text = updated.get(span.node) ?? span.node.textContent ?? "";
          updated.set(span.node, text.slice(0, Math.max(0, from - span.start)) +
            (span === first ? edit.value : "") + text.slice(Math.max(0, to - span.start)));
        }
      }
    }
    for (const [node, value] of updated) setText(node, value);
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
