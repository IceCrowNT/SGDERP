import type { ContractAnchor, NegotiationEdit } from "./contract";
import type { ContractWordSide } from "./contract-word-compare";
import { ContractPdfSuggestionError, find, openPdf, projectPdfPage } from "./contract-pdf-suggestion";
import { listMarker } from "./contract-word-list";
import { DOCUMENT_LIMITS } from "./shared/document-limits";

type Pdf = Awaited<ReturnType<typeof openPdf>>;
type Page = Awaited<ReturnType<typeof projectPdfPage>>;
type Located = { after: ContractAnchor[]; context: { prefix: string; suffix: string } };
type WordParagraph = { text: string; list: boolean };
export type WordParagraphs = Map<string, WordParagraph[]>;
const normalize = (s: string) => s.trim().normalize("NFC").replace(/\s+/gu, " ");

// Đọc cùng lớp chữ với bước thẩm định. Chỉ giữ các trang gần nhất trong bộ nhớ.
async function withPages<T>(bytes: Buffer, run: (pdf: Pdf, read: (n: number) => Promise<Page>) => Promise<T>) {
  const pdf = await openPdf(bytes);
  try {
    if (pdf.doc.numPages > DOCUMENT_LIMITS.pdf.maxPages) throw Error();
    const cache = new Map<number, Page>();
    return await run(pdf, async n => {
      const prior = cache.get(n);
      if (prior) return prior;
      const page = await pdf.doc.getPage(n);
      try {
        const projected = await projectPdfPage(pdf, page);
        if (cache.size >= 4) cache.delete(cache.keys().next().value!);
        cache.set(n, projected);
        return projected;
      } finally { page.cleanup(); }
    });
  } finally { await pdf.task.destroy(); }
}

function fragment(page: Page, number: number, start: number, end: number): ContractAnchor {
  const { view, glyphs, offsets, text } = page;
  const width = view[2] - view[0], height = view[3] - view[1];
  const rects: ContractAnchor["rects"] = [];
  let baseline: number | undefined;
  for (let i = start; i < end; i++) {
    const glyph = glyphs[offsets[i]];
    if (!glyph) continue; // Khoảng trắng do PDF.js chèn giữa hai từ.
    if (!glyph.scale) throw Error();
    const x = Math.max(0, (glyph.x - view[0]) / width);
    const y = Math.max(0, (view[3] - glyph.y - glyph.size * 0.85) / height);
    const right = Math.min(1, (glyph.x + glyph.width * glyph.scale - view[0]) / width);
    const bottom = Math.min(1, y + glyph.size / height);
    const line = rects.at(-1);
    if (line && baseline !== undefined && Math.abs(baseline - glyph.y) <= 1 && x >= line.x) {
      line.width = Math.max(line.width, right - line.x);
      const prevBottom = line.y + line.height;
      line.y = Math.min(line.y, y);
      line.height = Math.max(prevBottom, bottom) - line.y;
    } else {
      baseline = glyph.y;
      rects.push({ x, y, width: right - x, height: bottom - y });
    }
  }
  const anchor = { page: number, quote: text.slice(start, end), rects };
  // Kiểm tra ngược trước khi cho phép dùng vùng này để sửa tiếp.
  const match = find(page, anchor, true);
  if (match.start !== start || match.end !== end) throw Error();
  return anchor;
}

function surrounding(page: Page, start: number, end: number, limit = 120) {
  // Không dùng đầu/chân trang (nhất là số trang) làm ngữ cảnh cho thân bài.
  function inMargin(index: number) {
    const g = page.glyphs[page.offsets[index]];
    if (!g) return false;
    const y = (page.view[3] - g.y) / (page.view[3] - page.view[1]);
    return y < 0.08 || y > 0.92;
  }
  let left = start, right = end;
  while (left > 0 && start - left < limit && !inMargin(left - 1)) left--;
  while (right < page.text.length && right - end < limit && !inMargin(right)) right++;
  return {
    prefix: page.text.slice(left, start).trimStart().toWellFormed(),
    suffix: page.text.slice(end, right).trimEnd().toWellFormed(),
  };
}

// Writer có thể xuất cả đầu và chân trang trước phần thân trong lớp chữ PDF.
// Chỉ bỏ qua dòng ngoài lề lặp lại ở cùng độ cao hoặc số trang ở chân trang.
function continuation(previous: Page, page: Page, number: number) {
  const { text, offsets, glyphs, view } = page;
  let start = text.length - text.trimStart().length;
  while (start < text.length) {
    const first = glyphs[offsets[start]];
    const y = (view[3] - first.y) / (view[3] - view[1]);
    if (y > 0.08 && y < 0.92) return start;
    let end = start + 1;
    while (end < text.length && (offsets[end] < 0 || Math.abs(glyphs[offsets[end]].y - first.y) <= 1)) end++;
    const line = text.slice(start, end).trimEnd();
    const i = previous.text.indexOf(line);
    const repeated = i >= 0 && Math.abs(previous.glyphs[previous.offsets[i]].y - first.y) <= 1;
    if (!repeated && !(y >= 0.92 && (line === String(number) || line === "Trang " + number))) return start;
    start = end;
  }
  throw Error();
}

// Mốc Word nằm ngay trước chữ đầu tiên. Chỉ từ đoạn thứ hai trở đi mới
// có thể xen dấu đầu dòng tự động giữa các chữ trong vùng đã thay.
function wordContent(paragraphs: WordParagraph[]) {
  let quote = "";
  const markers = new Map<number, number>();
  for (const paragraph of paragraphs) {
    const text = normalize(paragraph.text);
    if (quote && paragraph.list) {
      const index = quote.length + 1;
      markers.set(index, (markers.get(index) ?? 0) + 1);
    }
    if (text) quote += (quote ? " " : "") + text;
  }
  return { quote, markers };
}

function matchPage(page: Page, start: number, consumed: number, content: ReturnType<typeof wordContent>) {
  const { text, offsets, glyphs } = page;
  const limit = text.trimEnd().length;
  let end = start;
  while (end < limit && consumed < content.quote.length) {
    for (let n = content.markers.get(consumed) ?? 0; n > 0; n--) {
      // Chỉ xét dấu ở dòng mới của đoạn Word có đánh số. Không bỏ qua số,
      // ký hiệu gõ tay hoặc phần chữ bất ngờ xen vào cùng một dòng.
      const previous = glyphs[offsets[end - (text[end - 1] === " " ? 2 : 1)]];
      const first = glyphs[offsets[end]];
      if (!first || (end !== start && previous && Math.abs(first.y - previous.y) <= 1)) break;
      const marker = listMarker(text.slice(end));
      if (!marker) break;
      end += marker.length;
    }
    if (text[end] !== content.quote[consumed]) return;
    end++;
    consumed++;
  }
  if (end > start) return { start, end, consumed };
}

// LibreOffice xuất đích XYZ tại đầu dấu trang. Y là mép trên dòng, còn PDF.js
// cung cấp đường chân chữ. Chỉ nhận một điểm bắt đầu có cả tọa độ và chữ khớp.
async function locateWord(pdf: Pdf, read: (n: number) => Promise<Page>, name: string, paragraphs: WordParagraph[]): Promise<Located> {
  const content = wordContent(paragraphs);
  const dest = await pdf.doc.getDestination(name);
  if (!dest || dest[1]?.name !== "XYZ" || !Number.isFinite(dest[2]) || !Number.isFinite(dest[3])) throw Error();
  let number = await pdf.doc.getPageIndex(dest[0]) + 1;
  let page = await read(number);
  let match: ReturnType<typeof matchPage>;
  for (let i = 0; i < page.text.length; i++) {
    if (page.text[i] !== content.quote[0]) continue;
    const g = page.glyphs[page.offsets[i]];
    if (!g || Math.abs(g.x - dest[2]) > g.size * 0.65) continue;
    const dy = (dest[3] - g.y) / g.size;
    if (dy < 0.4 || dy > 1.85) continue;
    const candidate = matchPage(page, i, 0, content);
    if (!candidate) continue;
    if (match) throw Error();
    match = candidate;
  }
  if (!match) throw Error();
  const context = surrounding(page, match.start, match.start);
  const after: ContractAnchor[] = [];
  for (;;) {
    const { start, end, consumed } = match;
    // Lưu đúng lớp chữ PDF kể cả các dấu danh sách để kiểm tra ngược tọa độ.
    after.push(fragment(page, number, start, end));
    if (consumed === content.quote.length) {
      context.suffix = surrounding(page, start, end).suffix;
      return { after, context };
    }
    // Chỉ nối phần tiếp theo trên trang liền kề, không nhảy qua đoạn không khớp.
    const next = await read(++number);
    const offset = content.quote[consumed] === " " ? consumed + 1 : consumed;
    match = matchPage(next, continuation(page, next, number), offset, content);
    if (!match) throw Error();
    page = next;
  }
}

export async function locateNegotiationEdits(bytes: Buffer, edits: NegotiationEdit[], paragraphs?: WordParagraphs): Promise<NegotiationEdit[]> {
  return withPages(bytes, async (pdf, read) => {
    const result: NegotiationEdit[] = [];
    for (const [index, { id, anchor, replacement, reason, bookmark }] of edits.entries()) {
      try {
        if (bookmark) {
          const located = await locateWord(pdf, read, bookmark, paragraphs?.get(bookmark) ?? [{ text: replacement, list: false }]);
          result.push({ id, anchor, replacement, reason, bookmark, ...located });
        } else {
          // PDF thuần chỉ được thay trong dòng cũ. Đo lại vùng theo bề rộng chữ mới.
          const page = await read(anchor.page);
          const { start, end } = find(page, { ...anchor, quote: normalize(replacement) });
          result.push({ id, anchor, replacement, reason, context: surrounding(page, start, end),
            after: [fragment(page, anchor.page, start, end)] });
        }
      } catch {
        throw new ContractPdfSuggestionError("Chưa xác định được vị trí sau khi dàn trang.", index);
      }
    }
    return result;
  });
}

// Tệp cũ không có dấu trang. Chỉ phục hồi khi trích dẫn gốc khớp đúng vùng
// trên bản trước và cả nội dung mới lẫn ngữ cảnh chỉ khớp một chỗ trên bản sau.
export async function recoverNegotiationEdits(before: Buffer, after: Buffer, edits: NegotiationEdit[]) {
  const pending = await withPages(before, async (_, read) => {
    const items = [];
    for (const edit of edits) {
      if (edit.after || edit.bookmark) continue;
      const page = await read(edit.anchor.page);
      const { start, end } = find(page, edit.anchor, true);
      const {prefix:left, suffix:right} = surrounding(page, start, end, 32);
      if ((left + right).trim().length < 12) continue;
      items.push({ edit, quote: normalize(edit.replacement), left, right });
    }
    return items;
  });
  if (!pending.length) return edits;
  const matches = new Map<string, Located | null>();
  await withPages(after, async (pdf, read) => {
    for (let n = 1; n <= pdf.doc.numPages; n++) {
      const page = await read(n);
      for (const { edit, quote, left, right } of pending) {
        if (matches.get(edit.id) === null) continue;
        for (let i = page.text.indexOf(quote); i >= 0; i = page.text.indexOf(quote, i + 1)) {
          const end = i + quote.length;
          if (page.text.slice(Math.max(0, i - left.length), i) !== left ||
            page.text.slice(end, end + right.length) !== right) continue;
          if (matches.has(edit.id)) {
            matches.set(edit.id, null);
            break;
          }
          matches.set(edit.id, { after: [fragment(page, n, i, end)], context: surrounding(page, i, end) });
        }
      }
    }
  });
  return edits.map(edit => ({ ...edit, ...matches.get(edit.id) }));
}

// Word nhập lại không có dấu trang do ERP tạo. Đối chiếu trên lớp chữ của
// từng bản PDF độc lập vì cùng một điều khoản có thể đã dồn sang trang khác.
const compactText = (value:string) => value.normalize("NFC").replace(/[\s\u00ad\u200b]/gu, "");
type PageRange = { number:number; start:number; end:number; offset:number };

function locateRange(text: string, side: ContractWordSide) {
  const left = compactText(side.prefix), right = compactText(side.suffix);
  const quote = compactText(side.quote);
  if (!quote) {
    // Với đoạn bị xóa, chỉ vẽ vạch ở ranh giới còn xác định được duy nhất.
    const prefix = left.slice(-32), suffix = right.slice(0, 32);
    const joint = prefix + suffix;
    if (joint.length < 8) return;
    const i = text.indexOf(joint);
    if (i < 0 || text.indexOf(joint, i + 1) >= 0) return;
    const start = i + prefix.length;
    return suffix ? { start, end:start + 1, edge:"left" } : { start:start - 1, end:start, edge:"right" };
  }
  let score = -1, second = -1, start = -1, count = 0;
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + 1)) {
    // Dấu câu và chữ số đơn lặp hàng nghìn lần không đủ để suy đoán vị trí.
    if (++count > 1024) return;
    let a = 0, b = 0;
    while (a < left.length && left[left.length - a - 1] === text[i - a - 1]) a++;
    while (b < right.length && right[b] === text[i + quote.length + b]) b++;
    const weight = a + b;
    if (weight > score) {
      second = score;
      score = weight;
      start = i;
    } else second = Math.max(second, weight);
  }
  if (start < 0 || (count > 1 && (score < 6 || score - second < 4))) return;
  if (quote.length < 6 && score < Math.min(5, left.length + right.length)) return;
  return { start, end:start + quote.length, edge:undefined };
}

export async function locateComparedWord(bytes: Buffer, sides: ContractWordSide[], markDeletions = false) {
  return withPages(bytes, async (pdf, read) => {
    const pages: PageRange[] = [];
    let text = "";
    let previous: Page | undefined;
    for (let n = 1; n <= pdf.doc.numPages; n++) {
      const page = await read(n);
      let offset = 0;
      if (previous) {
        try { offset = continuation(previous, page, n); }
        catch { /* Trang trắng hoặc chỉ có tiêu đề. Giữ nguyên lớp chữ. */ }
      }
      previous = page;
      const start = text.length;
      text += compactText(page.text.slice(offset));
      if (text.length > DOCUMENT_LIMITS.files.wordChars * 2) throw Error();
      pages.push({ number:n, start, end:text.length, offset });
    }
    // Chỉ giữ chỉ mục ký tự của trang đang đo. Các mục đã xếp theo thứ tự Word.
    let indexed = 0;
    const offsets: number[] = [];
    const result: (ContractAnchor[] | undefined)[] = [];
    for (const side of sides) {
      const range = side.quote || markDeletions ? locateRange(text, side) : undefined;
      const locations: ContractAnchor[] = [];
      if (range) try {
        for (const p of pages) {
          if (p.start >= range.end || p.end <= range.start || p.start === p.end) continue;
          const page = await read(p.number);
          if (indexed !== p.number) {
            offsets.length = 0;
            for (let i = p.offset; i < page.text.length; i++) if (compactText(page.text[i])) offsets.push(i);
            indexed = p.number;
          }
          const start = offsets[Math.max(0, range.start - p.start)];
          const end = offsets[Math.min(offsets.length, range.end - p.start) - 1] + 1;
          if (range.edge) {
            const g = page.glyphs[page.offsets[start]];
            if (!g?.scale) throw Error();
            const [x, y, right, top] = page.view;
            const edge = g.x + (range.edge === "right" ? g.width * g.scale : 0);
            locations.push({ page:p.number, quote:page.text[start], rects:[{
              x:Math.max(0, Math.min(0.998, (edge - x) / (right - x))), width:0.002,
              y:(top - g.y - g.size * 0.85) / (top - y), height:g.size / (top - y),
            }] });
          } else locations.push(fragment(page, p.number, start, end));
        }
      } catch { locations.length = 0; }
      result.push(locations.length ? locations : undefined);
    }
    return result;
  });
}
