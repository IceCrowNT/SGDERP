import { DOCUMENT_LIMITS } from "@/lib/shared/document-limits";
import path from "node:path";
import {
  PDFArray, PDFDict, PDFDocument, PDFImage, PDFName, PDFNumber, PDFPage, PageSizes, clip, degrees,
  endPath, popGraphicsState, pushGraphicsState, rectangle, rotateDegrees, scale, translate,
} from "pdf-lib";
import QRCode from "qrcode";
import sharp from "sharp";
import { AttachmentError } from "./shared/attachment";
import { convertOfficeToPdf } from "./shared/document-runtime";
import { WORKFLOW_QR_FOOTER_MM, WORKFLOW_QR_MARGIN_MM, WORKFLOW_QR_SIZE_MM } from "./workflow-qr-layout";

const pointsPerMm = 72 / 25.4;
const footer = WORKFLOW_QR_FOOTER_MM * pointsPerMm;
const qrSize = WORKFLOW_QR_SIZE_MM * pointsPerMm;
const margin = WORKFLOW_QR_MARGIN_MM * pointsPerMm;

/** Chỉ những thông báo nghiệp vụ này được phép hiển thị cho người xem tài liệu. */
export class WorkflowAttachmentPrintError extends Error {}

function drawQr(page: PDFPage, qr: PDFImage) {
  page.drawImage(qr, { x: page.getWidth() - margin - qrSize, y: margin, width: qrSize, height: qrSize });
}

async function drawPhoto(doc: PDFDocument, bytes: Buffer, ext: string, qr: PDFImage) {
  const photo = sharp(bytes, { limitInputPixels: DOCUMENT_LIMITS.files.imagePixels });
  const metadata = await photo.metadata();
  const isPng = ext === ".png";
  if (metadata.format !== (isPng ? "png" : "jpeg") || (metadata.pages ?? 1) !== 1)
    throw new WorkflowAttachmentPrintError("Ảnh phải là một trang PNG hoặc JPEG.");
  // Giữ chiều xoay EXIF và giới hạn độ phân giải ở mức in A4 300 dpi.
  const normalized = photo.autoOrient().resize({ width: 3508, height: 3508, fit: "inside", withoutEnlargement: true });
  const image = isPng ? await doc.embedPng(await normalized.png().toBuffer()) : await doc.embedJpg(await normalized.jpeg({ quality: 95 }).toBuffer());
  const [short, long] = PageSizes.A4;
  const page = doc.addPage(image.width > image.height ? [long, short] : [short, long]);
  const areaHeight = page.getHeight() - footer;
  const size = image.scaleToFit(page.getWidth(), areaHeight);
  page.drawImage(image, { ...size, x: (page.getWidth() - size.width) / 2, y: footer + (areaHeight - size.height) / 2 });
  drawQr(page, qr);
}

function normalizePageForPrint(page: PDFPage) {
  const media = page.getMediaBox(), crop = page.getCropBox();
  const left = Math.max(media.x, crop.x), bottom = Math.max(media.y, crop.y);
  const width = Math.min(media.x + media.width, crop.x + crop.width) - left;
  const height = Math.min(media.y + media.height, crop.y + crop.height) - bottom;
  const unit = page.node.lookupMaybe(PDFName.of("UserUnit"), PDFNumber)?.asNumber() ?? 1;
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  const tilted = angle === 90 || angle === 270;
  const pageWidth = (tilted ? height : width) * unit;
  const pageHeight = (tilted ? width : height) * unit;
  if (![0, 90, 180, 270].includes(angle) || unit <= 0 || !Number.isFinite(pageWidth + pageHeight)
    || pageWidth < qrSize + 2 * margin || pageHeight <= footer || Math.max(pageWidth, pageHeight) > 14400)
    throw new WorkflowAttachmentPrintError("Khổ hoặc góc xoay trang PDF không phù hợp để chèn QR.");

  // Gói nguyên luồng vẽ cũ trong một phép biến hình, giữ chữ/véc-tơ và không giải nén ảnh scan.
  const factor = ((pageHeight - footer) / pageHeight) * unit;
  const x = (pageWidth - (tilted ? height : width) * factor) / 2;
  const offsetX = angle === 180 ? width : angle === 270 ? height : 0;
  const offsetY = angle === 90 ? width : angle === 180 ? height : 0;
  const context = page.doc.context;
  page.node.normalize();
  const start = context.contentStream([
    pushGraphicsState(), translate(x + offsetX * factor, footer + offsetY * factor), rotateDegrees(-angle),
    scale(factor, factor), translate(-left, -bottom), rectangle(left, bottom, width, height), clip(), endPath(),
  ]);
  page.node.wrapContentStreams(context.register(start), context.register(context.contentStream([popGraphicsState()])));
  page.setRotation(degrees(0));
  page.setMediaBox(0, 0, pageWidth, pageHeight);
  page.setCropBox(0, 0, pageWidth, pageHeight);
  for (const name of ["UserUnit", "TrimBox", "BleedBox", "ArtBox", "AA"]) page.node.delete(PDFName.of(name));
  page.resetPosition();
}

async function copyPrintablePages(doc: PDFDocument, bytes: Buffer, qr: PDFImage) {
  const source = await PDFDocument.load(bytes, { updateMetadata: false });
  if (source.getPageCount() < 1 || source.getPageCount() > 100)
    throw new WorkflowAttachmentPrintError("Bản in hỗ trợ từ 1 đến 100 trang.");
  const form = source.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
  const hasSignature = source.context.enumerateIndirectObjects().some(([, object]) =>
    object instanceof PDFDict && (object.has(PDFName.of("ByteRange")) || object.get(PDFName.of("Type")) === PDFName.of("Sig")));
  if (hasSignature || source.catalog.has(PDFName.of("Perms")) || form?.has(PDFName.of("XFA"))
    || form?.lookupMaybe(PDFName.of("Fields"), PDFArray)?.size() || source.getPages().some(page => page.node.Annots()?.size()))
    throw new WorkflowAttachmentPrintError("PDF có chữ ký, biểu mẫu hoặc chú thích. Hãy tải bản gốc hoặc dùng bản PDF phẳng để in có QR.");

  for (const page of await doc.copyPages(source, source.getPageIndices())) {
    doc.addPage(page);
    normalizePageForPrint(page);
    drawQr(page, qr);
  }
}

/** Tạo bản in riêng từ nguồn bất biến. Route đã kiểm tra quyền hồ sơ và tạo URL tương ứng. */
export async function renderWorkflowAttachmentPrint(bytes: Buffer, fileName: string, workflowUrl: string): Promise<Buffer> {
  if (!bytes.length || bytes.length > DOCUMENT_LIMITS.files.maxBytes) throw new WorkflowAttachmentPrintError("Mỗi tệp phải từ 1 byte đến 10 MiB.");
  if (workflowUrl.length > 512 || !/^https?:\/\//i.test(workflowUrl)) throw new WorkflowAttachmentPrintError("Địa chỉ hồ sơ không hợp lệ để tạo mã QR.");
  const ext = path.extname(fileName).toLowerCase();
  const doc = await PDFDocument.create();
  const qr = await doc.embedPng(await QRCode.toBuffer(workflowUrl, { errorCorrectionLevel: "M", margin: 4, scale: 8 }));
  try {
    if (ext === ".png" || ext === ".jpg" || ext === ".jpeg") {
      await drawPhoto(doc, bytes, ext, qr);
    } else if (ext === ".docx" || ext === ".xlsx" || ext === ".pdf") {
      const pdf = ext === ".pdf" ? bytes : await convertOfficeToPdf(bytes, ext === ".docx" ? "docx" : "xlsx", {
        allowFooterPageNumber: true, allowExcelPrintSettings: true,
      });
      await copyPrintablePages(doc, pdf, qr);
    } else {
      throw new WorkflowAttachmentPrintError("Bản in có QR hỗ trợ PDF, Word (.docx), Excel (.xlsx), PNG và JPEG.");
    }
    const result = await doc.save();
    if (result.byteLength > 25 * 1024 * 1024) throw new WorkflowAttachmentPrintError("Bản in có QR vượt 25 MiB.");
    return Buffer.from(result);
  } catch (error) {
    if (error instanceof WorkflowAttachmentPrintError) throw error;
    if (error instanceof AttachmentError) throw new WorkflowAttachmentPrintError(error.message);
    throw new WorkflowAttachmentPrintError("Không tạo được bản in có QR. Hãy kiểm tra tài liệu hoặc tải bản gốc.");
  }
}
