import { isDeepStrictEqual } from "node:util";
import { inflateSync } from "node:zlib";
import type { Document } from "@xmldom/xmldom";
import type JSZip from "jszip";
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, type PDFPage } from "pdf-lib";
import type { PreviewEvidence } from "./contract-preview-advice";
import { DOCUMENT_LIMITS } from "./shared/document-limits";
import { readWordPart, wordNamespaces } from "./shared/word-qr";

const { word } = wordNamespaces;
type Layout = { expected: PreviewEvidence["expected"]; knownStyle: boolean; headerArt: boolean };
type Advice = (evidence: PreviewEvidence) => Promise<"border" | "image" | "manual">;
export const previewWarnings = {
  border: "ERP giữ nguyên PDF vừa xuất. AI đề xuất kiểm tra khung của từng phần trong Word và chỉ bỏ nét lặp ngoài phạm vi đó.",
  image: "ERP giữ nguyên PDF vừa xuất. AI đề xuất đối chiếu đầu trang và chỉ bỏ hình chìm lặp thừa, giữ logo trong nội dung.",
  manual: "ERP chưa xác minh được định dạng. Hãy đối chiếu PDF vừa xuất với bản Word.",
  verification: "ERP đã bỏ bản thử sửa khung vì không xác minh được kết quả. Hãy kiểm tra PDF vừa xuất từ Word.",
};
export type PreviewWarning = keyof typeof previewWarnings;
type Result = { bytes: Buffer; warning?: PreviewWarning; correctedPages: number };

// Chỉ đọc XML của Word đã qua kiểm tra gói ZIP, trước khi chuẩn bị bản sao cho Writer.
export async function inspectWordLayout(doc: Document, zip: JSZip): Promise<Layout> {
  const sections = doc.getElementsByTagNameNS(word, "sectPr");
  const borders = doc.getElementsByTagNameNS(word, "pgBorders");
  const border = borders[0];
  const display = border?.getAttributeNS(word, "display") || "allPages";
  const single = sections.length === 1 && borders.length === 1 && border.parentNode === sections[0];
  const expected = !border ? "none" : !single ? "complex" : display === "firstPage" ? "first"
    : display === "allPages" ? "all" : "complex";
  const knownStyle = expected === "first" && ["top", "right", "bottom", "left"].every(side => {
    const edges = border.getElementsByTagNameNS(word, side);
    const style = side === "top" || side === "left" ? "thinThickSmallGap" : "thickThinSmallGap";
    return edges.length === 1 && edges[0].parentNode === border &&
      edges[0].getAttributeNS(word, "val") === style && edges[0].getAttributeNS(word, "sz") === "24";
  });
  // Ảnh còn trong word/media có thể đã được gỡ khỏi đầu trang.
  let headerArt = !!doc.getElementsByTagNameNS(word, "background").length;
  for (const part of zip.file(/^word\/(?:header|footer)\d*\.xml$/i)) {
    const xml = await readWordPart(zip, part.name);
    if (["drawing", "pict", "object"].some(name => xml.getElementsByTagNameNS(word, name).length)) {
      headerArt = true;
      break;
    }
  }
  return { expected, knownStyle, headerArt };
}

function check(value: unknown): asserts value {
  if (!value) throw new Error("Không xác minh được cấu trúc PDF.");
}

function declaredLength(stream: PDFRawStream) {
  return stream.dict.lookup(PDFName.of("Length"), PDFNumber).asNumber();
}

function content(page: PDFPage, diagnosticSource?: Buffer) {
  const stream = page.node.Contents();
  check(stream instanceof PDFRawStream && stream.dict.get(PDFName.of("Filter")) === PDFName.of("FlateDecode") &&
    !stream.dict.has(PDFName.of("DecodeParms")));
  let data = stream.contents;
  const length = declaredLength(stream);
  if (length !== data.length) {
    // Khi Length là tham chiếu, pdf-lib có thể lấy byte CR cuối dữ liệu nén làm
    // dấu xuống dòng trước endstream. Chỉ đọc từ nguồn để chẩn đoán, không ghi lại.
    check(diagnosticSource && length === data.length + 1 && data.length > 0);
    const start = diagnosticSource.indexOf(data);
    check(start >= 0 && diagnosticSource.toString("latin1", start + length - 1, start + length + 10) === "\r\nendstream");
    data = diagnosticSource.subarray(start, start + length);
  }
  return inflateSync(data, { maxOutputLength: DOCUMENT_LIMITS.files.maxBytes }).toString("latin1");
}

// Writer xuất 4 cặp nét lớn/nhỏ theo chiều kim đồng hồ bên trong một Artifact.
// Không tìm/thay chuỗi tự do trong các toán tử văn bản, bảng, ảnh hay đường gạch chân.
const framePattern = /(?:q 3 w 0 J 1 j\n[\d.]+ [\d.]+ m\n[\d.]+ [\d.]+ l S\nQ\nq 0\.75 w 0 J 1 j\n[\d.]+ [\d.]+ m\n[\d.]+ [\d.]+ l S\nQ\n){4}/g;
const frameStart = /\/Artifact BMC\n(?:Q q 0 [\d.]+ [\d.]+ [\d.]+ re\nW\* n\n)?0 0 0 RG\n$/;

function verifyFrame(frame: string, page: PDFPage) {
  const lines = Array.from(frame.matchAll(/([\d.]+) ([\d.]+) m\n([\d.]+) ([\d.]+) l S/g), m => m.slice(1).map(Number));
  check(lines.length === 8);
  const {width, height} = page.getSize();
  for (const [i, [x, y, u, v]] of lines.entries()) {
    const horizontal = i % 4 < 2;
    check(x >= 0 && u >= 0 && x <= width && u <= width && y >= 0 && v >= 0 && y <= height && v <= height);
    check(horizontal ? y === v && Math.abs(x-u) > width * 0.75 : x === u && Math.abs(y-v) > height * 0.8);
    const [a, b] = lines[(i+2)%8];
    check(Math.hypot(a-u,b-v) < 6);
    if (i % 2) {
      const [l,t,r,f] = lines[i-1];
      // Khoảng cách tâm hai nét 3 pt và 0,75 pt với khe 0,75 pt.
      check(Math.abs(Math.abs(horizontal ? y-t : x-l) - 2.625) < 0.25);
      check(Math.max(Math.abs(x-l),Math.abs(y-t),Math.abs(u-r),Math.abs(v-f)) < 5);
    }
  }
}

function canTarget(stream: string, frame: string) {
  const i = stream.indexOf(frame);
  return i >= 0 && !/[(%]|\bBI\b/.test(stream) && frameStart.test(stream.slice(0, i)) &&
    stream.startsWith("EMC\n", i + frame.length);
}

// Kiểm tra lại bản đã tuần tự hóa. Từng byte của lệnh chữ, vị trí và đồ họa khác
// phải giữ nguyên, kể cả khi PDF vẫn mở được và chữ trích xuất nhìn giống nhau.
async function verifyCorrection(original: Buffer, candidate: Buffer, frame: string) {
  check(candidate.length <= DOCUMENT_LIMITS.files.maxBytes);
  const before = await PDFDocument.load(original, {updateMetadata:false});
  const after = await PDFDocument.load(candidate, {updateMetadata:false});
  check(before.getPageCount() === after.getPageCount());
  const offsets = Array.from(frame.matchAll(/ l S\nQ/g), m => m.index + 3);
  check(offsets.length === 8);
  for (const [i, page] of before.getPages().entries()) {
    const other = after.getPage(i);
    check(isDeepStrictEqual(page.getMediaBox(), other.getMediaBox()) &&
      isDeepStrictEqual(page.getCropBox(), other.getCropBox()) && page.getRotation().angle === other.getRotation().angle);
    const a = content(page), b = content(other);
    check(a.length === b.length);
    const start = a.indexOf(frame);
    let changes = 0;
    for (let k = 0; k < a.length; k++) {
      if (a[k] === b[k]) continue;
      check(i > 0 && k === start + offsets[changes++] && a[k] === "S" && b[k] === "n");
    }
    check(changes === (i ? 8 : 0));
  }
  // Giữ nguyên mọi tài nguyên đã nhúng (phông, ảnh, bảng mã…). Chỉ Contents
  // của các trang sau được trỏ sang luồng mới. Không dựng lại nội dung từ chữ.
  for (const [ref, object] of before.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const saved = after.context.lookup(ref);
    check(saved instanceof PDFRawStream && Buffer.from(object.contents).equals(saved.contents));
  }
}

export async function checkContractPreview(layout: Layout | undefined, original: Buffer,
  validatePdf: (bytes: Buffer) => Promise<void>, advise?: Advice): Promise<Result> {
  const keep = (warning?: PreviewWarning): Result => ({ bytes: original, warning, correctedPages: 0 });
  let correcting = false;
  try {
    if (!layout) return keep("manual");
    const doc = await PDFDocument.load(original, {updateMetadata:false});
    const pages = doc.getPages();
    check(pages.length && pages.length <= DOCUMENT_LIMITS.pdf.maxPages);
    const first = pages[0];
    let frames = 0, frame = "", identical = true, repeatedImage = false;
    const images = new Set<string>();
    for (const [index, page] of pages.entries()) {
      const stream = content(page, original);
      if (!layout.headerArt) {
        const onPage = new Set(stream.match(/q [\d.]+ 0 0 [\d.]+ [-\d.]+ [-\d.]+ cm\n\/Im\d+ Do/g));
        for (const image of onPage) {
          if (images.has(image)) repeatedImage = true;
          images.add(image);
        }
      }
      const matches = stream.match(framePattern);
      if (!matches) continue;
      frames++;
      if (index === 0) frame = matches[0];
      if (matches.length !== 1 || matches[0] !== frame || !canTarget(stream, frame) ||
          page.getRotation().angle !== 0 || !isDeepStrictEqual(page.getMediaBox(), first.getMediaBox()) ||
          !isDeepStrictEqual(page.getCropBox(), first.getCropBox())) identical = false;
    }
    const { expected } = layout;
    const issue = repeatedImage ? "image" : "border";
    const matchesScope = (expected === "none" && !frames) ||
      (expected === "all" && frames === pages.length) || (expected === "first" && frames === 1 && !!frame);
    if (!repeatedImage && matchesScope) return keep();
    const evidence = { issue, expected, pages:pages.length, frames, repeatedImage } as const;
    const warn = async () => {
      const suggestion = await advise?.(evidence).catch(() => "manual");
      return keep(suggestion === issue ? suggestion : "manual");
    };
    if (repeatedImage || !layout.knownStyle || pages.length < 2 || !identical ||
      frames !== pages.length || !doc.getProducer()?.startsWith("LibreOffice ")) return await warn();
    try { verifyFrame(frame, first); } catch { return await warn(); }

    correcting = true;
    for (const [, object] of doc.context.enumerateIndirectObjects()) {
      if (object instanceof PDFRawStream) check(declaredLength(object) === object.contents.length);
    }
    // S = tô nét, n = kết thúc đường mà không vẽ. Giữ nguyên chiều dài lệnh.
    const hidden = frame.replaceAll(" l S\nQ", " l n\nQ");
    for (const page of pages.slice(1)) {
      const fixed = content(page).replace(frame, hidden);
      page.node.set(PDFName.of("Contents"), doc.context.register(doc.context.flateStream(Buffer.from(fixed, "latin1"))));
    }
    const bytes = Buffer.from(await doc.save({updateFieldAppearances:false}));
    await verifyCorrection(original, bytes, frame);
    await validatePdf(bytes);
    return { bytes, correctedPages: pages.length - 1 };
  } catch {
    return keep(correcting ? "verification" : "manual");
  }
}
