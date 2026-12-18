import yauzl from "yauzl";
import { AttachmentError } from "./attachment";
import { DOCUMENT_LIMITS } from "./document-limits";
import { hasExcelPrintTypes, isExcelPrintPart } from "./excel-print-settings";

// Đếm cả số byte thực sự giải nén để chặn tệp khai sai kích thước.
// Chỉ nhận thiết lập máy in Excel khi bên gọi cho phép và tệp khai báo đúng loại.
export async function validateOfficeZip(buffer: Buffer, kind: "docx" | "xlsx", allowExcelPrintSettings = false) {
  const checkPrinting = kind === "xlsx" && allowExcelPrintSettings;
  const printParts: string[] = [];
  const manifest: Buffer[] = [];
  const names = new Set<string>();
  await new Promise<void>((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error || !zip) return reject(new AttachmentError("Tệp Office không hợp lệ hoặc đã mã hóa."));
      let total = 0, entries = 0, ended = false;
      const fail = () => { if (!ended) { ended = true; zip.close(); reject(new AttachmentError(`Tệp Office bị lỗi, có macro hoặc vượt giới hạn giải nén ${DOCUMENT_LIMITS.files.zipExpandedBytes / 1024 / 1024} MiB/${DOCUMENT_LIMITS.files.zipEntries.toLocaleString("vi-VN")} mục.`)); } };
      zip.on("error", fail); zip.on("end", () => { if (!ended) { ended = true; resolve(); } });
      zip.on("entry", entry => {
        const printPart = checkPrinting && isExcelPrintPart(entry.fileName);
        if (++entries > DOCUMENT_LIMITS.files.zipEntries || entry.uncompressedSize > DOCUMENT_LIMITS.files.zipExpandedBytes ||
          /vbaProject|(^|\/)\.\./i.test(entry.fileName) || (/\.bin$/i.test(entry.fileName) && !printPart) || names.has(entry.fileName)) return fail();
        if (printPart) printParts.push(entry.fileName);
        names.add(entry.fileName);
        zip.openReadStream(entry, (err, stream) => {
          if (err || !stream) return fail();
          stream.on("error", fail); stream.on("data", chunk => {
            total += chunk.length;
            if (total > DOCUMENT_LIMITS.files.zipExpandedBytes) { stream.destroy(); fail(); return; }
            if (checkPrinting && entry.fileName === "[Content_Types].xml") manifest.push(chunk);
          });
          stream.on("end", () => { if (!ended) zip.readEntry(); });
        });
      }); zip.readEntry();
    });
  });
  if (printParts.length && !hasExcelPrintTypes(Buffer.concat(manifest).toString("utf8"), printParts))
    throw new AttachmentError("Không xác nhận được phần thiết lập máy in của bảng tính.");
  if (!names.has(kind === "docx" ? "word/document.xml" : "xl/workbook.xml")) throw new AttachmentError("Nội dung tệp không đúng định dạng đã chọn.");
}
