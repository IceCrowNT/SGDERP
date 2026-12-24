import { Badge } from "@/components/ui/badge";
import { CONTRACT_STATUS, type ContractStatus } from "@/lib/contract";
import { cn } from "@/lib/utils";

export function ContractStatusBadge({ status }: { status: ContractStatus }) {
  const variant = status === "HOAN_THANH" ? "complete"
    : status === "NHAP" || status === "DA_CAT" || status === "DA_DUNG" || status === "DA_HUY" ? "secondary"
    : status.startsWith("CHO_") ? "pending" : "progress";
  return (
    <Badge variant={variant} className={cn("max-w-full whitespace-normal",
      (status === "DA_HUY" || status === "DA_DUNG") && "bg-negative/10 text-negative-ink",
      (status === "BO_SUNG" || status === "CHO_XAC_NHAN_LAI") && "bg-warning/10 text-warning-ink")}>
      {CONTRACT_STATUS[status]}
    </Badge>
  );
}
