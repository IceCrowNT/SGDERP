import { readFile } from "node:fs/promises";
import path from "node:path";
import { inflateSync } from "node:zlib";
import fontkit from "@pdf-lib/fontkit";
import {
  PDFArray, PDFDict, PDFDocument, PDFFont, PDFHexString, PDFName, PDFNumber, PDFObject,
  PDFObjectParser, PDFPage, PDFRawStream, PDFRef, PDFString,
} from "pdf-lib";
import type { PDFPageProxy } from "pdfjs-dist";
import type { StoredAnchor } from "./contract-suggestions";
import { DOCUMENT_LIMITS } from "./shared/document-limits";

export class ContractPdfSuggestionError extends Error {
  constructor(message: string, readonly changeIndex = -1) { super(message); }
}

type Edit = { id: number; anchor: StoredAnchor; replacement: string };
type TextState = { font: string; size: number; Tc: number; Tw: number; Tz: number; Tr: number };
type FontStyle = "Regular" | "Bold" | "Italic" | "BoldItalic";
export type Glyph = {
  char: string; code: string; width: number; state: TextState; style: FontStyle;
  x: number; y: number; size: number; scale: number;
  deleted?: boolean; insert?: string;
};
type PositionedGlyph = Pick<Glyph, "char" | "width" | "x" | "y" | "size" | "scale" | "deleted">;
type Show = { start: number; end: number; parts: (number | Glyph)[] };
type Stream = { ref: PDFRef; data: Buffer; shows: Show[] };
const unsupported = "Không thể áp dụng an toàn đề xuất vào cấu trúc PDF này.";
const mismatch = "Vùng chọn không khớp duy nhất với đoạn chữ trên trang PDF.";
export const legacyContractPdfLabels = {
  BO_SUNG: "BẢN DỰ THẢO · CHƯA KÝ",
  THUONG_THAO: "BẢN THƯƠNG THẢO · CHƯA KÝ",
};
const cannotSeparate = "Không tách được phần chữ ký khỏi nội dung PDF một cách an toàn. Cần bản nguồn chưa ký.";
const compact = (text: string) => text.normalize("NFC").replace(/\s+/gu, "");
function check(condition: unknown, message = unsupported): asserts condition {
  if (!condition) throw new ContractPdfSuggestionError(message);
}

export async function openPdf(bytes: Uint8Array) {
  const { getDocument, OPS, AnnotationMode } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const root = path.join(process.cwd(), "node_modules", "pdfjs-dist");
  const task = getDocument({
    data: Uint8Array.from(bytes), useSystemFonts: false, useWorkerFetch: false,
    stopAtErrors: true, maxImageSize: DOCUMENT_LIMITS.pdf.imagePixels,
    standardFontDataUrl: path.join(root, "standard_fonts") + path.sep,
    cMapUrl: path.join(root, "cmaps") + path.sep, cMapPacked: true,
    wasmUrl: path.join(root, "wasm") + path.sep,
  });
  try {
    const doc = await task.promise;
    return { doc, task, OPS, AnnotationMode };
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

async function embedFont(doc: PDFDocument, style: FontStyle) {
  const suffix = style === "Regular" ? "" : " " + style.replace("BoldItalic", "Bold Italic");
  const windows = { Regular: "", Bold: "bd", Italic: "i", BoldItalic: "bi" };
  const candidates = [
    "/System/Library/Fonts/Supplemental/Times New Roman" + suffix + ".ttf",
    "/usr/share/fonts/truetype/msttcorefonts/Times_New_Roman" + suffix.replaceAll(" ", "_") + ".ttf",
    "C:/Windows/Fonts/times" + windows[style] + ".ttf",
    process.env.PDF_FONT_PATH,
    "/usr/share/fonts/truetype/liberation2/LiberationSerif-" + style + ".ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans" + (suffix && "-" + style.replace("Italic", "Oblique")) + ".ttf",
  ];
  for (const file of candidates) {
    if (!file) continue;
    const bytes = await readFile(file).catch(() => null);
    if (bytes) {
      const font = await doc.embedFont(bytes, { subset: true, features: { liga: false } });
      return { font, supported: new Set(font.getCharacterSet()) };
    }
  }
  throw new ContractPdfSuggestionError("Máy chủ cần phông chữ tiếng Việt để ghi đề xuất vào PDF.");
}

function pageRefs(page: PDFPage) {
  const contents = page.node.Contents();
  if (!contents) return [];
  const refs = contents instanceof PDFArray ? contents.asArray() : [page.node.get(PDFName.Contents)];
  return refs.map(ref => { check(ref instanceof PDFRef); return ref; });
}

// Có cả trường ký lồng trong biểu mẫu và từ điển ký nằm riêng. Không suy ra
// chữ ký có hợp lệ hay không, chỉ xác định tệp nào cần tạo bản chưa ký độc lập.
export function hasSignatureFields(doc: PDFDocument) {
  const objects = doc.context.enumerateIndirectObjects().map(([, object]) => object);
  while (objects.length) {
    const object = objects.pop();
    if (object instanceof PDFArray) {
      for (const entry of object.asArray()) if (!(entry instanceof PDFRef)) objects.push(entry);
      continue;
    }
    const dict = object instanceof PDFRawStream ? object.dict : object;
    if (!(dict instanceof PDFDict)) continue;
    if (dict.has(PDFName.of("ByteRange")) || dict.has(PDFName.of("Perms")) ||
      String(dict.lookup(PDFName.of("FT"))) === "/Sig" ||
      ["/Sig", "/DocTimeStamp"].includes(String(dict.lookup(PDFName.Type)))) return true;
    for (const [, value] of dict.entries()) {
      if (value instanceof PDFDict || value instanceof PDFArray) objects.push(value);
    }
  }
  return false;
}

async function unsignedCopy(input: PDFDocument) {
  // Chỉ sao chép nội dung và tài nguyên trang. Nếu sao chép cả Widget rồi
  // mới xóa, tệp vẫn có thể chứa dữ liệu ký, hình chữ ký hoặc QR trong đối tượng dư.
  const pageKeys = new Set(["/Type", "/Parent", "/Contents", "/Resources", "/MediaBox",
    "/CropBox", "/TrimBox", "/BleedBox", "/ArtBox", "/Rotate", "/UserUnit", "/Group"]);
  const form = input.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
  check(!form?.has(PDFName.of("XFA")) && !input.catalog.has(PDFName.of("OCProperties")), cannotSeparate);
  for (const page of input.getPages()) {
    for (const ref of page.node.Annots()?.asArray() ?? []) {
      const entry = input.context.lookup(ref, PDFDict);
      const owner = entry.lookupMaybe(PDFName.Parent, PDFDict);
      const field = entry.lookup(PDFName.of("FT")) ?? owner?.lookup(PDFName.of("FT"));
      check(String(entry.lookup(PDFName.of("Subtype"))) === "/Widget" && String(field) === "/Sig",
        "PDF có trường nhập liệu hoặc chú thích khác ngoài chữ ký. Cần bản nguồn chưa ký để giữ đủ nội dung.");
    }
    for (const key of page.node.keys()) if (!pageKeys.has(String(key))) page.node.delete(key);
  }
  const copy = await PDFDocument.create({ updateMetadata: false });
  for (const page of await copy.copyPages(input, input.getPageIndices())) copy.addPage(page);
  check(!hasSignatureFields(copy), cannotSeparate);
  return copy;
}

async function unsignedPageText(proxy: PDFPageProxy) {
  const chars = await proxy.getTextContent();
  const text = chars.items.map(item => "str" in item ? item.str : "").join("");
  check(text.trim() && text.length <= DOCUMENT_LIMITS.pdf.pageChars, cannotSeparate);
  return compact(text);
}

// Chỉ sửa luồng nội dung riêng của trang, giữ nguyên mọi toán tử ngoài Tj/TJ được chọn.
// Không phủ nền trắng vì chữ cũ vẫn có thể tìm kiếm, sao chép hoặc in lại.
function readStream(doc: PDFDocument, ref: PDFRef): Stream {
  const raw = doc.context.lookup(ref);
  check(raw instanceof PDFRawStream);
  check(!raw.dict.has(PDFName.of("Subtype")) && !raw.dict.has(PDFName.of("F")));
  const filter = raw.dict.lookup(PDFName.of("Filter"));
  check(!raw.dict.has(PDFName.of("DecodeParms")) && (!filter || String(filter) === "/FlateDecode"));
  const data = filter ? inflateSync(raw.contents, { maxOutputLength: DOCUMENT_LIMITS.files.maxBytes })
    : Buffer.from(raw.contents);
  check(!data.includes("/ActualText"));
  return { ref, data, shows: [] };
}

// Dùng cùng một con trỏ để đọc toán hạng và toán tử, tránh nạp thêm bản CJS
// của ByteStream khi Next đóng gói máy chủ theo ESM.
class ContentReader extends PDFObjectParser {
  static open(data: Buffer, doc: PDFDocument) {
    const parser: ContentReader = PDFObjectParser.forBytes(data, doc.context);
    return { parser, cursor: parser.bytes };
  }
}

// Đối chiếu từng mã trong chuỗi PDF với từng ký tự đã giải mã bởi PDF.js.
// Chỉ chấp nhận phông đơn byte và CID Identity-H hai byte có ánh xạ một-một.
function project(streams: Stream[], page: PDFPage, runs: { unicode: string; width: number }[][]) {
  const fonts = page.node.Resources()?.lookup(PDFName.of("Font"), PDFDict);
  check(fonts);
  const glyphs: Glyph[] = [];
  const stack: TextState[] = [];
  let state: TextState = { font: "", size: 0, Tc: 0, Tw: 0, Tz: 100, Tr: 0 };
  let runIndex = 0;
  for (const { data, shows } of streams) {
    const { parser, cursor } = ContentReader.open(data, page.doc);
    const args: PDFObject[] = [];
    let start = 0;
    while (!cursor.done()) {
      const c = String.fromCharCode(cursor.peek());
      if (/[\s\0]/.test(c)) { cursor.next(); continue; }
      if (c === "%") {
        while (!cursor.done() && ![10, 13].includes(cursor.next())) { /* chú thích */ }
        continue;
      }
      if (/[\d.()+\-/<\[]/.test(c)) {
        if (!args.length) start = cursor.offset();
        args.push(parser.parseObject());
        continue;
      }
      let op = "";
      while (!cursor.done() && /[a-zA-Z0-9*'"]/.test(String.fromCharCode(cursor.peek()))) {
        op += String.fromCharCode(cursor.next());
      }
      check(op && !["BI", "'", '"'].includes(op));
      if (op === "q") stack.push({ ...state });
      if (op === "Q") { const previous = stack.pop(); check(previous); state = previous; }
      if (op === "Tf") {
        check(args[0] instanceof PDFName && args[1] instanceof PDFNumber);
        state.font = args[0].toString();
        state.size = args[1].asNumber();
      }
      if (op === "Tc" || op === "Tw" || op === "Tr" || op === "Tz") {
        check(args[0] instanceof PDFNumber);
        state[op] = args[0].asNumber();
      }
      if (op === "Tj" || op === "TJ") {
        const run = runs[runIndex++];
        check(run && args.length === 1 && state.font && state.size > 0);
        const dict = fonts.lookup(PDFName.of(state.font.slice(1)), PDFDict);
        const subtype = String(dict.lookup(PDFName.of("Subtype")));
        const step = subtype === "/Type0" ? 2 : 1;
        check(step === 2 ? String(dict.lookup(PDFName.of("Encoding"))) === "/Identity-H"
          : ["/TrueType", "/Type1", "/MMType1"].includes(subtype));
        const parts: Show["parts"] = [];
        let index = 0;
        const baseFont = String(dict.lookup(PDFName.of("BaseFont")));
        const bold = /bold/i.test(baseFont), italic = /italic|oblique/i.test(baseFont);
        const style = bold ? italic ? "BoldItalic" : "Bold" : italic ? "Italic" : "Regular";
        const snapshot = { ...state };
        for (const part of args[0] instanceof PDFArray ? args[0].asArray() : args) {
          if (part instanceof PDFNumber) { parts.push(part.asNumber()); continue; }
          check(part instanceof PDFHexString || part instanceof PDFString);
          const bytes = Buffer.from(part.asBytes());
          check(bytes.length % step === 0);
          for (let offset = 0; offset < bytes.length; offset += step) {
            const decoded = run[index++];
            check(decoded?.unicode && Number.isFinite(decoded.width) && glyphs.length < DOCUMENT_LIMITS.pdf.pageChars);
            const glyph: Glyph = {
              char: decoded.unicode, width: decoded.width, state: snapshot, style,
              code: bytes.toString("hex", offset, offset + step), x: 0, y: 0, size: 0, scale: 0,
            };
            glyphs.push(glyph);
            parts.push(glyph);
          }
        }
        check(index === run.length);
        shows.push({ start, end: cursor.offset(), parts });
      }
      args.length = 0;
    }
    check(!args.length);
  }
  check(runIndex === runs.length && !stack.length);
  return glyphs;
}

// Cùng phép chiếu cho lần xác minh vùng chọn Word và lần đọc PDF sau dàn trang.
export async function projectPdfPage(pdf: Awaited<ReturnType<typeof openPdf>>, page: PDFPageProxy) {
  check(!page.rotate);
  const ops = await page.getOperatorList({ annotationMode: pdf.AnnotationMode.DISABLE });
  const glyphs: PositionedGlyph[] = [];
  for (const [i, op] of ops.fnArray.entries()) {
    if (op !== pdf.OPS.showText) continue;
    for (const glyph of ops.argsArray[i][0]) {
      if (typeof glyph === "number") continue;
      check(glyph?.unicode && Number.isFinite(glyph.width) && glyphs.length < DOCUMENT_LIMITS.pdf.pageChars);
      glyphs.push({ char: String(glyph.unicode), width: Number(glyph.width), x: 0, y: 0, size: 0, scale: 0 });
    }
  }
  return position(page, glyphs);
}

// Ghép lớp chữ mà trình duyệt cho bôi đen với mã chữ trong luồng gốc.
// PDF.js có thể tự thêm khoảng trắng tại khoảng cách lớn hoặc xuống dòng.
export async function position<G extends PositionedGlyph>(page: PDFPageProxy, glyphs: G[]) {
  const content = await page.getTextContent();
  const indices: number[] = [];
  let raw = "";
  for (const [index, glyph] of glyphs.entries()) {
    const str = compact(glyph.char);
    raw += str;
    for (let j = 0; j < str.length; j++) indices.push(index);
  }
  let text = "", cursor = 0;
  const offsets: number[] = [];
  for (const item of content.items) {
    if (!("str" in item)) continue;
    const value = item.str.normalize("NFC") + (item.hasEOL ? " " : "");
    const end = cursor + compact(value).length;
    if (end > cursor) {
      check(raw.slice(cursor, end) === compact(value) && item.dir === "ltr");
      const [a, b, c, d, x, y] = item.transform;
      const row = glyphs.slice(indices[cursor], indices[end - 1] + 1);
      const total = row.reduce((w, g) => w + g.width, 0);
      let advance = 0;
      for (const glyph of row) {
        glyph.x = x + advance * item.width / total;
        glyph.y = y;
        glyph.size = d;
        glyph.scale = b || c || a <= 0 || d <= 0 ? 0 : a / 1000;
        advance += glyph.width;
      }
    }
    for (let i = 0; i < value.length; i++) {
      if (/\s/u.test(value[i])) {
        if (text.endsWith(" ")) continue;
        offsets.push(-1);
        text += " ";
      } else {
        offsets.push(indices[cursor++]);
        text += value[i];
      }
    }
  }
  check(cursor === indices.length);
  return { text, offsets, glyphs, view: page.view };
}

export function find<G extends PositionedGlyph>(
  body: Awaited<ReturnType<typeof position<G>>>, anchor: StoredAnchor, allowLeadingZero = false,
) {
  const { text, offsets, glyphs, view } = body;
  const quote = anchor.quote?.trim().normalize("NFC").replace(/\s+/gu, " ");
  check(quote, "Đề xuất trên PDF cần gắn với đoạn chữ được bôi đen.");
  function inside(g: G) {
    const x = (g.x + g.width * g.scale / 2 - view[0]) / (view[2] - view[0]);
    // PDF dùng đường chân chữ, còn vùng bôi trên màn hình tính từ mép trên trang.
    const y = (view[3] - g.y - g.size * 0.35) / (view[3] - view[1]);
    return anchor.rects.some(r => x >= r.x - 0.003 && x <= r.x + r.width + 0.003 &&
      y >= r.y - 0.002 && y <= r.y + r.height + 0.002);
  }
  let start = -1;
  for (let i = text.indexOf(quote); i !== -1; i = text.indexOf(quote, i + 1)) {
    const last = i + quote.length - 1;
    if (offsets[i - 1] === offsets[i] || offsets[last + 1] === offsets[last]) continue;
    if (inside(glyphs[offsets[i]]) && inside(glyphs[offsets[last]])) {
      check(start < 0, mismatch);
      start = i;
    }
  }
  check(start >= 0, mismatch);
  const end = start + quote.length;
  const selected = glyphs.slice(offsets[start], offsets[end - 1] + 1);
  check(selected.every(g => !compact(g.char) || inside(g)), mismatch);
  check(!selected.some(g => g.deleted), "Các đề xuất có vùng chữ chồng lên nhau.");
  const left = text.slice(0, start), right = text.slice(end);
  // Chỉ dò vị trí trên bản xem Word mới được tìm cả số 0 đầu. Sửa PDF luôn cần chọn đủ số.
  const leadingZero = allowLeadingZero && /^\d{11}$/.test(quote) && /(?:^|[^\p{L}\p{N}_])0$/u.test(left);
  check(!(!leadingZero && /^\d/.test(quote) && /\d[.,]?$/.test(left) || /\d$/.test(quote) && /^[.,]?\d/.test(right) ||
    /^\d{3}(?!\d)/.test(quote) && /\d $/.test(left) || /\d$/.test(quote) && /^ \d{3}(?!\d)/.test(right)),
  "Vùng chọn chỉ chứa một phần của số trong PDF.");
  return { start, end, selected };
}

function replace(selected: Glyph[], value: string, font: PDFFont, name: PDFName) {
  const lines: Glyph[][] = [];
  for (const g of selected) {
    g.deleted = true;
    if (!compact(g.char)) continue;
    check(g.scale > 0 && !g.state.Tc && !g.state.Tw && !g.state.Tr && g.state.Tz > 0);
    const line = lines.at(-1);
    if (!line || Math.abs(line[0].y - g.y) > 1) lines.push([g]);
    else { check(g.x > line.at(-1)!.x); line.push(g); }
  }
  const words = value.split(" ");
  for (const line of lines) {
    if (!words.length) break;
    const first = line[0], last = line.at(-1)!;
    const available = (last.x + last.width * last.scale - first.x) / first.scale;
    let segment = "";
    while (words.length) {
      const next = segment ? segment + " " + words[0] : words[0];
      if (font.widthOfTextAtSize(next, 1000) * 0.7 > available) break;
      segment = next;
      words.shift();
    }
    if (!segment) break;
    const width = font.widthOfTextAtSize(segment, 1000);
    const scale = Math.min(1.15, available / width);
    const { size, Tz, font: original } = first.state;
    // Bù bước tiến của chữ mới ngay trong TJ rồi trả phông, cỡ và tỉ lệ cũ.
    // Dịch con trỏ theo đúng bề rộng từng mã bị bỏ để phần sau không xô lệch.
    first.insert = `${name} ${size} Tf ${(scale * Tz).toFixed(4)} Tz [${font.encodeText(segment)} ${width}] TJ ` +
      `${original} ${size} Tf ${Tz} Tz`;
  }
  check(!words.length, "Đề xuất quá dài so với vùng chữ trên PDF. Chưa thể áp dụng mà vẫn giữ bố cục.");
}

function rewrite(doc: PDFDocument, { data, ref, shows }: Stream) {
  let cursor = 0;
  const chunks: Buffer[] = [];
  for (const { start, end, parts } of shows) {
    if (!parts.some(p => typeof p !== "number" && p.deleted)) continue;
    chunks.push(data.subarray(cursor, start));
    const operations: string[] = [];
    let values: string[] = [];
    for (const part of parts) {
      if (typeof part === "number") { values.push(String(part)); continue; }
      if (part.insert) {
        if (values.length) operations.push(`[${values.join(" ")}] TJ`);
        operations.push(part.insert);
        values = [];
      }
      values.push(part.deleted ? String(-part.width) : `<${part.code}>`);
    }
    if (values.length) operations.push(`[${values.join(" ")}] TJ`);
    chunks.push(Buffer.from(" " + operations.join(" ") + " ", "ascii"));
    cursor = end;
  }
  if (cursor) {
    chunks.push(data.subarray(cursor));
    doc.context.assign(ref, doc.context.flateStream(Buffer.concat(chunks)));
  }
}

export async function applyContractPdfSuggestions(
  source: Buffer, edits: Edit[], step: "BO_SUNG" | "THUONG_THAO" = "THUONG_THAO",
): Promise<Buffer> {
  try {
    check(edits.length && source.length <= DOCUMENT_LIMITS.files.maxBytes && new Set(edits.map(e => e.id)).size === edits.length);
    const input = await PDFDocument.load(source, { updateMetadata: false });
    check(input.getPageCount() <= DOCUMENT_LIMITS.pdf.maxPages);
    const signed = hasSignatureFields(input);
    const doc = signed ? await unsignedCopy(input) : input;
    if (signed) doc.setTitle(step === "BO_SUNG" ? "Bản dự thảo chưa ký" : "Bản thương thảo chưa ký");
    const refs = doc.getPages().map(pageRefs);
    const allRefs = refs.flat();
    doc.registerFontkit(fontkit);
    const fonts = new Map<FontStyle, Awaited<ReturnType<typeof embedFont>>>();
    const pdf = await openPdf(source);
    const expected = new Map<number, string>();
    try {
      const edited = new Set(edits.map(e => e.anchor.page));
      for (const number of edited) check(number >= 1 && number <= refs.length, mismatch);
      // Trên nguồn đã ký, không tự đoán ảnh nào là dấu ký hoặc QR nằm sẵn trong nội dung.
      const imageOps = new Set(Object.entries(pdf.OPS).filter(([name]) => name.startsWith("paint")).map(([, op]) => op));
      for (const number of signed ? doc.getPageIndices().map(i => i + 1) : edited) {
        const page = doc.getPage(number - 1);
        const proxy = await pdf.doc.getPage(number);
        check(proxy.rotate === 0 && refs[number - 1].length <= 1000);
        const ops = await proxy.getOperatorList({ annotationMode: pdf.AnnotationMode.DISABLE });
        if (signed) {
          check(!ops.fnArray.some(op => imageOps.has(op)), cannotSeparate);
          const original = await unsignedPageText(proxy);
          if (!edited.has(number)) {
            expected.set(number, original);
            proxy.cleanup();
            continue;
          }
        }
        let totalBytes = 0;
        const streams = refs[number - 1].map(ref => {
          const stream = readStream(doc, ref);
          // pdf-lib dùng chung hai luồng q/Q bao trang sau lần xuất đầu.
          check(allRefs.indexOf(ref) === allRefs.lastIndexOf(ref) || /^[qQ]$/.test(stream.data.toString("latin1").trim()));
          totalBytes += stream.data.length;
          check(totalBytes <= DOCUMENT_LIMITS.files.maxBytes);
          return stream;
        });
        const runs = ops.fnArray.flatMap((op, i) => op === pdf.OPS.showText ?
          [ops.argsArray[i][0].filter((g: unknown) => typeof g !== "number")] : []);
        const body = await position(proxy, project(streams, page, runs));
        const names = new Map<FontStyle, PDFName>();
        const changes = [];
        for (const [index, { anchor, replacement }] of edits.entries()) {
          if (anchor.page !== number) continue;
          try {
            const value = replacement.trim().normalize("NFC").replace(/\s+/gu, " ");
            const { start, end, selected } = find(body, anchor);
            const text = body.text.trimEnd();
            check(!Object.values(legacyContractPdfLabels).some(label => text.endsWith(label) && end > text.length - label.length),
              "Không thể chỉnh sửa nhãn bản chưa ký.");
            check(value !== body.text.slice(start, end), "Nội dung thay thế trùng đoạn gốc.");
            const style = selected[0].style;
            const embedded = fonts.get(style) ?? await embedFont(doc, style);
            fonts.set(style, embedded);
            const { font, supported } = embedded;
            check(value && Array.from(value).every(c => supported.has(c.codePointAt(0)!)),
              "Phông chữ PDF không hỗ trợ nội dung thay thế.");
            const name = names.get(style) ?? page.node.newFontDictionary("PC01", font.ref);
            names.set(style, name);
            replace(selected, value, font, name);
            changes.push({ start, end, value });
          } catch (error) {
            if (error instanceof ContractPdfSuggestionError) throw new ContractPdfSuggestionError(error.message, index);
            throw error;
          }
        }
        let text = body.text;
        for (const { start, end, value } of changes.sort((a, b) => b.start - a.start))
          text = text.slice(0, start) + value + text.slice(end);
        expected.set(number, compact(text));
        for (const stream of streams) rewrite(doc, stream);
        proxy.cleanup();
      }
    } finally { await pdf.task.destroy(); }

    const bytes = await doc.save({ updateFieldAppearances: false });
    check(bytes.length <= DOCUMENT_LIMITS.files.maxBytes, "Bản PDF sau khi cập nhật vượt dung lượng cho phép.");
    // Đọc lại bản xuất, kiểm cả nội dung ngoài vùng chọn trên từng trang đã sửa.
    const result = await openPdf(bytes);
    try {
      check(result.doc.numPages === refs.length);
      for (const [number, text] of expected) {
        const content = await (await result.doc.getPage(number)).getTextContent();
        check(compact(content.items.map(item => "str" in item ? item.str : "").join("")) === text,
          "Không đối chiếu được nội dung PDF sau khi áp dụng đề xuất.");
      }
    } finally { await result.task.destroy(); }
    return Buffer.from(bytes);
  } catch (error) {
    if (error instanceof ContractPdfSuggestionError) throw error;
    throw new ContractPdfSuggestionError(unsupported);
  }
}
