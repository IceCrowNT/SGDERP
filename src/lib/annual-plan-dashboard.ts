import type { AnnualItem } from "./annual-plan";
import { monthsOfYear, parseAnnualScheduleMonths } from "./annual-plan-schedule";

type DashboardItem = Pick<AnnualItem, "id" | "parentId" | "kind" | "archived" | "access" | "schedule" | "outcome" | "sourceNote">;

export function annualDashboard<T extends DashboardItem>(items: T[]) {
  const visible = items.filter(item => !item.archived);
  const byId = new Map(visible.map(item => [item.id, item]));
  const jobs = visible.filter(item => item.kind === "CONG_VIEC" && item.access !== "ancestor");
  const parents = new Map<number, T>();
  const groups = new Map<number | null, { group: T | null; jobs: T[] }>();
  const months = monthsOfYear.map(month => ({ month, jobs: [] as T[] }));
  let scheduled = 0;
  for (const job of jobs) {
    // Một việc chỉ thuộc nhóm gần nhất, kể cả khi có nhiều tầng nhóm và việc cha.
    let parent = job.parentId === null ? undefined : byId.get(job.parentId);
    if (parent?.kind === "CONG_VIEC") parents.set(job.id, parent);
    while (parent && parent.kind !== "NHOM") {
      parent = parent.parentId === null ? undefined : byId.get(parent.parentId);
    }
    const key = parent?.id ?? null;
    const bucket = groups.get(key) ?? { group: parent ?? null, jobs: [] };
    bucket.jobs.push(job);
    groups.set(key, bucket);
    // Không suy lịch cho việc con từ thanh của cha, cũng không dùng tháng làm hạn ngày.
    const planned = job.access === "full" ? parseAnnualScheduleMonths(job.schedule) : null;
    if (planned?.length) {
      scheduled++;
      for (const month of planned) months[month - 1].jobs.push(job);
    }
  }
  return {
    jobs, groups: [...groups.values()], months, scheduled, parents,
    readable: jobs.filter(item => item.access === "full").length,
    results: jobs.filter(item => item.access === "full" && item.outcome?.trim()).length,
    notes: visible.filter(item => item.access === "full" && item.sourceNote?.trim()),
  };
}
