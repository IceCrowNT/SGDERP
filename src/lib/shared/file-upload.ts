import { createHash } from "node:crypto";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { AttachmentError, safeAttachmentName } from "./attachment";
import { DOCUMENT_LIMITS } from "./document-limits";
import { validateOfficeZip } from "./office-zip";

// Xác minh nội dung thật của tệp trước khi lưu. Không tin MIME do trình duyệt khai báo.
// Mặc định từ chối cả tệp nhị phân thiết lập máy in trong XLSX.
export async function validateUploadedFile(
  file: File,
  { maxBytes = DOCUMENT_LIMITS.files.maxBytes, allowExcelPrintSettings = false }: {
    maxBytes?: number;
    allowExcelPrintSettings?: boolean;
  } = {},
) {
  if (!file.size || file.size > maxBytes)
    throw new AttachmentError(`Mỗi tệp phải từ 1 byte đến ${maxBytes / 1024 / 1024} MiB.`);
  const bytes = Buffer.from(await file.arrayBuffer()),
    ext = file.name.split(".").pop()?.toLowerCase();
  let mime: string;
  try {
    if (ext === "png" || ext === "jpg" || ext === "jpeg") {
      const image = sharp(bytes, { limitInputPixels: DOCUMENT_LIMITS.files.imagePixels });
      const meta = await image.metadata();
      if (
        meta.format !== (ext === "png" ? "png" : "jpeg") ||
        (meta.pages ?? 1) > 1
      )
        throw Error();
      await image.stats();
      mime = ext === "png" ? "image/png" : "image/jpeg";
    } else if (ext === "pdf") {
      if (bytes.subarray(0, 5).toString() !== "%PDF-") throw Error();
      await PDFDocument.load(bytes);
      mime = "application/pdf";
    } else if (ext === "docx" || ext === "xlsx") {
      await validateOfficeZip(bytes, ext, allowExcelPrintSettings);
      mime =
        ext === "docx"
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    } else throw Error();
  } catch {
    throw new AttachmentError(
      "Tệp không hợp lệ. Chọn ảnh PNG/JPEG, PDF, DOCX hoặc XLSX không có mật khẩu/macro.",
    );
  }
  return {
    bytes,
    mime,
    name: safeAttachmentName(file.name),
    sha: createHash("sha256").update(bytes).digest("hex"),
  };
}
