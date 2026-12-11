import { Badge } from "@/components/ui/badge";
import { workStatusLabels, type AiWorkView } from "@/lib/ai-work";

export function AiWorkStatus({ status, pending = false }: { status: AiWorkView["status"]; pending?: boolean }) {
  return <Badge role="status" variant={pending ? "progress" : status === "CHO_DUYET" ? "pending" : status === "HOAN_TAT" ? "complete" : "secondary"}>
    {pending ? "Đang xử lý…" : workStatusLabels[status]}
  </Badge>;
}
