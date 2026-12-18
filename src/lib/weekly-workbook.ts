import JSZip from "jszip";
import { DOMParser, XMLSerializer, type Document, type Element } from "@xmldom/xmldom";
import path from "node:path";
import { SSF, utils } from "xlsx";
import { DOCUMENT_LIMITS } from "./shared/document-limits";
import { validateOfficeZip } from "./shared/office-zip";

export class WeeklyWorkbookError extends Error {}
export type WeeklyWorkbookOptions = { sheet?: string; cells?: string[]; targetStart?: string };
export type WeeklyPeriod = { sheet: string; cells: string[]; start: string; end: string };

const day = 86_400_000;
const datePair = /(?<!\d)(\d{1,2})([./-])(\d{1,2})(?:\2(\d{4}))?(?!\d)/g;
const isoPair = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g;
const dayWord = /^(?:[-–—~]|(?:đến|den|tới|toi|to)(?:\s+(?:ngày|ngay))?)$/iu;
const rangeHeading = /^[\s([:–—-]*(?:báo cáo|bao cao|report|kỳ|ky|tuần|tuan|week|từ|tu|from)(?=\s|:|\()/iu;
const autoRows = 12; // Period headers precede the task table. Other coordinates are available by explicit selection.
const xmlSerializer = new XMLSerializer();

type DateToken = { index: number; length: number; year?: number; month: number; date: number; format: (time: number) => string };
type Edit = { at: number; length: number; text: string };
type CellValue = { cell: Element; ref: string; text: string; kind: "text" | "serial" | "iso"; textRoot: Element; stamp?: number };
type Field = { value: CellValue; tokens: DateToken[] };
type Candidate = { sheet: string; start: number; end: number; fields: Field[] };

function invalid(message: string): never { throw new WeeklyWorkbookError(message); }
function dateStamp(y: number, m: number, d: number) {
  const t = Date.UTC(y, m - 1, d);
  const actual = new Date(t);
  if (y < 1900 || y > 9999 || actual.getUTCMonth() !== m - 1 || actual.getUTCDate() !== d) return NaN;
  return t;
}
function iso(stamp: number) { return new Date(stamp).toISOString().slice(0, 10); }
function tokens(s: string): DateToken[] {
  const isoMatches = [...s.matchAll(isoPair)];
  if (isoMatches.length) return isoMatches.map(m => ({
    index: m.index!, length: m[0].length, year: +m[1], month: +m[2], date: +m[3], format: iso,
  }));
  return [...s.matchAll(datePair)].map(m => ({
    index: m.index!, length: m[0].length, year: m[4] ? +m[4] : undefined, month: +m[3], date: +m[1],
    format(time) {
      const dt = new Date(time);
      const d = String(dt.getUTCDate()).padStart(m[1].length, "0"), mon = String(dt.getUTCMonth() + 1).padStart(m[3].length, "0");
      return [d, mon, ...(m[4] ? [dt.getUTCFullYear()] : [])].join(m[2]);
    },
  }));
}
function period(a: DateToken, b: DateToken) {
  if (!a.year && !b.year) return;
  const crossesYear = a.month > b.month;
  const start = dateStamp(a.year ?? b.year! - Number(crossesYear), a.month, a.date);
  const end = dateStamp(b.year ?? a.year! + Number(crossesYear), b.month, b.date);
  if (Number.isFinite(start) && end >= start && end - start <= 6 * day) return { start, end };
}
function range(s: string) {
  const t = tokens(s);
  if (t.length !== 2) return;
  const [a, b] = t;
  if (!dayWord.test(s.slice(a.index + a.length, b.index).trim())) return;
  const dates = period(a, b);
  if (dates) return { ...dates, tokens: t };
}
function weekNumber(date: number) {
  const thursday = new Date(date + (4 - (new Date(date).getUTCDay() || 7)) * day);
  const first = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return { week: Math.ceil(((thursday.getTime() - first) / day + 1) / 7), year: thursday.getUTCFullYear() };
}
function weekEdits(s: string, start: number, target: number): Edit[] {
  const m = /(?:tuần|tuan|week)\s*(?:số\s*)?(\d{1,2})\b(?:\s*(?:\/|năm|nam|year)\s*(\d{4}))?/iu.exec(s);
  if (!m || /[.\/\-]\d/.test(s.slice(m.index + m[0].length, m.index + m[0].length + 2))) return [];
  const source = weekNumber(start), next = weekNumber(target);
  if (+m[1] !== source.week || (m[2] && +m[2] !== source.year))
    invalid("Số tuần ghi trong tiêu đề hoặc tên tệp khác với khoảng ngày. Hãy đối chiếu kỳ của bản nguồn.");
  const edits = [{ at: m.index + m[0].indexOf(m[1]), length: m[1].length, text: String(next.week).padStart(m[1].length, "0") }];
  if (m[2]) edits.push({ at: m.index + m[0].lastIndexOf(m[2]), length: 4, text: String(next.year) });
  return edits;
}
function applyEdits(s: string, edits: Edit[]) {
  for (const edit of [...edits].sort((a, b) => b.at - a.at)) s = s.slice(0, edit.at) + edit.text + s.slice(edit.at + edit.length);
  return s;
}
function dateEdits(t: DateToken[], dates: number[]) {
  return t.map((x, i) => ({ at: x.index, length: x.length, text: x.format(dates[i]) }));
}
function newFilename(filename: string, c: Candidate, start: number, end: number) {
  const base = filename.replace(/\.xlsx$/i, "").trim();
  const r = range(base);
  const edits = weekEdits(base, c.start, start);
  if (r) {
    if (r.start !== c.start || r.end !== c.end) invalid("Kỳ trong tên tệp khác kỳ bên trong Excel. Hãy kiểm tra bản nguồn.");
    edits.push(...dateEdits(r.tokens, [start, end]));
  }
  if (edits.length) return applyEdits(base, edits) + ".xlsx";
  return base + " (" + iso(start) + " – " + iso(end) + ").xlsx";
}
async function readXml(zip: JSZip, part: string) {
  const xml = await zip.file(part)?.async("string");
  if (!xml || /<!DOCTYPE|<!ENTITY/i.test(xml)) invalid("Không đọc được cấu trúc Excel của báo cáo.");
  return new DOMParser({ onError: () => invalid("Tệp Excel có XML không hợp lệ.") }).parseFromString(xml, "application/xml");
}
function children(e: Element | Document, local: string): Element[] {
  return Array.from(e.childNodes).filter((node): node is Element => node.nodeType === 1 && (node as Element).localName === local);
}
function child(e: Element, local: string) { return children(e, local)[0]; }
function texts(root: Element): Element[] {
  // Rich strings may also contain phonetic runs. They are annotations, not the displayed value.
  return [...children(root, "t"), ...children(root, "r").flatMap(run => children(run, "t"))];
}
async function loadBook(bytes: Buffer) {
  if (!bytes.length || bytes.length > DOCUMENT_LIMITS.files.maxBytes) invalid("Tệp báo cáo vượt dung lượng Excel cho phép.");
  try { await validateOfficeZip(bytes, "xlsx", true); }
  catch { invalid("Tệp Excel bị lỗi, có macro hoặc vượt giới hạn giải nén."); }
  const zip = await JSZip.loadAsync(bytes);
  if (Object.keys(zip.files).some(p => p.startsWith("_xmlsignatures/"))) invalid("Báo cáo có chữ ký số. Hãy dùng bản mẫu Excel chưa ký để tạo kỳ mới.");
  const book = await readXml(zip, "xl/workbook.xml"), rels = await readXml(zip, "xl/_rels/workbook.xml.rels");
  const relationships = children(rels.documentElement!, "Relationship").filter(r => r.getAttribute("TargetMode") !== "External");
  function partFor(r: Element) {
    const target = r.getAttribute("Target") || "";
    const p = path.posix.normalize(target.startsWith("/") ? target.slice(1) : path.posix.join("xl", target));
    if (!p.startsWith("xl/") || !zip.file(p)) invalid("Không đọc được liên kết nội bộ của bảng tính.");
    return p;
  }
  const sheetList = child(book.documentElement!, "sheets");
  if (!sheetList) invalid("Tệp Excel thiếu danh sách trang tính.");
  const sheets = children(sheetList, "sheet").flatMap(s => {
    const relId = Array.from(s.attributes).find(attr => attr.localName === "id")?.value;
    const rel = relationships.find(r => r.getAttribute("Id") === relId);
    if (!rel?.getAttribute("Type")?.endsWith("/worksheet")) return [];
    return [{ name: s.getAttribute("name")!, path: partFor(rel), visible: !["hidden", "veryHidden"].includes(s.getAttribute("state") || "") }];
  });
  const sharedRel = relationships.find(r => r.getAttribute("Type")?.endsWith("/sharedStrings"));
  const sharedPart = sharedRel && partFor(sharedRel);
  const shared = sharedPart ? await readXml(zip, sharedPart) : null;
  const stylesRel = relationships.find(r => r.getAttribute("Type")?.endsWith("/styles"));
  const styles = stylesRel ? await readXml(zip, partFor(stylesRel)) : null;
  const customFormats = new Map<string, string>();
  const fmts = styles && child(styles.documentElement!, "numFmts");
  if (fmts) for (const f of children(fmts, "numFmt")) customFormats.set(f.getAttribute("numFmtId")!, f.getAttribute("formatCode")!);
  const cellXfs = styles && child(styles.documentElement!, "cellXfs");
  const dateStyles = new Set<number>();
  if (cellXfs) children(cellXfs, "xf").forEach((xf, i) => {
    const id = xf.getAttribute("numFmtId") ?? "0", fmt = customFormats.get(id) ?? SSF.get_table()[id];
    if (fmt && SSF.is_date(fmt)) dateStyles.add(i);
  });
  const date1904 = /^(true|1)$/.test(child(book.documentElement!, "workbookPr")?.getAttribute("date1904") ?? "");
  return { zip, sheets, shared, sharedPart, strings: shared ? children(shared.documentElement!, "si") : [], dateStyles, date1904 };
}
type Book = Awaited<ReturnType<typeof loadBook>>;
function readCell(cell: Element, book: Book): CellValue | undefined {
  const ref = cell.getAttribute("r");
  if (!ref || child(cell, "f")) return; // Never replace a formula with its displayed result.
  const t = cell.getAttribute("t"), v = child(cell, "v");
  const root = t === "s" && v ? book.strings[Number(v.textContent)] : t === "inlineStr" ? child(cell, "is") : undefined;
  if (root) return { cell, ref, kind: "text", textRoot: root, text: texts(root).map(r => r.textContent).join("") };
  if (!v || !v.textContent) return;
  if (t === "str") return { cell, ref, text: v.textContent, textRoot: v, kind: "text" };
  if (t === "d") {
    const m = /^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?Z?)?$/.exec(v.textContent);
    if (m && Number.isFinite(Date.parse(m[1])) && iso(Date.parse(m[1])) === m[1])
      return { cell, ref, text: m[1], textRoot: v, kind: "iso", stamp: Date.parse(m[1]) };
  }
  if ((!t || t === "n") && book.dateStyles.has(Number(cell.getAttribute("s") || 0))) {
    const serial = Number(v.textContent);
    if (!Number.isInteger(serial) || serial < (book.date1904 ? 0 : 61) || serial > 2_958_465) return;
    const epoch = book.date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
    const stamp = epoch + serial * day;
    return { cell, ref, text: iso(stamp), textRoot: v, kind: "serial", stamp };
  }
}
function datesInCells(sheet: string, values: CellValue[]): Candidate | undefined {
  if (values.length === 1 && values[0].kind === "text") {
    const r = range(values[0].text);
    if (r) return { sheet, start: r.start, end: r.end, fields: [{ value: values[0], tokens: r.tokens }] };
  }
  if (values.length !== 2) return;
  const parsed = values.map(v => tokens(v.text));
  if (parsed.some((p, i) => p.length !== 1 || !p[0].year || p[0].length !== values[i].text.trim().length)) return;
  const dates = period(parsed[0][0], parsed[1][0]);
  if (dates) return { ...dates, sheet, fields: values.map((value, i) => ({ value, tokens: parsed[i] })) };
}
function dateNeighbor(values: Map<string, CellValue>, label: CellValue) {
  const { c, r } = utils.decode_cell(label.ref);
  const right = values.get(utils.encode_cell({ c: c + 1, r }));
  const isDate = (v?: CellValue) => v && (v.kind !== "text" || tokens(v.text).some(t => t.length === v.text.trim().length));
  if (isDate(right)) return right;
  const below = values.get(utils.encode_cell({ c, r: r + 1 }));
  if (isDate(below)) return below;
}
async function findPeriods(book: Book, options: WeeklyWorkbookOptions) {
  const candidates: Candidate[] = [], docs = new Map<string, Document>();
  if (options.sheet && !book.sheets.some(s => s.name === options.sheet)) invalid("Trang tính đã chọn không tồn tại trong tệp Excel.");
  if (options.cells && (!options.sheet || !(options.cells.length === 1 || options.cells.length === 2)
    || new Set(options.cells).size !== options.cells.length || options.cells.some(c => !/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(c))))
    invalid("Hãy chọn một trang tính và một ô kỳ báo cáo hoặc hai ô ngày bắt đầu, kết thúc.");
  for (const sheet of book.sheets.filter(s => options.sheet ? s.name === options.sheet : s.visible)) {
    const doc = await readXml(book.zip, sheet.path);
    const data = child(doc.documentElement!, "sheetData");
    if (!data) continue;
    const cells = new Map<string, CellValue>();
    for (const row of children(data, "row")) {
      if (!options.cells && Number(row.getAttribute("r")) > autoRows) break;
      const rowCells: CellValue[] = [];
      for (const c of children(row, "c")) {
        if (options.cells && !options.cells.includes(c.getAttribute("r") ?? "")) continue;
        const v = readCell(c, book);
        if (v) rowCells.push(v);
      }
      if (!options.cells && rowCells.some(v => /^(?:stt|nội dung công việc|các công việc đã thực hiện|thời gian thực hiện|task description|deadline)$/iu.test(v.text.trim()))) break;
      for (const v of rowCells) cells.set(v.ref, v);
    }
    const found: Candidate[] = [];
    if (options.cells) {
      const values = options.cells.map(ref => cells.get(ref));
      if (values.every((v): v is CellValue => Boolean(v))) {
        const candidate = datesInCells(sheet.name, values);
        if (candidate) found.push(candidate);
      }
      if (!found.length) invalid("Ô đã chọn cần chứa kỳ bằng chữ hoặc hai giá trị ngày thực trong cùng tuần. Với ô có công thức, hãy chọn các ô ngày nguồn.");
    } else {
      const headerCells = [...cells.values()];
      const reportTitles = headerCells.filter(v => /(?:báo cáo|bao cao|report)\b/iu.test(v.text) && /(?:tuần|tuan|weekly|week)\b/iu.test(v.text));
      for (const value of headerCells) {
        const candidate = datesInCells(sheet.name, [value]);
        if (!candidate) continue;
        const { r } = utils.decode_cell(value.ref);
        const isolated = !headerCells.some(v => v !== value && utils.decode_cell(v.ref).r === r && v.text.trim());
        // A date range next to an ordinary work item can be a deadline even
        // when it starts with “Từ ngày”. A heading for the report itself is explicit.
        const simpleRangeLabel = /^[\s([:–—-]*(?:từ|tu|from)(?=\s|:)/iu.test(value.text);
        if (simpleRangeLabel && !isolated) continue;
        if (!rangeHeading.test(value.text.trim())) {
          const [first, last] = candidate.fields[0].tokens;
          if (!/^[\s([]*$/.test(value.text.slice(0, first.index)) || !/^[\s)\]]*$/.test(value.text.slice(last.index + last.length))) continue;
          if (!isolated || !reportTitles.some(v => {
            const titleRow = utils.decode_cell(v.ref).r;
            return titleRow < r && r - titleRow <= 3;
          })) continue;
        }
        found.push(candidate);
      }
      const labels = (pattern: RegExp) => [...cells.values()].filter(v => pattern.test(v.text.trim())).map(v => dateNeighbor(cells, v)).filter((v): v is CellValue => Boolean(v));
      const starts = labels(/^(?:từ ngày|tu ngay|ngày bắt đầu|start date|from)\s*:?$/iu);
      const ends = labels(/^(?:đến ngày|den ngay|ngày kết thúc|end date|to)\s*:?$/iu);
      if (starts.length * ends.length > autoRows) invalid("Có nhiều cột ngày ở phần đầu báo cáo. Hãy chọn trang tính và hai ô ngày bắt đầu, kết thúc.");
      for (const start of starts) for (const end of ends) {
        const pair = datesInCells(sheet.name, [start, end]);
        if (pair) found.push(pair);
      }
    }
    if (found.length) {
      docs.set(sheet.name, doc);
      candidates.push(...found);
    }
  }
  return { candidates, docs };
}
function view(c: Candidate): WeeklyPeriod {
  return { sheet: c.sheet, cells: c.fields.map(f => f.value.ref), start: iso(c.start), end: iso(c.end) };
}
export async function inspectWeeklyWorkbook(bytes: Buffer) {
  const book = await loadBook(bytes);
  const { candidates } = await findPeriods(book, {});
  return { sheets: book.sheets.map(s => s.name), candidates: candidates.map(view) };
}

function updateValue(book: Book, field: Field, dates: number[], source: number, target: number) {
  const { value } = field;
  if (value.kind === "serial") value.textRoot.textContent = String(Number(value.textRoot.textContent) + (dates[0] - value.stamp!) / day);
  else if (value.kind === "iso") value.textRoot.textContent = value.textRoot.textContent!.replace(value.text, iso(dates[0]));
  else {
    const edits = [...dateEdits(field.tokens, dates), ...weekEdits(value.text, source, target)];
    let root = value.textRoot;
    if (root.localName === "si") {
      // Several cells may share this string. Append a private copy including every formatted run.
      root = root.cloneNode(true) as Element;
      const sst = book.shared!.documentElement!;
      sst.insertBefore(root, child(sst, "extLst") ?? null);
      sst.removeAttribute("count");
      sst.removeAttribute("uniqueCount");
      child(value.cell, "v")!.textContent = String(book.strings.length);
      book.strings.push(root);
    }
    const nodes = root.localName === "v" ? [root] : texts(root);
    const runs = nodes.map(node => node.textContent ?? "");
    for (const edit of edits.sort((a, b) => b.at - a.at)) {
      let offset = 0, replacementAt = 0;
      runs.forEach((run, i) => {
        const start = Math.max(0, edit.at - offset), end = Math.min(run.length, edit.at + edit.length - offset);
        offset += run.length;
        if (end <= start) return;
        const replacementEnd = offset >= edit.at + edit.length ? edit.text.length : replacementAt + end - start;
        runs[i] = run.slice(0, start) + edit.text.slice(replacementAt, replacementEnd) + run.slice(end);
        replacementAt = replacementEnd;
      });
    }
    nodes.forEach((node, i) => { if (node.textContent !== runs[i]) node.textContent = runs[i]; });
    return applyEdits(value.text, edits);
  }
  return iso(dates[0]);
}

/** Only the selected worksheet XML and (when necessary) its shared strings change. */
export async function rollWeeklyWorkbook(bytes: Buffer, filename: string, options: WeeklyWorkbookOptions = {}) {
  const book = await loadBook(bytes);
  const { candidates, docs } = await findPeriods(book, options);
  if (!candidates.length) invalid("Chưa nhận diện được kỳ báo cáo. Hãy cho biết tên trang tính và ô ghi khoảng ngày hoặc hai ô ngày bắt đầu, kết thúc.");
  if (candidates.length > 1) {
    const choices = candidates.slice(0, 8).map(c => c.sheet + "!" + c.fields.map(f => f.value.ref).join(",")).join(" • ");
    invalid("Có nhiều kỳ báo cáo (" + choices + "). Hãy chọn trang tính và ô cần đổi.");
  }
  const c = candidates[0];
  let start = c.start + 7 * day;
  if (options.targetStart !== undefined) {
    start = Date.parse(options.targetStart);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(options.targetStart) || !Number.isFinite(start) || iso(start) !== options.targetStart)
      invalid("Ngày bắt đầu kỳ mới chưa hợp lệ. Dùng ngày theo dạng YYYY-MM-DD.");
    if (start <= c.end) invalid("Ngày bắt đầu kỳ tiếp theo phải sau ngày kết thúc của bản nguồn.");
  }
  const end = start + c.end - c.start;
  if (new Date(end).getUTCFullYear() > 9999) invalid("Ngày kết thúc kỳ mới vượt phạm vi Excel.");
  const outputName = newFilename(filename, c, start, end);
  const changes = c.fields.map((field, i) => {
    const dates = c.fields.length === 1 ? [start, end] : [i === 0 ? start : end];
    const after = updateValue(book, field, dates, c.start, start);
    return { sheet: c.sheet, cell: field.value.ref, before: field.value.text, after };
  });
  const sheetPart = book.sheets.find(s => s.name === c.sheet)!.path;
  book.zip.file(sheetPart, xmlSerializer.serializeToString(docs.get(c.sheet)!));
  if (book.sharedPart && book.shared && c.fields.some(f => f.value.textRoot.localName === "si")) {
    book.zip.file(book.sharedPart, xmlSerializer.serializeToString(book.shared));
  }
  const output = await book.zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  if (output.length > DOCUMENT_LIMITS.files.maxBytes) invalid("Bản Excel sau khi sao chép vượt dung lượng tài liệu cho phép.");
  return { bytes: output, filename: outputName, sourceStart: iso(c.start), sourceEnd: iso(c.end), targetStart: iso(start), targetEnd: iso(end), changes };
}
