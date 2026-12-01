import { convertOfficeToPdf } from "./ai-document-runtime";

/** The caller supplies the archived slip after checking access to its workflow. */
export function renderWorkflowOutputPdf(docx: Buffer): Promise<Buffer> {
  return convertOfficeToPdf(docx, "docx", { allowFooterPageNumber: true });
}
