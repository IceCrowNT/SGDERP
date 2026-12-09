import assert from "node:assert/strict";
import { test } from "node:test";
import { deskInbox } from "../../src/components/tasks/desk-inbox";
import type { AnnualResult, AnnualWorkList } from "../../src/lib/annual-plan";
import type { DashboardInbox } from "../../src/lib/dashboard-inbox";

function ticketPage(total: number, page: number, available = true): DashboardInbox {
  const pages = Math.max(1, Math.ceil(total / 10));
  const current = Math.min(page, pages);
  const offset = (current - 1) * 10;
  return {
    filters: [{ key: "actionable", title: "Cần tôi xử lý", count: total },
      { key: "following", title: "Tôi đang theo dõi", count: 0 }],
    view: "actionable", current, pages, total, available, canCreate: false, workflow: false, now: 1,
    rows: Array.from({ length: Math.min(10, total - offset) }, (_, i) => ({
      id: offset + i + 1, kind: "task", title: "Ticket", deadline: null, steps: [], updated: 1,
    })),
  };
}
function planPage(total: number, page: number): AnnualResult<AnnualWorkList> {
  const offset = 25 * (page - 1);
  return { success: true, data: { page, pageSize: 25, total,
    rows: Array.from({ length: Math.min(25, Math.max(0, total - offset)) }, (_, i) => ({
      id: offset + i + 1, title: "Việc năm", planId: 1, plan: "HCNS", parent: null, department: "HCNS",
      assignee: "A", status: null, due: null, needsReassignment: false,
    })) } };
}
test("every item appears once across mixed and annual page boundaries", async () => {
  const keys: string[] = [];
  const all = 12 + 74;
  for (let page = 1; page <= Math.ceil(all / 10); page++) {
    const value = await deskInbox(ticketPage(12, page), planPage(74, 1), String(page), async p => planPage(74, p));
    assert.equal(value.total, all);
    assert.equal(value.filters[0].count, all);
    assert.equal(value.rows.length, Math.min(10, all - (page - 1) * 10));
    for (const row of value.rows) keys.push(row.kind === "plan" ? "plan-" + row.item.id : "ticket-" + row.id);
  }
  assert.deepEqual(keys, [...Array.from({ length: 12 }, (_, i) => "ticket-" + (i + 1)),
    ...Array.from({ length: 74 }, (_, i) => "plan-" + (i + 1))]);
});
test("annual-only accounts see their queue and out-of-range links open its final page", async () => {
  const value = await deskInbox(ticketPage(0, 400, false), planPage(59, 1), "400", async p => planPage(59, p));
  assert.equal(value.available, true);
  assert.deepEqual(value.filters.map(f => f.key), ["actionable"]);
  assert.equal(value.current, 6);
  assert.equal(value.rows.length, 9);
});
test("read-only accounts keep their ticket count and annual failures surface separately", async () => {
  const inbox = ticketPage(4, 1);
  const neverLoad = () => { throw new Error("unexpected read"); };
  assert.deepEqual((await deskInbox(inbox, null, "1", neverLoad)).rows, inbox.rows);
  const value = await deskInbox(inbox, { success: false, message: "Chưa tải được" }, "1", neverLoad);
  assert.equal(value.annualError, "Chưa tải được");
  assert.equal(value.rows.length, 4);
  const following = await deskInbox({ ...inbox, view: "following" }, planPage(20, 1), "1", neverLoad);
  assert.equal(following.rows.length, 4);
  assert.equal(following.total, 4);
});
