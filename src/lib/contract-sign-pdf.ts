import { readFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import fontkit from "@pdf-lib/fontkit";
import {
  PDFArray, PDFDict, PDFDocument, PDFFont, PDFName, PDFNumber, PDFPage, PDFRawStream, clip, concatTransformationMatrix,
  endPath, popGraphicsState, pushGraphicsState, rectangle,
} from "pdf-lib";
import type { PDFPageProxy } from "pdfjs-dist";
import { contractVersionPath } from "./contract-link";
import { ContractPdfQrError, contractSignMark, embedContractQr, forEachContractPrintPage } from "./contract-pdf-qr";
import { hasSignatureFields } from "./contract-pdf-suggestion";
import { employeeProfilePath } from "./employee-link";
import { DOCUMENT_LIMITS } from "./shared/document-limits";

type PrintOptions = {
  origin: string;
  contractId: number;
  versionId: number;
  fileId: number;
  employeeId: number;
  employeeName: string;
  signedAt: Date;
  versionName: string;
};

const inset = 12; // pt, tính trên trang hiển thị sau khi xoay
const signedError = "PDF đã ký số hoặc có trường chữ ký không thể tách an toàn. Cần bản nguồn chưa ký để trình ký.";
const formError = "PDF có biểu mẫu, lớp nội dung hoặc chú thích chưa hỗ trợ. Cần bản PDF phẳng để trình ký.";

// Word thường xuất địa chỉ web/email kèm vùng bấm. Chỉ bỏ vùng bấm vô hình
// trên bản in để không đặt nhầm liên kết khi thu trang. Chữ gốc giữ nguyên.
function invisibleLink(annotation: PDFDict) {
  if (annotation.lookup(PDFName.of("Subtype")) !== PDFName.of("Link") || annotation.has(PDFName.of("AP"))) return false;
  const style = annotation.lookupMaybe(PDFName.of("BS"), PDFDict);
  const width = style ? style.lookupMaybe(PDFName.of("W"), PDFNumber) :
    annotation.lookupMaybe(PDFName.of("Border"), PDFArray)?.lookupMaybe(2, PDFNumber);
  return width?.asNumber() === 0;
}

// Chỉ gỡ trường ký thật sự trống trong bản sao, không gỡ hình dấu hoặc giá trị chữ ký.
function preparePrint(doc: PDFDocument) {
  if (doc.catalog.has(contractSignMark))
    throw new ContractPdfQrError("Tệp này đã có dấu ký nháy ERP. Cần bản nguồn trước khi ký nháy.");
  const form = doc.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
  if (form?.has(PDFName.of("XFA")) || doc.catalog.has(PDFName.of("OCProperties")))
    throw new ContractPdfQrError(formError);
  const empty = new Set<PDFDict>();
  for (const ref of form?.lookupMaybe(PDFName.of("Fields"), PDFArray)?.asArray() ?? []) {
    const field = doc.context.lookup(ref, PDFDict);
    if (String(field.lookup(PDFName.of("FT"))) !== "/Sig") throw new ContractPdfQrError(formError);
    if (["V", "DV", "AP", "Parent", "Kids", "Lock", "SV", "Contents"].some(key => field.has(PDFName.of(key))))
      throw new ContractPdfQrError(signedError);
    empty.add(field);
    field.delete(PDFName.of("FT"));
  }
  // Kiểm tra cả các từ điển chữ ký nằm ngoài biểu mẫu.
  if (hasSignatureFields(doc)) throw new ContractPdfQrError(signedError);
  for (const page of doc.getPages()) {
    for (const ref of page.node.Annots()?.asArray() ?? []) {
      const entry = doc.context.lookup(ref, PDFDict);
      if (invisibleLink(entry)) continue;
      if (!empty.has(entry) || String(entry.lookup(PDFName.of("Subtype"))) !== "/Widget")
        throw new ContractPdfQrError(formError);
    }
    page.node.delete(PDFName.Annots);
  }
  doc.catalog.delete(PDFName.of("AcroForm"));
}

// PDF.js bỏ qua các ảnh vượt ngưỡng giải mã. Khi đó không dùng kết quả dựng
// để kết luận lề trống mà dành hẳn một dải chân trang cho bộ in.
function hasOversizedImages(doc: PDFDocument) {
  return doc.context.enumerateIndirectObjects().some(([, object]) => {
    if (!(object instanceof PDFRawStream) || object.dict.lookup(PDFName.of("Subtype")) !== PDFName.of("Image")) return false;
    const width = object.dict.lookup(PDFName.of("Width"), PDFNumber).asNumber();
    const height = object.dict.lookup(PDFName.of("Height"), PDFNumber).asNumber();
    return width * height > DOCUMENT_LIMITS.pdf.imagePixels;
  });
}

async function printFont(doc: PDFDocument) {
  doc.registerFontkit(fontkit);
  for (const path of [
    "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
    "/usr/share/fonts/truetype/msttcorefonts/Times_New_Roman.ttf",
    "C:/Windows/Fonts/times.ttf",
    process.env.PDF_FONT_PATH,
  ]) {
    if (!path) continue;
    const bytes = await readFile(path).catch(() => null);
    if (!bytes) continue;
    const font = await doc.embedFont(bytes, { subset: true, features: { liga: false } });
    if (/TimesNewRoman/i.test(font.name.replaceAll(" ", ""))) return font;
  }
  throw new ContractPdfQrError("Máy chủ cần phông Times New Roman để xuất bản trình ký.");
}

function signatureText(options: PrintOptions, font: PDFFont, available: number) {
  const date = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric",
    hourCycle: "h23", hour: "2-digit", minute: "2-digit",
  }).format(options.signedAt);
  const name = options.employeeName.normalize("NFC").replace(/\s+/gu, " ").trim();
  const lines = ["Người lập ký nháy", options.versionName, name, date];
  const supported = new Set(font.getCharacterSet());
  if (!name || Array.from(lines.join("")).some(c => !supported.has(c.codePointAt(0)!)))
    throw new ContractPdfQrError("Không thể in đầy đủ họ tên người ký nháy bằng Times New Roman.");
  const width = Math.max(...lines.map(line => font.widthOfTextAtSize(line, 1)));
  const size = Math.min(10, available / width);
  if (size < 8) throw new ContractPdfQrError("Không đủ chỗ ghi thông tin người ký nháy trên trang cuối.");
  return { lines, size, width: Math.ceil(width * size) };
}

async function footerOccupied(proxy: PDFPageProxy, viewport: ReturnType<PDFPageProxy["getViewport"]>,
  footer: number, qrSize: number, rightWidth: number) {
  const canvas = createCanvas(Math.ceil(viewport.width), footer);
  await proxy.render({
    canvas: canvas as unknown as HTMLCanvasElement, viewport,
    transform: [1, 0, 0, 1, 0, footer - viewport.height],
  }).promise;
  const ctx = canvas.getContext("2d");
  const occupied = (x: number, width: number) =>
    ctx.getImageData(x - 4, 4, width + 8, 2 * qrSize + 8).data.some(channel => channel < 250);
  return occupied(2 * inset, 2 * qrSize) ||
    (rightWidth > 0 && occupied(Math.floor(viewport.width) - 2 * (inset + rightWidth), 2 * rightWidth));
}

// Chỉ dựng phần chân trang để kiểm tra chỗ trống. Nếu thiếu, co đồng tỷ lệ
// quanh điểm giữa cạnh trên. Giới hạn theo CropBox cũ để không lộ nội dung ngoài khung.
async function reserveFooter(page: PDFPage, proxy: PDFPageProxy, qrSize: number, rightWidth: number, force: boolean) {
  const viewport = proxy.getViewport({ scale: 2 });
  const footer = 2 * (qrSize + inset + 4);
  if (!Number.isFinite(viewport.width + viewport.height) || viewport.height < footer + 2 * inset ||
    viewport.width < 2 * (qrSize + 2 * inset) || Math.max(viewport.width, viewport.height) > 28800)
    throw new ContractPdfQrError("Khổ trang " + proxy.pageNumber + " không phù hợp để chèn QR trình ký.");
  const oversized = Math.ceil(viewport.width) * footer * 4 > DOCUMENT_LIMITS.pdf.renderBytes;
  if (force || oversized || await footerOccupied(proxy, viewport, footer, qrSize, rightWidth)) {
    const factor = 1 - footer / viewport.height;
    if (factor < 0.65)
      throw new ContractPdfQrError("Trang " + proxy.pageNumber + " quá nhỏ để chừa chân trang ký nháy.");
    const [x, y] = viewport.convertToPdfPoint(viewport.width / 2, 0);
    const [left, bottom, right, top] = proxy.view;
    const context = page.doc.context;
    page.node.normalize();
    const start = context.contentStream([
      pushGraphicsState(), concatTransformationMatrix(factor, 0, 0, factor, x * (1 - factor), y * (1 - factor)),
      rectangle(left, bottom, right - left, top - bottom), clip(), endPath(),
    ]);
    if (!page.node.wrapContentStreams(context.register(start), context.register(context.contentStream([popGraphicsState()]))))
      throw new ContractPdfQrError("Không thể dành chỗ chèn mã QR an toàn trên trang " + proxy.pageNumber + ".");
  }
  const [x, y] = viewport.convertToPdfPoint(0, viewport.height);
  const [r, b] = viewport.convertToPdfPoint(2, viewport.height);
  const [l, t] = viewport.convertToPdfPoint(0, viewport.height - 2);
  return concatTransformationMatrix(r - x, b - y, l - x, t - y, x, y);
}

/** Tạo một bản in riêng cho mỗi tệp đã được duyệt, không thay đổi bản nguồn. */
export async function renderContractSignPdf(source: Buffer, options: PrintOptions): Promise<Buffer> {
  try {
    if (!source.length || source.length > DOCUMENT_LIMITS.files.maxBytes)
      throw new ContractPdfQrError("Dung lượng PDF vượt giới hạn.");
    const doc = await PDFDocument.load(source, { updateMetadata: false });
    if (doc.getPageCount() < 1 || doc.getPageCount() > DOCUMENT_LIMITS.pdf.maxPages)
      throw new ContractPdfQrError("Số trang PDF vượt giới hạn.");
    preparePrint(doc);
    const reserveAll = hasOversizedImages(doc);
    const { contractId, versionId, fileId, employeeId, versionName } = options;
    if (![contractId, versionId, fileId, employeeId].every(id => Number.isSafeInteger(id) && id > 0) ||
      !versionName?.trim())
      throw new ContractPdfQrError("Thông tin hồ sơ hoặc người ký nháy không hợp lệ.");
    const origin = new URL(options.origin).origin;
    const contract = await embedContractQr(doc, new URL(contractVersionPath(contractId, versionId, fileId), origin).href);
    const employee = await embedContractQr(doc, new URL(employeeProfilePath(employeeId), origin).href);
    const size = Math.max(60, Math.ceil(Math.max(contract.width, employee.width) / 8));
    await forEachContractPrintPage(doc, source, async (page, proxy) => {
      const width = proxy.getViewport({ scale: 1 }).width;
      const font = proxy.pageNumber === doc.getPageCount() ? await printFont(doc) : null;
      const caption = font && signatureText(options, font, width - 2 * (size + inset) - 20);
      const matrix = await reserveFooter(page, proxy, size, caption ? size + caption.width + 6 : 0, reserveAll);
      page.pushOperators(pushGraphicsState(), matrix);
      page.drawImage(contract, { x: inset, y: inset, width: size, height: size });
      if (font && caption) {
        const x = width - inset - size;
        page.drawImage(employee, { x, y: inset, width: size, height: size });
        caption.lines.forEach((line, index) => {
          const y = inset + size / 2 - caption.size / 3 + ((caption.lines.length - 1) / 2 - index) * 14;
          page.drawText(line, { x: x - 6 - caption.width, y, font, size: caption.size });
        });
      }
      page.pushOperators(popGraphicsState());
    });
    doc.setTitle("Bản trình ký · " + versionName);
    doc.catalog.set(contractSignMark, doc.context.obj(true));
    const result = await doc.save({ addDefaultPage: false, updateFieldAppearances: false });
    if (result.length > DOCUMENT_LIMITS.files.maxBytes)
      throw new ContractPdfQrError("Bản trình ký vượt dung lượng cho phép.");
    return Buffer.from(result);
  } catch (error) {
    if (error instanceof ContractPdfQrError) throw error;
    throw new ContractPdfQrError("Không thể tạo bản trình ký an toàn. Hãy kiểm tra tệp PDF nguồn.");
  }
}
