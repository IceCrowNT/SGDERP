import { contractWordPreview } from "./contract-word-preview";
import type { Element } from "@xmldom/xmldom";
import JSZip from "jszip";
import { DOCUMENT_LIMITS } from "./shared/document-limits";
import { validateEditableOffice } from "./shared/document-runtime";
import { readWordPart, wordNamespaces } from "./shared/word-qr";

export type ContractWordSide = { quote: string; prefix: string; suffix: string; position?: number };
export type ContractWordChange = { before: ContractWordSide; after: ContractWordSide };

type Part = { text: string; start: number };
type Block = Part & { cells?: Part[] };
type Body = { text: string; blocks: Block[] };
const { word } = wordNamespaces;
const maxChanges = 1000;
const tag = (node: Element | null) => node?.namespaceURI === word ? node.localName : "";
const normalized = (s: string) => s.normalize("NFC").replace(/[\u00ad\u200b]/gu, "").replace(/\s+/gu, " ").trim();

// Đọc phần chữ cuối cùng của các sửa đổi Word. Không đếm lại nội dung
// đã xóa, vị trí cũ của đoạn di chuyển hoặc nhánh dự phòng của cùng hình.
function children(node: Element) {
  const all = Array.from(node.children);
  if (node.localName === "AlternateContent") {
    const choice = all.find(n => n.localName === "Choice") ?? all[0];
    return choice ? [choice] : [];
  }
  return all.filter(n => !["del", "delText", "moveFrom", "pPr", "rPr", "tcPr", "trPr", "tblPr"].includes(tag(n) ?? ""));
}

function content(node: Element): string {
  switch (tag(node)) {
    case "t": return node.textContent ?? "";
    case "br": case "cr": case "tab": case "ptab": return " ";
    case "noBreakHyphen": return "\u2011";
  }
  // Các run khác kiểu chữ có thể nằm giữa một từ hoặc một số tiền.
  return children(node).map(content).join("") + (tag(node) === "p" ? " " : "");
}

async function project(bytes: Buffer): Promise<Body> {
  if (bytes.length > DOCUMENT_LIMITS.files.maxBytes) throw Error("Tệp Word quá lớn để đối chiếu.");
  await validateEditableOffice(await contractWordPreview(bytes), "docx", false, { allowFooterPageNumber: "complex" });
  const xml = await readWordPart(await JSZip.loadAsync(bytes), "word/document.xml");
  const body = xml.getElementsByTagNameNS(word, "body")[0];
  if (!body || body.parentElement !== xml.documentElement || tag(xml.documentElement) !== "document")
    throw Error("Không tìm thấy phần thân văn bản Word.");
  const blocks: Block[] = [];
  let text = "";
  function visit(node: Element) {
    const kind = tag(node);
    if (kind !== "p" && kind !== "tr") {
      children(node).forEach(visit);
      return;
    }
    // Mỗi hàng là một khối để chèn hoặc xóa hàng không làm lệch các hàng sau.
    // Giữ cả ô rỗng khi so từng cột, dù lớp chữ PDF bỏ qua ô đó.
    const start = text.length + (text ? 1 : 0);
    let cells: Part[] | undefined;
    let value = "";
    if (kind === "tr") {
      const props = Array.from(node.children).find(n => tag(n) === "trPr");
      if (props && Array.from(props.children).some(n => tag(n) === "del")) return;
      const row: Part[] = [];
      function collect(child: Element) {
        if (tag(child) !== "tc") return children(child).forEach(collect);
        const props = Array.from(child.children).find(n => tag(n) === "tcPr");
        if (props && Array.from(props.children).some(n => tag(n) === "cellDel")) return;
        const cell = normalized(content(child));
        const space = value && cell ? " " : "";
        row.push({ text: cell, start: start + value.length + space.length });
        value += space + cell;
      }
      children(node).forEach(collect);
      cells = row;
    } else value = normalized(content(node));
    if (!value) return;
    blocks.push({ start, text: value, cells });
    text += (text && " ") + value;
    if (text.length > DOCUMENT_LIMITS.files.wordChars) throw Error("Văn bản quá dài để đối chiếu.");
  }
  visit(body);
  return { text, blocks };
}

type Gap = [number, number, number, number];

// Không cấp ma trận theo bình phương toàn bộ văn bản dài. Các mốc chung
// theo thứ tự giúp giữ lại cả hai chỗ sửa dù cách nhau hàng nghìn từ.
function longGaps(a: string[], b: string[], start: number, endA: number, endB: number) {
  const positions = new Map<string, number>();
  for (let j = start; j < endB; j++) positions.set(b[j], positions.has(b[j]) ? -1 : j);
  const result: Gap[] = [];
  let x = start, y = start;
  for (let i = start; i < endA; i++) {
    const j = endA === endB && a[i] === b[i] ? i : positions.get(a[i]);
    if (j === undefined || j < y) continue;
    if (x < i || y < j) result.push([x, i, y, j]);
    x = i + 1;
    y = j + 1;
  }
  if (x < endA || y < endB) result.push([x, endA, y, endB]);
  return result;
}

// Khoảng khác nhau giữa các dãy khớp theo đúng thứ tự. Dùng chung cho
// khối và từ, trừ dần ngân sách trên cả tài liệu để giới hạn bộ nhớ và CPU.
function gaps(a: string[], b: string[], budget: { left: number }, sameRow?: (i: number, j: number) => boolean): Gap[] {
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const n = endA - start, m = endB - start;
  if (!n && !m) return [];
  if (!n || !m) return [[start, endA, start, endB]];
  if (n * m > budget.left) return longGaps(a, b, start, endA, endB);
  budget.left -= n * m;
  const stride = m + 1;
  // Ưu tiên khối khớp trọn vẹn. Nếu có một hàng mới ngay trước hàng đổi
  // giá, dùng tên hạng mục làm mốc yếu hơn để ghép đúng hai hàng đổi giá.
  const weight = Math.min(n, m) + 1;
  const scores = new Uint32Array((n + 1) * stride);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    const k = i * stride + j;
    scores[k] = a[start + i] === b[start + j] ? weight + scores[k + stride + 1] :
      Math.max(scores[k + stride], scores[k + 1], sameRow?.(start + i, start + j) ? 1 + scores[k + stride + 1] : 0);
  }
  const result: Gap[] = [];
  let i = 0, j = 0, x = 0, y = 0;
  function flush() {
    if (x < i || y < j) result.push([start + x, start + i, start + y, start + j]);
  }
  while (i < n && j < m) {
    const k = i * stride + j;
    const same = a[start + i] === b[start + j];
    if (same || (sameRow?.(start + i, start + j) && scores[k] === 1 + scores[k + stride + 1])) {
      flush();
      if (!same) result.push([start + i, start + i + 1, start + j, start + j + 1]);
      x = ++i;
      y = ++j;
    } else if (scores[k + stride] >= scores[k + 1]) i++;
    else j++;
  }
  i = n;
  j = m;
  flush();
  return result;
}

function side(body: Body, start: number, end: number): ContractWordSide {
  return {
    quote: body.text.slice(start, end), position: start / Math.max(1, body.text.length),
    prefix: body.text.slice(Math.max(0, start - 160), start).toWellFormed(),
    suffix: body.text.slice(end, end + 160).toWellFormed(),
  };
}

function range(text: string, parts: Part[], first: number, end: number): Part {
  const start = parts[first]?.start ?? text.length;
  const last = parts[end - 1];
  return { start, text: end === first ? "" : text.slice(start, last.start + last.text.length) };
}

// Giữ trọn các con số, ngày và mã điều khoản. Ví dụ khi 1.250.000 đổi
// thành 1.350.000, người đọc cần xem và định vị được cả số tiền.
function words(text: string): Part[] {
  const tokens = /\d{1,3}(?: \d{3})+(?!\d)(?:[,.]\d+)?|\d+(?:[.,/-]\d+)+|[\p{L}\p{M}\p{N}]+|\S/gu;
  return Array.from(text.matchAll(tokens), m => ({ start: m.index, text: m[0] }));
}

export async function compareContractWord(before: Buffer, after: Buffer): Promise<ContractWordChange[]> {
  const left = await project(before);
  const right = await project(after);
  if (!left.text && !right.text) throw Error("Không đọc được chữ trong hai bản Word để đối chiếu.");
  const budget = { left: 4_000_000 };
  const ranges: Gap[] = [];
  function emit(a: Part, b: Part) {
    if (a.text !== b.text) ranges.push([a.start, a.start + a.text.length, b.start, b.start + b.text.length]);
  }
  function compareText(a: Part, b: Part) {
    if (a.text === b.text) return;
    if (!a.text || !b.text || !budget.left) return emit(a, b);
    const x = words(a.text), y = words(b.text);
    const edits = gaps(x.map(p => p.text), y.map(p => p.text), budget);
    if (!edits.length || edits.length > maxChanges) return emit(a, b);
    for (const [i, endI, j, endJ] of edits) {
      const old = range(a.text, x, i, endI), next = range(b.text, y, j, endJ);
      emit({ ...old, start: old.start + a.start }, { ...next, start: next.start + b.start });
    }
  }
  const key = (block: Block) => block.cells ? "r" + block.cells.map(c => c.text).join("\t") : "p" + block.text;
  const label = (block: Block) => block.cells?.find(c => /\p{L}/u.test(c.text))?.text;
  const labelsA = left.blocks.map(label), labelsB = right.blocks.map(label);
  const edits = gaps(left.blocks.map(key), right.blocks.map(key), budget,
    (i, j) => labelsA[i] !== undefined && labelsA[i] === labelsB[j]);
  for (const [i, endI, j, endJ] of edits) {
    const a = left.blocks.slice(i, endI), b = right.blocks.slice(j, endJ);
    if (a.length && b.length && !a.some(p => p.cells) && !b.some(p => p.cells)) {
      // Khi Word tách/gộp đoạn, so phần chữ liền nhau để không báo đổi
      // chỉ do cách ngắt dòng trong bản mới.
      compareText(range(left.text, left.blocks, i, endI), range(right.text, right.blocks, j, endJ));
    } else {
      for (let k = 0; k < Math.max(a.length, b.length); k++) {
        const x = a[k], y = b[k];
        if (x?.cells && y?.cells && x.cells.length === y.cells.length) {
          for (let c = 0; c < x.cells.length; c++) compareText(x.cells[c], y.cells[c]);
        } else compareText(x ?? range(left.text, left.blocks, endI, endI), y ?? range(right.text, right.blocks, endJ, endJ));
      }
    }
  }
  // Nếu có quá nhiều mục riêng lẻ, hiển thị theo nhóm liên tiếp thay vì
  // cắt danh sách ở giới hạn lưu trữ và bỏ sót các thay đổi cuối hợp đồng.
  const result: ContractWordChange[] = [];
  const group = Math.ceil(ranges.length / maxChanges);
  for (let i = 0; i < ranges.length; i += group) {
    const [x, , y] = ranges[i];
    const [, endX, , endY] = ranges[Math.min(i + group, ranges.length) - 1];
    result.push({ before: side(left, x, endX), after: side(right, y, endY) });
  }
  return result;
}
