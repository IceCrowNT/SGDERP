import { inflateSync } from "node:zlib";
import { createCanvas } from "@napi-rs/canvas";
import {
  PDFArray, PDFDocument, PDFImage, PDFName, PDFPage, PDFRawStream,
  concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState,
} from "pdf-lib";
import type { PDFPageProxy } from "pdfjs-dist";
import QRCode from "qrcode";
import { hasSignatureFields, legacyContractPdfLabels, openPdf } from "./contract-pdf-suggestion";
import { DOCUMENT_LIMITS } from "./shared/document-limits";

export class ContractPdfQrError extends Error {}

export const contractSignMark = PDFName.of("SDGContractSign");
const qrMark = PDFName.of("SDGContractQR");
const saveOptions = { addDefaultPage: false, updateFieldAppearances: false };

function smallStream(stream: PDFRawStream) {
  if (stream.contents.length > 512 || stream.dict.has(PDFName.of("F")) || stream.dict.has(PDFName.of("DecodeParms"))) return "";
  const filter = stream.dict.lookup(PDFName.of("Filter"));
  try {
    if (!filter) return Buffer.from(stream.contents).toString("latin1");
    if (String(filter) === "/FlateDecode") return inflateSync(stream.contents, { maxOutputLength: 1024 }).toString("latin1");
  } catch { /* Luồng không phải nhãn ERP, giữ lại nguyên vẹn. */ }
  return "";
}

// Tách mảng /Contents riêng cho mỗi trang, kể cả khi bản nhập dùng chung mảng.
// Chỉ bỏ một luồng vẽ riêng của ERP, không xóa chữ/ảnh trong nội dung hợp đồng.
function filterLayers(page: PDFPage, remove: (stream: PDFRawStream) => boolean) {
  const ctx = page.doc.context;
  const contents = page.node.Contents();
  if (!(contents instanceof PDFArray)) return false;
  const refs = contents.asArray();
  const keep = refs.filter(ref => {
    const stream = ctx.lookup(ref);
    return !(stream instanceof PDFRawStream && remove(stream));
  });
  page.node.set(PDFName.Contents, ctx.obj(keep));
  return keep.length < refs.length;
}

function isQrLayer(stream: PDFRawStream) {
  return stream.dict.get(qrMark) === PDFName.of("V1") &&
    /^q\s+(?:-?[\d.]+ ){6}cm\s+\/SDGContractQR-\d+ Do\s+Q\s*$/.test(smallStream(stream));
}

// Phiên bản trước dùng drawText một lần, 11 pt, màu đỏ, căn giữa ở một trong
// hai lề. Kiểm tra cả lệnh vẽ lẫn chữ giải mã tại đúng vị trí, không phủ trắng.
const legacyLayer = /^q\s+BT\s+0\.72 0\.08 0\.05 rg\s+\/\S+-\d+ 11 Tf\s+24 TL\s+1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s+<[\da-fA-F]+> Tj\s+T\*\s+ET\s+Q\s*$/;

async function removeLegacyLabel(page: PDFPage, proxy: PDFPageProxy) {
  // Không trích xuất toàn bộ chữ trên từng trang khi không có luồng vẽ nhãn cũ.
  const contents = page.node.Contents();
  if (!(contents instanceof PDFArray) || !contents.asArray().some(ref => {
    const stream = page.doc.context.lookup(ref);
    return stream instanceof PDFRawStream && legacyLayer.test(smallStream(stream));
  })) return;
  const [left, bottom, right, top] = proxy.view;
  const labels = Object.values(legacyContractPdfLabels);
  const { items } = await proxy.getTextContent();
  filterLayers(page, stream => {
    const match = legacyLayer.exec(smallStream(stream));
    if (!match) return false;
    const x = Number(match[1]), y = Number(match[2]);
    if (y !== top - 21 && y !== bottom + 10) return false;
    return items.some(item => "str" in item && labels.includes(item.str) && item.height === 11 &&
      Math.abs(item.transform[4] - x) < 0.01 && Math.abs(item.transform[5] - y) < 0.01 &&
      Math.abs(2 * x + item.width - left - right) < 0.5);
  });
}

// Kiểm tra cả ảnh, đường kẻ và chú thích ở góc dưới trái hiển thị. Dựng riêng
// góc này ở 144 dpi, không raster hóa bản xuất, không co/dịch trang hay vùng góp ý.
async function placement(proxy: PDFPageProxy, modules: number) {
  const vp = proxy.getViewport({ scale: 2 });
  const edge = 160, inset = 20;
  if (!Number.isFinite(vp.width + vp.height) || Math.max(vp.width, vp.height) > 28800)
    throw new ContractPdfQrError("Khổ trang PDF không phù hợp để chèn QR.");
  const canvas = createCanvas(edge, edge);
  await proxy.render({
    canvas: canvas as unknown as HTMLCanvasElement, viewport: vp,
    transform: [1, 0, 0, 1, 0, edge - vp.height],
  }).promise;
  const ctx = canvas.getContext("2d");
  for (const size of [128, 112, 96]) {
    if (size < modules * 1.6 || Math.min(vp.width, vp.height) < size + 2 * inset) continue;
    const { data } = ctx.getImageData(inset, edge - inset - size, size, size);
    if (data.some(channel => channel < 250)) continue;
    const [x, y] = vp.convertToPdfPoint(inset, vp.height - inset);
    const [r, b] = vp.convertToPdfPoint(inset + size, vp.height - inset);
    const [l, t] = vp.convertToPdfPoint(inset, vp.height - inset - size);
    return concatTransformationMatrix(r - x, b - y, l - x, t - y, x, y);
  }
  throw new ContractPdfQrError("Trang " + proxy.pageNumber + " không đủ lề trống ở góc dưới bên trái để chèn mã QR.");
}

export async function embedContractQr(doc: PDFDocument, url: string) {
  if (url.length > 512 || !/^https?:\/\//i.test(url))
    throw new ContractPdfQrError("Địa chỉ tra cứu hợp đồng không hợp lệ.");
  return doc.embedPng(await QRCode.toBuffer(url, { errorCorrectionLevel: "M", margin: 4, scale: 8 }));
}

// Đối tác có thể gửi lại bản đã in từ ERP. Bỏ riêng lớp QR thương thảo cũ
// trước khi đo khoảng trống. Dấu nhận diện không cấp quyền hoặc xác thực nội dung.
export async function forEachContractPrintPage(
  doc: PDFDocument, source: Buffer, draw: (page: PDFPage, proxy: PDFPageProxy) => Promise<void>,
) {
  if (doc.getPageCount() < 1 || doc.getPageCount() > DOCUMENT_LIMITS.pdf.maxPages)
    throw new ContractPdfQrError("Số trang PDF vượt giới hạn.");
  const pages = doc.getPages();
  const restamp = pages.map(page => filterLayers(page, isQrLayer)).some(Boolean);
  const pdf = await openPdf(restamp ? await doc.save(saveOptions) : source);
  try {
    for (const [index, page] of pages.entries()) {
      const proxy = await pdf.doc.getPage(index + 1);
      await removeLegacyLabel(page, proxy);
      await draw(page, proxy);
      proxy.cleanup();
    }
  } finally { await pdf.task.destroy(); }
}

/** Chỉ tạo bản xem/in. Tệp có trường ký phải nguyên byte, kể cả khi tải lại. */
export async function stampContractPdfQr(source: Buffer, url: string): Promise<Buffer> {
  try {
    if (!source.length || source.length > DOCUMENT_LIMITS.files.maxBytes)
      throw new ContractPdfQrError("Dung lượng PDF vượt giới hạn.");
    const doc = await PDFDocument.load(source, { updateMetadata: false });
    if (hasSignatureFields(doc) || doc.catalog.has(contractSignMark)) return source;
    let qr: PDFImage | undefined;
    await forEachContractPrintPage(doc, source, async (page, proxy) => {
      qr ??= await embedContractQr(doc, url);
      const matrix = await placement(proxy, qr.width / 8);
      const name = page.node.newXObject("SDGContractQR", qr.ref);
      const layer = doc.context.contentStream([
        pushGraphicsState(), matrix, drawObject(name), popGraphicsState(),
      ], { SDGContractQR: "V1" });
      page.node.addContentStream(doc.context.register(layer));
    });
    return Buffer.from(await doc.save(saveOptions));
  } catch (error) {
    if (error instanceof ContractPdfQrError) throw error;
    throw new ContractPdfQrError("Không thể chèn mã QR an toàn vào bản PDF này.");
  }
}
