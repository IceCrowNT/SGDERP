import { annualWorkFilters, type AnnualWorkFilters } from "./annual-plan";
import type { PageSearchParams } from "./shared/navigation";

const annualFilterKeys = ["annualYear", "annualState", "annualQ", "annualPage"] as const;

export type AnnualOverviewFilter = "all" | "pending" | "overdue" | "blocked";

export function annualOverviewFilter(value: string | null): AnnualOverviewFilter {
  return value === "pending" || value === "overdue" || value === "blocked" ? value : "all";
}

export function annualOverviewHref(year: number, view: AnnualOverviewFilter, search: string, planId?: number) {
  const params = new URLSearchParams({ year: String(year) });
  if (view !== "all") params.set("view", view);
  if (search) params.set("q", search.slice(0, 255));
  if (view === "overdue" && planId !== undefined && Number.isSafeInteger(planId) && planId > 0)
    params.set("planId", String(planId));
  return `/plans?${params}`;
}

export function isAnnualWorkQuery(params: PageSearchParams) {
  if (params.source === "ticket") return false;
  return params.source === "plan" || annualFilterKeys.some(key => typeof params[key] === "string");
}

export function readAnnualFilters(query: PageSearchParams): AnnualWorkFilters {
  const { annualYear, annualState, annualQ, annualPage } = query;
  const parsed = annualWorkFilters.safeParse({
    year: typeof annualYear === "string" && annualYear ? Number(annualYear) : undefined,
    search: typeof annualQ === "string" ? annualQ.trim() : undefined,
    state: typeof annualState === "string" ? annualState : "open",
    page: typeof annualPage === "string" && annualPage ? Number(annualPage) : 1,
  });
  return parsed.success ? parsed.data : { state: "open", page: 1 };
}

export function annualListHref(taskUrl: string, filters: AnnualWorkFilters = {}) {
  const path = taskUrl.split("?")[0] === "/tasks/department" ? "/tasks/department" : "/tasks";
  const params = new URLSearchParams({ source: "plan" });
  if (filters.year) params.set("annualYear", String(filters.year));
  if (filters.search?.trim()) params.set("annualQ", filters.search.trim());
  if (filters.state && filters.state !== "open") params.set("annualState", filters.state);
  if (filters.page && filters.page > 1) params.set("annualPage", String(filters.page));
  return path + "?" + params;
}
