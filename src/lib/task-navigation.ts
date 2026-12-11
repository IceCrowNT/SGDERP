import { TaskListSchema } from "./support-task";
import { annualWorkFilters, type AnnualWorkFilters } from "./annual-plan";
import type { z } from "zod";
export type TaskFilters = z.infer<typeof TaskListSchema>;
export type TaskSearchParams = Record<string, string | string[] | undefined>;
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

export function isAnnualWorkQuery(params: TaskSearchParams) {
  if (params.source === "ticket") return false;
  return params.source === "plan" || annualFilterKeys.some(key => typeof params[key] === "string");
}

export function readAnnualFilters(query: TaskSearchParams): AnnualWorkFilters {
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

/** Whitelist query fields; URLs are navigation state, never trusted action input. */
export function parseTaskQuery(
  params: TaskSearchParams,
  department = false,
): TaskFilters {
  const scalar = (key: string) =>
    typeof params[key] === "string" ? params[key] : undefined;
  const field = <K extends keyof TaskFilters>(
    key: K,
    value: unknown,
  ): TaskFilters[K] => {
    const result = TaskListSchema.shape[key].safeParse(value);
    return (
      result.success ? result.data : TaskListSchema.shape[key].parse(undefined)
    ) as TaskFilters[K];
  };
  const tab = field("tab", scalar("tab"));
  return {
    tab: department ? "department" : tab === "department" ? "all" : tab,
    view: department ? field("view", scalar("view")) : "list",
    lane: department ? field("lane", scalar("lane")) : undefined,
    managed: department && scalar("managed") === "1" ? true : undefined,
    assignee: department ? field("assignee", Number(scalar("assignee"))) : undefined,
    search: field("search", scalar("search")),
    category: field("category", scalar("category")),
    status: field("status", scalar("status")),
    overdue: scalar("overdue") === "1",
    page: field("page", scalar("page") ? Number(scalar("page")) : undefined),
  };
}
export function taskListHref(
  path: "/tasks" | "/tasks/department",
  filters: TaskFilters,
  task?: number,
) {
  const query = new URLSearchParams();
  if (filters.tab !== "all" && filters.tab !== "department")
    query.set("tab", filters.tab);
  if (path === "/tasks/department") {
    if (filters.view !== "list") query.set("view", filters.view);
    if (filters.lane) query.set("lane", filters.lane);
    if (filters.managed) query.set("managed", "1");
    if (filters.assignee) query.set("assignee", String(filters.assignee));
  }
  if (filters.search) query.set("search", filters.search);
  if (filters.category !== "ALL") query.set("category", filters.category);
  if (filters.status !== "ALL") query.set("status", filters.status);
  if (filters.overdue) query.set("overdue", "1");
  if (filters.page > 1) query.set("page", String(filters.page));
  if (task && Number.isSafeInteger(task) && task > 0)
    query.set("task", String(task));
  return path + (query.size ? `?${query}` : "");
}
export function dashboardTaskReturnHref(
  desk: "work" | "ai",
  params: Pick<URLSearchParams, "get">,
) {
  const query = new URLSearchParams({ desk });
  const view = params.get("view");
  if (view && ["actionable", "following", "coordination", "approve", "execute", "draft", "sent", "ended", "blocked"].includes(view)) {
    query.set("view", view);
  }
  for (const name of ["page", "aiChat", "aiWork"]) {
    const value = params.get(name);
    if (!value) continue;
    const positiveId = /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
    if (positiveId || (name === "aiChat" && value === "new")) {
      query.set(name, value);
    }
  }
  return `/?${query}`;
}

// Only ERP screens and their navigation filters can be a destination from a ticket.
const notificationOrigins = new Map<string, { name: string; filters?: readonly string[] }>([
  ["/plans", { name: "Kế hoạch năm", filters: ["year"] }],
  ["/profile", { name: "Hồ sơ của tôi" }],
  ["/tasks/overview", { name: "Tổng quan công việc" }],
  ["/asset-management", { name: "Tài sản & vật tư", filters: ["q"] }],
  ["/assets", { name: "Tài sản", filters: ["asset", "search", "categoryId", "condition", "usage", "departmentId", "employeeId", "locationId", "page"] }],
  ["/inventory", { name: "Vật tư", filters: ["kind", "item"] }],
  ["/office-3d", { name: "Bản đồ 3D", filters: ["floor", "room", "point", "mode", "asset", "equipment"] }],
  ["/hr", { name: "Nhân sự" }],
  ["/employees", { name: "Hồ sơ nhân sự", filters: ["search", "status", "departmentId", "roleId"] }],
  ["/departments", { name: "Cơ cấu phòng ban" }],
  ["/accounts", { name: "Tài khoản đăng nhập", filters: ["search"] }],
  ["/roles", { name: "Phân quyền vai trò", filters: ["account"] }],
  ["/locations", { name: "Vị trí & không gian" }],
  ["/audit-logs", { name: "Nhật ký hoạt động", filters: ["page", "search", "module", "period"] }],
  ["/system", { name: "Quản trị hệ thống" }],
  ["/settings", { name: "Cài đặt chung" }],
  ["/settings/ai", { name: "Cài đặt AI" }],
  ["/workflows", { name: "Quy trình" }],
]);

function notificationOrigin(pathname: string) {
  if (/^\/plans\/[1-9]\d*$/.test(pathname)) return { name: "kế hoạch", filters: ["item"] };
  if (/^\/workflows\/[1-9]\d*$/.test(pathname)) return { name: "hồ sơ quy trình", filters: [] };
  return notificationOrigins.get(pathname);
}

const workflowTabs = ["mine", "inbox", "all", "templates", "documents"] as const;
type WorkflowTab = (typeof workflowTabs)[number];
const catalogStatuses = ["ALL", "PUBLISHED", "DRAFT", "RETIRED"] as const;
export type WorkflowCatalogFilter = { query: string; status: (typeof catalogStatuses)[number] };

export function workflowWorkspaceState(params: Pick<URLSearchParams, "get">) {
  const tab = workflowTabs.find(value => value === params.get("tab"));
  const template = params.get("template");
  const templateId = (!tab || tab === "templates") && template && /^[1-9]\d*$/.test(template) && Number.isSafeInteger(Number(template))
    ? Number(template) : undefined;
  const catalog = tab === "templates" || templateId ? {
    query: params.get("q") ?? "",
    status: catalogStatuses.find(status => status === params.get("status")) ?? "ALL",
  } satisfies WorkflowCatalogFilter : undefined;
  return { tab, templateId, catalog };
}

export function workflowWorkspaceHref(tab?: WorkflowTab, templateId?: number, catalog?: WorkflowCatalogFilter) {
  const params = new URLSearchParams();
  if ((!tab || tab === "templates") && templateId && Number.isSafeInteger(templateId) && templateId > 0) {
    params.set("template", String(templateId));
  } else if (tab) {
    params.set("tab", tab);
  }
  if (catalog && (tab === "templates" || params.has("template"))) {
    if (catalog.query) params.set("q", catalog.query);
    if (catalog.status !== "ALL") params.set("status", catalog.status);
  }
  return params.size ? `/workflows?${params}` : "/workflows";
}

function recognizedReturnHref(value: string | string[] | null | undefined) {
  if (typeof value !== "string") return null;
  if (value.startsWith("/?")) {
    const params = new URLSearchParams(value.slice(2));
    const desk = params.get("desk");
    if (desk === "work" || desk === "ai") return dashboardTaskReturnHref(desk, params);
  }
  const queryStart = value.indexOf("?");
  const pathname = queryStart < 0 ? value : value.slice(0, queryStart);
  const params = new URLSearchParams(queryStart < 0 ? "" : value.slice(queryStart + 1));
  if (pathname === "/plans") {
    const year = Number(params.get("year"));
    return Number.isInteger(year) && year >= 1900 && year <= 2200
      ? annualOverviewHref(year, annualOverviewFilter(params.get("view")), params.get("q") ?? "", Number(params.get("planId")))
      : "/plans";
  }
  if (pathname === "/tasks" || pathname === "/tasks/department") {
    const filters = Object.fromEntries(params);
    if (isAnnualWorkQuery(filters)) return annualListHref(pathname, readAnnualFilters(filters));
    return taskListHref(pathname, parseTaskQuery(filters, pathname === "/tasks/department"));
  }
  if (pathname === "/workflows") {
    const { tab, templateId, catalog } = workflowWorkspaceState(params);
    return workflowWorkspaceHref(tab, templateId, catalog);
  }
  const origin = notificationOrigin(pathname);
  if (!origin) return null;
  const filters = new URLSearchParams();
  for (const key of origin.filters ?? []) {
    const filter = params.get(key);
    if (filter) filters.set(key, filter);
  }
  return filters.size ? `${pathname}?${filters}` : pathname;
}

export function taskReturnHref(value: string | string[] | undefined, fallback: "/tasks" | "/workflows" = "/tasks") {
  return recognizedReturnHref(value) ?? fallback;
}

export function annualReturnHref(raw: string | null, planId?: number) {
  if (!raw) return null;
  const [path, search] = raw.split("?", 2);
  if (planId && path === `/plans/${planId}`) return null;
  const params = new URLSearchParams(search);
  // Before the source switch, annual rows linked back to a task list with no source marker.
  if ((path === "/tasks" || path === "/tasks/department") && !params.has("source")) {
    return annualListHref(path, readAnnualFilters(Object.fromEntries(params)));
  }
  return recognizedReturnHref(raw);
}

export function annualNotificationHref(target: string, returnHref: string) {
  // The account bell receives either a plan or a single item within that plan.
  if (!/^\/plans\/[1-9]\d*(?:\?item=[1-9]\d*)?$/.test(target)) return "/plans";
  const origin = recognizedReturnHref(returnHref);
  if (!origin) return target;
  const [path, search] = origin.split("?", 2);
  if (path === target.split("?")[0]) return target;
  const params = new URLSearchParams(search);
  // Mark new ticket-origin links so they can be distinguished from legacy annual links.
  if ((path === "/tasks" || path === "/tasks/department") && !params.has("source")) params.set("source", "ticket");
  const back = params.size ? path + "?" + params : path;
  return target + (target.includes("?") ? "&" : "?") + new URLSearchParams({ returnTo: back });
}

export function taskNotificationReturnHref(pathname: string, params: URLSearchParams) {
  if (pathname === "/") {
    const desk = params.get("desk");
    return dashboardTaskReturnHref(desk === "work" || (!desk && params.has("view")) ? "work" : "ai", params);
  }
  // While reading one task, keep its original destination when another notice arrives.
  if (/^\/tasks\/[1-9]\d*$/.test(pathname)) return taskReturnHref(params.get("returnTo") ?? undefined);
  if (/^\/workflows\/[1-9]\d*$/.test(pathname)) return taskReturnHref(params.get("returnTo") ?? undefined, "/workflows");
  if (/^\/plans\/[1-9]\d*$/.test(pathname) && params.has("returnTo")) {
    const origin = annualReturnHref(params.get("returnTo"), Number(pathname.slice("/plans/".length)));
    if (origin) return origin;
  }
  return taskReturnHref(params.size ? `${pathname}?${params}` : pathname);
}

export function taskReturnLabel(href: string, listLabel = "Quay lại danh sách") {
  if (href.startsWith("/?")) return "Về Bàn làm việc";
  const [path, query] = href.split("?");
  if (path === "/workflows" && query) {
    const { tab, templateId } = workflowWorkspaceState(new URLSearchParams(query));
    if (templateId || tab === "templates") return "Về Mẫu quy trình";
    if (tab === "documents") return "Về Kho tài liệu quy trình";
    if (tab === "inbox") return "Về hồ sơ chờ tôi xử lý";
    if (tab === "all") return "Về danh sách điều phối";
    if (tab === "mine") return "Về hồ sơ tôi gửi";
  }
  if (path === "/tasks/department") {
    const view = new URLSearchParams(query).get("view");
    if (view === "board") return "Về bảng trạng thái";
    if (view === "workload") return "Về biểu đồ theo nhân viên";
  }
  const origin = notificationOrigin(path);
  return origin ? `Về ${origin.name}` : listLabel;
}

export function taskDetailHref(id: number, returnHref: string) {
  return `/tasks/${id}?returnTo=${encodeURIComponent(returnHref)}`;
}

export function workflowDetailHref(id: number, returnHref: string) {
  const origin = taskReturnHref(returnHref, "/workflows");
  return origin === "/workflows" ? `/workflows/${id}` : `/workflows/${id}?returnTo=${encodeURIComponent(origin)}`;
}

/** Open in the live ticket panel when the user is working in the AI chat. */
export function taskNotificationHref(id: number, returnHref: string) {
  const origin = taskReturnHref(returnHref);
  if (origin.startsWith("/?")) {
    const query = new URLSearchParams(origin.slice(2));
    if (query.get("desk") === "ai") {
      query.delete("aiWork");
      query.set("aiTask", String(id));
      return `/?${query}`;
    }
  }
  return taskDetailHref(id, origin);
}
