import { test } from "node:test";
import assert from "node:assert/strict";
import { getVisibleMenuGroups, matchesRoute, getPageContext, menuGroups } from "../../src/components/layout/Sidebar";
import { workIcons } from "../../src/components/layout/NavigationIcon";
import type { DeskInbox } from "../../src/components/tasks/desk-inbox";
import { annualNotificationHref, noticeHref, notificationReturnHref } from "../../src/lib/notification-navigation";
import { annualReturnHref, dashboardOrigin, dashboardReturnHref, dashboardSection, isDashboardTab, recognizedReturnHref, returnLabel } from "../../src/lib/return-navigation";
import { contractBackHref } from "../../src/lib/validations/contract";
import { systemAccess } from "../../src/lib/system-access";
import type { SessionUser } from "../../src/lib/auth";

const base: SessionUser = { userId: 1, username: "test", fullName: "Test", employeeCode: "", companyId: 1, roleCodes: [], permissions: {} };
const paths = (session: SessionUser) => getVisibleMenuGroups(session).flatMap(g => g.items.map(i => i.href));
const permissionGatedPaths = (session: SessionUser) => paths(session).filter(path => !path.startsWith("/demo/") && !["/accounting/requests", "/accounting/suppliers"].includes(path));

test("Bàn làm việc mở Tổng hợp và giữ liên kết tới lịch, hội thoại và hồ sơ", () => {
  for (const query of ["", "desk=work&aiChat=1", "desk=overview", "desk=inbox", "desk=unknown", "view=draft&aiChat=1"]) {
    assert.equal(dashboardSection(new URLSearchParams(query), true), "work", query);
  }
  for (const query of ["desk=ai", "desk=quick", "aiChat=new", "aiChat=2", "aiWork=8", "aiTask=9"]) {
    assert.equal(dashboardSection(new URLSearchParams(query), true), "ai", query);
    assert.equal(dashboardSection(new URLSearchParams(query), false), "work", query);
  }
  for (const hasAssistant of [true, false]) {
    assert.equal(dashboardSection(new URLSearchParams(), hasAssistant), "work");
    assert.equal(dashboardSection(new URLSearchParams("desk=calendar&aiChat=1"), hasAssistant), "calendar");
  }
});

test("each inbox source uses the icon and tone of its own menu entry", () => {
  const destinations = {
    task: "/tasks", workflow: "/workflows", contract: "/contracts", payment: "/accounting/requests", plan: "/plans",
  } satisfies Record<DeskInbox["rows"][number]["kind"], string>;
  for (const kind of Object.keys(destinations) as (keyof typeof destinations)[]) {
    const href = destinations[kind];
    const group = menuGroups.find(g => g.items.some(item => item.href === href));
    assert.ok(group, href);
    assert.equal(workIcons[kind].icon, group.items.find(item => item.href === href)?.icon, href);
    assert.equal(workIcons[kind].tone, group.tone, href);
  }
});

test("finance is visible while the customer and project prototypes keep their direct links", () => {
  const groups = getVisibleMenuGroups(base).map(group => [group.title, group.items.map(item => item.href)]);
  assert.deepEqual(groups, [
    ["Tài chính", ["/demo/ke-toan", "/accounting/requests", "/accounting/suppliers"]],
  ]);
  assert.equal(getPageContext("/accounting/requests/new"), "Tài chính");
  assert.equal(getPageContext("/demo/bql/du-an"), "Dự án");
  assert.equal(getPageContext("/demo/kinh-doanh/khach-hang"), "Khách hàng");
  assert.deepEqual(getVisibleMenuGroups(null), []);
});

test("a role label alone does not expose permission-gated sections", () => {
  assert.deepEqual(permissionGatedPaths({ ...base, roleCodes: ["ADMIN"] }), []);
});
test("space navigation is independent of HR permissions", () => {
  assert.deepEqual(permissionGatedPaths({ ...base, permissions: { LOCATIONS: "VIEW" } }), ["/office-3d", "/system", "/locations"]);
  const groups = getVisibleMenuGroups({ ...base, permissions: { LOCATIONS: "VIEW" } });
  assert.deepEqual(groups.filter(g => !g.href?.startsWith("/demo/")).map(g => g.id), ["building", "system"]);
  assert.equal(getPageContext("/office-3d"), "Bản đồ 3D");
  assert.equal(getPageContext("/locations"), "Quản trị hệ thống");
  assert.deepEqual(permissionGatedPaths({ ...base, permissions: { HR: "MANAGE" } }), ["/hr", "/employees", "/departments"]);
});
test("account administration and AI settings preserve their specific grants", () => {
  assert.deepEqual(permissionGatedPaths({ ...base, permissions: { ACCOUNTS: "VIEW" } }), []);
  assert.deepEqual(permissionGatedPaths({ ...base, permissions: { ACCOUNTS: "MANAGE" } }), ["/system", "/accounts"]);
  assert.deepEqual(permissionGatedPaths({ ...base, aiActions: ["MANAGE_CONNECTIONS"] }), ["/system", "/settings/ai"]);
});
test("password change gate hides business navigation", () => {
  assert.deepEqual(paths({ ...base, mustChangePassword: true, permissions: { LOCATIONS: "MANAGE", HR: "MANAGE", ACCOUNTS: "MANAGE" }, aiActions: ["MANAGE_CONNECTIONS"] }), []);
});
test("active routes respect URL segment boundaries", () => {
  assert.equal(matchesRoute("/settings/ai", "/settings"), true);
  assert.equal(matchesRoute("/settings-other", "/settings"), false);
  assert.equal(matchesRoute("/locations", "/"), false);
});

test("task, plan and workflow menus follow their own destinations and grants", () => {
  const plans: SessionUser = { ...base, annualPlanActions: ["VIEW"] };
  const tickets: SessionUser = { ...base, taskActions: ["VIEW"] };
  const both: SessionUser = { ...plans, taskActions: tickets.taskActions };
  for (const session of [plans, tickets, both]) {
    const work = getVisibleMenuGroups(session).find(group => group.id === "tasks");
    assert.ok(work);
    assert.equal(work.href, "/tasks/overview");
    assert.deepEqual(work.items.map(item => item.href), ["/tasks/overview", "/tasks", "/tasks/department"]);
  }
  const planPaths = getVisibleMenuGroups(plans).find(group => group.id === "annual-plans")?.items.map(item => item.href);
  assert.deepEqual(planPaths, ["/plans"]);
  assert.ok(!paths(tickets).includes("/plans"));
  assert.ok(!paths(both).includes("/workflows"));
  assert.deepEqual(permissionGatedPaths({ ...base, permissions: { WORKFLOW: "VIEW" } }), ["/workflows"]);
  assert.equal(getPageContext("/plans/123"), "Kế hoạch năm");
  assert.equal(getPageContext("/tasks/department"), "Công việc");
  assert.equal(getPageContext("/workflows/123"), "Quy trình");
});

test("annual item back links restore the originating work view and pagination", () => {
  assert.equal(annualReturnHref("/?desk=work&view=actionable&page=3&other=drop"), "/?desk=work&view=actionable&page=3");
  assert.equal(annualReturnHref("/?desk=work&view=unknown&page=0"), "/?desk=work");
  assert.equal(annualReturnHref("/tasks/department?annualYear=2026&annualPage=2"), "/tasks/department?source=plan&annualYear=2026&annualPage=2");
  assert.equal(annualReturnHref("/tasks"), "/tasks?source=plan");
  assert.equal(annualReturnHref("/plans?year=2026&view=overdue&q=HCNS&other=drop"), "/plans?year=2026&view=overdue&q=HCNS");
  assert.equal(annualReturnHref("/plans?year=2026&view=overdue&planId=-2"), "/plans?year=2026&view=overdue");
  assert.equal(annualReturnHref("/plans?year=2026&view=pending&planId=12"), "/plans?year=2026&view=pending");
  for (const other of [null, "/", "/?desk=unknown", "/tasks/other", "//example.org/?desk=work"]) {
    assert.equal(annualReturnHref(other), null);
  }
});

test("Bốn tab và hai đường dẫn cũ giữ hội thoại, bộ lọc và trang khi trở về Bàn làm việc", () => {
  for (const tab of ["ai", "work", "overview", "inbox", "calendar", "quick"]) {
    assert.ok(isDashboardTab(tab));
    const params = new URLSearchParams({ desk: tab, view: "sent", inboxView: "approve", page: "2", aiChat: "new", aiWork: "8", other: "no" });
    const expected = `/?desk=${tab}&view=sent${tab === "inbox" ? "&inboxView=approve" : ""}&page=2&aiChat=new&aiWork=8`;
    assert.equal(dashboardReturnHref(tab, params), expected);
    assert.equal(recognizedReturnHref("/?" + params), expected);
    assert.equal(notificationReturnHref("/", params), expected);
    assert.equal(returnLabel(expected), "Về Bàn làm việc");
  }
  for (const view of ["actionable", "approve", "following", "completed", "ended", "coordination", "draft"]) {
    const href = "/?desk=inbox&inboxView=" + view;
    assert.equal(dashboardOrigin(href), href);
  }
  assert.equal(dashboardOrigin("/?desk=inbox&inboxView=sent&next=other"), "/?desk=inbox");
  for (const href of [null, "/?desk=unknown", "/tasks", "//example.org/?desk=overview", ["/?desk=calendar"]]) {
    assert.equal(dashboardOrigin(href), null);
    assert.equal(contractBackHref(href), "/contracts");
  }
  assert.equal(contractBackHref("/contracts?view=pending&unexpected=x"), "/contracts?view=pending");
});

test("mở liên tiếp thông báo từ thẻ cá nhân vẫn quay lại đúng góc nhìn", () => {
  for (const back of ["/?desk=overview", "/?desk=inbox&inboxView=following", "/?desk=calendar", "/?desk=quick&aiChat=5"]) {
    for (const source of ["task", "workflow", "paymentRequest", "contract"] as const) {
      const detail = new URL(noticeHref({ source, targetId: 8 }, back), "https://erp.invalid");
      assert.equal(notificationReturnHref(detail.pathname, detail.searchParams), back);
    }
    const report = new URL(noticeHref({ source: "contract", targetId: 8, reportId: 12 }, back), "https://erp.invalid");
    assert.equal(report.searchParams.get("reportId"), "12");
    assert.equal(contractBackHref(report.searchParams.get("back")), back);
  }
});

test("opening a plan alert returns to its actual source and never links back to itself", () => {
  for (const source of [
    "/?desk=work&view=completed", "/?desk=work&view=all&page=2", "/?desk=work&view=following&page=3", "/?desk=ai&aiChat=27", "/?desk=inbox&inboxView=approve", "/?desk=calendar",
    "/workflows?tab=documents", "/workflows?template=13&q=taxi&status=PUBLISHED",
    "/plans", "/plans?year=2026&view=blocked&q=HCNS", "/plans?year=2026&view=overdue&q=HCNS&planId=12",
    "/tasks", "/tasks?tab=requested&search=HCNS&page=2",
    "/tasks/department?view=board&lane=queue", "/tasks/department?source=plan&annualState=done&annualPage=4",
    "/tasks/overview", "/plans/12?item=4",
  ]) {
    for (const target of ["/plans/30", "/plans/30?item=5"]) {
      const detail = new URL(annualNotificationHref(target, source), "https://erp.invalid");
      assert.equal(detail.pathname, "/plans/30");
      assert.equal(detail.searchParams.get("item"), target.includes("?") ? "5" : null);
      assert.equal(annualReturnHref(detail.searchParams.get("returnTo"), 30), source);
      assert.equal(notificationReturnHref(detail.pathname, detail.searchParams), source);
    }
  }
  assert.equal(annualReturnHref("/plans/30?item=3", 30), null);
  assert.equal(annualNotificationHref("/plans/30?item=5", "/plans/30?item=3"), "/plans/30?item=5");
  assert.equal(annualNotificationHref("/plans/30", "//example.org"), "/plans/30");
  assert.equal(annualNotificationHref("//example.org", "/profile"), "/plans");
  assert.equal(returnLabel("/workflows?tab=documents"), "Về Kho tài liệu quy trình");
});

test("HR overview belongs to HR and remains available to viewers", () => {
  const groups = getVisibleMenuGroups({ ...base, permissions: { HR: "VIEW" } });
  assert.equal(groups[0].href, "/hr");
  assert.equal(getPageContext("/hr"), "Nhân sự");
});


test("system overview is available only through an authorized child area", () => {
  for (const moduleCode of ["ROLES", "AUDIT", "LOCATIONS"]) {
    const groups = getVisibleMenuGroups({ ...base, permissions: { [moduleCode]: "VIEW" } });
    assert.equal(groups.find(g => g.id === "system")?.href, "/system");
    assert.ok(paths({ ...base, permissions: { [moduleCode]: "VIEW" } }).includes("/system"));
    assert.ok(!paths({ ...base, permissions: { [moduleCode]: "VIEW" } }).includes("/accounts"));
  }
  assert.equal(getPageContext("/system"), "Quản trị hệ thống");
});

test("system domains remain independent and password gate closes all of them", () => {
  assert.deepEqual(systemAccess({ ...base, permissions: { LOCATIONS: "VIEW" } }), {
    accounts: false, roles: false, locations: true, audit: false, settings: false, deadlines: false,
  });
  assert.deepEqual(systemAccess({ ...base, aiActions: ["VIEW_USAGE"] }), {
    accounts: false, roles: false, locations: false, audit: false, settings: true, deadlines: false,
  });
  assert.ok(Object.values(systemAccess({ ...base, mustChangePassword: true, permissions: { ROLES: "MANAGE", ACCOUNTS: "MANAGE" }, aiActions: ["MANAGE_CONNECTIONS"] })).every(v => !v));
});
