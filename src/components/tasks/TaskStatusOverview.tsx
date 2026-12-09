import { Ban, CheckCheck, ClipboardCheck, Clock3, Inbox, Play, RotateCcw, UserRoundPlus, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TASK_STATUS } from "@/lib/support-task";
import { cn } from "@/lib/utils";

type Status = keyof typeof TASK_STATUS;
const appearance = {
  CHO_NHAN: { icon: Inbox, dot: "bg-muted-foreground", badge: "bg-muted text-muted-foreground" },
  DANG_THUC_HIEN: { icon: Play, dot: "bg-transfer", badge: "bg-transfer-ink/10 text-transfer-ink" },
  CAN_BO_SUNG: { icon: RotateCcw, dot: "bg-warning", badge: "bg-warning-ink/10 text-warning-ink" },
  CHO_NGHIEM_THU: { icon: ClipboardCheck, dot: "bg-transfer-ink/55", badge: "bg-transfer-ink/10 text-transfer-ink" },
  HOAN_THANH: { icon: CheckCheck, dot: "bg-positive", badge: "bg-positive-ink/10 text-positive-ink" },
  TU_CHOI: { icon: XCircle, dot: "bg-negative", badge: "bg-negative-ink/10 text-negative-ink" },
  DA_HUY: { icon: Ban, dot: "bg-muted-foreground/45", badge: "bg-muted text-muted-foreground" },
} as const;

export function TaskStatusBadge({ status, queued = false }: { status: Status; queued?: boolean }) {
  const inQueue = queued && status === "CHO_NHAN";
  const Icon = inQueue ? UserRoundPlus : appearance[status].icon;
  return <span className={cn("inline-flex w-fit max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold", appearance[status].badge)}>
    <Icon aria-hidden="true" className="size-3.5 shrink-0" />{inQueue ? "Chờ phân công" : TASK_STATUS[status]}
  </span>;
}

export function TaskStatusOverview({ counts, selected, disabled, onSelect }: {
  counts: { status: Status; count: number }[];
  selected: Status | "ALL";
  disabled: boolean;
  onSelect: (status: Status | "ALL") => void;
}) {
  const groups = (Object.keys(TASK_STATUS) as Status[]).flatMap(status => counts.filter(item => item.status === status));
  if (!groups.length) return null;
  return <section aria-label="Phân bố công việc" className="space-y-2 rounded-xl border bg-card px-4 py-3">
    <h2 className="text-sm font-semibold">Phân bố theo trạng thái</h2>
    {groups.length > 1 && <div aria-hidden="true" className="flex h-3 gap-px overflow-hidden rounded-full bg-muted">
      {groups.map(({ status, count }) => <span key={status} className={appearance[status].dot} style={{ flex: count }} />)}
    </div>}
    <div className="flex flex-wrap gap-x-2">
      {groups.map(({ status, count }) => {
        const Icon = status === "CHO_NHAN" ? Clock3 : appearance[status].icon;
        return <Button key={status} variant={selected === status ? "secondary" : "ghost"} size="sm" disabled={disabled}
          className="gap-2 px-2 text-xs" aria-pressed={selected === status} onClick={() => onSelect(selected === status ? "ALL" : status)}>
          <span className={cn("grid size-5 place-items-center rounded-full", appearance[status].badge)} aria-hidden="true">
            <Icon className="size-3" />
          </span>
          {status === "CHO_NHAN" ? "Chờ nhận / phân công" : TASK_STATUS[status]}
          <span className="font-semibold tabular-nums">{count}</span>
        </Button>;
      })}
    </div>
  </section>;
}
