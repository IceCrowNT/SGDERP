/* eslint-disable @typescript-eslint/no-require-imports -- Real application actions and PostgreSQL, with a request cookie per account. */
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const Module = require("node:module");
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_assets_test_\d+$/);
const cookies = new AsyncLocalStorage(),
  originalLoad = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: cookies.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return originalLoad.call(this, name, ...args);
};
const { db } = require("../../src/lib/db");
const { createSessionToken, getSession } = require("../../src/lib/auth");
const { execute } = require("../../src/lib/ai-asset-extension-server");
const { canUseBusinessTool } = require("../../src/lib/ai-tool-access");
const { confirmAiAssetChange } = require("../../src/actions/ai-assets-confirm");
const { saveAsset } = require("../../src/actions/asset");
const { chatMessage, assertChatSources } = require("../../src/lib/ai-chat-server");
let company, manager, viewer, category;
before(async () => {
  company = await db.cong_ty.create({ data: { ten_cong_ty: "Thử công cụ " + randomUUID() } });
  async function account(level) {
    const grants = await db.quyen.findMany({ where: { phan_he: "ASSETS", hanh_dong: level, pham_vi: "ALL" } });
    assert.equal(grants.length, 1);
    const role = await db.vai_tro.create({
      data: {
        company_id: company.id,
        ten_vai_tro: level,
        ma_vai_tro: level,
        danh_sach_quyen: { create: { permission_id: grants[0].id } },
      },
    });
    const user = await db.tai_khoan.create({
      data: {
        company_id: company.id,
        ten_dang_nhap: randomUUID(),
        ten_hien_thi: level,
        mat_khau_bam: "disabled",
        danh_sach_vai_tro: { create: { role_id: role.id } },
      },
    });
    const token = await createSessionToken({
      userId: user.id,
      companyId: company.id,
      sessionVersion: user.phien_ban_dang_nhap,
    });
    const chat = await db.hoi_thoai_ai.create({ data: { company_id: company.id, account_id: user.id } });
    return { chat, role, as: (fn) => cookies.run(token, fn) };
  }
  manager = await account("MANAGE");
  viewer = await account("VIEW");
  category = await db.loai_tai_san.create({ data: { company_id: company.id, ma_loai: "PRN", ten_loai: "Máy in" } });
});
after(() => db.$disconnect());
async function newAsset(name) {
  const r = await manager.as(() => saveAsset({ name, categoryId: category.id }));
  assert(r.success, r.message);
  return r.id;
}
async function preview(tool, args) {
  return manager.as(async () => {
    const requestId = randomUUID(),
      conversationId = manager.chat.id;
    const r = await execute(tool, args, {
      session: await getSession(),
      job: "GENERAL",
      conversationId,
      requestId,
      attachmentIds: [],
    });
    if (!r.card) return { response: r };
    const message = await db.tin_nhan_ai.create({
      data: {
        company_id: company.id,
        hoi_thoai_id: conversationId,
        ma_yeu_cau: requestId,
        vai_tro: "TRO_LY",
        trang_thai: "HOAN_TAT",
        noi_dung: r.card.title,
        du_lieu_kem_theo: { version: 1, ngu_canh: [r.trace], extensionCard: r.card },
      },
    });
    return { conversationId, requestId, message, response: r };
  });
}
const confirm = (user, p, ids) =>
  user.as(() =>
    confirmAiAssetChange({ conversationId: p.conversationId, requestId: p.requestId, ...(ids && { ids }) }),
  );
const period = async (id) => (await db.tai_san.findUniqueOrThrow({ where: { id } })).thoi_gian_khau_hao_thang;
test("through a saved proposal, only selected rows change; ownership, duplicate clicks, audit, and reopening", async () => {
  const a = await newAsset("A"),
    b = await newAsset("B");
  const p = await preview("prepare_bulk_asset_update", { ids: [a, b], changes: { depreciationMonths: 60 } });
  assert.equal(p.response.card.data.rows.length, 2);
  assert.equal(await period(a), null);
  assert.equal((await confirm(viewer, p, [a])).success, false);
  assert.equal((await confirm(manager, p, [2000000000])).success, false);
  const [one, two] = await Promise.all([confirm(manager, p, [a]), confirm(manager, p, [a])]);
  assert(one.success, one.message);
  assert.deepEqual(one, two);
  assert.equal(await period(a), 60);
  assert.equal(await period(b), null);
  const auditCount = await db.nhat_ky_hoat_dong.count({
    where: { company_id: company.id, doi_tuong_id: "tai_san:" + a },
  });
  assert.equal(auditCount, 2); // One creation and one edit.
  const saved = await db.tin_nhan_ai.findUniqueOrThrow({ where: { id: p.message.id } });
  await manager.as(async () => assertChatSources(db, await getSession(), [saved]));
  assert.deepEqual(chatMessage(saved).extensionResult.selectedIds, [a]);
  assert.equal(
    (await preview("prepare_bulk_asset_update", { ids: [a], changes: { depreciationMonths: 60 } })).response.card,
    undefined,
  );
});
test("stale row blocks the entire batch; a revoked grant prevents both confirmation and historical disclosure", async () => {
  const a = await newAsset("C"),
    b = await newAsset("D");
  const p = await preview("prepare_bulk_asset_update", { ids: [a, b], changes: { depreciationMonths: 48 } });
  await db.tai_san.update({ where: { id: b }, data: { ten_tai_san: "D2", updated_at: new Date(Date.now() + 1000) } });
  assert.equal((await confirm(manager, p, [a, b])).success, false);
  assert.equal(await period(a), null);
  await viewer.as(async () =>
    assert.equal(canUseBusinessTool(await getSession(), "GENERAL", "prepare_bulk_asset_update"), false),
  );
  await manager.as(async () =>
    assert.equal(canUseBusinessTool(await getSession(), "LOOKUP", "prepare_bulk_asset_update"), false),
  );
  const grant = await db.vai_tro_quyen.findFirstOrThrow({ where: { role_id: manager.role.id } });
  await db.vai_tro_quyen.deleteMany({ where: { role_id: manager.role.id } });
  try {
    assert.equal((await confirm(manager, p, [a])).success, false);
    await manager.as(async () => {
      const session = await getSession();
      await assert.rejects(() => assertChatSources(db, session, [p.message]));
    });
  } finally {
    await db.vai_tro_quyen.create({ data: grant });
  }
});
test("new category is a preview until confirmation; repeated confirmations create one category", async () => {
  const p = await preview("prepare_asset_category", {
    name: "Thử danh mục",
    code: "TESTCAT",
    defaultDepreciationMonths: 36,
  });
  const where = { company_id: company.id, ma_loai: "TESTCAT" };
  assert.equal(await db.loai_tai_san.count({ where }), 0);
  const r = await confirm(manager, p);
  assert(r.success, r.message);
  assert.deepEqual(await confirm(manager, p), r);
  assert.equal(await db.loai_tai_san.count({ where }), 1);
});
