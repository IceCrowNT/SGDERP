import { contractReportPath } from "./contract-link";
import { taskDetailHref } from "./task-navigation";
import { annualReturnHref, dashboardOrigin, dashboardReturnHref, isDashboardTab, recognizedReturnHref, safeReturnHref, workflowDetailHref } from "./return-navigation";

type NoticeDestination =
  | { source: "task" | "workflow" | "paymentRequest"; targetId: number }
  | { source: "contract"; targetId: number; reportId?: number | null }
  | { source: "plan" | "planItem"; targetId: number; planHref: string };

// Giữ nguyên liên kết trong chat và thẻ cũ. Bốn thẻ cá nhân cần mở lại đúng góc nhìn.
function personalNoticeHref(target: string, returnHref: string, key: "back" | "returnTo") {
  const origin = dashboardOrigin(returnHref);
  if (!origin || origin.startsWith("/?desk=ai") || origin.startsWith("/?desk=work")) return target;
  return target + (target.includes("?") ? "&" : "?") + new URLSearchParams({ [key]: origin });
}

// Chuông và khung chat cùng mở đúng hồ sơ đã được phép đọc.
export function noticeHref(notice: NoticeDestination, returnHref: string) {
  switch (notice.source) {
    case "plan":
    case "planItem":
      return annualNotificationHref(notice.planHref, returnHref);
    case "contract": {
      const target = notice.reportId ? contractReportPath(notice.targetId, notice.reportId) : `/contracts/${notice.targetId}`;
      return personalNoticeHref(target, returnHref, "back");
    }
    case "paymentRequest":
      return personalNoticeHref(`/accounting/requests/${notice.targetId}`, returnHref, "returnTo");
    case "workflow":
      return workflowDetailHref(notice.targetId, returnHref);
    case "task":
      return taskNotificationHref(notice.targetId, returnHref);
  }
}

export function annualNotificationHref(target: string, returnHref: string) {
  // Chuông có thể mở cả kế hoạch hoặc một mục trong kế hoạch.
  if (!/^\/plans\/[1-9]\d*(?:\?item=[1-9]\d*)?$/.test(target)) return "/plans";
  const origin = recognizedReturnHref(returnHref);
  if (!origin) return target;
  const [path, search] = origin.split("?", 2);
  if (path === target.split("?")[0]) return target;
  const params = new URLSearchParams(search);
  // Phân biệt đường quay lại phiếu giao việc với liên kết kế hoạch cũ.
  if ((path === "/tasks" || path === "/tasks/department") && !params.has("source")) params.set("source", "ticket");
  const back = params.size ? path + "?" + params : path;
  return target + (target.includes("?") ? "&" : "?") + new URLSearchParams({ returnTo: back });
}

export function notificationReturnHref(pathname: string, params: URLSearchParams) {
  if (pathname === "/") {
    const desk = params.get("desk");
    const fallback = !desk && params.has("view") ? "work" : "ai";
    return dashboardReturnHref(isDashboardTab(desk) ? desk : fallback, params);
  }
  // Mở nhiều thông báo liên tiếp vẫn quay lại đúng danh sách ban đầu.
  if (/^\/tasks\/[1-9]\d*$/.test(pathname)) return safeReturnHref(params.get("returnTo") ?? undefined);
  if (/^\/workflows\/[1-9]\d*$/.test(pathname)) return safeReturnHref(params.get("returnTo") ?? undefined, "/workflows");
  if (/^\/(contracts|accounting\/requests)\/[1-9]\d*$/.test(pathname)) {
    const origin = dashboardOrigin(params.get(pathname.startsWith("/contracts/") ? "back" : "returnTo"));
    if (origin) return origin;
  }
  if (/^\/plans\/[1-9]\d*$/.test(pathname) && params.has("returnTo")) {
    const origin = annualReturnHref(params.get("returnTo"), Number(pathname.slice("/plans/".length)));
    if (origin) return origin;
  }
  return safeReturnHref(params.size ? `${pathname}?${params}` : pathname);
}

/** Khi đang trò chuyện, mở phiếu ngay trong khung chat hiện tại. */
export function taskNotificationHref(id: number, returnHref: string) {
  const origin = safeReturnHref(returnHref);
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
