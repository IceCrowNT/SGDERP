import type { AnnualActualPeriod } from "./annual-plan";

/** All months have equal width; days share the width of their calendar month. */
export function annualDayPosition(date: string, year: number, edge: "start" | "middle" | "end") {
  const dayYear = Number(date.slice(0, 4));
  if (dayYear < year) return 0;
  if (dayYear > year) return 100;
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const offset = { start: 0, middle: 0.5, end: 1 }[edge];
  return ((month - 1 + (day - 1 + offset) / daysInMonth) / 12) * 100;
}

type TimelineMark = { kind: "bar" | "milestone"; left: number; width: number; late: boolean };

export function actualTimelineMarks(periods: AnnualActualPeriod[], year: number, today: string, due: string | null) {
  const marks: TimelineMark[] = [];
  const dueDay = due?.slice(0, 10);
  const cutoff = dueDay ? annualDayPosition(dueDay, year, "end") : 100;
  for (const period of periods) {
    if (!period.start) {
      if (period.end && Number(period.end.slice(0, 4)) === year) {
        marks.push({ kind: "milestone", left: annualDayPosition(period.end, year, "middle"), width: 0,
          late: !!dueDay && period.end > dueDay });
      }
      continue;
    }
    const lastDay = period.end ?? today;
    if (period.start > lastDay) continue;
    const left = annualDayPosition(period.start, year, "start");
    const right = annualDayPosition(lastDay, year, "end");
    const split = Math.min(right, Math.max(left, cutoff));
    if (split > left) marks.push({ kind: "bar", left, width: split - left, late: false });
    if (right > split) marks.push({ kind: "bar", left: split, width: right - split, late: true });
  }
  return marks;
}
