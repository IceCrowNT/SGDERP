import type { AnnualResult, AnnualWorkList, AnnualWorkRow } from "@/lib/annual-plan";
import type { DashboardInbox } from "@/lib/dashboard-inbox";

type PlanEntry = { kind: "plan"; item: AnnualWorkRow };
export type DeskInbox = Omit<DashboardInbox, "rows"> & {
  rows: Array<DashboardInbox["rows"][number] | PlanEntry>;
  annualTotal: number;
  annualError?: string;
};

// The source lists have independent ordering and page sizes. Keep each source in
// its original order and let the last ticket/workflow page share space with plans.
export async function deskInbox(
  inbox: DashboardInbox,
  firstAnnualPage: AnnualResult<AnnualWorkList> | null,
  requested: string | undefined,
  loadAnnualPage: (page: number) => Promise<AnnualResult<AnnualWorkList>>,
): Promise<DeskInbox> {
  const base = { ...inbox, annualTotal: 0 };
  if (!firstAnnualPage) return base;
  const filters = inbox.available ? inbox.filters : inbox.filters.filter(f => f.key === "actionable");
  const view = inbox.available ? inbox.view : "actionable";
  if (!firstAnnualPage.success) return { ...base, available: true, view, filters, annualError: firstAnnualPage.message };

  const annual = firstAnnualPage.data;
  const result = { ...base, available: true, view, annualTotal: annual.total,
    filters: filters.map(f => f.key === "actionable" ? { ...f, count: f.count + annual.total } : f) };
  if (view !== "actionable") return result;

  const pageSize = 10;
  const total = inbox.total + annual.total;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const parsed = Number(requested);
  const current = Number.isSafeInteger(parsed) ? Math.max(1, Math.min(parsed, pages)) : 1;
  const offset = (current - 1) * pageSize;
  const rows: DeskInbox["rows"] = offset < inbox.total ? [...inbox.rows] : [];
  const start = Math.max(0, offset - inbox.total);
  const end = Math.min(annual.total, start + pageSize - rows.length);
  if (start < end) {
    const first = Math.floor(start / annual.pageSize) + 1;
    const last = Math.ceil(end / annual.pageSize);
    const requests = Array.from({ length: last - first + 1 }, (_, i) =>
      first + i === annual.page ? firstAnnualPage : loadAnnualPage(first + i));
    const chunks = await Promise.all(requests);
    for (const [i, chunk] of chunks.entries()) {
      if (!chunk.success) return { ...result, current, pages, total, rows, annualError: chunk.message };
      if (chunk.data.page !== first + i) continue;
      const pageStart = (chunk.data.page - 1) * annual.pageSize;
      const items = chunk.data.rows.slice(Math.max(0, start - pageStart), end - pageStart);
      rows.push(...items.map((item): PlanEntry => ({ kind: "plan", item })));
    }
  }
  return { ...result, current, pages, total, rows };
}
