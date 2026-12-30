import JSZip from "jszip";
import type { PreviewAccess } from "./contract-preview-advice";
import type { PreviewWarning } from "./contract-preview-layout";
import { ContractFileError, contractFileLimit, renderWordPdf, validateNewContractFile } from "./contract-files";
import { AttachmentError, safeAttachmentName } from "./shared/attachment";
import { convertOfficeToPdf } from "./shared/document-runtime";
import { validateUploadedFile } from "./shared/file-upload";
import { readWordPart } from "./shared/word-qr";

// Kiểm tra loại tài liệu trước khi cho phép lưu cả những tệp không dựng được PDF.
// validateUploadedFile đã kiểm tra giới hạn giải nén và đường dẫn trong ZIP.
async function officePreviewInput(bytes: Buffer, ext: "docx" | "xlsx", mime: string) {
  if (bytes.readUInt32LE(0) !== 0x04034b50) throw Error();
  const zip = await JSZip.loadAsync(bytes);
  const path = ext === "docx" ? "word/document.xml" : "xl/workbook.xml";
  const manifest = await readWordPart(zip, "[Content_Types].xml");
  const parts = Array.from(manifest.getElementsByTagNameNS("http://schemas.openxmlformats.org/package/2006/content-types", "*"));
  const mainTypes = parts.filter(part => part.localName === "Override" && part.getAttribute("PartName") === "/" + path);
  if (mainTypes.length !== 1 || mainTypes[0].getAttribute("ContentType") !== mime + ".main+xml") throw Error();
  const hasBinary = Object.keys(zip.files).some(name => /\.bin$/i.test(name));
  for (const part of parts) {
    // SheetJS khai báo sẵn kiểu .bin ngay cả khi sổ tính không chứa tệp nhị phân.
    if (!hasBinary && part.localName === "Default" && part.getAttribute("Extension") === "bin") continue;
    if (/macroEnabled|vbaProject|macrosheet|activeX|oleObject/i.test(part.getAttribute("ContentType") ?? "")) throw Error();
  }
  const document = await readWordPart(zip, path);
  const root = document.documentElement;
  const family = ext === "docx" ? "wordprocessingml" : "spreadsheetml";
  if (root?.localName !== (ext === "docx" ? "document" : "workbook") ||
      (root.namespaceURI !== `http://schemas.openxmlformats.org/${family}/2006/main` &&
       root.namespaceURI !== `http://purl.oclc.org/ooxml/${family}/main`)) throw Error();
  return bytes;
}

export async function prepareContractAttachment(name: string, bytes: Buffer, access?: PreviewAccess): Promise<{
  name: string; mime: string; preview?: Buffer; warning?: PreviewWarning;
}> {
  const safe = safeAttachmentName(name.trim());
  const ext = /\.(pdf|docx|xlsx|png|jpe?g)$/i.exec(safe)?.[1].toLowerCase();
  if (!ext) throw new ContractFileError("Chọn tài liệu PDF, DOCX, XLSX hoặc ảnh PNG, JPG, JPEG.");
  if (!bytes.length || bytes.length > contractFileLimit)
    throw new ContractFileError(`Mỗi tệp phải từ 1 byte đến ${contractFileLimit / 1024 / 1024} MiB.`);
  if (ext === "pdf") {
    await validateNewContractFile(safe, bytes);
    return { name: safe, mime: "application/pdf" };
  }

  let mime: string, input: Buffer;
  try {
    const file = new File([new Uint8Array(bytes)], safe);
    mime = (await validateUploadedFile(file, { allowExcelPrintSettings: true })).mime;
    if (ext !== "docx" && ext !== "xlsx") return { name: safe, mime };
    input = await officePreviewInput(bytes, ext, mime);
  } catch (err) {
    throw new ContractFileError(err instanceof AttachmentError ? err.message : "Tệp Word hoặc Excel không hợp lệ.");
  }

  try {
    if (ext === "docx") {
      const result = await renderWordPdf(input, access);
      return { name: safe, mime, preview: result.bytes, warning: result.warning };
    }
    const preview = await convertOfficeToPdf(input, "xlsx", { allowExcelPrintSettings: true });
    await validateNewContractFile("preview.pdf", preview);
    return { name: safe, mime, preview };
  } catch {
    // Khi trình chuyển đổi không hỗ trợ tài liệu, chỉ cho tải bản gốc.
    return { name: safe, mime };
  }
}
