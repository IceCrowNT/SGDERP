import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnnualPlanTimeline } from "../../src/components/annual-plans/AnnualPlanTimeline";
import { annualActualPeriods } from "../../src/lib/annual-plan-actual";
import { actualTimelineMarks, annualDayPosition } from "../../src/lib/annual-plan-timeline";

test("uses Vietnam report dates and excludes inactive days between execution periods", () => {
  assert.deepEqual(annualActualPeriods([
    { previous: null, status: "DANG_THUC_HIEN", at: new Date("2026-01-31T17:00Z") },
    { previous: "DANG_THUC_HIEN", status: "DANG_THUC_HIEN", at: new Date("2026-02-06T10:00Z") },
    { previous: "DANG_THUC_HIEN", status: "CHUA_THUC_HIEN", at: new Date("2026-02-10T10:00Z") },
    { previous: "CHUA_THUC_HIEN", status: "DANG_THUC_HIEN", at: new Date("2026-03-03T10:00Z") },
  ], "DANG_THUC_HIEN", null), [
    { start: "2026-02-01", end: "2026-02-10" }, { start: "2026-03-03", end: null },
  ]);
});

test("a legacy status alone cannot date a start, but a recorded finish is still usable", () => {
  assert.deepEqual(annualActualPeriods([], "DANG_THUC_HIEN", null), []);
  assert.deepEqual(annualActualPeriods([], "HOAN_THANH", new Date("2026-02-28T17:00Z")), [
    { start: null, end: "2026-03-01" },
  ]);
});

test("the months keep equal widths, including leap February and the last day of the year", () => {
  assert.equal(annualDayPosition("2024-02-29", 2024, "end"), annualDayPosition("2024-03-01", 2024, "start"));
  assert.equal(annualDayPosition("2026-07-01", 2026, "start"), 50);
  assert.equal(annualDayPosition("2026-12-31", 2026, "end"), 100);
});

test("an open period follows today; the day after the deadline starts a separate late segment", () => {
  const periods = [{ start: "2026-06-01", end: null }];
  const due = "2026-06-15T00:00:00.000Z";
  const onDueDay = actualTimelineMarks(periods, 2026, "2026-06-15", due);
  const nextDay = actualTimelineMarks(periods, 2026, "2026-06-16", due);
  assert.deepEqual(nextDay[0], onDueDay[0]);
  assert.equal(onDueDay.length, 1);
  assert.equal(nextDay.length, 2);
  assert.equal(nextDay[1].left, annualDayPosition("2026-06-15", 2026, "end"));
  assert.equal(nextDay[1].late, true);
  assert.ok(nextDay[1].width > 0);
});

test("closed periods stay fixed, reopenings keep gaps, and a direct completion is a single dated dot", () => {
  const periods = [{ start: "2026-01-15", end: "2026-01-20" }, { start: null, end: "2026-03-01" }];
  const closed = actualTimelineMarks(periods, 2026, "2026-03-01", "2026-02-01");
  assert.deepEqual(closed, actualTimelineMarks(periods, 2026, "2026-12-31", "2026-02-01"));
  assert.deepEqual(closed[1], { kind: "milestone", left: annualDayPosition("2026-03-01", 2026, "middle"), width: 0, late: true });
  const reopened = actualTimelineMarks([...periods, { start: "2026-06-01", end: null }], 2026, "2026-06-01", null);
  assert.ok(reopened[2].left > reopened[1].left);
  assert.ok(reopened[2].width > 0);
});

test("clips both ends of a cross-year interval and excludes events fully outside the selected year", () => {
  const periods = [{ start: "2025-12-31", end: "2027-01-01" }];
  assert.deepEqual(actualTimelineMarks(periods, 2026, "2027-02-01", "2025-12-25"),
    [{ kind: "bar", left: 0, width: 100, late: true }]);
  assert.deepEqual(actualTimelineMarks([{ start: "2027-01-01", end: null }, { start: null, end: "2025-12-01" }],
    2026, "2026-06-01", null), []);
});

test("shows a dated actual without a plan, and turns off the actual lane for a non-operational or restricted row", () => {
  const props = { schedule: null, due: null, year: 2026, today: "2026-08-24" };
  const actualOnly = renderToStaticMarkup(createElement(AnnualPlanTimeline, { ...props, actual: [{ start: null, end: "2026-07-04" }] }));
  assert.match(actualOnly, /Hoàn thành ngày 04\/07\/2026/);
  assert.match(actualOnly, /bg-positive-mark/);
  const noHistory = renderToStaticMarkup(createElement(AnnualPlanTimeline, { ...props, schedule: "Tháng 1–12", actual: [] }));
  assert.match(noHistory, /Chưa ghi nhận thời gian thực tế/);
  assert.doesNotMatch(noHistory, /bg-positive-mark/);
  const planOnly = renderToStaticMarkup(createElement(AnnualPlanTimeline, { ...props, schedule: "Tháng 12", actual: null }));
  assert.match(planOnly, /Tháng 12/);
  assert.doesNotMatch(planOnly, /[Tt]hực tế|bg-positive-mark/);
});
