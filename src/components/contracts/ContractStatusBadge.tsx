import { Badge } from "@/components/ui/badge";
import { CONTRACT_STATUS, type ContractStatus } from "@/lib/contract";

export function ContractStatusBadge({ status }: { status: ContractStatus }) {
  const variant = status === "HOAN_THANH" ? "complete"
    : status === "DA_DUNG" || status === "DA_HUY" ? "neutral"
    : status === "BO_SUNG" || status === "CHO_XAC_NHAN_LAI" ? "warning"
    : status === "NHAP" || status === "DA_CAT" ? "secondary"
    : status.startsWith("CHO_") ? "pending" : "progress";
  return (
    <Badge variant={variant} className="max-w-full whitespace-normal">
      {CONTRACT_STATUS[status]}
    </Badge>
  );
}
