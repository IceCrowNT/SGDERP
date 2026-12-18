import { test } from "node:test";
import assert from "node:assert/strict";
import { annualListHref, isAnnualWorkQuery } from "../../src/lib/annual-plan-navigation";
import { dashboardReturnHref, safeReturnHref, returnLabel, workflowDetailHref } from "../../src/lib/return-navigation";
import { parseTaskQuery, taskDetailHref, taskListHref } from "../../src/lib/task-navigation";
import { noticeHref, notificationReturnHref, taskNotificationHref } from "../../src/lib/notification-navigation";

test("chuông và chat mở đúng hồ sơ theo từng nguồn thông báo", () => {
  const back = "/?desk=ai&aiChat=2";
  const origin = encodeURIComponent(back);
  assert.equal(noticeHref({ source: "task", targetId: 8 }, back), back + "&aiTask=8");
  assert.equal(noticeHref({ source: "workflow", targetId: 8 }, back), "/workflows/8?returnTo=" + origin);
  assert.equal(noticeHref({ source: "contract", targetId: 8 }, back), "/contracts/8");
  assert.equal(noticeHref({ source: "paymentRequest", targetId: 8 }, back), "/accounting/requests/8");
  assert.equal(noticeHref({ source: "plan", targetId: 8, planHref: "/plans/8" }, back), "/plans/8?returnTo=" + origin);
  const item = { source: "planItem" as const, targetId: 9, planHref: "/plans/8?item=9" };
  assert.equal(noticeHref(item, back), item.planHref + "&returnTo=" + origin);
  assert.equal(noticeHref({ ...item, planHref: "//example.com" }, back), "/plans");
});

test("plan work stays in its source on drill-down, including older filtered URLs", () => {
  const from = "/tasks/department?annualYear=2027&annualState=done&annualQ= Bảo vệ &annualPage=2&lane=queue";
  assert.equal(safeReturnHref(from), annualListHref("/tasks/department", {
    year: 2027, state: "done", search: "Bảo vệ", page: 2,
  }));
  assert.equal(safeReturnHref("/tasks?source=plan"), "/tasks?source=plan");
  assert.equal(safeReturnHref("/tasks?source=plan&annualYear=foo"), "/tasks?source=plan");
  assert.equal(isAnnualWorkQuery({ status: "CHO_NHAN" }), false);
  assert.equal(isAnnualWorkQuery({ annualQ: "Bảo vệ" }), true);
});
test("task list state survives detail and standalone return URLs", () => {
  const filters = parseTaskQuery({
    tab: "doing",
    search: "Máy in HCNS",
    category: "IT",
    status: "CAN_BO_SUNG",
    overdue: "1",
    page: "2",
  });
  const list = taskListHref("/tasks", filters);
  const detail = taskListHref("/tasks", filters, 42);
  assert.equal(
    new URL(detail, "https://erp.invalid").searchParams.get("task"),
    "42",
  );
  const returned = safeReturnHref(list);
  assert.deepEqual(
    parseTaskQuery(
      Object.fromEntries(new URL(returned, "https://erp.invalid").searchParams),
    ),
    filters,
  );
  assert.equal(
    new URL(returned, "https://erp.invalid").searchParams.has("task"),
    false,
  );
});
test("query values are validated independently and department cannot be injected into personal tabs", () => {
  const f = parseTaskQuery({
    tab: "department",
    category: "NOPE",
    page: "-4",
    search: "máy in",
    status: "CHO_NHAN",
    overdue: "yes",
  });
  assert.equal(f.tab, "all");
  assert.equal(f.category, "ALL");
  assert.equal(f.page, 1);
  assert.equal(f.search, "máy in");
  assert.equal(f.status, "CHO_NHAN");
  assert.equal(f.overdue, false);
  assert.equal(parseTaskQuery({ tab: "requested" }, true).tab, "department");
});
test("detail links restore the originating dashboard tab and its recognized context", () => {
  const params = new URLSearchParams({ view: "sent", page: "2", aiChat: "19", unknown: "discard" });
  const returnHref = dashboardReturnHref("work", params);
  const detail = new URL(taskDetailHref(42, returnHref), "https://erp.invalid");
  assert.equal(detail.pathname, "/tasks/42");
  assert.equal(safeReturnHref(detail.searchParams.get("returnTo")!), "/?desk=work&view=sent&page=2&aiChat=19");
  assert.equal(safeReturnHref("/?desk=ai&aiChat=new"), "/?desk=ai&aiChat=new");
  assert.equal(safeReturnHref("/?desk=work&page=0&unused=1"), "/?desk=work");
  assert.equal(safeReturnHref("/?desk=unknown"), "/tasks");
});
test("unrecognized return destinations fall back to the personal task list", () => {
  for (const unsafe of [
    "https://evil.invalid/tasks",
    "//evil.invalid/tasks",
    "/tasks/42",
    "/tasks/department/other",
    "/tasks\\evil",
    "javascript:alert(1)",
  ])
    assert.equal(safeReturnHref(unsafe), "/tasks");
  assert.equal(
    safeReturnHref("/tasks/department?page=3&task=42&ignored=value"),
    "/tasks/department?page=3",
  );
});

test("the global bell returns to the current ERP screen and preserves recognized filters", () => {
  const from = (path: string, search = "") => notificationReturnHref(path, new URLSearchParams(search));
  assert.equal(from("/profile"), "/profile");
  assert.equal(returnLabel("/profile"), "Về Hồ sơ của tôi");
  assert.equal(from("/tasks/overview", "ignored=1"), "/tasks/overview");
  assert.equal(returnLabel("/tasks/overview"), "Về Tổng quan công việc");
  assert.equal(from("/assets", "asset=42&search=Lenovo&unrelated=x"), "/assets?asset=42&search=Lenovo");
  assert.equal(returnLabel("/assets?asset=42"), "Về Tài sản");
  assert.equal(from("/tasks/department", "page=2&search=Máy&task=7"), "/tasks/department?search=M%C3%A1y&page=2");
  assert.equal(from("/tasks/10", "returnTo=%2Fprofile"), "/profile");
  assert.equal(from("/tasks/10"), "/tasks");
  assert.equal(from("/", "view=sent&page=2"), "/?desk=work&view=sent&page=2");
  assert.equal(from("/", "aiChat=3"), "/?desk=ai&aiChat=3");
});

test("workflow detail restores the work desk, inbox, library and selected template filters", () => {
  for (const back of [
    "/?desk=work&view=following&page=2",
    "/workflows?tab=inbox",
    "/workflows?tab=documents",
    "/workflows?template=7&q=taxi&status=PUBLISHED",
  ]) {
    const detail = new URL(workflowDetailHref(9, back), "https://erp.invalid");
    assert.equal(detail.pathname, "/workflows/9");
    assert.equal(detail.searchParams.get("returnTo"), back);
    assert.equal(notificationReturnHref(detail.pathname, detail.searchParams), back);
  }
  assert.equal(workflowDetailHref(9, "/workflows"), "/workflows/9");
  assert.equal(workflowDetailHref(9, "//evil.invalid"), "/workflows/9");
  assert.equal(safeReturnHref(undefined, "/workflows"), "/workflows");
  assert.equal(safeReturnHref("/workflows?tab=inbox&template=7&unknown=1"), "/workflows?tab=inbox");
  assert.equal(safeReturnHref("/workflows?template=1e3&tab=hack"), "/workflows");
  assert.equal(returnLabel("/workflows?template=5"), "Về Mẫu quy trình");
});

test("AI notification links keep the conversation, replace the previous panel and open the current ticket", () => {
  assert.equal(taskNotificationHref(8, "/?desk=ai&aiChat=12&aiWork=5&aiTask=3"), "/?desk=ai&aiChat=12&aiTask=8");
  assert.equal(taskNotificationHref(8, "/?desk=work"), taskDetailHref(8, "/?desk=work"));
  assert.equal(taskNotificationHref(8, "/profile"), taskDetailHref(8, "/profile"));
});

test("department visualization, drill-down and return links keep only valid filters", () => {
  assert.equal(returnLabel("/tasks/department?view=board"), "Về bảng trạng thái");
  assert.equal(returnLabel("/tasks/department?view=workload"), "Về biểu đồ theo nhân viên");
  for (const query of ["view=board&category=IT", "view=workload&search=in", "lane=queue", "assignee=42&overdue=1&page=2"]) {
    const url = new URL("/tasks/department?" + query, "https://erp.invalid");
    const filters = parseTaskQuery(Object.fromEntries(url.searchParams), true);
    const detail = taskDetailHref(9, taskListHref("/tasks/department", filters));
    const back = safeReturnHref(new URL(detail, url).searchParams.get("returnTo")!);
    assert.deepEqual(parseTaskQuery(Object.fromEntries(new URL(back, url).searchParams), true), filters);
  }
  assert.equal(safeReturnHref("/tasks?assignee=42&view=workload&lane=queue"), "/tasks");
  assert.equal(safeReturnHref("/tasks/department?lane=queue&managed=1"), "/tasks/department?lane=queue&managed=1");
  assert.equal(safeReturnHref("/tasks?managed=1"), "/tasks");
  assert.equal(safeReturnHref("/tasks/department?assignee=-2&lane=invalid&view=other"), "/tasks/department");
});
