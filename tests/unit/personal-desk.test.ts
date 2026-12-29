import { test } from "node:test";
import assert from "node:assert/strict";
import type { PersonalDesk } from "../../src/actions/personal-desk";
import { deskItems, greetingAt, groupBySource, groupedDeskRows, urgentItems } from "../../src/components/layout/personal-desk";

const now = Date.parse("2026-12-23T09:00:00+07:00");
const back = "/?desk=inbox&inboxView=actionable&aiChat=8";
const initial: PersonalDesk = {
  view: "actionable", current: 1, pages: 1, available: true, now, total: 0, annualTotal: 0,
  workflow: true, canCreate: true, filters: [], rows: [],
};
const record = { id: 12, title: "Hồ sơ", steps: ["Bước xử lý"], updated: now, deadline: null };

test("Lời chào dùng giờ Việt Nam kể cả khi trình duyệt thêm chữ giờ", () => {
  assert.equal(greetingAt(now), "Chào buổi sáng");
  assert.equal(greetingAt(now + 3 * 3600000), "Chào buổi chiều");
  assert.equal(greetingAt(now + 9 * 3600000), "Chào buổi tối");
});

test("Việc kế hoạch ở trang sau vẫn vào thống kê, hết hạn cuối ngày Việt Nam", () => {
  const plan = { id: 18, planId: 7, title: "Việc năm", plan: "HCNS", department: "HCNS",
    status: null, parent: null, assignee: null, needsReassignment: false, due: "2026-12-23" };
  const data: PersonalDesk = { ...initial, total: 14, annualTotal: 1, rows: [
    ...Array.from({ length: 10 }, (_, i) => ({ ...record, id: i + 1, kind: "task" as const })),
    { ...record, kind: "contract", deadline: now - 1, approval: true },
    { ...record, kind: "task", deadline: now + 1, taskType: "accept" },
    { ...record, kind: "task", id: 13, deadline: now - 1 },
    { kind: "plan", item: plan },
  ] };
  const items = deskItems(data, back);
  assert.equal(items.length, 14);
  const { late, today } = urgentItems(items, now);
  assert.deepEqual(late.map(r => r.key), ["contract-12", "task-13"]);
  assert.deepEqual(today.map(r => r.key), ["task-12", "plan-18"]);
  assert.equal(today[0].action, "accept");
  assert.equal(today[1].deadline, Date.parse("2026-12-23T16:59:59.999Z"));
  assert.equal(items[3].key, "plan-18");
  const tomorrow = Date.parse("2026-12-23T17:00:00Z");
  assert.equal(urgentItems(deskItems({ ...data, now: tomorrow }, back), tomorrow).late.length, 4);
});

test("Hồ sơ nhiều nhánh chỉ nằm trong một nhóm tác vụ, liên kết giữ đúng góc nhìn", () => {
  const items = deskItems({ ...initial, total: 4, rows: [
    { ...record, kind: "workflow", approval: true, steps: ["Duyệt", "Thực hiện"] },
    { ...record, kind: "payment", approval: false },
    { ...record, kind: "contract", approval: true },
    { ...record, kind: "task", taskType: "receive" },
  ] }, back);
  assert.deepEqual(items.map(r => r.action), ["approve", "supplement", "approve", "receive"]);
  assert.equal(groupBySource(items).length, 4);
  assert.equal(items.filter(r => r.approval).length, 2);
  for (const item of items) {
    const query = new URL(item.href, "https://erp.invalid").searchParams;
    assert.equal(query.get(item.kind === "contract" ? "back" : "returnTo"), back);
  }
});

test("Tổng hợp nhóm trước khi chia trang, xếp hồ sơ chưa có hạn sau cùng", () => {
  const rows = deskItems({ ...initial, rows: [
    ...Array.from({ length: 11 }, (_, i) => ({ ...record, kind: "workflow" as const, id: i + 1, approval: true })),
    { ...record, kind: "task", id: 12, deadline: now - 1 },
    { ...record, kind: "task", id: 13, deadline: now + 1 },
    { ...record, kind: "task", id: 14, deadline: now + 86400000 },
  ] }, back);
  const bySource = groupedDeskRows(rows, "source", now, null);
  assert.deepEqual(bySource.slice(10).map(r => r.count), [11, 11, 11, 11]);
  assert.equal(groupedDeskRows(rows, "action", now, null).filter(r => r.title === "Duyệt").length, 11);
  const byDate = groupedDeskRows(rows, "deadline", now, null);
  assert.deepEqual([...new Set(byDate.map(g => g.title))], ["Quá hạn", "Đến hạn hôm nay", "Sắp tới", "Chưa có hạn"]);
  const desc = groupedDeskRows(rows, "list", now, "desc");
  assert.deepEqual(desc.slice(0, 3).map(r => r.row.id), [14, 13, 12]);
  assert.equal(desc.at(-1)?.row.deadline, null);
  assert.equal(rows[0].id, 12);
});
