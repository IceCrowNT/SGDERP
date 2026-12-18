import sharp from "sharp";
import mammoth from "mammoth";
import { AttachmentError } from "./attachment";
import { DOCUMENT_LIMITS } from "./document-limits";
import { runDocumentWorker, type PdfInfo } from "./document-runtime";
import { startFileWorker } from "./file-worker";
import { validateOfficeZip } from "./office-zip";

export type Cell = string | number | null;
export type SheetData = { name: string; rows: Cell[][]; formulas: number; missingFormulaValues: number };
export type ParsedFile = { kind: "pdf"; note: string; pdf: PdfInfo } | { kind: "image"; note: string } | { kind: "docx"; note: string; paragraphs: string[] } | { kind: "xlsx" | "csv"; note: string; sheets: SheetData[] };

// Chỉ đọc nội dung trong bộ nhớ. Bên gọi kiểm tra quyền và quyết định tệp nào được phép gửi vào.
export async function parseAttachment(buffer: Buffer, filename: string): Promise<{ data: ParsedFile; preview?: Buffer }> {
  if (!buffer.length || buffer.length > DOCUMENT_LIMITS.files.maxBytes) throw new AttachmentError(`Mỗi tệp phải từ 1 byte đến ${DOCUMENT_LIMITS.files.maxBytes / 1024 / 1024} MiB.`);
  const ext = filename.split(".").pop()?.toLowerCase();
  if (["png", "jpg", "jpeg", "webp"].includes(ext ?? "")) {
    try {
      const image = sharp(buffer, { limitInputPixels: DOCUMENT_LIMITS.files.imagePixels }); const meta = await image.metadata();
      if (!["png", "jpeg", "webp"].includes(meta.format ?? "") || (meta.pages ?? 1) > 1) throw Error();
      const preview = await image.rotate().resize({ width: DOCUMENT_LIMITS.files.previewSide, height: DOCUMENT_LIMITS.files.previewSide, fit: "inside", withoutEnlargement: true }).jpeg({ quality: DOCUMENT_LIMITS.files.jpegQuality }).toBuffer();
      return { data: { kind: "image", note: `Ảnh được tối ưu tối đa ${DOCUMENT_LIMITS.files.previewSide.toLocaleString("vi-VN")}px để phân tích; chữ quá nhỏ có thể cần ảnh cận cảnh.` }, preview };
    } catch { throw new AttachmentError(`Ảnh không hợp lệ, ảnh động hoặc vượt ${DOCUMENT_LIMITS.files.imagePixels.toLocaleString("vi-VN")} pixel. Dùng PNG, JPEG, WebP tĩnh.`); }
  }
  if (ext === "pdf") {
    if (buffer.subarray(0,5).toString() !== "%PDF-") throw new AttachmentError("Tệp PDF không hợp lệ.");
    const result = await runDocumentWorker("inspect_pdf", {}, [{ bytes: buffer }]);
    if (!result.pdf) throw new AttachmentError("Không đọc được cấu trúc PDF.");
    return { data: { kind: "pdf", pdf: result.pdf, note: "Đọc số trang và trường biểu mẫu; dùng read_pdf_page để đọc lớp chữ và ảnh từng trang PDF." } };
  }
  if (ext !== "docx" && ext !== "xlsx" && ext !== "csv") throw new AttachmentError("Hỗ trợ PNG, JPEG, WebP, DOCX, XLSX, CSV và PDF.");
  if (ext !== "csv") await validateOfficeZip(buffer, ext);
  if (ext === "docx") {
    let text: string;
    try { text = (await mammoth.extractRawText({ buffer })).value; } catch { throw new AttachmentError("Không đọc được nội dung Word. Hãy lưu lại dưới dạng DOCX không có mật khẩu."); }
    if (text.length > DOCUMENT_LIMITS.files.wordChars) throw new AttachmentError(`Word vượt ${DOCUMENT_LIMITS.files.wordChars.toLocaleString("vi-VN")} ký tự. Hãy chia tài liệu.`);
    const paragraphs = text.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
    if (paragraphs.some(p => p.length > DOCUMENT_LIMITS.files.paragraphChars)) throw new AttachmentError(`Một đoạn Word vượt ${DOCUMENT_LIMITS.files.paragraphChars.toLocaleString("vi-VN")} ký tự. Hãy tách đoạn trước khi tải.`);
    if (!paragraphs.length) throw new AttachmentError("Word không có văn bản đọc được; tài liệu chỉ chứa ảnh cần gửi ảnh riêng.");
    return { data: { kind: "docx", paragraphs, note: "Đọc văn bản theo đoạn; chưa đọc ảnh/biểu đồ nhúng, không giữ bố cục trang Word." } };
  }
  const sheets = await new Promise<SheetData[]>((resolve, reject) => {
    const worker = startFileWorker("sheet", { workerData: { buffer, kind: ext, limits: DOCUMENT_LIMITS }, resourceLimits: { maxOldGenerationSizeMb: DOCUMENT_LIMITS.workers.sheetMemoryMb } });
    const timer = setTimeout(() => { void worker.terminate(); reject(new AttachmentError(`Đọc bảng tính quá ${DOCUMENT_LIMITS.workers.sheetTimeoutMs / 1000} giây. Hãy chia tệp.`)); }, DOCUMENT_LIMITS.workers.sheetTimeoutMs);
    worker.once("message", (result: { sheets?: SheetData[]; error?: string }) => { clearTimeout(timer); void worker.terminate(); if (result.sheets) resolve(result.sheets); else reject(new AttachmentError(result.error ?? "Không đọc được bảng tính.")); });
    worker.once("error", () => { clearTimeout(timer); reject(new AttachmentError("Không đọc được bảng tính trong giới hạn bộ nhớ. Hãy chia tệp.")); });
    worker.once("exit", code => { clearTimeout(timer); if (code !== 0) reject(new AttachmentError("Tiến trình đọc bảng tính đã dừng. Hãy chia tệp hoặc thử lại.")); });
  });
  return { data: { kind: ext, sheets, note: "Đọc toàn bộ sheet trong giới hạn; không chạy macro/tính lại công thức. Số trong CSV giữ dạng chữ; tính toán chỉ nhận dạng số thập phân rõ ràng, không đoán dấu phân cách hàng nghìn." } };
}
export function fileSummary(data: ParsedFile) {
  return { note: data.note, ...(data.kind === "pdf" ? { pages: data.pdf.pages, fields: data.pdf.fields.length } : {}), ...(data.kind === "docx" ? { paragraphs: data.paragraphs.length } : "sheets" in data ? { sheets: data.sheets.map(s => ({ name: s.name, rows: s.rows.length, columns: s.rows[0]?.length ?? 0, formulas: s.formulas, missingFormulaValues: s.missingFormulaValues })) } : {}) };
}
