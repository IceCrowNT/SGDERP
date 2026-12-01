import { Ban, CheckCheck, ClipboardCheck, Clock3, Inbox, Play, RotateCcw, UserRoundPlus, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TASK_STATUS } from "@/lib/support-task";
import { cn } from "@/lib/utils";

type Status = keyof typeof TASK_STATUS;
const appearance = {
  CHO_NHAN: { icon: Inbox, dot: "bg-slate-500", badge: "bg-muted text-muted-foreground" },
  DANG_THUC_HIEN: { icon: Play, dot: "bg-blue-600", badge: "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200" },
  CAN_BO_SUNG: { icon: RotateCcw, dot: "bg-amber-500", badge: "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  CHO_NGHIEM_THU: { icon: ClipboardCheck, dot: "bg-violet-600", badge: "bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200" },
  HOAN_THANH: { icon: CheckCheck, dot: "bg-emerald-600", badge: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" },
  TU_CHOI: { icon: XCircle, dot: "bg-rose-600", badge: "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200" },
  DA_HUY: { icon: Ban, dot: "bg-zinc-400", badge: "bg-muted text-muted-foreground" },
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
          <span className={cn("grid size-5 place-items-center rounded-full text-white", appearance[status].dot)} aria-hidden="true">
            <Icon className="size-3" />
          </span>
          {status === "CHO_NHAN" ? "Chờ nhận / phân công" : TASK_STATUS[status]}
          <span className="font-semibold tabular-nums">{count}</span>
        </Button>;
      })}
    </div>
  </section>;
}
