/* eslint-disable @typescript-eslint/no-require-imports -- Dùng DB và quyền thật với cookie của request kiểm thử. */
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const Module = require("node:module");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_sop_publication_test_[a-f0-9]{12}$/);
const request = new AsyncLocalStorage();
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: request.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return load.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { saveAccountingSop } = require("../../src/actions/accounting-sop.ts");
after(() => db.$disconnect());

test("publishing keeps legacy edits and atomically advances only current linked versions", async t => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Test " + randomUUID() } });
  const company_id = company.id;
  const permission = await db.quyen.findFirstOrThrow({ where: { phan_he: "ACCOUNTING_SOP", hanh_dong: "MANAGE" } });
  const role = await db.vai_tro.create({ data: {
    company_id, ma_vai_tro: "SOP", ten_vai_tro: "Quản lý SOP", danh_sach_quyen: { create: { permission_id: permission.id } },
  } });
  const user = await db.tai_khoan.create({ data: {
    company_id, ten_dang_nhap: randomUUID(), ten_hien_thi: "SOP", mat_khau_bam: "disabled-test-login",
    danh_sach_vai_tro: { create: { role_id: role.id } },
  } });
  const token = await createSessionToken({ userId: user.id, companyId: company_id, sessionVersion: user.phien_ban_dang_nhap });
  const save = input => request.run(token, () => saveAccountingSop(input));
  const stored = id => db.sop_ke_toan.findUniqueOrThrow({ where: { id } });
  const latest = ma => db.sop_ke_toan.findFirstOrThrow({ where: { company_id, ma, trang_thai: "DA_PHAT_HANH" } });
  const auditCount = () => db.nhat_ky_hoat_dong.count({ where: { company_id, phan_he: "ACCOUNTING_SOP" } });
  const ok = async input => {
    const result = await save(input);
    assert.equal(result.success, true, result.message);
    return stored(result.id);
  };
  const input = (code, type, more = {}) => ({
    code, type, name: code, group: "", documents: [], checks: "", notes: "", steps: [], allowPartial: false,
    settlementId: null, refundId: null, supplementId: null, ...more,
  });
  const edit = record => ({ id: record.id, updatedAt: record.updated_at.toISOString() });
  const refundInput = input("THU", "THU_HOI");
  const refund = await ok(refundInput);
  const supplement = await ok(input("CHI", "CHI_BO_SUNG"));
  const settlementInput = input("HOAN", "HOAN_UNG", { refundId: refund.id, supplementId: supplement.id });
  const settlement = await ok(settlementInput);
  const advance = await ok(input("UNG", "TAM_UNG", { settlementId: settlement.id }));
  const draft = await db.sop_ke_toan.create({ data: {
    company_id, ma: settlement.ma, ten: "Đang sửa", phien_ban: 2, loai_nghiep_vu: "HOAN_UNG",
    sop_thu_hoi_id: refund.id, sop_chi_bo_sung_id: supplement.id, tham_chieu_nguon: { "Nguồn cũ": "A" },
  } });

  const revisedRefund = { ...refundInput, ...edit(refund), name: "Thu tiền thừa" };
  const auditBefore = await auditCount();
  const first = await save(revisedRefund);
  assert.equal(first.success, false);
  assert.match(first.message, /HOAN.*mới hơn/);
  assert.equal(await auditCount(), auditBefore);
  assert.equal(await db.sop_ke_toan.count({ where: { company_id } }), 5);
  assert.deepEqual(await stored(refund.id), refund);

  const legacy = await ok({ ...settlementInput, ...edit(draft), name: "Bản đã rà soát" });
  assert.equal(legacy.id, draft.id);
  assert.equal(legacy.trang_thai, "DA_PHAT_HANH");
  assert.deepEqual(legacy.tham_chieu_nguon, { "Nguồn cũ": "A" });
  assert.equal((await latest("UNG")).sop_hoan_ung_id, legacy.id);
  const replaced = await ok(revisedRefund);
  const currentSettlement = await latest("HOAN");
  assert.equal(currentSettlement.sop_thu_hoi_id, replaced.id);
  assert.equal(currentSettlement.sop_chi_bo_sung_id, supplement.id);
  assert.equal((await latest("UNG")).sop_hoan_ung_id, currentSettlement.id);
  assert.equal((await stored(advance.id)).sop_hoan_ung_id, settlement.id);
  assert.equal((await stored(settlement.id)).sop_thu_hoi_id, refund.id);
  assert.equal((await stored(draft.id)).sop_thu_hoi_id, refund.id);

  const auditAfterChanges = await auditCount();
  const noChange = await ok({ ...revisedRefund, ...edit(replaced) });
  assert.equal(noChange.id, replaced.id);
  assert.equal(await auditCount(), auditAfterChanges);
  const blocked = await save({ ...revisedRefund, ...edit(replaced), type: "NGHIEP_VU_KHAC" });
  assert.equal(blocked.success, false);
  assert.match(blocked.message, /HOAN.*THU/);
  assert.equal(await auditCount(), auditAfterChanges);

  await t.test("Omega choices preserve old references and validate new assignments", async () => {
    const values = input("OMEGA", "THANH_TOAN");
    const omega = value => ({ reference: { "File Import": value } });
    const invalid = await save({ ...values, ...omega("GE30170") });
    assert.ok(invalid.fieldErrors?.["reference.File Import"]?.length);
    assert.equal(await auditCount(), auditAfterChanges);
    const current = await ok({ ...values, ...omega("03_GE3017_PKT") });
    assert.equal(current.tham_chieu_nguon["File Import"], "GE3017");
    const cleared = await ok({ ...values, ...edit(current), ...omega("") });
    assert.equal(cleared.tham_chieu_nguon["File Import"], undefined);
    for (const [code, label, posted] of [
      ["OLD", "Mẫu riêng cũ", "Mẫu riêng cũ"], ["ALIAS", "GE3022 (PCT)", "GE3022"],
    ]) {
      const archivedFormat = await db.sop_ke_toan.create({ data: {
        company_id, ma: code, ten: code, loai_nghiep_vu: "THANH_TOAN", trang_thai: "DA_PHAT_HANH",
        tham_chieu_nguon: { "File Import": label },
      } });
      const preserved = await ok({ ...values, code, ...edit(archivedFormat), ...omega(posted), notes: "Thêm lưu ý" });
      assert.equal(preserved.tham_chieu_nguon["File Import"], label);
      const updated = await ok({ ...values, code, ...edit(preserved), ...omega("GE3044") });
      assert.equal(updated.tham_chieu_nguon["File Import"], "GE3044");
    }
  });

  await t.test("advance and settlement links may be assigned independently and cleared after publication", async () => {
    const independent = input("HU-OPTIONAL", "HOAN_UNG");
    const emptySettlement = await ok(independent);
    assert.equal(emptySettlement.trang_thai, "DA_PHAT_HANH");
    const refundOnly = await ok({ ...independent, ...edit(emptySettlement), refundId: replaced.id });
    assert.equal(refundOnly.sop_thu_hoi_id, replaced.id);
    assert.equal(refundOnly.sop_chi_bo_sung_id, null);
    const supplementOnly = await ok({ ...independent, ...edit(refundOnly), supplementId: supplement.id });
    assert.equal(supplementOnly.sop_thu_hoi_id, null);
    assert.equal(supplementOnly.sop_chi_bo_sung_id, supplement.id);
    assert.equal((await stored(refundOnly.id)).sop_thu_hoi_id, replaced.id);

    const independentAdvance = input("TU-OPTIONAL", "TAM_UNG");
    const emptyAdvance = await ok(independentAdvance);
    const linked = await ok({ ...independentAdvance, ...edit(emptyAdvance), settlementId: supplementOnly.id });
    const detached = await ok({ ...independentAdvance, ...edit(linked) });
    assert.equal(detached.sop_hoan_ung_id, null);
    assert.equal((await stored(linked.id)).sop_hoan_ung_id, supplementOnly.id);

    const otherCompany = await db.cong_ty.create({ data: { ten_cong_ty: "Other " + randomUUID() } });
    const otherSettlement = await db.sop_ke_toan.create({ data: {
      company_id: otherCompany.id, ma: "HU", ten: "HU", loai_nghiep_vu: "HOAN_UNG", trang_thai: "DA_PHAT_HANH",
    } });
    for (const target of [otherSettlement, refundOnly, supplement]) {
      const invalid = await save({ ...independentAdvance, ...edit(detached), settlementId: target.id });
      assert.equal(invalid.success, false);
      assert.match(invalid.message, /SOP liên kết/);
      await assert.rejects(db.sop_ke_toan.create({ data: {
        company_id, ma: "TU-INVALID", ten: "TU", loai_nghiep_vu: "TAM_UNG",
        trang_thai: "DA_PHAT_HANH", sop_hoan_ung_id: target.id,
      } }), /SOP liên kết không phù hợp/);
    }
    assert.equal((await latest(independentAdvance.code)).id, detached.id);
  });
});
