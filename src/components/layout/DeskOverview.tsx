"use client";

import { useContext } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, CircleAlert, Eye, Inbox, ListTodo, Star, UserRoundCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { actions, type DeskItem, type DeskKind, groupBySource, urgentItems } from "./personal-desk";
import { DeskList, Count, heading, panel } from "./DeskList";
import { workIcons, NavigationIcon } from "./NavigationIcon";
import { VisibleMenu } from "./AppShell";

export type ShowList = (title: string, rows: DeskItem[]) => void;
export function Distribution({ rows, onPick }: { rows: DeskItem[]; onPick: (action: DeskItem["action"]) => void }) {
  const tones = {
    approve: "text-status-pending-mark", execute: "text-status-progress-ink", accept: "text-positive-mark",
    supplement: "text-warning-ink", receive: "text-muted-foreground", other: "text-nav-green",
  };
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
              className={tones[key]} strokeWidth="10" strokeDasharray={[length - gap, 100 - length + gap].join(" ")}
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
          <span className={cn("size-2 shrink-0 rounded-full bg-current", tones[key])} />{name}
          <span className="ml-auto font-semibold tabular-nums">{list.length}</span>
        </Button>)}</div>
    </div>
  </section>;
}

export function Metrics({ rows, now, followingCount, onPick }: {
  rows: DeskItem[]; now: number; followingCount?: number;
  onPick: (key: "actionable" | "late" | "today" | "following") => void;
}) {
  const { late, today } = urgentItems(rows, now);
  const cards = [
    { key: "actionable", name: "Cần tôi xử lý", value: rows.length, Icon: Inbox, tone: "text-status-progress-ink bg-status-progress-soft",
      detail: groupBySource(rows).length + " loại công việc" },
    { key: "late", name: "Quá hạn", value: late.length, Icon: CircleAlert, tone: "text-negative-ink bg-negative/10",
      detail: late.length ? "Cần ưu tiên" : "Không có việc trễ" },
    { key: "today", name: "Đến hạn hôm nay", value: today.length, Icon: CalendarClock, tone: "text-warning-ink bg-warning/10",
      detail: "Còn trong hạn" },
    { key: "following", name: "Tôi đang theo dõi", value: followingCount, Icon: Eye, tone: "text-status-pending-ink bg-status-pending-soft",
      detail: "Việc đã gửi" },
  ] as const;
  return <div className={cn("grid gap-2 sm:gap-4", followingCount === undefined ? "sm:grid-cols-3" : "grid-cols-2 lg:grid-cols-4")}>
    {cards.map(({ key, name, value, Icon, tone, detail }) => value !== undefined &&
      <Button key={key} variant="ghost" onClick={() => onPick(key)} className={cn(panel,
        "h-auto justify-start gap-2 p-2 text-left whitespace-normal hover:border-control-border hover:bg-card sm:gap-3 sm:p-4")}>
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg sm:size-10", tone)}>
          <Icon aria-hidden className="size-4 sm:size-5" />
        </span>
        <span className="min-w-0 text-xs sm:text-sm">{name}
          <span className="mt-1 hidden text-xs font-normal text-muted-foreground sm:block">{detail}</span>
        </span>
        <strong className={cn("ml-auto text-xl font-semibold tabular-nums sm:text-2xl", tone, "bg-transparent")}>{value}</strong>
      </Button>)}
  </div>;
}

const shortcuts = {
  task: "/tasks", payment: "/accounting/requests", workflow: "/workflows", contract: "/contracts", plan: "/plans",
} satisfies Record<DeskKind, string>;

export function Shortcuts() {
  const items = useContext(VisibleMenu).flatMap(group => group.items);
  const links = (Object.keys(shortcuts) as DeskKind[]).flatMap(kind => {
    const item = items.find(link => link.href === shortcuts[kind]);
    return item ? [<Button key={kind} variant="outline" size="sm" className="h-10 text-[13px] font-normal sm:h-9" asChild>
      <Link href={item.href}><NavigationIcon {...workIcons[kind]} className="size-4" />{item.label}</Link>
    </Button>] : [];
  });
  if (!links.length) return null;
  return <nav className={cn(panel, "flex items-center gap-2.5 overflow-x-auto px-4 py-3")} aria-label="Truy cập nhanh">
    <h3 className={cn(heading, "mr-1 shrink-0")}><Star aria-hidden className="size-4 text-warning-ink" />Truy cập nhanh</h3>
    {links}
  </nav>;
}

export function QuickGroups({ rows, following, show }: {
  rows: DeskItem[]; following?: DeskItem[]; show: ShowList;
}) {
  const groups = [
    { title: "Chờ tôi duyệt", list: rows.filter(r => r.approval), Icon: UserRoundCheck },
    { title: "Cần tôi thực hiện", list: rows.filter(r => !r.approval), Icon: ListTodo },
    ...(following ? [{ title: "Tôi đang theo dõi", list: following, Icon: Eye }] : []),
  ];
  return <div className={cn("grid min-w-0 gap-4", following ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
    {groups.map(({ title, list, Icon }) => <section key={title} className={cn(panel, "flex flex-col")}>
      <h3 className={cn(heading, "border-b p-4")}><Icon aria-hidden className="size-4 text-muted-foreground" />{title}<Count value={list.length} /></h3>
      {list.length ? <><DeskList rows={list.slice(0, 3)} />
        <Button variant="ghost" className="mt-auto h-11 justify-start border-t text-[13px] text-muted-foreground"
          onClick={() => show(title, list)}>Xem tất cả <ArrowRight aria-hidden /></Button></> :
        <p className="p-4 text-sm text-muted-foreground">Hiện chưa có mục nào.</p>}
    </section>)}
  </div>;
}
