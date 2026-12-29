import assert from "node:assert/strict";
import { test } from "node:test";
import { annualDashboard } from "../../src/lib/annual-plan-dashboard";
import type { AnnualItem } from "../../src/lib/annual-plan";

function row(id: number, parentId: number | null, kind: AnnualItem["kind"] = "CONG_VIEC") {
  return {
    id, parentId, kind, archived: false, access: "full" as AnnualItem["access"],
    schedule: null as string | null, outcome: null as string | null, sourceNote: null as string | null,
  };
}

test("counts a scheduled job once, retains its parent and separates targets from reported results", () => {
  const data = annualDashboard([
    row(1, null, "NHOM"), row(2, 1, "NHOM"),
    { ...row(3, 2), target: "Hoàn thành", sourceNote: "Đối chiếu lịch" },
    { ...row(4, 3), schedule: "Tháng 1–3, 3, 7", outcome: "Đã bàn giao" },
    { ...row(5, null), outcome: "  ", schedule: "Khi đủ điều kiện" },
  ]);
  assert.deepEqual(data.groups.map(bucket => bucket.jobs.map(j => j.id)), [[3,4],[5]]);
  assert.equal(data.parents.get(4)?.id, 3);
  assert.equal(data.scheduled, 1);
  assert.equal(data.results, 1);
  assert.deepEqual(data.months.map(m => m.jobs.length), [1,1,1,0,0,0,1,0,0,0,0,0]);
  assert.deepEqual(data.notes.map(item => item.id), [3]);
});

test("excludes removed items and contextual ancestors, counts restricted progress without exposing results", () => {
  const data = annualDashboard([
    { ...row(1, null), access: "ancestor" },
    { ...row(2, 1), access: "progress", outcome: "Xong", schedule: "Tháng 1", sourceNote: "Ghi chú" },
    { ...row(3, 1), archived: true, outcome: "Xong", schedule: "Tháng 1" },
  ]);
  assert.deepEqual(data.jobs.map(j => j.id), [2]);
  assert.equal(data.readable, 0);
  assert.equal(data.scheduled, 0);
  assert.equal(data.results, 0);
  assert.equal(data.notes.length, 0);
});
