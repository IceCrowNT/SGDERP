import { DOCUMENT_LIMITS } from "@/lib/shared/document-limits";
import { PDFDocument, PageSizes } from "pdf-lib";
import sharp from "sharp";
import { convertOfficeToPdf } from "./shared/document-runtime";
import { readPaymentFile } from "./payment-request-storage";

type StoredEvidence = { khoa_luu_tru: string; loai_mime: string; ten_tep_goc: string };

// Cache only completed conversions. Callers recheck permission before every read.
const cache = new Map<string, Buffer>();
const pending = new Map<string, Promise<Buffer>>();
const cacheLimit = 32 * 1024 * 1024;
let cacheSize = 0;

export async function cachedPaymentPdf(key: string, render: () => Promise<Buffer>) {
  const hit = cache.get(key);
  if (hit) return hit;
  const running = pending.get(key);
  if (running) return running;
  const job = render().then(bytes => {
    if (bytes.length <= cacheLimit) {
      for (const [oldKey, old] of cache) {
        if (cacheSize + bytes.length <= cacheLimit) break;
        cache.delete(oldKey);
        cacheSize -= old.length;
      }
      cache.set(key, bytes);
      cacheSize += bytes.length;
    }
    return bytes;
  }).finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

export function evidencePdf(file: StoredEvidence) {
  if (file.loai_mime === "application/pdf") return readPaymentFile(file.khoa_luu_tru);
  return cachedPaymentPdf("attachment:" + file.khoa_luu_tru, async () => {
    const bytes = await readPaymentFile(file.khoa_luu_tru);
    if (file.loai_mime.startsWith("image/")) {
      const image = sharp(bytes, { limitInputPixels: DOCUMENT_LIMITS.files.imagePixels }).autoOrient()
        .resize({ width: 3508, height: 3508, fit: "inside", withoutEnlargement: true });
      const pdf = await PDFDocument.create();
      const photo = file.loai_mime === "image/png" ? await pdf.embedPng(await image.png().toBuffer()) : await pdf.embedJpg(await image.jpeg().toBuffer());
      const [w, h] = PageSizes.A4;
      const page = pdf.addPage(photo.width > photo.height ? [h, w] : [w, h]);
      const size = photo.scaleToFit(page.getWidth(), page.getHeight());
      page.drawImage(photo, { ...size, x: (page.getWidth() - size.width) / 2, y: (page.getHeight() - size.height) / 2 });
      return Buffer.from(await pdf.save());
    }
    const kinds: Record<string, "docx" | "xlsx"> = {
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    };
    const kind = kinds[file.loai_mime];
    if (!kind) throw Error("Định dạng chứng từ chưa được hỗ trợ.");
    return convertOfficeToPdf(bytes, kind, { allowFooterPageNumber: true, allowExcelPrintSettings: true });
  });
}

export class EvidencePrintError extends Error {}

export async function assemblePaymentPdf(slip: Buffer, files: StoredEvidence[]) {
  if (!files.length) return slip;
  const output = await PDFDocument.load(slip);
  for (const file of files) {
    try {
      const evidence = await PDFDocument.load(await evidencePdf(file));
      if (evidence.getPageCount() === 0) throw Error();
      // Keep existing appearances of Vietnamese form fields when copying the pages.
      if (evidence.getForm().getFields().length) evidence.getForm().flatten({ updateFieldAppearances: false });
      for (const page of await output.copyPages(evidence, evidence.getPageIndices())) output.addPage(page);
    } catch {
      throw new EvidencePrintError("Không thể in chứng từ “" + file.ten_tep_goc + "”. Vui lòng kiểm tra lại tệp.");
    }
  }
  return Buffer.from(await output.save());
}
