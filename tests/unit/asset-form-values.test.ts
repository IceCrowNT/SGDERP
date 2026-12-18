import { test } from "node:test";
import assert from "node:assert/strict";
import { assetFormValues } from "../../src/lib/asset-form-values";
import type { AssetRow } from "../../src/lib/asset-types";
import { SaveAssetSchema } from "../../src/lib/validations/asset";

const row: AssetRow = {
  id: 3,
  ma_tai_san: "TS-000003",
  ten_tai_san: "PC",
  loai_tai_san_id: 1,
  phong_quan_ly_id: null,
  nguoi_su_dung_id: null,
  vi_tri_id: 4,
  tinh_trang: "BINH_THUONG",
  hinh_thuc_su_dung: "DUNG_CHUNG",
  so_serial: "PC-03",
  hang_model: null,
  ghi_chu: null,
  created_at: new Date("2024-02-29"),
  updated_at: new Date("2025-01-01T22:15:39.441Z"),
  ngay_mua: new Date("2024-02-29"),
  gia_mua: "999999999999999999",
  thoi_gian_khau_hao_thang: 24,
  han_bao_hanh: new Date("2026-02-28"),
  loai_tai_san: { id: 1, ma_loai: "PC", ten_loai: "Máy tính", dang_su_dung: true },
  phong_quan_ly: null,
  nguoi_su_dung: null,
  vi_tri: { id: 4, ma_vi_tri: "VT-004", ten_vi_tri: "Bàn 4" },
};

test("Đổi ghi chú giữ nguyên phiên bản, vị trí, ngày và giá mua 18 chữ số", () => {
  const values = assetFormValues(row);
  assert.deepEqual(SaveAssetSchema.parse({ ...values, notes: "Đã kiểm tra" }), {
    id: 3, version: "2025-01-01T22:15:39.441Z", name: "PC", categoryId: 1,
    condition: "BINH_THUONG", usage: "DUNG_CHUNG", employeeId: null,
    departmentId: null, locationId: 4, serial: "PC-03", model: null, notes: "Đã kiểm tra",
    purchaseDate: "2024-02-29", purchasePrice: "999999999999999999",
    depreciationMonths: 24, warrantyUntil: "2026-02-28",
  });
});

test("Tài sản chưa có dữ liệu tài chính giữ nguyên các trường trống", () => {
  const values = assetFormValues({
    ...row, ngay_mua: null, gia_mua: null, thoi_gian_khau_hao_thang: null, han_bao_hanh: null,
  });
  assert.equal(values.purchaseDate, null);
  assert.equal(values.warrantyUntil, null);
  assert.equal(values.depreciationMonths, null);
  assert.equal(values.purchasePrice, null);
});
