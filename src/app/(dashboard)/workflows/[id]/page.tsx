import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { getWorkflowDetail, getWorkflowWorkspace } from "@/actions/workflow";
import { WorkflowDetail } from "@/components/workflows/WorkflowDetail";
import { taskReturnHref, taskReturnLabel } from "@/lib/task-navigation";
export default async function WorkflowPage({ params, searchParams }: PageProps<"/workflows/[id]">) {
  if (!(await getSession())) redirect("/login");
  const { id } = await params;
  const [data, workspace, query] = await Promise.all([
    getWorkflowDetail(Number(id)),
    getWorkflowWorkspace(),
    searchParams,
  ]);
  const returnHref = taskReturnHref(query.returnTo, "/workflows");
  if (!data.success || !workspace.success) return (
    <div className="space-y-3">
      <Link href={returnHref} className="text-sm text-primary hover:underline">{taskReturnLabel(returnHref)}</Link>
      <p role="alert">{!data.success ? data.message : workspace.message}</p>
    </div>
  );
  return <WorkflowDetail data={data} workspace={workspace} returnHref={returnHref} />;
}
