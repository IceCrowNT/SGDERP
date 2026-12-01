import { TaskListSchema } from "./support-task";
import type { z } from "zod";
export type TaskFilters = z.infer<typeof TaskListSchema>;
export type TaskSearchParams = Record<string, string | string[] | undefined>;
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
  ["/profile", { name: "Hồ sơ của tôi" }],
  ["/tasks/overview", { name: "Tổng quan công việc" }],
  ["/asset-management", { name: "Tài sản & vật tư", filters: ["q"] }],
  ["/assets", { name: "Tài sản", filters: ["asset", "search", "categoryId", "condition", "usage", "departmentId", "employeeId", "locationId", "page"] }],
  ["/inventory", { name: "Vật tư", filters: ["kind", "item"] }],
  ["/office-3d", { name: "Bản đồ 3D", filters: ["floor", "room", "point", "mode", "asset", "equipment"] }],
  ["/hr", { name: "Nhân sự" }],
  ["/employees", { name: "Hồ sơ nhân sự", filters: ["search", "status", "departmentId", "roleId"] }],
  ["/departments", { name: "Cơ cấu phòng ban" }],
  ["/accounts", { name: "Tài khoản đăng nhập" }],
  ["/roles", { name: "Phân quyền vai trò" }],
  ["/locations", { name: "Vị trí & không gian" }],
  ["/audit-logs", { name: "Nhật ký hoạt động", filters: ["page", "search", "module"] }],
  ["/system", { name: "Quản trị hệ thống" }],
  ["/settings", { name: "Cài đặt chung" }],
  ["/settings/ai", { name: "Cài đặt AI" }],
  ["/workflows", { name: "Quy trình" }],
]);

function notificationOrigin(pathname: string) {
  if (/^\/workflows\/[1-9]\d*$/.test(pathname)) return { name: "hồ sơ quy trình", filters: [] };
  return notificationOrigins.get(pathname);
}

export function taskReturnHref(value: string | string[] | undefined) {
  if (typeof value !== "string") return "/tasks";
  if (value.startsWith("/?")) {
    const params = new URLSearchParams(value.slice(2));
    const desk = params.get("desk");
    if (desk === "work" || desk === "ai") return dashboardTaskReturnHref(desk, params);
  }
  const queryStart = value.indexOf("?");
  const pathname = queryStart < 0 ? value : value.slice(0, queryStart);
  const params = new URLSearchParams(queryStart < 0 ? "" : value.slice(queryStart + 1));
  if (pathname === "/tasks" || pathname === "/tasks/department") {
    return taskListHref(pathname, parseTaskQuery(Object.fromEntries(params), pathname === "/tasks/department"));
  }
  const origin = notificationOrigin(pathname);
  if (!origin) return "/tasks";
  const filters = new URLSearchParams();
  for (const key of origin.filters ?? []) {
    const filter = params.get(key);
    if (filter) filters.set(key, filter);
  }
  return filters.size ? `${pathname}?${filters}` : pathname;
}

export function taskNotificationReturnHref(pathname: string, params: URLSearchParams) {
  if (pathname === "/") {
    const desk = params.get("desk");
    return dashboardTaskReturnHref(desk === "work" || (!desk && params.has("view")) ? "work" : "ai", params);
  }
  // While reading one task, keep its original destination when another notice arrives.
  if (/^\/tasks\/[1-9]\d*$/.test(pathname)) return taskReturnHref(params.get("returnTo") ?? undefined);
  return taskReturnHref(params.size ? `${pathname}?${params}` : pathname);
}

export function taskReturnLabel(href: string) {
  if (href.startsWith("/?")) return "Về Bàn làm việc";
  const [path, query] = href.split("?");
  if (path === "/tasks/department") {
    const view = new URLSearchParams(query).get("view");
    if (view === "board") return "Về bảng trạng thái";
    if (view === "workload") return "Về biểu đồ theo nhân viên";
  }
  const origin = notificationOrigin(path);
  return origin ? `Về ${origin.name}` : "Quay lại danh sách";
}

export function taskDetailHref(id: number, returnHref: string) {
  return `/tasks/${id}?returnTo=${encodeURIComponent(returnHref)}`;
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
