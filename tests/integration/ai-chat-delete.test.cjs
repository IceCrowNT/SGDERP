/* eslint-disable @typescript-eslint/no-require-imports -- Exercise the server action with a real DB and an isolated request cookie. */
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { randomUUID } = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_ai_chat_delete_test_\d+$/);

const cookie = new AsyncLocalStorage();
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => cookie.getStore() ? { value: cookie.getStore() } : undefined }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return originalLoad.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { writeAttachment, readAttachmentBytes } = require("../../src/lib/ai-attachment-storage.ts");
const { deleteAiChat, getAiChat, listAiChats } = require("../../src/actions/ai-chat.ts");
let owner, colleague, outsider, storage;
async function as(account, action) {
  const token = await createSessionToken({ userId: account.id, companyId: account.company_id, sessionVersion: account.phien_ban_dang_nhap });
  return cookie.run(token, action);
}
function newAccount(company) {
  return db.tai_khoan.create({ data: { company_id: company.id, ten_dang_nhap: randomUUID(), ten_hien_thi: "QA", mat_khau_bam: "disabled-for-login" } });
}
function newChat(status = "DANG_MO") {
  return db.hoi_thoai_ai.create({ data: { company_id: owner.company_id, account_id: owner.id, trang_thai: status, tieu_de: "PRIVATE-DELETE-TEST" } });
}
async function fileFor(message, generated = false) {
  const data = { company_id: owner.company_id, account_id: owner.id, ma_tai_len: randomUUID(), ten_tep: "PRIVATE-DELETE-TEST.csv",
    loai_tep: "csv", dung_luong: 4, khoa_luu_tru: randomUUID(), tom_tat: { generated, note: "" },
    ...(message && { hoi_thoai_id: message.hoi_thoai_id, tin_nhan_id: message.id }) };
  await writeAttachment(data.khoa_luu_tru, Buffer.from("data"), { kind: "csv", sheets: [] }, Buffer.from("preview"));
  return db.tep_dinh_kem_ai.create({ data });
}
before(async () => {
  storage = await fs.mkdtemp(path.join(os.tmpdir(), "sdg-ai-chat-delete-"));
  process.env.AI_ATTACHMENT_STORAGE_DIR = storage;
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "QA private conversation" } });
  const otherCompany = await db.cong_ty.create({ data: { ten_cong_ty: "QA isolation" } });
  owner = await newAccount(company);
  colleague = await newAccount(company);
  outsider = await newAccount(otherCompany);
});
after(async () => {
  await db.$disconnect();
  if (storage) await fs.rm(storage, { recursive: true, force: true });
});

test("only the owner can delete an open chat, including after losing access to a referenced record", async () => {
  const chat = await newChat();
  await db.tin_nhan_ai.create({ data: {
    company_id: owner.company_id, hoi_thoai_id: chat.id, ma_yeu_cau: randomUUID(), vai_tro: "TRO_LY", trang_thai: "HOAN_TAT", noi_dung: "PRIVATE-DELETE-TEST",
    du_lieu_kem_theo: { version: 1, ngu_canh: [{ tool: "search_assets", filters: {}, references: [{ kind: "assets", ids: [2147483600] }] }] },
  } });
  const remove = () => deleteAiChat({ id: chat.id });
  assert.equal((await as(owner, () => getAiChat({ id: chat.id }))).success, false);
  assert.equal((await remove()).success, false);
  for (const who of [colleague, outsider]) assert.equal((await as(who, remove)).success, false);
  assert.equal(await db.hoi_thoai_ai.count({ where: { id: chat.id } }), 1);
  const result = await as(owner, remove);
  assert.ok(result.success, result.message);
  assert.equal(await db.hoi_thoai_ai.count({ where: { id: chat.id } }), 0);
});

test("deleting an archived chat removes messages and all private copies while preserving unrelated files, usage and the saved ERP request", async () => {
  const chat = await newChat("LUU_TRU");
  const otherChat = await newChat();
  const id = randomUUID();
  const turn = { company_id: owner.company_id, hoi_thoai_id: chat.id, ma_yeu_cau: id, trang_thai: "HOAN_TAT", noi_dung: "PRIVATE-DELETE-TEST" };
  const user = await db.tin_nhan_ai.create({ data: { ...turn, vai_tro: "NGUOI_DUNG" } });
  const payment = await db.de_nghi_ke_toan.create({ data: { company_id: owner.company_id, tai_khoan_lap_id: owner.id, ma_yeu_cau: id,
    ten_cong_ty: "QA", ten_nguoi_lap: "QA", ngay_de_nghi: new Date() } });
  const assistant = await db.tin_nhan_ai.create({ data: { ...turn, vai_tro: "TRO_LY",
    du_lieu_kem_theo: { version: 1, ngu_canh: [{ tool: "prepare_payment_draft", filters: {}, references: [] }],
      extensionResult: { id: payment.id, message: "Đã lưu nháp." } } } });
  const otherMessage = await db.tin_nhan_ai.create({ data: { ...turn, hoi_thoai_id: otherChat.id, ma_yeu_cau: randomUUID(), vai_tro: "NGUOI_DUNG" } });
  const connection = await db.ket_noi_ai.create({ data: { company_id: owner.company_id, model_mac_dinh: "qa", tham_chieu_bi_mat: randomUUID(), hau_to_khoa: "test" } });
  const usage = await db.nhat_ky_goi_ai.create({ data: { company_id: owner.company_id, account_id: owner.id, ket_noi_ai_id: connection.id,
    ma_yeu_cau: id, ma_tac_vu: "GENERAL", model: "qa", buoc: 1, phien_ban_khoa: 1, trang_thai: "CHUA_GIA", token_dau_vao: 12 } });
  const removed = [await fileFor(user), await fileFor(assistant, true)];
  const retained = [await fileFor(otherMessage), await fileFor(null)];
  const result = await as(owner, () => deleteAiChat({ id: chat.id }));
  assert.ok(result.success, result.message);
  assert.equal(await db.hoi_thoai_ai.count({ where: { id: chat.id } }), 0);
  assert.equal(await db.tin_nhan_ai.count({ where: { hoi_thoai_id: chat.id } }), 0);
  assert.equal(await db.tep_dinh_kem_ai.count({ where: { id: { in: removed.map(file => file.id) } } }), 0);
  for (const file of removed) await assert.rejects(fs.stat(path.join(storage, file.khoa_luu_tru)), { code: "ENOENT" });
  for (const file of retained) assert.equal((await readAttachmentBytes(file.khoa_luu_tru)).toString(), "data");
  assert.equal(await db.tep_dinh_kem_ai.count({ where: { id: { in: retained.map(file => file.id) } } }), 2);
  assert.equal(await db.de_nghi_ke_toan.count({ where: { id: payment.id } }), 1);
  assert.equal((await db.nhat_ky_goi_ai.findUniqueOrThrow({ where: { id: usage.id } })).token_dau_vao, 12);
  const events = await db.nhat_ky_hoat_dong.findMany({ where: { doi_tuong_id: "hoi_thoai_ai:" + chat.id, hanh_dong: "AI_CHAT_DELETE" } });
  assert.equal(events.length, 1);
  assert.ok(!JSON.stringify(events).includes("PRIVATE-DELETE-TEST"));
});

test("an active turn blocks deletion and an expired lease can be removed", async () => {
  const chat = await newChat();
  const message = await db.tin_nhan_ai.create({ data: { company_id: owner.company_id, hoi_thoai_id: chat.id, ma_yeu_cau: randomUUID(),
    vai_tro: "TRO_LY", noi_dung: "", trang_thai: "DANG_XU_LY", ma_xu_ly: randomUUID(), het_han_xu_ly: new Date(Date.now() + 60_000) } });
  const remove = () => as(owner, () => deleteAiChat({ id: chat.id }));
  assert.equal((await remove()).success, false);
  assert.equal(await db.hoi_thoai_ai.count({ where: { id: chat.id } }), 1);
  await db.tin_nhan_ai.update({ where: { id: message.id }, data: { het_han_xu_ly: new Date(Date.now() - 1000) } });
  const result = await remove();
  assert.ok(result.success, result.message);
  assert.equal(await db.tin_nhan_ai.count({ where: { id: message.id } }), 0);
});

test("a storage error after deletion can be retried by the owner and produces one audit receipt", async () => {
  const chat = await newChat();
  const message = await db.tin_nhan_ai.create({ data: { company_id: owner.company_id, hoi_thoai_id: chat.id, ma_yeu_cau: randomUUID(),
    vai_tro: "NGUOI_DUNG", noi_dung: "Test storage retry", trang_thai: "HOAN_TAT" } });
  const attachment = await fileFor(message);
  const inaccessible = path.join(storage, "not-a-directory");
  await fs.writeFile(inaccessible, "temporary storage failure");
  const remove = () => deleteAiChat({ id: chat.id });
  try {
    process.env.AI_ATTACHMENT_STORAGE_DIR = inaccessible;
    const first = await as(owner, remove);
    assert.ok(first.success, first.message);
    assert.ok(first.warning);
    assert.equal(await db.hoi_thoai_ai.count({ where: { id: chat.id } }), 0);
  } finally {
    process.env.AI_ATTACHMENT_STORAGE_DIR = storage;
  }
  assert.equal((await as(colleague, remove)).success, false);
  assert.ok((await as(colleague, () => listAiChats({}))).success);
  assert.equal((await readAttachmentBytes(attachment.khoa_luu_tru)).toString(), "data");
  const history = await as(owner, () => listAiChats({}));
  assert.ok(history.success, history.message);
  assert.equal(history.chats.some(entry => entry.id === chat.id), false);
  await assert.rejects(fs.stat(path.join(storage, attachment.khoa_luu_tru)), { code: "ENOENT" });
  const result = await as(owner, remove);
  assert.ok(result.success, result.message);
  assert.equal(result.warning, undefined);
  const events = await db.nhat_ky_hoat_dong.findMany({ where: { doi_tuong_id: "hoi_thoai_ai:" + chat.id, hanh_dong: "AI_CHAT_DELETE" } });
  assert.equal(events.length, 1);
  assert.ok(!JSON.stringify(events).includes(attachment.khoa_luu_tru));
});
