import { test } from "node:test";
import assert from "node:assert/strict";
import { isLocationBranchActive } from "../../src/lib/location-tree";
import { isAvailableAssetLocation } from "../../src/lib/asset-location";
import { isAvailableWorkLocation } from "../../src/lib/work-location";
import { isInventoryLocationType } from "../../src/lib/inventory";

const floor = { id: 1, parent_id: null, ten_vi_tri: "Tầng 1", loai_vi_tri: "TANG", dang_su_dung: true };
const room = { ...floor, id: 2, parent_id: 1, ten_vi_tri: "Phòng A", loai_vi_tri: "PHONG" };
const point = { ...room, id: 3, parent_id: 2, ten_vi_tri: "Máy in", loai_vi_tri: "DIEM_DAT_THIET_BI" };
const rows = [floor, room, point];

test("Chỉ chấp nhận nhánh đầy đủ và còn hiệu lực từ vị trí đến gốc", () => {
  assert.equal(isLocationBranchActive(3, rows), true);
  assert.equal(isLocationBranchActive(4, rows), false);
  assert.equal(isLocationBranchActive(3, [point, room]), false);
  assert.equal(isLocationBranchActive(3, [{ ...floor, parent_id: 2 }, room, point]), false);
  for (const item of rows) {
    const stopped = rows.map(row => row.id === item.id ? { ...row, dang_su_dung: false } : row);
    assert.equal(isLocationBranchActive(3, stopped), false);
    assert.equal(isAvailableAssetLocation(3, stopped), false);
  }
  assert.equal(isLocationBranchActive(2, [floor, room, { ...point, dang_su_dung: false }]), true);
});

test("Từng phân hệ vẫn quyết định loại vị trí được chọn", () => {
  assert.equal(isAvailableWorkLocation(2, rows), true);
  assert.equal(isAvailableWorkLocation(3, rows), false);
  assert.equal(isAvailableAssetLocation(1, rows), true);
  assert.equal(isAvailableAssetLocation(3, rows), true);
  for (const type of ["PHONG", "KHU_VUC", "CHO_NGOI", "DIEM_DAT_THIET_BI"])
    assert.equal(isInventoryLocationType(type), true);
  for (const type of ["TOA_NHA", "TANG", "KHAC"])
    assert.equal(isInventoryLocationType(type), false);
});
