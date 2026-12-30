"use client";

import { CalendarClock, CircleAlert, CircleCheck, Inbox, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { actions, actionTones, type DeskItem, groupBySource, urgentItems } from "./personal-desk";
import { heading, panel } from "./DeskList";

export function Distribution({ rows, onPick }: { rows: DeskItem[]; onPick: (action: DeskItem["action"]) => void }) {
  const slices = (Object.keys(actions) as DeskItem["action"][]).map(key => ({
    key, name: actions[key], list: rows.filter(row => row.action === key),
  })).filter(slice => slice.list.length);
  if (!rows.length) return <section className={cn(panel, "space-y-3 p-4")}>
    <h2 className={heading}>Phân bổ theo tác vụ</h2>
    <p className="text-sm text-muted-foreground">Không có việc cần xử lý.</p>
  </section>;
  return <section className={cn(panel, "space-y-3 p-4")}>
    <h2 className={heading}>Phân bổ theo tác vụ</h2>
    <div className="flex flex-wrap items-center justify-center gap-4">
      <div className="relative size-28 shrink-0" aria-hidden>
        <svg viewBox="0 0 120 120" className="size-full -rotate-90">
          {slices.map(({ key, list }, i) => {
            const offset = slices.slice(0, i).reduce((sum, part) => sum + part.list.length, 0);
            const length = 100 * list.length / rows.length;
            const gap = slices.length === 1 ? 0 : Math.min(0.8, length / 5);
            return <circle key={key} cx="60" cy="60" r="51" pathLength="100" fill="none" stroke="currentColor"
              className={actionTones[key].ink} strokeWidth="10" strokeDasharray={[length - gap, 100 - length + gap].join(" ")}
              strokeDashoffset={-100 * offset / rows.length} />;
          })}
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <strong className="text-2xl font-semibold tabular-nums">{rows.length}</strong>
          <span className="text-xs text-muted-foreground">việc</span>
        </span>
      </div>
      <div className="min-w-36 flex-1">{slices.map(({ key, list, name }) =>
        <Button key={key} variant="ghost" className="h-auto min-h-10 w-full justify-start px-1.5 text-[13px] font-normal whitespace-normal sm:min-h-9"
          onClick={() => onPick(key)}>
          <span className={cn("size-2 shrink-0 rounded-full bg-current", actionTones[key].ink)} />{name}
          <span className="ml-auto font-semibold tabular-nums">{list.length}</span>
        </Button>)}</div>
    </div>
  </section>;
}

export function Metrics({ rows, now, followingCount, completedCount, onPick }: {
  rows: DeskItem[]; now: number; followingCount?: number; completedCount?: number;
  onPick: (key: "actionable" | "late" | "today" | "following" | "completed") => void;
}) {
  const { late, today } = urgentItems(rows, now);
  const cards = [
    { key: "actionable", name: "Việc cần làm", value: rows.length, Icon: Inbox, tone: "text-status-progress-ink bg-status-progress-soft",
      detail: groupBySource(rows).length + " loại công việc" },
    { key: "late", name: "Việc quá hạn", value: late.length, Icon: CircleAlert, tone: "text-negative-ink bg-negative/10",
      detail: late.length ? "Cần ưu tiên" : "Không có việc trễ" },
    { key: "today", name: "Việc đến hạn", value: today.length, Icon: CalendarClock, tone: "text-warning-ink bg-warning/10",
      detail: "Hôm nay" },
    { key: "following", name: "Việc khởi tạo", value: followingCount, Icon: Send, tone: "text-status-pending-ink bg-status-pending-soft",
      detail: "Tôi tạo, còn mở" },
    { key: "completed", name: "Việc đã hoàn thành", value: completedCount, Icon: CircleCheck, tone: "text-status-complete-ink bg-status-complete-soft",
      detail: "30 ngày qua" },
  ] as const;
  const count = cards.filter(card => card.value !== undefined).length;
  return <div className={cn("grid grid-cols-2 gap-2 @[1300px]/desk:gap-4",
    count === 5 ? "@[1100px]/desk:grid-cols-5" : count === 4 ? "@[880px]/desk:grid-cols-4" : "@[660px]/desk:grid-cols-3")}>
    {cards.map(({ key, name, value, Icon, tone, detail }) => value !== undefined &&
      <Button key={key} variant="ghost" onClick={() => onPick(key)} className={cn(panel,
        "h-auto justify-start gap-2 p-2 text-left whitespace-normal hover:border-control-border hover:bg-card sm:p-3 @[1300px]/desk:gap-3 @[1300px]/desk:p-4",
        key === "actionable" && count === 5 && "col-span-2 @[1100px]/desk:col-span-1",
        key === "actionable" && count === 3 && "col-span-2 @[660px]/desk:col-span-1")}>
        <span className={cn("hidden size-7 shrink-0 place-items-center rounded-lg @[350px]/desk:grid sm:size-9 @[1300px]/desk:size-10", tone)}>
          <Icon aria-hidden className="size-4 sm:size-5" />
        </span>
        <span className="min-w-0 text-xs sm:text-sm">{name}
          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{detail}</span>
        </span>
        <strong className={cn("ml-auto shrink-0 text-xl font-semibold tabular-nums sm:text-2xl", tone, "bg-transparent")}>{value}</strong>
      </Button>)}
  </div>;
}
