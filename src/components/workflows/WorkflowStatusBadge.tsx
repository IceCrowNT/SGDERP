import { Badge } from "@/components/ui/badge";
import { WORKFLOW_STATUS } from "@/lib/workflow-labels";

export function WorkflowStatusBadge({ status, blocked = false }: { status: string; blocked?: boolean }) {
  const variant = blocked ? "secondary" : status === "IN_PROGRESS" ? "progress" : status === "COMPLETED" ? "complete" : "secondary";
  return <Badge variant={variant}>{blocked ? "Cần chuyển giao" : WORKFLOW_STATUS[status]}</Badge>;
}
