import type { AnnualActualPeriod } from "@/lib/annual-plan";
import { annualMonthRanges, annualMonthsLabel, monthsOfYear, parseAnnualScheduleMonths } from "@/lib/annual-plan-schedule";
import { actualTimelineMarks, annualDayPosition } from "@/lib/annual-plan-timeline";
import { cn } from "@/lib/utils";
import { formatCalendarDate } from "@/lib/shared/date";

export function AnnualTimelineHeading({ year, actual }: { year: number; actual: boolean }) {
  return <div>
    <span>Lịch theo tháng · {year}</span>
    {actual && <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-normal">
      <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="h-1 w-3 rounded bg-chart-progress" />Kế hoạch</span>
      <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="h-1 w-3 rounded bg-positive-mark" />Thực tế</span>
      <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="h-1 w-3 rounded bg-chart-danger" />Sau hạn</span>
    </div>}
    <div aria-hidden="true" className="mt-1 grid grid-cols-12 text-center font-normal tabular-nums">
      {monthsOfYear.map(month => <span key={month}>{month}</span>)}
    </div>
  </div>;
}

function periodLabel(period: AnnualActualPeriod, today: string) {
  if (!period.start) return `Hoàn thành ngày ${formatCalendarDate(period.end)}`;
  if (!period.end) return `${formatCalendarDate(period.start)} – hôm nay (${formatCalendarDate(today)})`;
  if (period.start === period.end) return formatCalendarDate(period.start);
  return `${formatCalendarDate(period.start)} – ${formatCalendarDate(period.end)}`;
}

export function AnnualPlanTimeline({ schedule, due, year, actual, today }: {
  schedule: string | null; due: string | null; year: number; actual: AnnualActualPeriod[] | null; today: string;
}) {
  const months = parseAnnualScheduleMonths(schedule);
  const ranges = annualMonthRanges(months ?? []);
  const scheduleLabel = months ? annualMonthsLabel(months) : schedule?.trim();
  const duePosition = due && Number(due.slice(0, 4)) === year ? annualDayPosition(due, year, "middle") : null;
  const marks = actualTimelineMarks(actual ?? [], year, today, due);
  const actualLabels = actual?.map(period => periodLabel(period, today));
  const late = marks.some(mark => mark.late);
  if (!scheduleLabel && !due && !actualLabels?.length) return <span className="text-muted-foreground">—</span>;

  return <div className="min-w-0 space-y-1.5 py-1 text-xs leading-4 text-muted-foreground">
    {(ranges.length > 0 || duePosition !== null || actual !== null) && <div aria-hidden="true" className="relative grid h-1.5 grid-cols-12 items-center rounded-full bg-muted">
      {ranges.map(({ start, end }) => <span key={start} className="row-start-1 h-full rounded-full bg-chart-progress"
        style={{ gridColumn: `${start} / span ${end - start + 1}` }} />)}
      {duePosition !== null && <span className="absolute z-1 size-2 -translate-x-1/2 rotate-45 rounded-[1px] border border-card bg-foreground"
        style={{ left: `clamp(0.25rem, ${duePosition}%, calc(100% - 0.25rem))` }} />}
    </div>}
    {actual && <div aria-hidden="true" className="relative h-1.5 overflow-hidden rounded-full bg-muted" title={actualLabels?.join(" · ")}>
      {marks.map((mark, index) => <span key={index} className={cn("absolute inset-y-0", mark.late ? "bg-chart-danger" : "bg-positive-mark",
        mark.kind === "milestone" ? "size-1.5 -translate-x-1/2 rounded-full" : "min-w-px rounded-[1px]")}
        style={mark.kind === "milestone" ? { left: `clamp(0.1875rem, ${mark.left}%, calc(100% - 0.1875rem))` } :
          { left: `${mark.left}%`, width: `${mark.width}%` }} />)}
    </div>}
    {(scheduleLabel || due) && <div className="flex flex-wrap gap-x-2 break-words">
      {scheduleLabel && <span className="min-w-0 [overflow-wrap:anywhere]">{actual && "Kế hoạch · "}{scheduleLabel}</span>}
      {due && <span className="whitespace-nowrap font-medium text-foreground">Hạn {formatCalendarDate(due)}</span>}
    </div>}
    {actualLabels && <div className="flex flex-wrap items-baseline gap-x-2">
      {actualLabels.length > 1 ? <details><summary className="min-h-10 cursor-pointer content-center rounded focus-visible:outline-ring lg:min-h-6">Thực tế · {actualLabels.length} đợt</summary>
        <ul className="mt-1 space-y-1">{actualLabels.map((label, index) => <li key={index}>{label}</li>)}</ul>
      </details> : <span>{actualLabels.length ? `Thực tế · ${actualLabels[0]}` : "Chưa ghi nhận thời gian thực tế"}</span>}
      {late && <span className="font-medium text-negative-ink">Sau hạn</span>}
    </div>}
  </div>;
}
