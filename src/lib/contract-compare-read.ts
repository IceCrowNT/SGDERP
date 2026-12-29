import { pageLayout, type PageLayout } from "./contract-compare-layout";
import type { CompareProgressSink } from "./contract-compare-progress";
import { access } from "node:fs/promises";
import path from "node:path";
import { createCanvas, type Canvas } from "@napi-rs/canvas";
import jsQR from "jsqr";
import type { PDFPageProxy } from "pdfjs-dist";
import { createWorker, OEM, PSM, type Worker } from "tesseract.js";
import { contractReturnPath } from "./contract-link";
import { ContractCompareError, type ContractRect } from "./contract-compare-types";
import { openPdf } from "./contract-pdf-suggestion";
import { DOCUMENT_LIMITS } from "./shared/document-limits";

export type PageLine = { text: string; rect: ContractRect; confidence: number };
export type ReadPage = {
  page: number;
  // Chỉ có trong lần so ảnh trên máy chủ. Không ghi vào báo cáo.
  image?: Buffer;
  layout?: PageLayout;
  raster?: boolean;
  lines: PageLine[];
  qr: string | null;
  rotated: boolean;
  direction?: number;
  landscape: boolean;
  ocr: boolean;
  ink: ContractRect | null;
};
export type ContractPrint = { id: number; bytes: Buffer };
type Rect = ContractRect;
type View = ReturnType<PDFPageProxy["getViewport"]>;
const { pdf, files, workers } = DOCUMENT_LIMITS;

function rect(x: number, y: number, w: number, h: number, view: { width: number; height: number }): Rect {
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const left = clamp(x / view.width), top = clamp(y / view.height);
  return { x: left, y: top, width: clamp((x + w) / view.width) - left, height: clamp((y + h) / view.height) - top };
}

function clean(text: string) {
  return text.normalize("NFC").replace(/\p{Cc}+/gu, " ").replace(/\s+/gu, " ").trim();
}

// Giữ gốc tọa độ theo CropBox và góc xoay hiển thị như trong trình đọc PDF.
async function textLines(page: PDFPageProxy, viewport: View) {
  const result: PageLine[] = [];
  const { items } = await page.getTextContent();
  let length = 0, direction: number | undefined;
  for (const item of items) {
    if (!("str" in item) || !item.str.trim()) continue;
    length += item.str.length;
    if (length > pdf.pageChars) throw new ContractCompareError("Trang PDF có quá nhiều chữ để đối chiếu.");
    const [a, b, , , x, y] = item.transform;
    const angle = Math.atan2(b, a);
    const w = item.width, h = item.height;
    const [x0, y0] = viewport.convertToViewportPoint(x, y);
    const [x1, y1] = viewport.convertToViewportPoint(x + w * Math.cos(angle) - h * Math.sin(angle),
      y + w * Math.sin(angle) + h * Math.cos(angle));
    const area = rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0), viewport);
    if (area.width && area.height) {
      direction ??= (Math.round((viewport.rotation - angle * 180 / Math.PI) / 90) + 4) % 4;
      result.push({ text: clean(item.str), rect: area, confidence: 100 });
    }
  }
  return { result, direction };
}

// PDF.js thường chia một dòng thành nhiều mảnh theo phông chữ hoặc ô bảng.
// Ghép theo cao độ để so được dòng OCR trên cùng vùng và giữ đúng tọa độ.
function rows(lines: PageLine[]) {
  const result: PageLine[] = [];
  const center = (line: PageLine) => line.rect.y + line.rect.height / 2;
  for (const line of lines.sort((a, b) => center(a) - center(b) || a.rect.x - b.rect.x)) {
    const prev = result.at(-1);
    const b = line.rect;
    if (!prev || Math.abs(center(prev) - center(line)) > 0.45 * Math.max(prev.rect.height, b.height)) {
      result.push(line);
      continue;
    }
    const a = prev.rect;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    prev.text = b.x < a.x ? line.text + " " + prev.text : prev.text + " " + line.text;
    prev.confidence = Math.min(prev.confidence, line.confidence);
    prev.rect = { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
  }
  return result;
}

// Chỉ giải mã tại chỗ. Không truy cập URL, không lưu QR nhân sự. Cắt mã
// khỏi ảnh tạm trước OCR để các ô vuông không thành chữ trong điều khoản.
function readCodes(canvas: Canvas) {
  const ctx = canvas.getContext("2d");
  const w = Math.min(canvas.width, Math.round(185 + canvas.width * 0.07));
  const h = Math.min(canvas.height, Math.round(185 + canvas.height * 0.07));
  let qr: string | null = null, rotated = false;
  for (const [x, y] of [[0, canvas.height - h], [canvas.width - w, canvas.height - h], [0, 0], [canvas.width - w, 0]]) {
    if (qr && y === 0) break;
    const code = jsQR(new Uint8ClampedArray(ctx.getImageData(x, y, w, h).data), w, h, { inversionAttempts: "dontInvert" });
    if (!code || !URL.canParse(code.data)) continue;
    const link = new URL(code.data);
    const file = contractReturnPath(link.pathname + link.search);
    if (!file && link.pathname !== "/employees") continue;
    const { topLeftCorner: tl, topRightCorner: tr, bottomLeftCorner: bl, bottomRightCorner: br } = code.location;
    if (file) {
      qr = file;
      rotated = tr.x - tl.x < Math.abs(tr.y - tl.y);
    }
    const xx = [tl.x, tr.x, bl.x, br.x], yy = [tl.y, tr.y, bl.y, br.y];
    ctx.fillStyle = "white";
    ctx.fillRect(x + Math.min(...xx) - 3, y + Math.min(...yy) - 3,
      Math.max(...xx) - Math.min(...xx) + 6, Math.max(...yy) - Math.min(...yy) + 6);
  }
  return { qr, rotated };
}

// Mực xanh/đỏ mới bên dưới là vùng cần xem tay. Không suy ra ai đã ký,
// tính hợp lệ của dấu hoặc loại bỏ thay đổi văn bản nằm trong cùng vùng.
function inkArea(canvas: Canvas, data: Uint8ClampedArray) {
  const { width, height } = canvas;
  const top = Math.floor(height * 0.45);
  let count = 0, left = width, right = 0, first = height, last = 0;
  for (let i = top * width * 4; i < data.length; i += 4) {
    const red = data[i], green = data[i + 1], blue = data[i + 2];
    if (Math.max(red, blue) - green < 50 || Math.abs(red - blue) < 50) continue;
    const x = (i / 4) % width, y = Math.floor(i / 4 / width);
    left = Math.min(left, x);
    right = Math.max(right, x);
    first = Math.min(first, y);
    last = Math.max(last, y);
    count++;
  }
  return count > 50 ? rect(left, first, right - left + 1, last - first + 1, canvas) : null;
}

// Có thể tìm kiếm cả chữ đã bị phủ trắng. Không dùng lớp chữ này để kết
// luận khớp khi vùng chữ hiển thị thực tế lại trống, dù tệp còn QR đúng.
function visible(area: Rect, canvas: Canvas, pixels: Uint8ClampedArray) {
  const { width, height } = canvas;
  for (let y = Math.floor(area.y * height); y < (area.y + area.height) * height; y++) {
    for (let x = Math.floor(area.x * width); x < (area.x + area.width) * width; x++) {
      const i = 4 * (y * width + x);
      if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 215) return true;
    }
  }
  return false;
}

async function openOcr() {
  // Đọc trực tiếp gói ngôn ngữ đã cài để không tải mô hình từ CDN, ngay cả
  // khi thiếu tệp. Tắt cache nhằm tránh ghi thư mục ứng dụng khi chạy.
  const langPath = path.join(process.cwd(), "node_modules/@tesseract.js-data/vie/4.0.0_best_int");
  await access(path.join(langPath, "vie.traineddata.gz"));
  return createWorker("vie", OEM.LSTM_ONLY, { langPath, cacheMethod: "none", errorHandler: () => {} });
}

async function readImage(worker: Worker, canvas: Canvas) {
  const image = canvas.toBuffer("image/png");
  if (image.length > pdf.renderBytes) throw new ContractCompareError("Ảnh trang PDF quá lớn. Hãy giảm dung lượng bản quét.");
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, user_defined_dpi: "144" });
    const { data } = await Promise.race([
      worker.recognize(image, {}, { blocks: true }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new ContractCompareError("Quá thời gian đọc ảnh. Hãy kiểm tra độ rõ của bản quét.")), workers.documentTimeoutMs);
      }),
    ]);
    const result: PageLine[] = [];
    for (const block of data.blocks ?? []) for (const paragraph of block.paragraphs) for (const line of paragraph.lines) {
      const { x0, y0, x1, y1 } = line.bbox;
      const text = clean(line.text);
      if (text) result.push({ text, rect: rect(x0, y0, x1 - x0, y1 - y0, canvas), confidence: line.confidence });
    }
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

export async function readComparisonPages(prints: ContractPrint[], scan: Buffer, deadline: number, keepImages = false, progress?: CompareProgressSink) {
  const endPages = new Set<number>();
  let remainingBytes = keepImages ? 8 * files.maxBytes : 0;
  let worker: Worker | undefined;
  async function read(bytes: Buffer, remaining: number, file: number) {
    if (!bytes.length || bytes.length > files.maxBytes) throw new ContractCompareError("Dung lượng PDF không hợp lệ.");
    const { doc, task, OPS } = await openPdf(bytes);
    try {
      if (!doc.numPages || doc.numPages > remaining)
        throw new ContractCompareError("Mỗi bộ đối chiếu cần từ 1 đến " + pdf.maxPages + " trang.");
      const result: ReadPage[] = [];
      for (let page = 1; page <= doc.numPages; page++) {
        if (Date.now() >= deadline) throw new ContractCompareError("Quá thời gian đối chiếu. Hãy kiểm tra lại bộ PDF.");
        progress?.({ stage: "read", source: file ? "print" : "scan", file, page, total: doc.numPages });
        const proxy = await doc.getPage(page);
        const view = proxy.getViewport({ scale: 1 });
        if (!Number.isFinite(view.width + view.height) || Math.min(view.width, view.height) <= 0)
          throw new ContractCompareError("Không đọc được khổ trang PDF.");
        const viewport = proxy.getViewport({ scale: Math.min(pdf.renderScale, files.previewSide / Math.max(view.width, view.height)) });
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        await proxy.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
        const codes = readCodes(canvas);
        const { result: native, direction } = await textLines(proxy, view);
        const pixels = new Uint8ClampedArray(canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data);
        // Bản đã ký nháy có thể chỉ có chữ ở chân trang. PDF do máy quét
        // tạo còn có lớp chữ ẩn cũ. Khi có ảnh lớn, đọc lại ảnh đang hiển thị.
        const ops = await proxy.getOperatorList();
        const fullImage = ops.fnArray.some((op, i) => (op === OPS.paintImageXObject &&
          Number(ops.argsArray[i][1]) * Number(ops.argsArray[i][2]) > 300_000) ||
          (op === OPS.setTextRenderingMode && ops.argsArray[i][0] === 3));
        const raster = fullImage || !native.some(l => l.rect.y < 0.8 || l.rect.x < 0.3) ||
          native.some(l => !visible(l.rect, canvas, pixels));
        // Khi giữ ảnh để AI đọc, tuyệt đối không mở worker OCR.
        const ocr = raster && !keepImages;
        const lines = rows(ocr ? await readImage(worker ??= await openOcr(), canvas) : raster ? [] : native);
        // Giữ ảnh sau khi đã xóa QR đọc được. Với QR mờ, che góc
        // dành cho mã hợp đồng và mã nhân sự, tránh cắt vào dòng chữ.
        let image: Buffer | undefined;
        let layout: PageLayout | undefined;
        if (remainingBytes > 0) {
          const ctx = canvas.getContext("2d");
          const bottom = lines.filter(l => l.rect.y + l.rect.height > 0.835);
          const left = codes.qr ? 0 : 0.13;
          const last = file ? page === doc.numPages : endPages.has(page);
          const right = raster ? (last ? 0.87 : 1) : bottom.some(l => /người lập ký nháy/iu.test(l.text)) ? 0.9 : 1;
          if (bottom.every(l => l.rect.x >= left && l.rect.x + l.rect.width <= right)) {
            ctx.fillStyle = "white";
            const maskY = canvas.height * (raster && !view.rotation && view.height > view.width ? 0.89 : 0.835);
            ctx.fillRect(0, maskY, canvas.width * left, canvas.height);
            ctx.fillRect(canvas.width * right, maskY, canvas.width, canvas.height);
            layout = pageLayout(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            const bytes = raster ? canvas.toBuffer("image/jpeg", 98) : canvas.toBuffer("image/png");
            if (bytes.length <= remainingBytes) {
              image = bytes;
              remainingBytes -= bytes.length;
            }
          }
        }
        if (keepImages && !image)
          throw new ContractCompareError("Không đủ ảnh an toàn để đối chiếu trang " + page + ". Hãy kiểm tra khổ trang và dung lượng PDF.");
        result.push({ page, lines, ...codes, layout, raster, ...(image && { image }), landscape: view.width > view.height, ocr,
          direction: raster ? undefined : direction, ink: inkArea(canvas, pixels) });
        proxy.cleanup();
      }
      return result;
    } finally {
      await task.destroy();
    }
  }
  try {
    const originals: (ReadPage & { id: number })[] = [];
    for (const [index, print] of prints.entries()) {
      const pages = await read(print.bytes, pdf.maxPages - originals.length, index + 1);
      originals.push(...pages.map(page => ({ ...page, id: print.id })));
      endPages.add(originals.length);
    }
    if (!originals.length) throw new ContractCompareError("Chưa có bản ký nháy để đối chiếu.");
    return { originals, scans: await read(scan, pdf.maxPages, 0) };
  } finally {
    await worker?.terminate();
  }
}
