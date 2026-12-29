"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Clock3 } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { vi } from "react-day-picker/locale/vi";
import { Button } from "@/components/ui/button";
import { formatCalendarDate, todayVietnam } from "@/lib/shared/date";
import { cn } from "@/lib/utils";
import { Count, DeskList, DeskPages, DeskPagination, heading, panel } from "./DeskList";
import { NavigationIcon, workIcons } from "./NavigationIcon";
import type { DeskItem } from "./personal-desk";

const timeZone = "Asia/Ho_Chi_Minh";
const clock = new Intl.DateTimeFormat("vi-VN", { timeZone, hour: "2-digit", minute: "2-digit" });
const weekdays = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const dayMs = 86_400_000;
const pageSize = 10;
const monthButton = "flex size-10 items-center justify-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring";
type Filter = "all" | "week" | Date;

export function calendarRows(rows: DeskItem[]) {
  const undated: DeskItem[] = [];
  const dated: { item: DeskItem; deadline: number; day: string }[] = [];
  const counts = new Map<string, number>();
  for (const item of rows) {
    if (item.deadline === null) {
      undated.push(item);
      continue;
    }
    const day = todayVietnam(new Date(item.deadline));
    dated.push({ item, day, deadline: item.deadline });
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return { undated, dated: dated.sort((a, b) => a.deadline - b.deadline), counts };
}

function timelineDate(day: string, today: string, late: boolean) {
  // So sánh hai ngày lịch Việt Nam, kể cả khi máy người dùng ở múi giờ khác.
  const distance = (Date.parse(day) - Date.parse(today)) / dayMs;
  const nextMonday = 7 - (new Date(today).getUTCDay() + 6) % 7;
  const weekday = weekdays[new Date(day).getUTCDay()];
  const label = late ? "Quá hạn" : distance === 0 ? "Hôm nay" : distance === 1 ? "Ngày mai"
    : distance < nextMonday ? "Tuần này" : distance < nextMonday + 7 ? "Tuần sau" : weekday;
  const date = formatCalendarDate(day);
  const shortDate = day.slice(0, 4) === today.slice(0, 4) ? date.slice(0, 5) : date;
  return { label, detail: label === weekday ? shortDate : `${weekday}, ${shortDate}` };
}

export function PersonalCalendar({ rows, following, now, onFollowing }: {
  rows: DeskItem[];
  following?: DeskItem[];
  now: number;
  onFollowing: () => void;
}) {
  const { dated, undated, counts } = useMemo(() => calendarRows(rows), [rows]);
  const [filter, setFilter] = useState<Filter>("all");
  const [month, setMonth] = useState(() => new Date(now));
  const [requestedPage, setPage] = useState(1);
  const today = todayVietnam(new Date(now));
  const selected = filter instanceof Date ? todayVietnam(filter) : filter;
  // Hôm nay có bộ lọc riêng. Bảy ngày tới tính từ ngày mai đến hết ngày thứ bảy.
  const until = todayVietnam(new Date(now + 7 * dayMs));
  const visible = dated.filter(({ day }) => selected === "week" ? day > today && day <= until : selected === "all" || day === selected);
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const page = Math.min(requestedPage, pages);
  const filters = [["all", "Tất cả"], [today, "Hôm nay"], ["week", "7 ngày tới"]] as const;

  function pick(value: Filter) {
    setPage(1);
    setFilter(value);
    setMonth(value instanceof Date ? value : new Date(now));
  }

  return <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(314px,0.8fr)_minmax(0,2.2fr)]">
    <aside className="contents lg:grid lg:gap-4">
      <DeadlineCalendar now={now} counts={counts} month={month} setMonth={setMonth}
        selected={filter instanceof Date ? filter : undefined} pick={day => pick(day ?? "all")} />

      {following && <section className={cn(panel, "order-last py-2 lg:order-none")}>
        <div className="flex flex-wrap items-center justify-between gap-x-1 px-4">
          <h2 className={heading}>Tôi đang theo dõi <Count value={following.length} /></h2>
          {following.length > 0 && <Button variant="ghost" size="sm" className="h-10 min-w-10 px-1 text-xs text-muted-foreground" onClick={onFollowing}>
            <span className="max-[360px]:sr-only">Xem tất cả</span><ArrowRight aria-hidden className="size-3.5" />
          </Button>}
        </div>
        {following.length ? <DeskList rows={following.slice(0, 2)} /> :
          <p className="px-4 py-3 text-sm text-muted-foreground">Bạn chưa có việc đang theo dõi.</p>}
      </section>}
    </aside>

    <div className="grid min-w-0 gap-4">
      <section className={cn(panel, "p-4 sm:px-6")}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
          <h2 className="text-lg font-semibold tracking-tight" aria-live="polite">
            {selected === "all" ? "Dòng thời gian" : selected === "week" ? "7 ngày tới" : `Hạn ngày ${formatCalendarDate(selected)}`}
          </h2>
          <div role="group" aria-label="Lọc theo hạn" className="flex max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1">
            {filters.map(([value, title]) => <Button key={value} variant="ghost" size="sm" aria-pressed={selected === value}
              onClick={() => pick(value === "all" || value === "week" ? value : new Date(now))}
              className={cn("h-10 px-2 text-[13px] sm:h-8 sm:px-3", selected === value ? "bg-card shadow-xs" : "font-normal text-muted-foreground")}>
              {title}
            </Button>)}
          </div>
        </div>
        {visible.length ? <ul>{visible.slice((page - 1) * pageSize, page * pageSize).map(({ item, day, deadline }) => {
          const { label, detail } = timelineDate(day, today, item.late);
          const current = day === today;
          return <li className="group" key={item.key}>
            <Link href={item.href} prefetch={false} className="grid min-w-0 grid-cols-[5rem_1.25rem_minmax(0,1fr)] rounded-lg hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring sm:grid-cols-[7.5rem_1.75rem_minmax(0,1fr)]">
              <div className="self-center py-3 pr-1">
                <p className={cn("text-sm font-semibold", item.late ? "text-negative-ink" : current && "text-warning-ink")}>{label}</p>
                <time dateTime={day} className="mt-1 block text-xs text-muted-foreground">{detail}</time>
              </div>
              <div aria-hidden className="relative flex items-center">
                <span className="absolute inset-y-0 left-[5px] w-px bg-border group-first:top-1/2 group-last:bottom-1/2" />
                <span className={cn("relative size-[11px] rounded-full border-2 border-card ring-1",
                  item.late ? "bg-negative-ink ring-negative-ink/40" : current ? "bg-warning-ink ring-warning-ink/40" : "bg-status-progress-ink ring-status-progress-ink/40")} />
              </div>
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b py-4 group-last:border-b-0 sm:flex-nowrap sm:px-2 sm:py-5">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p className="text-sm font-medium sm:text-[15px]">{item.title}</p>
                  <p className="mt-1 flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
                    <NavigationIcon {...workIcons[item.kind]} className="mt-0.5 size-4" />
                    <span>{[item.source, ...item.steps].join(" · ")}</span>
                  </p>
                </div>
                {item.kind !== "plan" && <time dateTime={new Date(deadline).toISOString()}
                  className={cn("flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium tabular-nums",
                    item.late ? "bg-negative/10 text-negative-ink" : current ? "bg-warning/10 text-warning-ink" : "bg-muted")}>
                  <Clock3 aria-hidden className="size-3.5" />{clock.format(deadline)}
                </time>}
              </div>
            </Link>
          </li>;
        })}</ul> : <p role="status" className="py-5 text-sm text-muted-foreground">
          {selected === "all" ? "Hiện chưa có việc nào được đặt hạn." : "Không có việc đến hạn trong khoảng đã chọn."}
        </p>}
        {pages > 1 && <DeskPagination page={page} pages={pages} total={visible.length} setPage={setPage} />}
      </section>

      <section className={cn(panel, "pt-4 pb-1 sm:px-2")}>
        <h2 className={cn(heading, "mb-2 px-4")}>Chưa có hạn xử lý <Count value={undated.length} /></h2>
        {undated.length ? <DeskPages rows={undated} /> : <p className="px-4 pb-3 text-sm text-muted-foreground">Không có việc trong nhóm này.</p>}
      </section>
    </div>
  </div>;
}

export function DeadlineCalendar({ now, counts, month, setMonth, selected, pick, compact }: {
  compact?: boolean;
  now: number; counts: Map<string, number>; month: Date; setMonth: (month: Date) => void;
  selected?: Date; pick: (day?: Date) => void;
}) {
  const today = todayVietnam(new Date(now));
  return (
      <section aria-label="Lịch thời hạn" className={cn(panel, "px-0.5 py-3 min-[360px]:px-3 sm:px-4")}>
        {compact && <h2 className={cn(heading, "px-2 pb-1")}><CalendarDays aria-hidden className="size-4 text-nav-ochre" />Lịch cá nhân</h2>}
        <DayPicker mode="single" timeZone={timeZone} today={new Date(now)} locale={vi} weekStartsOn={1}
          month={month} onMonthChange={setMonth} showOutsideDays navLayout="after"
          selected={selected} onSelect={pick}
          modifiers={{
            due: day => counts.has(todayVietnam(day)),
            overdue: day => todayVietnam(day) < today && counts.has(todayVietnam(day)),
            upcoming: day => todayVietnam(day) > today && counts.has(todayVietnam(day)),
          }}
          modifiersClassNames={{
            due: "[&_button]:font-semibold [&_button]:after:absolute [&_button]:after:bottom-1 [&_button]:after:left-1/2 [&_button]:after:size-1 [&_button]:after:-translate-x-1/2 [&_button]:after:rounded-full [&_button]:after:bg-current",
            overdue: "[&_button]:bg-negative/10 [&_button]:text-negative-ink",
            upcoming: "[&_button]:bg-status-progress-soft [&_button]:text-status-progress-ink",
          }}
          labels={{
            labelNav: () => "Chuyển tháng", labelPrevious: () => "Tháng trước", labelNext: () => "Tháng sau",
            labelDayButton: (day, state) => {
              const iso = todayVietnam(day);
              return [formatCalendarDate(iso), state.today && "Hôm nay", state.due && `${counts.get(iso)} việc đến hạn`].filter(Boolean).join(", ");
            },
          }}
          formatters={{
            formatCaption: day => `Tháng ${day.getMonth() + 1}, ${day.getFullYear()}`,
            formatWeekdayName: day => day.getDay() ? `T${day.getDay() + 1}` : "CN",
          }}
          classNames={{
            month: "relative", month_caption: "flex h-10 items-center px-2 font-semibold tracking-tight",
            nav: "absolute right-0 top-0 flex", button_previous: monthButton, button_next: monthButton,
            chevron: "size-4 fill-current", month_grid: "mt-2 w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-1",
            weekday: "h-7 text-xs font-medium text-muted-foreground", day: "p-0 text-center",
            day_button: "relative h-10 w-full max-w-10 rounded-lg text-sm tabular-nums hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
            today: "[&_button]:bg-primary [&_button]:font-semibold [&_button]:text-primary-foreground [&_button:hover]:bg-primary/90",
            selected: "[&_button]:ring-2 [&_button]:ring-nav-selected [&_button]:ring-offset-1 [&_button]:ring-offset-card",
            outside: "text-muted-foreground",
          }} />
        <div className="mt-3 flex items-center justify-between border-t px-2 pt-2">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="size-2 rounded-full bg-status-progress-ink" />Có hạn việc</span>
          <Button aria-label="Về hôm nay" variant="ghost" className="h-10 text-nav-selected" onClick={() => pick(new Date(now))}>Hôm nay</Button>
        </div>
      </section>

  );
}
