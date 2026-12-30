import { isPositiveId } from "./shared/navigation";
import { parseTaskQuery, taskListHref } from "./task-navigation";
import { annualOverviewFilter, annualOverviewHref, annualListHref, isAnnualWorkQuery, readAnnualFilters } from "./annual-plan-navigation";
import { workflowWorkspaceHref, workflowWorkspaceState } from "./workflow-navigation";

const dashboardTabs = ["ai", "work", "overview", "inbox", "calendar", "quick"] as const;
export type DashboardTab = (typeof dashboardTabs)[number];
export function isDashboardTab(value: string | null): value is DashboardTab {
  return dashboardTabs.some(tab => tab === value);
}

export function dashboardSection(query: URLSearchParams, hasAssistant: boolean) {
  const desk = query.get("desk");
  if (desk === "calendar") return "calendar";
  // Liên kết cũ từ hội thoại và thông báo AI có thể chưa kèm tên tab.
  const aiLink = !desk && !query.has("view") && ["aiChat", "aiWork", "aiTask"].some(key => query.has(key));
  if (hasAssistant && (desk === "ai" || desk === "quick" || aiLink)) return "ai";
  return "work";
}

const inboxViews = ["all", "actionable", "approve", "following", "participated", "completed", "ended", "coordination", "draft"];

export function dashboardReturnHref(
  desk: DashboardTab,
  params: Pick<URLSearchParams, "get">,
) {
  const query = new URLSearchParams({ desk });
  const view = params.get("view");
  if (view && (inboxViews.includes(view) || ["execute", "sent", "blocked"].includes(view))) {
    query.set("view", view);
  }
  // Giữ bộ lọc của đường dẫn Hộp việc cũ khi mở lại tab Tổng hợp.
  const inboxView = params.get("inboxView");
  if (desk === "inbox" && inboxView && inboxViews.includes(inboxView)) query.set("inboxView", inboxView);
  for (const name of ["page", "aiChat", "aiWork"]) {
    const value = params.get(name);
    if (!value) continue;
    const positiveId = isPositiveId(value);
    if (positiveId || (name === "aiChat" && value === "new")) {
      query.set(name, value);
    }
  }
  return `/?${query}`;
}

// Hồ sơ chỉ nhận đường về Bàn làm việc đã dựng lại từ các tham số hợp lệ.
export function dashboardOrigin(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/?")) return null;
  const params = new URLSearchParams(value.slice(2));
  const desk = params.get("desk");
  return isDashboardTab(desk) ? dashboardReturnHref(desk, params) : null;
}

// Chỉ cho quay lại các trang ERP và giữ những bộ lọc khai báo ở đây.
const returnOrigins = new Map<string, { name: string; filters?: readonly string[] }>([
  ["/plans", { name: "Kế hoạch năm", filters: ["year"] }],
  ["/profile", { name: "Hồ sơ của tôi" }],
  ["/tasks/overview", { name: "Tổng quan công việc" }],
  ["/asset-management", { name: "Tài sản & vật tư", filters: ["q"] }],
  ["/assets", { name: "Tài sản", filters: ["asset", "search", "categoryId", "condition", "usage", "departmentId", "employeeId", "locationId", "page"] }],
  ["/inventory", { name: "Vật tư", filters: ["kind", "item"] }],
  ["/office-3d", { name: "Bản đồ 3D", filters: ["floor", "room", "point", "mode", "asset", "equipment"] }],
  ["/hr", { name: "Nhân sự" }],
  ["/hr/leave", { name: "Quản lý nghỉ phép", filters: ["year"] }],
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

function returnOrigin(pathname: string) {
  if (/^\/plans\/[1-9]\d*$/.test(pathname)) return { name: "kế hoạch", filters: ["item"] };
  if (/^\/workflows\/[1-9]\d*$/.test(pathname)) return { name: "hồ sơ quy trình", filters: [] };
  return returnOrigins.get(pathname);
}

export function recognizedReturnHref(value: string | string[] | null | undefined) {
  if (typeof value !== "string") return null;
  if (value.startsWith("/?")) return dashboardOrigin(value);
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
  const origin = returnOrigin(pathname);
  if (!origin) return null;
  const filters = new URLSearchParams();
  for (const key of origin.filters ?? []) {
    const filter = params.get(key);
    if (filter) filters.set(key, filter);
  }
  return filters.size ? `${pathname}?${filters}` : pathname;
}

export function safeReturnHref(value: string | string[] | undefined, fallback: "/tasks" | "/workflows" = "/tasks") {
  return recognizedReturnHref(value) ?? fallback;
}

export function annualReturnHref(raw: string | null, planId?: number) {
  if (!raw) return null;
  const [path, search] = raw.split("?", 2);
  if (planId && path === `/plans/${planId}`) return null;
  const params = new URLSearchParams(search);
  // Liên kết kế hoạch cũ quay lại danh sách công việc mà chưa có tham số source.
  if ((path === "/tasks" || path === "/tasks/department") && !params.has("source")) {
    return annualListHref(path, readAnnualFilters(Object.fromEntries(params)));
  }
  return recognizedReturnHref(raw);
}

export function returnLabel(href: string, listLabel = "Quay lại danh sách") {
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
  const origin = returnOrigin(path);
  return origin ? `Về ${origin.name}` : listLabel;
}

export function workflowDetailHref(id: number, returnHref: string) {
  const origin = safeReturnHref(returnHref, "/workflows");
  return origin === "/workflows" ? `/workflows/${id}` : `/workflows/${id}?returnTo=${encodeURIComponent(origin)}`;
}
