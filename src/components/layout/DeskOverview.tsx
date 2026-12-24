"use client";

import { useContext, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, ArrowRight, CalendarClock, CircleAlert, Eye, Inbox, ListTodo, Star, UserRoundCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { actions, type DeskItem, type DeskView, type DeskKind, sources, groupBySource, urgentItems } from "./personal-desk";
import { DeskPages, DeskList, Count, heading, panel } from "./DeskList";
import { workIcons, NavigationIcon } from "./NavigationIcon";
import { empty } from "@/components/tasks/desk-row";
import { VisibleMenu } from "./AppShell";

export type ShowList = (title: string, rows: DeskItem[]) => void;
type OverviewProps = {
  rows: DeskItem[]; now: number; followingCount?: number; show: ShowList;
  openInbox: (view: DeskView) => void; children: ReactNode;
};

function Distribution({ rows, show }: Pick<OverviewProps, "rows" | "show">) {
  const tones = {
    approve: "text-status-pending-mark", execute: "text-status-progress-ink", accept: "text-positive-mark",
    supplement: "text-warning-ink", receive: "text-muted-foreground", other: "text-nav-green",
  };
  const slices = (Object.keys(actions) as DeskItem["action"][]).map(key => ({
    key, name: actions[key], list: rows.filter(row => row.action === key),
  })).filter(slice => slice.list.length);
  if (!rows.length) return null;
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
          onClick={() => show(name, list)}>
          <span className={cn("size-2 shrink-0 rounded-full bg-current", tones[key])} />{name}
          <span className="ml-auto font-semibold tabular-nums">{list.length}</span>
        </Button>)}</div>
    </div>
  </section>;
}

export function Overview({ rows, now, followingCount, show, openInbox, children }: OverviewProps) {
  const [approveOnly, setApproveOnly] = useState(false);
  const { late, today } = urgentItems(rows, now);
  const approvals = rows.filter(r => r.approval);
  const cards = [
    { name: "Cần tôi xử lý", value: rows.length, Icon: Inbox, ink: "text-status-progress-ink",
      detail: groupBySource(rows).length + " loại công việc", onClick: () => openInbox("actionable") },
    { name: "Quá hạn", value: late.length, Icon: CircleAlert, ink: "text-negative-ink",
      detail: late.length ? "Cần ưu tiên" : "Không có việc trễ", onClick: () => show("Quá hạn", late) },
    { name: "Đến hạn hôm nay", value: today.length, Icon: CalendarClock, ink: "text-warning-ink",
      detail: "Còn trong hạn", onClick: () => show("Đến hạn hôm nay", today) },
    { name: "Tôi đang theo dõi", value: followingCount, Icon: Eye, ink: "text-status-pending-ink",
      detail: "Việc đã gửi", onClick: () => openInbox("following") },
  ].filter(c => c.value !== undefined);
  return <>
    <div className={cn("grid grid-cols-2 gap-3 sm:gap-4", cards.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
      {cards.map(({ name, value, Icon, ink, detail, onClick }) =>
        <Button key={name} variant="ghost" onClick={onClick} className={cn(panel,
          "flex h-auto w-full flex-col items-stretch gap-2 p-3 text-left whitespace-normal hover:border-control-border hover:bg-card sm:p-4")}>
          <span className="flex items-center gap-2 text-[13px] sm:text-sm">
            <Icon aria-hidden className={cn("size-4", ink)} />{name}
            <ArrowUpRight aria-hidden className="ml-auto hidden size-4 text-muted-foreground sm:block" />
          </span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <strong className={cn("text-[27px] leading-8 font-semibold tabular-nums", value && ink)}>{value}</strong>
            <span className="text-xs font-normal text-muted-foreground">{detail}</span>
          </span>
        </Button>)}
    </div>
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,2.25fr)_minmax(318px,1fr)]">
      <section className={cn(panel, "overflow-hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2">
          <h2 className={heading}>Hộp việc của tôi</h2>
          <Button size="sm" variant="ghost" className="text-[13px] text-muted-foreground" onClick={() => openInbox("actionable")}>
            Theo phân hệ <ArrowRight aria-hidden />
          </Button>
        </div>
        <div className="flex flex-wrap gap-x-4 border-b px-4">
          {["Cần tôi xử lý", "Chờ tôi duyệt"].map((label, i) => <Button key={label} variant="ghost"
            aria-pressed={approveOnly === !!i} onClick={() => setApproveOnly(!!i)}
            className={cn("h-10 rounded-none border-b-2 px-0 text-[13px] hover:bg-transparent",
              approveOnly === !!i ? "border-nav-selected text-nav-selected" : "border-transparent text-muted-foreground")}>
            {label}<Count value={i ? approvals.length : rows.length} />
          </Button>)}
          {followingCount !== undefined && <Button variant="ghost" className="h-10 px-0 text-[13px] text-muted-foreground"
            onClick={() => openInbox("following")}>Tôi đang theo dõi <Count value={followingCount} /></Button>}
        </div>
        {(approveOnly ? approvals : rows).length ?
          <DeskPages table key={String(approveOnly)} rows={approveOnly ? approvals : rows} /> :
          <p role="status" className="p-5 text-sm text-muted-foreground">{approveOnly ? empty.approve : empty.actionable}</p>}
      </section>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <Distribution rows={rows} show={show} />
        {children}
      </div>
    </div>
  </>;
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
  return <nav className={cn(panel, "mt-4 flex flex-wrap items-center gap-2.5 p-4")} aria-label="Truy cập nhanh">
    <h3 className={cn(heading, "mr-1")}><Star aria-hidden className="size-4 text-warning-ink" />Truy cập nhanh</h3>
    {links}
  </nav>;
}

export function SourceGroups({ rows, view, show }: { rows: DeskItem[]; view: DeskView; show: ShowList }) {
  if (!rows.length) return <p role="status" className={cn(panel, "p-5 text-sm text-muted-foreground")}>{empty[view]}</p>;
  const groups = groupBySource(rows);
  return <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
    {groups.map(([kind, items], i) => <section key={kind} className={cn(panel, "overflow-hidden", i === 0 && groups.length % 2 === 1 && "xl:col-span-2")}>
      <div className="flex items-center justify-between gap-2 border-b bg-muted/35 px-4 py-2.5">
        <h3 className={heading}><NavigationIcon {...workIcons[kind]} className="size-4" />{sources[kind]}<Count value={items.length} /></h3>
        <Button variant="ghost" size="icon-sm" aria-label={"Xem tất cả " + sources[kind]} onClick={() => show(sources[kind], items)}>
          <ArrowUpRight aria-hidden className="text-muted-foreground" />
        </Button>
      </div>
      <DeskList grouped rows={items.slice(0, 4)} />
      {items.length > 4 && <Button variant="ghost" className="w-full text-sm text-muted-foreground" onClick={() => show(sources[kind], items)}>
        Xem thêm {items.length - 4} mục <ArrowRight aria-hidden />
      </Button>}
    </section>)}
  </div>;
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
