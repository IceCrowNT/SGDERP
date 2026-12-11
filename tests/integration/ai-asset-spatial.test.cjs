/* eslint-disable @typescript-eslint/no-require-imports -- Use real actions with request-scoped cookies and an isolated PostgreSQL database. */
const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_assets_test_\d+$/);
const request = new AsyncLocalStorage();
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: request.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return load.call(this, name, ...args);
};
const { db } = require("../../src/lib/db");
const { getSession, createSessionToken } = require("../../src/lib/auth");
const { execute } = require("../../src/lib/ai-asset-extension-server");
const { confirmAiAssetChange } = require("../../src/actions/ai-assets-confirm");

const root = process.cwd();
const roomKey = "plan_t2_trai_sau";
let workdir, companyId, room, manager, viewer;

async function makeLocation(name, kind, parentId) {
  return db.vi_tri.create({ data: { company_id: companyId, ten_vi_tri: name, loai_vi_tri: kind, parent_id: parentId } });
}

async function makeAccount(level) {
  const grant = await db.quyen.findFirstOrThrow({ where: { phan_he: "LOCATIONS", hanh_dong: level, pham_vi: "ALL" } });
  const role = await db.vai_tro.create({ data: {
    company_id: companyId, ma_vai_tro: level, ten_vai_tro: level,
    danh_sach_quyen: { create: { permission_id: grant.id } },
  } });
  const account = await db.tai_khoan.create({ data: {
    company_id: companyId, ten_dang_nhap: randomUUID(), ten_hien_thi: level, mat_khau_bam: "disabled",
    danh_sach_vai_tro: { create: { role_id: role.id } },
  } });
  const chat = await db.hoi_thoai_ai.create({ data: { company_id: companyId, account_id: account.id } });
  const token = await createSessionToken({ userId: account.id, companyId, sessionVersion: account.phien_ban_dang_nhap });
  return { roleId: role.id, grantId: grant.id, chatId: chat.id, as: (fn) => request.run(token, fn) };
}

before(async () => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Không gian thử " + randomUUID() } });
  companyId = company.id;
  const building = await makeLocation("Tòa thử", "TOA_NHA");
  const floor = await makeLocation("Tầng 2", "TANG", building.id);
  room = await makeLocation("Phòng kế toán", "PHONG", floor.id);
  // The reader uses cwd/var/office-3d. Never replace the developer's mapping.
  workdir = await fs.mkdtemp(path.join(os.tmpdir(), "sdg-spatial-"));
  const directory = path.join(workdir, "var/office-3d");
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, "building.json"), JSON.stringify({
    version: 1, companyId, buildingId: building.id, floors: [{ floor: 2, locationId: floor.id }], rooms: [],
  }));
  process.chdir(workdir);
  manager = await makeAccount("MANAGE");
  viewer = await makeAccount("VIEW");
});
after(async () => {
  process.chdir(root);
  if (workdir) await fs.rm(workdir, { recursive: true, force: true });
  await db.$disconnect();
});

async function call(account, name, input, job = "GENERAL") {
  return account.as(async () => {
    const requestId = randomUUID();
    const conversationId = account.chatId;
    const result = await execute(name, input, { session: await getSession(), requestId, conversationId, job, attachmentIds: [] });
    if (result.card) {
      await db.tin_nhan_ai.create({ data: {
        company_id: companyId, hoi_thoai_id: conversationId, ma_yeu_cau: requestId,
        vai_tro: "TRO_LY", trang_thai: "HOAN_TAT", noi_dung: result.card.title,
        du_lieu_kem_theo: { version: 1, ngu_canh: [result.trace], extensionCard: result.card },
      } });
    }
    return { ...result, confirmation: { requestId, conversationId } };
  });
}
const confirm = (account, proposal) => account.as(() => confirmAiAssetChange(proposal.confirmation));

test("linking and placing from chat recheck account rights and reject overlapping pending proposals", async () => {
  const linkInput = { roomKey, locationId: room.id };
  const roomDetail = await call(viewer, "lookup_office_rooms", { roomKey });
  assert.equal(roomDetail.output.status, "unlinked");
  assert.equal(roomDetail.output.rooms, undefined);
  await assert.rejects(call(viewer, "prepare_office_room_link", linkInput), /quyền/);
  await assert.rejects(call(manager, "prepare_office_room_link", linkInput, "LOOKUP"), /quyền/);
  const link = await call(manager, "prepare_office_room_link", linkInput);
  assert.equal(link.card?.data.action, "link", JSON.stringify(link.output));
  const links = () => db.lien_ket_phong_3d.count({ where: { company_id: companyId, khoa_phong: roomKey } });
  assert.equal(await links(), 0);
  assert.equal((await confirm(viewer, link)).success, false);
  const grant = { role_id: manager.roleId, permission_id: manager.grantId };
  await db.vai_tro_quyen.deleteMany({ where: grant });
  assert.equal((await confirm(manager, link)).success, false);
  assert.equal(await links(), 0);
  await db.vai_tro_quyen.create({ data: grant });
  const linked = await confirm(manager, link);
  assert(linked.success, linked.message);
  assert.equal(await links(), 1);
  assert.deepEqual(await confirm(manager, link), linked);

  const point = { roomKey, name: "Bàn mới", kind: "BAN", x: 0, z: 0, angle: 0 };
  await assert.rejects(call(viewer, "prepare_office_placement", point), /quyền/);
  const first = await call(manager, "prepare_office_placement", point);
  assert.equal(first.card?.data.action, "placement", JSON.stringify(first.output));
  assert.deepEqual(first.card.data.footprint, { x: 0, z: 0, angle: 0, width: 1.6, depth: 0.8 });
  const competing = await call(manager, "prepare_office_placement", { ...point, name: "Bàn khác" });
  const placed = () => db.vat_the_3d.count({ where: { company_id: companyId, phong_id: room.id } });
  assert.equal(await placed(), 0);
  const saved = await confirm(manager, first);
  assert(saved.success, saved.message);
  assert.deepEqual(await confirm(manager, first), saved);
  assert.equal((await confirm(manager, competing)).success, false);
  assert.equal(await placed(), 1);
  const detail = await call(viewer, "lookup_office_rooms", { roomKey });
  assert.equal(detail.output.objects[0].name, point.name);
  assert.match((await call(manager, "prepare_office_placement", point)).output.error, /trùng/);
});

test("location deletion rechecks dependencies and HR access, persisting one receipt", async () => {
  const point = await makeLocation("Bàn nhân sự", "CHO_NGOI", room.id);
  const input = { id: point.id };
  await assert.rejects(call(viewer, "prepare_location_delete", input), /quyền/);
  const preview = await call(manager, "prepare_location_delete", input);
  assert.equal(preview.card?.data.action, "deleteLocation", JSON.stringify(preview.output));
  const person = await db.nhan_su.create({ data: { company_id: companyId, ho_ten: "Nhân sự thử", tinh_trang_lam_viec: "ACTIVE", vi_tri_lam_viec_id: point.id } });
  assert.equal((await confirm(manager, preview)).success, false);
  const hidden = await call(manager, "prepare_location_delete", input);
  assert.match(hidden.output.error, /quyền quản lý nhân sự/);
  assert(!JSON.stringify(hidden.output).includes(person.ho_ten));
  const hr = await db.quyen.upsert({
    where: { phan_he_hanh_dong: { phan_he: "HR", hanh_dong: "MANAGE" } },
    create: { phan_he: "HR", hanh_dong: "MANAGE", pham_vi: "ALL", ten_quyen: "Quản lý nhân sự" },
    update: {},
  });
  await db.vai_tro_quyen.create({ data: { role_id: manager.roleId, permission_id: hr.id } });
  assert.equal((await confirm(manager, preview)).success, false);
  const fresh = await call(manager, "prepare_location_delete", input);
  assert(fresh.card.data.diffs.some(row => row.field === person.ho_ten));
  const deleted = await confirm(manager, fresh);
  assert(deleted.success, deleted.message);
  assert.deepEqual(await confirm(manager, fresh), deleted);
  assert.equal(await db.vi_tri.count({ where: { id: point.id } }), 0);
  assert.equal((await db.nhan_su.findUniqueOrThrow({ where: { id: person.id } })).vi_tri_lam_viec_id, null);
});
