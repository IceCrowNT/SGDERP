import { AlertCircle } from "lucide-react";
import type { AnnualStatus } from "@/lib/annual-plan";
import { cn } from "@/lib/utils";

export const planStatuses = {
  NHAP: "Bản nháp", CHO_DUYET: "Chờ duyệt", CO_HIEU_LUC: "Có hiệu lực",
};
export const workStatuses: Record<AnnualStatus, string> = {
  CHUA_THUC_HIEN: "Chưa thực hiện", DANG_THUC_HIEN: "Đang thực hiện", HOAN_THANH: "Hoàn thành",
};

const stamp = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short",
});
export function updateTime(iso: string | null) {
  return iso ? stamp.format(new Date(iso)) : "Chưa cập nhật";
}
export function dueLabel(iso: string | null) {
  if (!iso) return "";
  const [year, month, day] = iso.slice(0, 10).split("-");
  return [day, month, year].join("/");
}
export function PlanStatus({ status }: { status: keyof typeof planStatuses }) {
  return <span className={cn("inline-flex w-fit whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium",
    status === "CO_HIEU_LUC" ? "bg-positive-ink/10 text-positive-ink" :
    status === "CHO_DUYET" ? "bg-warning-ink/10 text-warning-ink" : "bg-muted text-muted-foreground")}>{planStatuses[status]}</span>;
}
export function WorkStatus({ status }: { status: AnnualStatus | null }) {
  return <span className={cn("inline-flex w-fit whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium",
    status === "HOAN_THANH" ? "bg-positive-ink/10 text-positive-ink" :
    status === "DANG_THUC_HIEN" ? "bg-transfer-ink/10 text-transfer-ink" : "bg-muted text-muted-foreground")}>{status ? workStatuses[status] : "Chưa cập nhật"}</span>;
}
export function AnnualReadError({ message }: { message: string }) {
  return <p role="alert" className="flex items-start gap-2 rounded-lg border p-4 text-sm">
    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />{message}
  </p>;
}
export function pointLabel(value: number) {
  return value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
}
