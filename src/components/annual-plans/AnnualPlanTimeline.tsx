import { annualMonthRanges, annualMonthsLabel, monthsOfYear, parseAnnualScheduleMonths } from "@/lib/annual-plan-schedule";
import { dueLabel } from "./AnnualPlanDisplay";

export function AnnualTimelineHeading({ year }: { year: number }) {
  return <div>
    <span>Lịch theo tháng · {year}</span>
    <div aria-hidden="true" className="mt-1 grid grid-cols-12 text-center font-normal tabular-nums">
      {monthsOfYear.map(month => <span key={month}>{month}</span>)}
    </div>
  </div>;
}

export function AnnualPlanTimeline({ schedule, due, year }: { schedule: string | null; due: string | null; year: number }) {
  const months = parseAnnualScheduleMonths(schedule);
  const ranges = annualMonthRanges(months ?? []);
  const scheduleLabel = months ? annualMonthsLabel(months) : schedule?.trim();
  const dueMonth = due && Number(due.slice(0, 4)) === year ? Number(due.slice(5, 7)) : null;
  if (!scheduleLabel && !due) return <span className="text-muted-foreground">—</span>;

  return <div className="min-w-0 space-y-1.5 py-1">
    {(ranges.length > 0 || dueMonth !== null) && <div aria-hidden="true" className="grid h-2 grid-cols-12 items-center rounded-full bg-muted">
      {ranges.map(({ start, end }) => <span key={start} className="row-start-1 h-2 rounded-full bg-transfer-ink"
        style={{ gridColumn: `${start} / span ${end - start + 1}` }} />)}
      {dueMonth !== null && <span className="row-start-1 z-1 size-2.5 rotate-45 justify-self-center rounded-[1px] border border-card bg-foreground"
        style={{ gridColumn: dueMonth }} />}
    </div>}
    <div className="flex flex-wrap gap-x-2 break-words text-xs leading-5 text-muted-foreground">
      {scheduleLabel && <span className="min-w-0 [overflow-wrap:anywhere]">{scheduleLabel}</span>}
      {due && <span className="whitespace-nowrap font-medium text-foreground">Hạn {dueLabel(due)}</span>}
    </div>
  </div>;
}
