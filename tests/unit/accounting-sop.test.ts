import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeSopReference, saveSopSchema, type SopInput, type SopStep } from "../../src/lib/accounting-sop";
import { findOmegaTemplate, OMEGA_TEMPLATES } from "../../src/lib/accounting-omega-templates";

const payment: SopInput = {
  code: "TEST", name: "Mẫu thử", group: "", type: "THANH_TOAN", documents: [], checks: "", notes: "",
  steps: [], allowPartial: false, settlementId: null, refundId: null, supplementId: null,
};
const approve: SopStep = { action: "DUYET", assignment: "TRUONG_PHONG", accountId: null };
const pay: SopStep = { action: "XAC_NHAN_TIEN", assignment: "DICH_DANH", accountId: 7 };

test("an Omega download matches the exact SOP code, original label or worksheet", () => {
  for (const t of OMEGA_TEMPLATES) {
    assert.equal(findOmegaTemplate(t.code), t);
    assert.equal(findOmegaTemplate(t.sheetName), t);
  }
  assert.equal(findOmegaTemplate(" ge3017 (PKT) ")?.code, "GE3017");
  for (const value of [undefined, "", "GE30170", "GE3017 (PCT)", "GE3017 / GE3022"])
    assert.equal(findOmegaTemplate(value), undefined);
});

test("saving accounting fields preserves account codes, other references and older draft payloads", () => {
  const stored = { "Mã SOP": "QTKT01-NV02/04", "SLA": "3–7 ngày", "File Import": "GE3017", "TK Nợ": "6428", "TK Có": "141", "Ký hiệu cũ": "AB" };
  assert.equal(saveSopSchema.parse(payment).reference, undefined);
  const edited = saveSopSchema.parse({ ...payment, reference: { "TK Nợ": "001, 002", "SLA": "  " } });
  assert.ok(edited.reference);
  const merged = mergeSopReference(stored, edited.reference);
  assert.deepEqual(merged, { "Mã SOP": "QTKT01-NV02/04", "File Import": "GE3017", "TK Nợ": "001, 002", "TK Có": "141", "Ký hiệu cũ": "AB" });
  assert.equal(stored["TK Nợ"], "6428");
  assert.equal(saveSopSchema.safeParse({ ...payment, reference: { "TK Nợ": 6428 } }).success, false);
  assert.equal(saveSopSchema.safeParse({ ...payment, reference: { "Ký hiệu cũ": "AB" } }).success, false);
});

test("saving requires a classification and permits optional routing", () => {
  for (const type of ["THANH_TOAN", "THU_HOI", "CHI_BO_SUNG", "NGHIEP_VU_KHAC"])
    assert.equal(saveSopSchema.safeParse({ ...payment, type }).success, true);
  assert.equal(saveSopSchema.safeParse({ ...payment, type: "CHUA_PHAN_LOAI" }).success, false);
  assert.equal(saveSopSchema.safeParse({ ...payment, steps: [{ ...pay, accountId: null }] }).success, false);
  assert.equal(saveSopSchema.safeParse({ ...payment, settlementId: 1 }).success, false);
});

test("the settlement’s two cash templates own the actual money confirmations", () => {
  const settlement: SopInput = { ...payment, type: "HOAN_UNG", refundId: 1, supplementId: 2 };
  assert.equal(saveSopSchema.safeParse(settlement).success, true);
  assert.equal(saveSopSchema.safeParse({ ...settlement, steps: [approve] }).success, true);
  assert.equal(saveSopSchema.safeParse({ ...settlement, supplementId: null }).success, true);
  assert.equal(saveSopSchema.safeParse({ ...settlement, refundId: null }).success, true);
  assert.equal(saveSopSchema.safeParse({ ...settlement, refundId: null, supplementId: null }).success, true);
  assert.equal(saveSopSchema.safeParse({ ...settlement, steps: [approve, pay] }).success, false);
  for (const type of ["THU_HOI", "CHI_BO_SUNG"] as const) {
    assert.equal(saveSopSchema.safeParse({ ...payment, type, steps: [pay] }).success, true);
  }
});

test("advance can be published with or without a settlement link", () => {
  assert.equal(saveSopSchema.safeParse({ ...payment, steps: [approve, pay] }).success, true);
  assert.equal(saveSopSchema.safeParse({ ...payment, steps: [pay, approve] }).success, false);
  assert.equal(saveSopSchema.safeParse({ ...payment, type: "TAM_UNG" }).success, true);
  assert.equal(saveSopSchema.safeParse({ ...payment, type: "TAM_UNG", settlementId: 3 }).success, true);
});
