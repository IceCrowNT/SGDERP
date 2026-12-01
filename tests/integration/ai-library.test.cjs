/* eslint-disable @typescript-eslint/no-require-imports -- Exercise the real Server Actions with an isolated DB and a simulated model. */
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID, createHash } = require("node:crypto");
const { mkdtemp, rm, readFile, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const Module = require("node:module");
const ExcelJS = require("exceljs");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_test_library_\d+$/);
const request = new AsyncLocalStorage();
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: request.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return originalLoad.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { storeAiSecret } = require("../../src/lib/ai-secret-store.ts");
const { askAi } = require("../../src/actions/ai.ts");
const { getAiChat } = require("../../src/actions/ai-chat.ts");
const { uploadDocument, createDocumentFolder } = require("../../src/actions/documents.ts");
const { executeAiLibraryTool, confirmAiLibraryProposal } = require("../../src/actions/ai-library.ts");
const originalFetch = global.fetch;
const savedStorage = process.env.DOCUMENT_STORAGE_DIR;
const savedVault = process.env.AI_SECRET_STORAGE_DIR;
const uid = randomUUID().slice(0, 8);
const sourceName = "BC tuan P.HCNS (23.11-27.11.2026).xlsx";
const confidentialBody = "Nội dung nội bộ giữ nguyên của phòng";
let storage, vault, company, department, writer, reader, basic, outsider, folder, source;
function ok(result) { assert.equal(result.success, true, result.message); return result; }
async function as(user, callback) {
  const token = await createSessionToken({ userId: user.id, companyId: user.company_id, sessionVersion: user.phien_ban_dang_nhap });
  return request.run(token, callback);
}
async function actor(label, grants, companyId, departmentId) {
  const permissions = await Promise.all(grants.map(async ([phan_he, hanh_dong]) => db.quyen.upsert({
    where: { phan_he_hanh_dong: { phan_he, hanh_dong } }, update: {}, create: { phan_he, hanh_dong, ten_quyen: phan_he + " " + hanh_dong },
  })));
  const role = await db.vai_tro.create({ data: { company_id: companyId, ma_vai_tro: uid + label, ten_vai_tro: label,
    danh_sach_quyen: { create: permissions.map(p => ({ permission_id: p.id })) } } });
  const employee = await db.nhan_su.create({ data: { company_id: companyId, department_id: departmentId, ho_ten: label,
    ma_nhan_su: uid + label, tinh_trang_lam_viec: "ACTIVE" } });
  return db.tai_khoan.create({ data: { company_id: companyId, employee_id: employee.id, ten_dang_nhap: uid + label, ten_hien_thi: label,
    mat_khau_bam: "disabled-for-login", danh_sach_vai_tro: { create: { role_id: role.id } } } });
}
async function workbook(body) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Báo cáo");
  ws.mergeCells("B4:E4");
  ws.getCell("B4").value = "(Từ ngày 23.11.2026 đến ngày 27.11.2026)";
  ws.getCell("B4").font = { bold: true };
  ws.getCell("B12").value = body;
  ws.getCell("C12").value = "Hạn xử lý 31/12/2026";
  ws.getCell("D12").value = { formula: "SUM(1,2)", result: 3 };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
async function newTurn(user, tools, { job = "GENERAL", conversationId, librarySelection, message = "Tạo báo cáo tuần kế tiếp cho phòng tôi" } = {}) {
  const requestId = randomUUID();
  let index = 0;
  const outputs = [];
  global.fetch = async (url, options) => {
    assert.equal(String(url), "https://api.openai.com/v1/responses");
    const req = JSON.parse(options.body);
    if (librarySelection) assert(req.input.some(item => typeof item.content === "string" && item.content.includes(`đã chọn tài liệu thư viện ID ${librarySelection.documentId} trong danh sách của tin nhắn ${librarySelection.messageId}`)));
    const previous = req.input.filter(i => i.type === "function_call_output").at(-1);
    if (previous) outputs.push(JSON.parse(previous.output));
    assert(!JSON.stringify(req.input).includes(confidentialBody), "The assistant only needs the reporting period");
    const next = tools[index++];
    const item = next ? { type: "function_call", name: next[0], arguments: JSON.stringify(next[1]), call_id: "lib" + index }
      : { type: "message", content: [{ type: "output_text", text: "Đã kiểm tra thư viện." }] };
    if (next) assert(req.tools.some(t => t.name === next[0]));
    return Response.json({ status: "completed", output: [item], usage: { input_tokens: 8, output_tokens: 4 } });
  };
  const response = ok(await as(user, () => askAi({ requestId, job, conversationId, message, librarySelection })));
  return { response, outputs, key: { conversationId: response.conversationId, requestId } };
}
before(async () => {
  storage = await mkdtemp(join(tmpdir(), "sdg-lib-week-"));
  vault = await mkdtemp(join(tmpdir(), "sdg-lib-vault-"));
  process.env.DOCUMENT_STORAGE_DIR = storage;
  process.env.AI_SECRET_STORAGE_DIR = vault;
  company = await db.cong_ty.create({ data: { ten_cong_ty: uid + " Library" } });
  const other = await db.cong_ty.create({ data: { ten_cong_ty: uid + " Other" } });
  department = await db.phong_ban.create({ data: { company_id: company.id, ma_phong_ban: "HCNS", ten_phong_ban: "Phòng HCNS" } });
  writer = await actor("Editor", [["DOCUMENTS","VIEW"], ["DOCUMENT_COLLAB","MANAGE"]], company.id, department.id);
  reader = await actor("Reader", [["DOCUMENTS","VIEW"]], company.id, department.id);
  basic = await actor("Basic", [], company.id, null);
  outsider = await actor("Outside", [["DOCUMENTS","MANAGE"]], other.id, null);
  await db.ket_noi_ai.create({ data: { company_id: company.id, ten_ket_noi: "Test", model_mac_dinh: "library-test", la_mac_dinh: true,
    tham_chieu_bi_mat: await storeAiSecret(company.id, "sk-test-library-secret-000000000000"), hau_to_khoa: "0000" } });
  const form = new FormData();
  form.set("area", "phong-" + department.id);
  form.set("name", "Báo cáo tuần");
  ok(await as(writer, () => createDocumentFolder(form)));
  folder = await db.thu_muc_tai_lieu.findFirstOrThrow({ where: { company_id: company.id, ten: "Báo cáo tuần" } });
  form.set("requestId", randomUUID()); form.set("folder", String(folder.id));
  form.set("title", sourceName); form.set("file", new File([await workbook("Bản tải lên")], sourceName));
  ok(await as(writer, () => uploadDocument(form)));
  source = await db.tai_lieu.findFirstOrThrow({ where: { company_id: company.id, thu_muc_id: folder.id } });
  const latest = await workbook(confidentialBody);
  const revisionKey = randomUUID();
  await writeFile(join(storage, revisionKey), latest);
  await db.phien_ban_tai_lieu.create({ data: { company_id: company.id, tai_lieu_id: source.id, nguoi_luu_id: writer.id,
    khoa_nguon: source.khoa_luu_tru, khoa_luu_tru: revisionKey, kich_thuoc: latest.length, sha256: createHash("sha256").update(latest).digest("hex") } });
});
after(async () => {
  global.fetch = originalFetch; Module._load = originalLoad;
  for (const [key, value] of [["DOCUMENT_STORAGE_DIR", savedStorage], ["AI_SECRET_STORAGE_DIR", savedVault]]) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  if (storage) await rm(storage, { recursive: true, force: true });
  if (vault) await rm(vault, { recursive: true, force: true });
  await db.$disconnect();
});
test("weekly proposal uses the latest saved departmental workbook; confirming twice creates one editable copy", async () => {
  const turn = await newTurn(writer, [
    ["search_library_documents", { area: "department", fileType: "xlsx", search: "BC tuan" }],
    ["inspect_library_workbook", { id: source.id }], ["prepare_library_weekly_report", { sourceId: source.id }],
  ]);
  assert.equal(turn.response.libraryProposal.sourceStart, "2026-11-23");
  assert.equal(turn.response.libraryProposal.targetEnd, "2026-12-04");
  assert.deepEqual(turn.response.libraryProposal.changes.map(c => [c.sheet,c.cell]), [["Báo cáo","B4"]]);
  const copyCount = () => db.tai_lieu.count({ where: { company_id: company.id, ten_tep_goc: turn.response.libraryProposal.filename } });
  assert.equal(await copyCount(), 0);
  assert.equal((await as(reader, () => confirmAiLibraryProposal(turn.key))).success, false);
  const [first, second] = await Promise.all([1,2].map(() => as(writer, () => confirmAiLibraryProposal(turn.key))));
  const approved = ok(first); assert.equal(ok(second).id, approved.id);
  assert.notEqual(approved.id, source.id);
  const row = await db.tai_lieu.findUniqueOrThrow({ where: { id: approved.id } });
  assert.equal(row.thu_muc_id, folder.id); assert.equal(row.khu_vuc, source.khu_vuc);
  assert.notEqual(row.ten_tep_goc, source.ten_tep_goc); assert.equal(row.ten_tep_goc, turn.response.libraryProposal.filename);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await readFile(join(storage, row.khoa_luu_tru)));
  const ws = wb.getWorksheet("Báo cáo");
  assert.match(ws.getCell("B4").text, /30\.11\.2026.+04\.12\.2026/);
  assert.equal(ws.getCell("B12").text, confidentialBody); assert.equal(ws.getCell("C12").text, "Hạn xử lý 31/12/2026");
  assert.equal(ws.getCell("D12").formula, "SUM(1,2)"); assert(ws.getCell("B4").font.bold);
  assert.equal(ws.getCell("E4").master.address, "B4");
  assert.equal(await copyCount(), 1);
  const result = ok(await as(writer, () => getAiChat({ id: turn.key.conversationId }))).messages.at(-1);
  assert.equal(result.libraryResult.id, row.id); assert(result.libraryLinks.some(l => l.id === source.id));
});
test("permissions, same-name conflict and changed sources do not create new files", async () => {
  const tool = (account, name, input, job = "GENERAL") => as(account, () => executeAiLibraryTool(name, input, job));
  const refused = async (account, name, input, job) => {
    const result = await tool(account, name, input, job).catch(() => null);
    assert(!result || (!result.proposal && result.output?.error));
  };
  await refused(basic, "inspect_library_workbook", { id: source.id });
  await refused(outsider, "inspect_library_workbook", { id: source.id });
  await refused(reader, "prepare_library_weekly_report", { sourceId: source.id });
  await refused(writer, "prepare_library_weekly_report", { sourceId: source.id }, "LOOKUP");
  const form = new FormData();
  form.set("area", source.khu_vuc); form.set("folder", String(folder.id)); form.set("requestId", randomUUID());
  form.set("title", "Bản trùng tên"); form.set("file", new File([await workbook("Tệp khác")], "Bản trùng tên.xlsx"));
  ok(await as(writer, () => uploadDocument(form)));
  const beforeCount = await db.tai_lieu.count({ where: { company_id: company.id } });
  const duplicate = await newTurn(writer, [["prepare_library_weekly_report", { sourceId: source.id, filename: "Bản trùng tên.xlsx" }]]);
  if (duplicate.response.libraryProposal) assert.equal((await as(writer, () => confirmAiLibraryProposal(duplicate.key))).success, false);
  else assert(duplicate.outputs.at(-1)?.error);
  const fresh = await newTurn(writer, [["prepare_library_weekly_report", { sourceId: source.id, filename: "Bản khác.xlsx" }]]);
  assert(fresh.response.libraryProposal);
  await db.tai_lieu.update({ where: { id: source.id }, data: { ten: "Tên đã sửa sau khi lập bản nháp" } });
  assert.equal((await as(writer, () => confirmAiLibraryProposal(fresh.key))).success, false);
  assert.equal(await db.tai_lieu.count({ where: { company_id: company.id } }), beforeCount);
});
test("a library choice binds an exact saved result to the turn and to request replay", async () => {
  const form = new FormData();
  form.set("area", source.khu_vuc); form.set("requestId", randomUUID());
  const currentSource = await db.tai_lieu.findUniqueOrThrow({ where: { id: source.id } });
  form.set("title", currentSource.ten); form.set("file", new File([await workbook("Mẫu hai")], "Mẫu hai.xlsx"));
  ok(await as(writer, () => uploadDocument(form)));
  const other = await db.tai_lieu.findFirstOrThrow({ where: { company_id: company.id, ten_tep_goc: "Mẫu hai.xlsx" } });
  const listing = await newTurn(writer, [
    ["search_library_documents", { area: "department", fileType: "xlsx", search: currentSource.ten }],
    ["inspect_library_workbook", { id: source.id }],
  ]);
  const { conversationId } = listing.key;
  const reply = ok(await as(writer, () => getAiChat({ id: conversationId }))).messages.at(-1);
  assert(reply.libraryLinks.find(item => item.id === source.id).location.includes(folder.ten));
  assert(reply.libraryLinks.some(item => item.id === other.id));
  const librarySelection = { messageId: reply.id, documentId: other.id };
  const message = "Chọn tệp này.";
  const testChoice = (options) => as(writer, () => askAi({ requestId: randomUUID(), conversationId, message, librarySelection, ...options }));
  assert.equal((await testChoice({ conversationId: undefined })).success, false);
  assert.equal((await testChoice({ librarySelection: { messageId: reply.id, documentId: 2147483647 } })).success, false);
  const foreign = await newTurn(reader, [["search_library_documents", { area: "department", fileType: "xlsx" }]]);
  const foreignMessage = ok(await as(reader, () => getAiChat({ id: foreign.key.conversationId }))).messages.at(-1);
  assert.equal((await testChoice({ librarySelection: { messageId: foreignMessage.id, documentId: other.id } })).success, false);
  const chosen = await newTurn(writer, [
    ["inspect_library_workbook", { id: source.id }],
    ["prepare_library_weekly_report", { sourceId: source.id }],
    ["prepare_library_weekly_report", { sourceId: other.id, filename: "Từ tệp đã chọn.xlsx" }],
  ], { conversationId, librarySelection, message });
  assert.equal(chosen.response.libraryProposal.sourceId, other.id);
  assert.equal(chosen.outputs.length, 2);
  assert(chosen.outputs.every(item => item.error?.includes(`ID ${other.id}`)));
  global.fetch = () => { throw Error("A replay must not call the model"); };
  assert.equal(ok(await testChoice({ requestId: chosen.key.requestId })).replay, true);
  assert.equal((await testChoice({ requestId: chosen.key.requestId, librarySelection: { messageId: reply.id, documentId: source.id } })).success, false);
  assert.equal(await db.tai_lieu.count({ where: { company_id: company.id, ten_tep_goc: "Từ tệp đã chọn.xlsx" } }), 0);
});
test("moving department revokes access to the old chat and its saved copy", async () => {
  const proposal = await newTurn(writer, [["prepare_library_weekly_report", { sourceId: source.id, filename: "Báo cáo phòng đã chuyển.xlsx" }]]);
  const approved = ok(await as(writer, () => confirmAiLibraryProposal(proposal.key)));
  const newDept = await db.phong_ban.create({ data: { company_id: company.id, ma_phong_ban: "MOVED", ten_phong_ban: "Phòng mới" } });
  await db.nhan_su.update({ where: { id: writer.employee_id }, data: { department_id: newDept.id } });
  const restored = await as(writer, () => getAiChat({ id: proposal.key.conversationId }));
  assert.equal(restored.success, false);
  const { GET } = require("../../src/app/media/documents/[id]/route.ts");
  const download = await as(writer, () => GET(new Request("http://localhost/file"), { params: Promise.resolve({ id: approved.id }) }));
  assert.equal(download.status, 404);
});
