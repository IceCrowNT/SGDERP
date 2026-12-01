import { readWorkflowOutputForRequest, workflowWordDownload } from "@/lib/workflow-output";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await readWorkflowOutputForRequest(request, id);
  if (result instanceof Response) return result;
  return workflowWordDownload(result.fileName, result.bytes);
}
