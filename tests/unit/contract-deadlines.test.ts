import { test } from "node:test";
import assert from "node:assert/strict";
import {
  contractDueAt, contractReminderAt, deadlineDaysSchema, deadlineKey, defaultDeadlineDays, previewDeadline,
} from "../../src/lib/contract-deadlines";
import { canManageDeadlines, hasContractBusinessGrant } from "../../src/lib/role-catalog";

test("12 thời lượng độc lập, không cấp kèm quyền nghiệp vụ", () => {
  const values = Object.values(defaultDeadlineDays);
  assert.equal(values.length, 12);
  assert.equal(values.filter(x => x === 1).length, 5);
  assert.equal(values.filter(x => x === 2).length, 7);
  assert.equal(defaultDeadlineDays.CHO_LUU_TRU, 2);
  assert.equal(deadlineKey("CHO_LUU_TRU", "NHAP_BAN_QUET"), undefined);
  assert.equal(deadlineKey("CHO_BAN_QUET", "VAN_THU"), undefined);
  assert.equal(deadlineKey("CHO_LUU_TRU", "VAN_THU"), "CHO_LUU_TRU");
  assert.equal(deadlineKey("THAM_DINH_LAI", "PHAP_CHE"), "LAI_PHAP_CHE");
  assert.equal(deadlineKey("DUYET_DONG_THOI", "PHAP_CHE"), "DUYET_DONG_THOI");
  assert.equal(deadlineKey("THUONG_THAO", "NGUOI_LAP"), undefined);
  for (const bad of [undefined, 0, 1.5, "2", 32768, NaN])
    assert.ok(!deadlineDaysSchema.safeParse({ ...defaultDeadlineDays, CHO_TRUONG_PHONG: bad }).success);
  assert.ok(!deadlineDaysSchema.safeParse({ ...defaultDeadlineDays, extra: 1 }).success);
  assert.ok(!canManageDeadlines({ contractActions: ["READ_ALL"] }));
  assert.ok(!hasContractBusinessGrant({ contractActions: ["MANAGE_DEADLINES"] }));
  assert.ok(!canManageDeadlines({ contractActions: ["MANAGE_DEADLINES"], mustChangePassword: true }));
});

test("HĐ-21 nhắc sớm theo đúng lịch lúc giao, bỏ mốc 07:30 nếu đã hết hạn", () => {
  const early = (time: string, days: number, board = false) =>
    contractReminderAt(new Date(time + "+07:00"), days, board)?.toISOString();
  assert.equal(early("2026-12-25T14:00", 1), "2026-12-28T00:30:00.000Z");
  assert.equal(early("2026-12-25T14:00", 1, true), "2026-12-26T00:30:00.000Z");
  assert.equal(early("2026-12-25T07:30", 1), undefined);
  assert.equal(early("2026-12-23T07:29", 1), undefined);
  assert.equal(early("2026-12-23T07:30:00.001", 1), "2026-12-24T00:30:00.000Z");
  assert.equal(early("2026-12-25T14:00", 2), "2026-12-28T07:00:00.000Z");
  assert.equal(early("2026-12-25T14:00", 2, true), "2026-12-26T07:00:00.000Z");
  assert.equal(early("2026-12-25T11:30", 2), "2026-12-26T04:30:00.000Z");
  assert.equal(early("2026-12-24T11:31", 3), "2026-12-28T04:31:00.000Z");
});

test("Xem thử đếm cùng giờ Việt Nam, thứ Bảy theo nhánh, Chủ nhật luôn nghỉ, giữ ngày lễ", () => {
  const due = (stamp: string, days: number, full = false) =>
    previewDeadline("CHO_TRUONG_PHONG", days, stamp, full)?.toISOString();
  assert.equal(due("2026-12-21T14:00", 2), "2026-12-23T07:00:00.000Z");
  for (const hour of ["07:29", "07:30", "11:30", "11:31", "14:00"]) {
    const time = "2026-12-25T" + hour;
    const sat = ["07:30", "11:30"].includes(hour);
    assert.equal(due(time, 1), new Date((sat ? "2026-12-26T" : "2026-12-28T") + hour + "+07:00").toISOString());
    assert.equal(due(time, 2, true), new Date("2026-12-28T" + hour + "+07:00").toISOString());
  }
  assert.equal(due("2026-12-25T14:00", 2), "2026-12-29T07:00:00.000Z");
  assert.equal(due("2026-12-31T14:00", 1), "2027-01-01T07:00:00.000Z");
  assert.equal(due("2026-12-27T00:01", 1), "2026-12-27T17:01:00.000Z");
  assert.equal(due("2026-02-30T11:00", 1), undefined);
  assert.equal(previewDeadline("CHO_DUYET_BQLDA", 1, "2026-12-25T14:00", false)?.getUTCDay(), 6);
  assert.equal(previewDeadline("KE_TOAN_TRUONG", 1, "2026-12-25T14:00", true)?.getUTCDay(), 1);
  assert.equal(contractDueAt(new Date("2026-12-26T07:01:01.555Z"), 6, false).toISOString(), "2027-01-04T07:01:01.555Z");
});
