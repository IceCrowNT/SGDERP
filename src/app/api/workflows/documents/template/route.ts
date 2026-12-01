import { getSession } from "@/lib/auth";
import { canWorkflow } from "@/lib/workflow-access";
import { getWorkflowOutputTemplate, readWorkflowOutputTemplate } from "@/lib/workflow-document-storage";
import { workflowFileError, workflowWordDownload } from "@/lib/workflow-output";

export async function GET() {
  const session = await getSession();
  if (!session || !canWorkflow(session.workflowActions)) return workflowFileError("Không tìm thấy biểu mẫu.", 404);
  try {
    const template = await getWorkflowOutputTemplate(session.companyId);
    const bytes = template && await readWorkflowOutputTemplate(session.companyId);
    if (!bytes) return workflowFileError("Công ty chưa có phiếu đầu ra mặc định.", 404);
    return workflowWordDownload(template.fileName, bytes);
  } catch {
    return workflowFileError("Chưa đọc được biểu mẫu. Hãy thử tải lại.", 503);
  }
}
