const startsWithMonth = /^(?:từ\s+)?tháng\s+/iu;
const monthOrRange = /^(từ\s+)?(?:tháng\s+)?(\d{1,2})(?:\s*(?:[-–—]|đến)\s*(?:tháng\s+)?(\d{1,2}))?$/iu;

export const monthsOfYear = Array.from({ length: 12 }, (_, index) => index + 1);

/** Giữ nguyên lịch dạng chữ nếu có phần không diễn giải được thành tháng. */
export function parseAnnualScheduleMonths(schedule: string | null): number[] | null {
  if (!schedule?.trim()) return null;

  const months = new Set<number>();
  for (const line of schedule.normalize("NFC").trim().split(/\r?\n/)) {
    if (!line.trim()) continue;
    // Một đầu việc nhập từ Excel có thể gộp lịch của nhiều dòng.
    const list = line.trim().replace(/^dòng\s+\d+\s*·\s*/iu, "");
    if (!startsWithMonth.test(list)) return null;

    for (const entry of list.split(/[,;]|\s+và\s+/iu)) {
      const match = monthOrRange.exec(entry.trim());
      if (!match) return null;
      const [, from, first, last] = match;
      if (from && !last) return null;
      const start = Number(first);
      const end = Number(last ?? first);
      if (start < 1 || end > 12 || end < start) return null;
      for (let month = start; month <= end; month++) months.add(month);
    }
  }
  return [...months].sort((a, b) => a - b);
}

export function annualMonthRanges(months: readonly number[]) {
  const ranges: { start: number; end: number }[] = [];
  for (const month of monthsOfYear) {
    if (!months.includes(month)) continue;
    const last = ranges.at(-1);
    if (last && month === last.end + 1) last.end = month;
    else ranges.push({ start: month, end: month });
  }
  return ranges;
}

export function annualMonthsLabel(months: readonly number[]) {
  const ranges = annualMonthRanges(months);
  return ranges.length ? "Tháng " + ranges.map(({ start, end }) => start === end ? start : `${start}–${end}`).join(", ") : "";
}

type ScheduleItem = { id: number; parentId: number | null; schedule: string | null; archived: boolean };

export function annualParentMonths(items: ReadonlyMap<number, ScheduleItem>, parentId: number | null) {
  let allowed: number[] | null = null;
  const seen = new Set<number>();
  while (parentId !== null && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = items.get(parentId);
    if (!parent) break;
    const months = parseAnnualScheduleMonths(parent.schedule);
    // Nếu nhóm trung gian chưa ghi lịch, việc con vẫn nằm trong lịch của cấp trên.
    if (months) allowed = allowed === null ? months : allowed.filter(month => months.includes(month));
    parentId = parent.parentId;
  }
  return allowed;
}

export function annualScheduleIssue(items: ReadonlyMap<number, ScheduleItem>, parentId: number | null, schedule: string | null, itemId?: number) {
  const allowed = annualParentMonths(items, parentId);
  const months = parseAnnualScheduleMonths(schedule);
  if (allowed && schedule?.trim() && !months)
    return "Hãy chọn tháng cụ thể để so sánh với lịch của mục cha.";
  if (allowed && months?.some(month => !allowed.includes(month)))
    return "Các tháng đã chọn phải nằm trong lịch của mục cha.";

  const childLimit = months ?? allowed;
  if (itemId === undefined || !childLimit) return null;
  const children = new Map<number, ScheduleItem[]>();
  for (const row of items.values()) {
    if (row.archived || row.parentId === null) continue;
    const siblings = children.get(row.parentId);
    if (siblings) siblings.push(row);
    else children.set(row.parentId, [row]);
  }
  const pending = [itemId];
  const seen = new Set<number>(pending);
  for (let i = 0; i < pending.length; i++) {
    for (const child of children.get(pending[i]) ?? []) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      if (parseAnnualScheduleMonths(child.schedule)?.some(month => !childLimit.includes(month)))
        return "Lịch mới chưa bao phủ các tháng của mục con. Hãy điều chỉnh lịch mục con trước hoặc mở rộng lịch mục cha.";
      pending.push(child.id);
    }
  }
  return null;
}
