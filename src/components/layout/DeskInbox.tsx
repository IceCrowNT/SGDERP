"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarClock, ChevronRight, CircleAlert, Columns3, Layers, List, PanelRight, Search, SlidersHorizontal, X } from "lucide-react";
import type { PersonalDesk } from "@/actions/personal-desk";
import { empty } from "@/components/tasks/desk-row";
import { Button } from "@/components/ui/button";
import { DeskProgress } from "@/components/ui/desk-progress";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { matchesSearchText } from "@/lib/search-text";
import { formatCalendarDate, todayVietnam } from "@/lib/shared/date";
import { cn } from "@/lib/utils";
import { Count, DeskPagination, heading, panel } from "./DeskList";
import { Distribution, Metrics } from "./DeskOverview";
import { ActionTag, DeskPreview } from "./DeskPreview";
import { NavigationIcon, workIcons } from "./NavigationIcon";
import { calendarRows, DeadlineCalendar } from "./PersonalCalendar";
import { actions, deadlineGroup, groupedDeskRows, type DeskItem, type DeskMode, type DeskView } from "./personal-desk";

const modes = [
  ["list", "Danh sách", List], ["source", "Phân hệ", Layers],
  ["deadline", "Thời hạn", CalendarClock], ["action", "Tác vụ", Columns3],
] as const;
const pageSize = 10;
type Props = {
  data: PersonalDesk; rows: DeskItem[]; current?: DeskItem[]; view: DeskView;
  query: URLSearchParams; openInbox: (view: DeskView) => void; failed: boolean;
};
type Narrow = { action: DeskItem["action"] } | { due: string } | { date: Date };

function useWideLayout() {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= 1120));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return { ref, wide };
}

export function DeskInbox({ data, rows, current, view, query, openInbox, failed }: Props) {
  const { ref, wide } = useWideLayout();
  const { filters, now } = data;
  const [term, setTerm] = useState("");
  const [mode, setMode] = useState<DeskMode>(query.get("desk") === "inbox" ? "source" : "list");
  const [order, setOrder] = useState<"asc" | "desc" | null>(null);
  const [narrow, setNarrow] = useState<Narrow | null>(null);
  const [month, setMonth] = useState(() => new Date(now));
  const [selection, setSelection] = useState<string>();
  const inbox = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { counts } = useMemo(() => calendarRows(rows), [rows]);
  const mine = view === "actionable" || view === "approve";
  const finished = view === "ended" || view === "completed";
  const updated = view === "draft" || finished;
  const activeMode = (!mine && mode === "action") || (updated && mode === "deadline") ? "list" : mode;
  const filter = view === "actionable" ? narrow : null;
  const day = filter && "date" in filter ? todayVietnam(filter.date) : "";
  const label = filter && ("action" in filter ? actions[filter.action] : "due" in filter ? filter.due : formatCalendarDate(day));
  const sorted = useMemo(() => {
    const items = (current ?? []).filter(row => {
      if (term && !matchesSearchText([row.title, row.source, ...row.steps].join(" "), term)) return false;
      if (!filter) return true;
      if ("action" in filter) return row.action === filter.action;
      if ("due" in filter) return deadlineGroup(row, now) === filter.due;
      return row.deadline !== null && todayVietnam(new Date(row.deadline)) === day;
    });
    if (updated && order) items.sort((a,b) => ((a.updated ?? 0) - (b.updated ?? 0)) * (order === "asc" ? 1 : -1));
    return groupedDeskRows(items, activeMode, now, updated ? null : order);
  }, [current, filter, day, term, updated, order, activeMode, now]);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const requested = Number(query.get("page"));
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, pages) : 1;
  const visible = sorted.slice((page - 1) * pageSize, page * pageSize);
  const chosen = visible.find(({ row }) => row.key === selection)?.row;

  function move(to: number, push = false) {
    setSelection(undefined);
    if (push) inbox.current?.scrollIntoView({ block: "start" });
    const url = new URL(window.location.href);
    if (to > 1) url.searchParams.set("page", String(to));
    else url.searchParams.delete("page");
    if (url.search !== window.location.search) {
      if (push) window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
      window.dispatchEvent(new Event("sdg:desk-change"));
    }
  }
  function pick(next: DeskView, by: Narrow | null = null) {
    setSelection(undefined);
    setNarrow(by);
    setTerm("");
    setOrder(null);
    openInbox(next);
    if (by && !wide) inbox.current?.scrollIntoView({ block: "start" });
  }
  function close() {
    setSelection(undefined);
    trigger.current?.focus({ preventScroll: true });
  }
  const top = [
    { key: "all" as const, title: "Tất cả", count: undefined },
    ...filters.filter(f => f.key === "actionable" || f.key === "ended"),
  ];
  const active = filters.find(f => f.key === view);
  const sort = order ?? (activeMode === "deadline" ? "asc" : null);
  const SortIcon = sort === "asc" ? ArrowUp : sort === "desc" ? ArrowDown : ArrowUpDown;
  const showAction = mine || view === "all";
  const grid = cn("grid min-w-0 items-center gap-x-3 px-4", showAction
    ? "@[700px]:grid-cols-[minmax(0,1fr)_6.6rem_minmax(8.5rem,0.5fr)_9rem_1rem]"
    : "@[700px]:grid-cols-[minmax(0,1fr)_minmax(10rem,0.8fr)_9rem_1rem]");
  return <div className="@container/desk space-y-4" ref={ref}>
    <Metrics rows={rows} now={now} followingCount={filters.find(f => f.key === "following")?.count}
      completedCount={filters.find(f => f.key === "completed")?.count}
      onPick={key => key === "today" || key === "late" ? pick("actionable", { due: key === "today" ? "Đến hạn hôm nay" : "Quá hạn" }) : pick(key)} />
    <div className={cn("grid min-w-0 items-start gap-4", wide && "grid-cols-[minmax(0,7fr)_minmax(340px,3fr)]")}>
      <section ref={inbox} className={cn(panel, "@container overflow-hidden")} aria-label="Hộp việc cá nhân">
        <div className="flex flex-wrap items-center justify-between gap-x-3 border-b px-4">
          <h2 className={cn(heading, "py-3")}>Hộp việc của tôi</h2>
          <nav className="flex max-w-full gap-4 overflow-x-auto @max-[480px]:w-full @max-[480px]:justify-between @max-[480px]:gap-1" aria-label="Góc nhìn hộp việc">
            {top.map(f => <Button key={f.key} variant="ghost" aria-current={view === f.key ? "page" : undefined}
              onClick={() => pick(f.key)} aria-label={f.count === undefined ? f.title : f.title + " " + f.count}
              className={cn("h-11 gap-1 rounded-none border-b-2 px-0 text-xs @[480px]:gap-2 @[480px]:text-[13px] hover:bg-transparent @[700px]:h-14",
                view === f.key ? "border-primary text-nav-selected" : "border-transparent text-muted-foreground")}>
              <span className="@[480px]:hidden">{f.key === "actionable" ? "Cần xử lý" : f.title}</span>
              <span className="hidden @[480px]:inline">{f.title}</span>{f.count !== undefined && <Count value={f.count} />}
            </Button>)}
          </nav>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 @[700px]:px-4">
          <div role="group" aria-label="Cách xem" className="grid w-full grid-cols-2 overflow-hidden rounded-md border @[480px]:flex @[480px]:w-auto @[480px]:divide-x">
            {modes.map(([key,title,Icon]) => (key !== "action" || mine) && (key !== "deadline" || !updated) &&
              <Button key={key} variant="ghost" aria-pressed={activeMode === key}
                onClick={() => { setMode(key); move(1); }}
                className={cn("h-10 rounded-none px-3 text-[13px] @[700px]:h-9", activeMode === key && "bg-foreground text-background hover:bg-foreground")}>
                <Icon aria-hidden />{title}
              </Button>)}
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 @[480px]:min-w-[285px]">
            <div className="relative ml-auto min-w-0 flex-1 @[700px]:max-w-60">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" className="pl-9 md:text-[13px]" value={term} onChange={e => { setTerm(e.target.value); move(1); }}
                placeholder="Tìm tên hoặc mã hồ sơ" aria-label="Tìm tên hoặc mã hồ sơ" />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" className="text-[13px]"><SlidersHorizontal />Bộ lọc</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-56">
                <DropdownMenuLabel>Trách nhiệm</DropdownMenuLabel>
                {filters.map(f => <DropdownMenuItem key={f.key} onSelect={() => pick(f.key)}>{f.title}<span className="ml-auto">{f.count}</span></DropdownMenuItem>)}
                <DropdownMenuLabel>Hạn việc cần xử lý</DropdownMenuLabel>
                {["Quá hạn", "Đến hạn hôm nay", "Sắp tới", "Chưa có hạn"].map(due =>
                  <DropdownMenuItem key={due} onSelect={() => pick("actionable", { due })}>{due}</DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {(label || !top.some(f => f.key === view)) && <div className="px-4 pb-3">
          <Button size="sm" variant="secondary" aria-label={`Bỏ lọc ${label || active?.title}`} onClick={() => pick("actionable")}>{label || active?.title}<X /></Button>
        </div>}
        <div className={cn(grid, "min-h-10 border-y bg-muted/60 text-[13px] font-medium text-muted-foreground @max-[700px]:py-1")}>
          <span className="hidden @[700px]:block">Công việc / Hồ sơ</span>
          {showAction && <span className="hidden @[700px]:block">{view === "all" ? "Trách nhiệm" : "Tác vụ"}</span>}
          <span className="hidden @[700px]:block">{finished ? "Kết quả" : view === "all" ? "Bước xử lý / Kết quả" : "Bước xử lý"}</span>
          <Button variant="ghost" size="sm" className="justify-start px-0 text-[13px]" onClick={() => { setOrder(sort === "asc" ? "desc" : "asc"); move(1); }}>
            {updated ? "Cập nhật" : "Thời hạn"}<SortIcon className="size-3.5" />
          </Button>
        </div>
        {!current ? !failed && <Skeleton className="m-3 h-36" /> : !visible.length ?
          <p role="status" className="p-5 text-sm text-muted-foreground">{term || filter ? "Không có mục phù hợp." :
            view === "all" ? "Hộp việc cá nhân đang trống." :
            view === "completed" ? "Chưa có việc hoàn thành trong 30 ngày qua." : empty[view]}</p> :
          <ul>{visible.map(({ row, title, count }, i) => <li key={row.key} className="border-b">
            {title && title !== visible[i - 1]?.title && <h3 className="flex items-center gap-2 border-b bg-muted/30 px-4 py-2 text-sm font-semibold">{title}<Count value={count} /></h3>}
            <Button variant="ghost" aria-expanded={chosen === row}
              onClick={e => { trigger.current = e.currentTarget; setSelection(chosen === row ? undefined : row.key); }}
              className={cn(grid, "h-auto min-h-14 w-full grid-cols-[minmax(0,1fr)_1rem] gap-y-1.5 rounded-none py-2.5 text-left font-normal whitespace-normal has-[>svg]:px-4",
                chosen === row && "bg-status-progress-soft shadow-[inset_3px_0_var(--status-progress-ink)] hover:bg-status-progress-soft")}>
              <span className="min-w-0 font-medium"><span>{row.title}</span>
                <span className="mt-1 flex items-start gap-1.5 text-xs font-normal text-muted-foreground">
                  <NavigationIcon {...workIcons[row.kind]} className="size-4" />{row.source}
                </span>
              </span>
              {showAction && <span className="col-start-1 @[700px]:col-auto">
                {row.view === "ended" || row.view === "following"
                  ? <span className="text-xs font-medium text-muted-foreground">{row.view === "ended" ? "Đã kết thúc" : "Đã gửi"}</span>
                  : <ActionTag row={row} />}
              </span>}
              <span className="col-start-1 min-w-0 text-[13px] @[700px]:col-auto">
                {row.steps.join(" · ") || "Chờ xác định bước xử lý"}
                <DeskProgress progress={row.progress} />
              </span>
              <span className={cn("col-start-1 flex items-center gap-1.5 text-[13px] text-muted-foreground @[700px]:col-auto",
                row.late ? "font-medium text-negative-ink" : !updated && deadlineGroup(row, now) === "Đến hạn hôm nay" && "font-medium text-warning-ink")}>
                {row.late && <CircleAlert aria-hidden className="size-3.5" />}{view === "all" && row.view === "ended" ? "—" : row.when || "Chưa có hạn"}
              </span>
              <ChevronRight aria-hidden className="col-start-2 row-start-1 text-muted-foreground @[700px]:col-auto @[700px]:row-auto" />
            </Button>
          </li>)}</ul>}
        {pages > 1 ? <DeskPagination page={page} pages={pages} total={sorted.length} setPage={p => move(p, true)} /> :
          current && <div className="flex items-center justify-between gap-2 px-4 py-3 text-xs text-muted-foreground">
            {sorted.length} mục <span className="flex items-center gap-2"><PanelRight className="size-4" />{chosen ? "Nhấn Esc để đóng xem trước" : "Chọn một dòng để xem trước"}</span>
          </div>}
      </section>
      {chosen && <DeskPreview row={chosen} view={chosen.view} wide={wide} close={close} />}
      <div className={cn("grid min-w-0 gap-4", !wide && "sm:grid-cols-2", wide && chosen && "hidden")}>
        <Distribution rows={rows} onPick={action => pick("actionable", { action })} />
        <DeadlineCalendar compact now={now} counts={counts} month={month} setMonth={setMonth}
          selected={filter && "date" in filter ? filter.date : undefined}
          pick={date => { if (date) setMonth(date); pick("actionable", date ? { date } : null); }} />
      </div>
    </div>
  </div>;
}
