import { TaskListSchema } from "./support-task";
import type { z } from "zod";
import type { PageSearchParams } from "./shared/navigation";

export type TaskFilters = z.infer<typeof TaskListSchema>;

/** Chỉ giữ bộ lọc hợp lệ trên URL. Khi xử lý công việc, máy chủ vẫn kiểm tra đầu vào. */
export function parseTaskQuery(
  params: PageSearchParams,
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

export function taskDetailHref(id: number, returnHref: string) {
  return `/tasks/${id}?returnTo=${encodeURIComponent(returnHref)}`;
}
