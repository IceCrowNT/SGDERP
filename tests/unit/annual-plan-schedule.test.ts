import assert from "node:assert/strict";
import { test } from "node:test";
import { annualMonthsLabel, annualParentMonths, annualScheduleIssue, parseAnnualScheduleMonths } from "../../src/lib/annual-plan-schedule";

test("reads explicit months without filling gaps or counting repeated source rows twice", () => {
  assert.deepEqual(parseAnnualScheduleMonths("Tháng 12"), [12]);
  assert.deepEqual(parseAnnualScheduleMonths("Tháng 9, 3, tháng 6 và 03"), [3, 6, 9]);
  const source = "Dòng 9 · Tháng 1\r\nDòng 10 · Tháng 1, 3, 6, 10\nDòng 11 · Tháng 12";
  assert.deepEqual(parseAnnualScheduleMonths(source), [1, 3, 6, 10, 12]);
});

test("expands closed month ranges, including the interval used in the HCNS trial", () => {
  assert.deepEqual(parseAnnualScheduleMonths("Tháng 1- Tháng 12"), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(parseAnnualScheduleMonths("Từ tháng 03 đến tháng 5; tháng 7–8"), [3, 4, 5, 7, 8]);
});

test("returns null for dates, incomplete ranges, notes, invalid bounds and partially readable schedules", () => {
  for (const text of [null, "  ", "3, 6", "tháng 0", "Tháng 13", "Tháng 6–4", "Từ tháng 4",
    "Tháng 4,", "Tháng 1-3/2026", "Tháng 5 nếu có kinh phí", "Tháng 3\nTheo chỉ đạo", "Quý I"]) {
    assert.equal(parseAnnualScheduleMonths(text), null, String(text));
  }
});

test("round-trips every selection of the 12 month buttons, including gaps", () => {
  for (let mask = 0; mask < 4096; mask++) {
    const months = Array.from({ length: 12 }, (_, i) => i + 1).filter(month => mask & (1 << (month - 1)));
    assert.deepEqual(parseAnnualScheduleMonths(annualMonthsLabel(months)), months.length ? months : null);
  }
});

test("checks scheduled ancestors, moving a whole branch, and active descendants across undated groups", () => {
  const rows = [
    { id: 1, parentId: null, schedule: "Tháng 1, 3, 6", archived: false },
    { id: 2, parentId: 1, schedule: null, archived: false },
    { id: 3, parentId: 2, schedule: "Tháng 3, 6", archived: false },
    { id: 4, parentId: 1, schedule: "Tháng 12", archived: true },
    { id: 5, parentId: null, schedule: "Tháng 2–4", archived: false },
  ];
  const items = new Map(rows.map(row => [row.id, row]));
  assert.deepEqual(annualParentMonths(items, 2), [1, 3, 6]);
  assert.deepEqual(annualParentMonths(items, 3), [3, 6]);
  assert.equal(annualScheduleIssue(items, 2, null), null);
  assert.equal(annualScheduleIssue(items, 2, "Tháng 3, 6"), null);
  assert.match(annualScheduleIssue(items, 2, "Tháng 1–6")!, /lịch của mục cha/);
  assert.match(annualScheduleIssue(items, 2, "theo yêu cầu")!, /chọn tháng cụ thể/);
  assert.match(annualScheduleIssue(items, null, "Tháng 1–3", 1)!, /lịch mục con/);
  assert.match(annualScheduleIssue(items, 5, null, 2)!, /lịch mục con/);
  assert.equal(annualScheduleIssue(items, null, "Tháng 1–6", 1), null);
});
