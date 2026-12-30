"use client";

import { Archive, CalendarClock, CircleAlert, Inbox, Send, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { statusColors } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { actions, actionTones, type DeskItem, type DeskView, groupBySource, urgentItems } from "./personal-desk";
import { ActionTag, heading, panel } from "./DeskList";

export function Distribution({ rows, onPick }: { rows: DeskItem[]; onPick: (action: DeskItem["action"]) => void }) {
  const slices = (Object.keys(actions) as DeskItem["action"][]).map(key => ({
    key, list: rows.filter(row => row.action === key),
  })).filter(slice => slice.list.length);
  return <section className={cn(panel, "space-y-3 p-4")}>
    <h2 className={heading}>Việc cần làm theo tác vụ</h2>
    {!rows.length ? <p className="text-sm text-muted-foreground">Không có việc cần xử lý.</p> :
    <div className="flex flex-wrap items-center justify-center gap-4">
      <div className="relative size-28 shrink-0" aria-hidden>
        <svg viewBox="0 0 120 120" className="size-full -rotate-90">
          {slices.map(({ key, list }, i) => {
            const offset = slices.slice(0, i).reduce((sum, part) => sum + part.list.length, 0);
            const length = 100 * list.length / rows.length;
            const gap = slices.length === 1 ? 0 : Math.min(0.8, length / 5);
            return <circle key={key} cx="60" cy="60" r="51" pathLength="100" fill="none" stroke="currentColor"
              className={actionTones[key].mark} strokeWidth="10" strokeDasharray={[length - gap, 100 - length + gap].join(" ")}
              strokeDashoffset={-100 * offset / rows.length} />;
          })}
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <strong className="text-2xl font-semibold tabular-nums">{rows.length}</strong>
          <span className="text-xs text-muted-foreground">việc</span>
        </span>
      </div>
      <div className="min-w-36 flex-1">{slices.map(({ key, list }) =>
        <Button key={key} variant="ghost" className="h-auto min-h-10 w-full justify-start px-1.5 py-1 text-[13px] whitespace-normal sm:min-h-9"
          onClick={() => onPick(key)}>
          <ActionTag action={key} />
          <span className="ml-auto shrink-0 font-semibold tabular-nums">{list.length}</span>
        </Button>)}</div>
    </div>}
  </section>;
}

export function Metrics({ rows, now, followingCount, participatedCount, endedCount, active, onPick }: {
  rows: DeskItem[]; now: number; followingCount?: number; participatedCount?: number; endedCount?: number;
  active?: DeskView | "late" | "today";
  onPick: (key: "actionable" | "late" | "today" | "following" | "participated" | "ended" | "all") => void;
}) {
  const { late, today } = urgentItems(rows, now);
  const cards = [
    { key: "actionable", name: "Việc cần làm", value: rows.length, Icon: Inbox, tone: statusColors.progress,
      detail: groupBySource(rows).length + " loại công việc" },
    { key: "late", name: "Việc quá hạn", value: late.length, Icon: CircleAlert, tone: statusColors.danger,
      detail: "Cần tôi xử lý" },
    { key: "today", name: "Việc đến hạn", value: today.length, Icon: CalendarClock, tone: statusColors.warning,
      detail: "Của tôi hôm nay" },
    { key: "following", name: "Việc khởi tạo", value: followingCount, Icon: Send, tone: statusColors.pending,
      detail: "Tôi tạo, còn mở" },
    { key: "participated", name: "Việc đã tham gia", value: participatedCount, Icon: UsersRound, tone: statusColors.receive,
      detail: "Chờ người khác" },
    { key: "ended", name: "Việc đã kết thúc", value: endedCount, Icon: Archive, tone: statusColors.neutral,
      detail: "Gồm cả hủy, dừng, từ chối" },
  ] as const;
  const count = cards.filter(card => card.value !== undefined).length;
  return <div role="group" aria-label="Lọc hộp việc" className={cn("grid grid-cols-2 gap-2 @[1300px]/desk:gap-3",
    count === 6 ? "@[660px]/desk:grid-cols-3 @[1210px]/desk:grid-cols-6" :
    count === 5 ? "@[1100px]/desk:grid-cols-5" : count === 4 ? "@[880px]/desk:grid-cols-4" : "@[660px]/desk:grid-cols-3")}>
    {cards.map(({ key, name, value, Icon, tone, detail }) => value !== undefined &&
      <Button key={key} variant="ghost" aria-pressed={active === key} onClick={() => onPick(active === key ? "all" : key)} className={cn(panel,
        "@container/metric h-auto justify-start gap-1.5 px-2 py-2 text-left whitespace-normal hover:bg-control-hover sm:py-3 @[1450px]/desk:gap-2 @[1450px]/desk:px-3",
        active === key ? "border-transfer-ink ring-1 ring-inset ring-transfer-ink" : "hover:border-control-border",
        key === "actionable" && count === 5 && "col-span-2 @[1100px]/desk:col-span-1",
        key === "actionable" && count === 3 && "col-span-2 @[660px]/desk:col-span-1")}>
        <span className={cn("hidden size-7 shrink-0 place-items-center rounded-lg @[176px]/metric:grid @[215px]/metric:size-9", tone)}>
          <Icon aria-hidden className="size-4 @[215px]/metric:size-5" />
        </span>
        <span className={cn("min-w-0 text-[13px] text-balance sm:text-sm", active === key && "font-semibold")}>{name}
          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{detail}</span>
        </span>
        <strong className={cn("ml-auto shrink-0 text-xl font-semibold tabular-nums @[215px]/metric:text-2xl", tone, "bg-transparent")}>{value}</strong>
      </Button>)}
  </div>;
}
