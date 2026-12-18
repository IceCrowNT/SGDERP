import { convertOfficeToPdf } from "./document-runtime";

// Phiếu Word xuất từ biểu mẫu ERP được phép có trường đánh số trang ở chân trang.
export function renderFormPdf(docx: Buffer): Promise<Buffer> {
  return convertOfficeToPdf(docx, "docx", { allowFooterPageNumber: true });
}
