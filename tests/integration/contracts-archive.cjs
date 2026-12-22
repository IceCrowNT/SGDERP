/* eslint-disable @typescript-eslint/no-require-imports -- Dùng phiên và DB cô lập của contracts-review.test.cjs. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { PDFDocument } = require("pdf-lib");
const { readContractBytes } = require("../../src/lib/contract-files.ts");
const { loadContractDetail } = require("../../src/lib/contract-queries.ts");
const { uploadContractScan, compareContractScan, decideContractArchive } = require("../../src/actions/contract-archive.ts");
const { storeAiSecret } = require("../../src/lib/ai-secret-store.ts");
const { getAccountNotifications } = require("../../src/actions/notification.ts");

module.exports = function registerArchiveTests({
  db, appraisalSetup, ok, fails, detail, toNegotiation, approve, sign, attach, archiveUser, signedFiles,
  checkNoAccess, checkRecipients, setRole, previewPdf,
}) {
  async function setup(t, annex = false) {
    const oldFetch = global.fetch;
    const oldPath = process.env.AI_SECRET_STORAGE_DIR;
    process.env.AI_SECRET_STORAGE_DIR = path.join(process.env.CONTRACT_STORAGE_DIR, "vault");
    t.after(() => {
      global.fetch = oldFetch;
      if (oldPath) process.env.AI_SECRET_STORAGE_DIR = oldPath;
      else delete process.env.AI_SECRET_STORAGE_DIR;
    });
    const ctx = await appraisalSetup();
    const calls = [];
    global.fetch = async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      calls.push(options.body);
      const body = JSON.parse(options.body);
      assert.equal(body.text.format.name, "contract_compare");
      assert.equal(body.store, false);
      if (ctx.onCall) await ctx.onCall();
      return Response.json({ id: "resp_pc01", status: "completed", usage: { input_tokens: 12, output_tokens: 7 },
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ priority: [] }) }] }] });
    };
    const company_id = ctx.author.session.companyId;
    const connection = await db.ket_noi_ai.create({ data: {
      company_id, ten_ket_noi: "Thử bước 6", model_mac_dinh: "test", la_mac_dinh: true,
      tham_chieu_bi_mat: await storeAiSecret(company_id, "sk-test-pc01-secret-0000"), hau_to_khoa: "0000",
    } });
    for (const job of ["CONTRACT_EXTRACT", "CONTRACT_COMPARE"]) {
      await db.cau_hinh_tac_vu_ai.create({ data: { company_id, ma_tac_vu: job, ket_noi_ai_id: connection.id } });
    }
    const clerk = await archiveUser(ctx);
    const secondClerk = await archiveUser(ctx, "An");
    const delegate = await ctx.account("Kế toán nhập", ctx.team, ["UPLOAD_SCAN"]);
    const initial = await toNegotiation(ctx);
    if (annex) await attach(ctx.author, initial, "PHU_LUC");
    ok(await sign(ctx.author, await approve(ctx, initial)));
    const { id } = initial;
    const prints = await Promise.all((await signedFiles(id)).map(readContractBytes));
    return Object.assign(ctx, { clerk, secondClerk, delegate, id, prints, calls, current: () => detail(clerk, id) });
  }
  const args = (h) => ({ id: h.id, revision: h.revision, versionId: h.versions[0].id, requestId: randomUUID() });
  function upload(actor, h, bytes, extra = {}) {
    const body = new FormData();
    for (const [k, v] of Object.entries({ ...args(h), ...extra })) body.set(k, String(v));
    body.set("file", new File([bytes], "Ban quet 2026.pdf", { type: "application/pdf" }));
    return actor.as(() => uploadContractScan(body));
  }
  const compare = (actor, h, extra = {}) => actor.as(() => compareContractScan({
    ...args(h), scanId: h.archive.scan.id, ...extra,
  }));
  const decide = (actor, h, decision, extra = {}) => actor.as(() => decideContractArchive({
    ...args(h), decision, ...(decision === "assign" ? {} : { scanId: h.archive.scan.id, reportId: h.archive.reportId }),
    ...(decision === "archive" && { received: true }), ...extra,
  }));
  async function bundle(prints, edited = false) {
    const doc = await PDFDocument.create();
    for (const print of prints) {
      const src = await PDFDocument.load(print);
      for (const page of await doc.copyPages(src, src.getPageIndices())) doc.addPage(page);
    }
    if (edited) doc.getPage(0).drawText("12.000 VND", { x: 74, y: 420, size: 14 });
    return Buffer.from(await doc.save());
  }

  test("Lưu trữ PC01 · giao đúng người, hồ sơ khớp, khóa tệp, hoàn thành một lần", async t => {
    const ctx = await setup(t, true);
    const { clerk, secondClerk, delegate, reader, current, id, prints } = ctx;
    const h = await current();
    const scan = await bundle(prints);
    await checkNoAccess(delegate, id);
    assert.equal(h.archive.canUpload, true);
    assert.equal(h.archive.canDecide, false);
    fails(await upload(delegate, h, scan));
    fails(await upload(reader, h, scan));
    fails(await upload(clerk, h, Buffer.from("PDF")));
    fails(await decide(clerk, h, "assign", { accountId: reader.id, employeeId: reader.employee }));
    ok(await decide(clerk, h, "assign", { accountId: delegate.id, employeeId: delegate.employee }));
    await checkRecipients(id, clerk, secondClerk, delegate);
    const assigned = await detail(delegate, id);
    assert.equal(assigned.archive.canUpload, true);
    assert.equal(assigned.archive.canAssign, false);
    await setRole(delegate, false);
    fails(await upload(delegate, assigned, scan));
    await setRole(delegate, true);
    const requestId = randomUUID();
    const first = ok(await upload(delegate, assigned, scan, { requestId }));
    assert.equal(ok(await upload(delegate, assigned, scan, { requestId })).pdfId, first.pdfId);
    fails(await upload(delegate, assigned, prints[0], { requestId }));
    const submitted = await current();
    assert.equal(submitted.revision, first.revision);
    assert.equal(submitted.archive.scan.id, first.pdfId);
    assert.equal(submitted.archive.canDecide, false);
    fails(await compare(reader, submitted));
    fails(await compare(delegate, submitted, { scanId: first.pdfId + 1 }));
    const comparisonId = randomUUID();
    ok(await compare(delegate, submitted, { requestId: comparisonId }));
    ok(await compare(delegate, submitted, { requestId: comparisonId }));
    assert.equal(ctx.calls.length, 1);
    const reviewed = await current();
    assert.equal(reviewed.status, "CHO_LUU_TRU");
    assert.equal(reviewed.archive.report.pages.length, 2);
    assert.equal(reviewed.archive.report.blocked, false);
    assert.equal(reviewed.archive.report.hasDifferences, false);
    await checkRecipients(id, clerk, secondClerk);
    assert.equal((await detail(delegate, id)).archive.canUpload, false);
    for (const who of [reader, delegate, ctx.author]) fails(await decide(who, reviewed, "archive"));
    fails(await decide(clerk, reviewed, "archive", { received: false }));
    fails(await decide(clerk, reviewed, "cancel", { reason: "Chưa kiểm tra" }));
    const row = await db.tep_hop_dong.findUniqueOrThrow({ where: { id: first.pdfId } });
    const disk = path.join(process.env.CONTRACT_STORAGE_DIR, row.khoa_luu_tru);
    fs.writeFileSync(disk, "Lỗi");
    fails(await decide(clerk, reviewed, "archive"));
    fs.writeFileSync(disk, scan);
    const save = { requestId: randomUUID(), location: "Tủ A", reason: "Đã kiểm tra" };
    ok(await decide(clerk, reviewed, "archive", save));
    ok(await decide(clerk, reviewed, "archive", save));
    fails(await decide(secondClerk, reviewed, "archive"));
    fails(await upload(clerk, reviewed, scan));
    const done = await current();
    assert.deepEqual([done.status, done.version, done.round, done.archiveLocation], ["HOAN_THANH", h.version, h.round, "Tủ A"]);
    assert.ok(done.completedAt);
    assert.equal(done.signing.files.length, 2);
    const archived = done.history.find(turn => turn.outcomeCode === "XAC_NHAN_LUU");
    assert.equal(archived.roleCode, "VAN_THU");
    assert.equal(archived.role, "Kế toán");
    assert.equal(done.archive.scan.id, first.pdfId);
    assert.deepEqual(Buffer.from(await (await previewPdf(ctx.legal, done, first.pdfId)).arrayBuffer()), scan);
    assert.equal((await previewPdf(reader, done, reviewed.archive.reportId)).status, 404);
    await checkNoAccess(secondClerk, id);
    await checkRecipients(id);
  });

  test("Lưu trữ PC01 · báo cáo sai khác chỉ đọc, chờ xác nhận, thay bản quét và hủy", async t => {
    const ctx = await setup(t, true);
    const { clerk, secondClerk, legal, chief, accounting, current, id, prints } = ctx;
    ok(await upload(clerk, await current(), prints[0]));
    ok(await compare(clerk, await current()));
    const missing = await current();
    assert.ok(missing.archive.report.pages.some(p => p.issues.some(i => i.kind === "missing")));
    fails(await decide(clerk, missing, "archive", { reason: "Thiếu trang" }));
    const edited = await bundle(prints, true);
    ok(await upload(clerk, missing, edited));
    const next = await current();
    assert.equal(next.archive.report, null);
    fails(await decide(clerk, missing, "archive", { revision: next.revision, reason: "Bản cũ" }));
    ok(await compare(clerk, next));
    const change = await current();
    const reportId = change.archive.reportId;
    assert.ok(change.archive.report.pages[0].issues.some(i => i.kind === "amount"));
    assert.doesNotMatch(ctx.calls.join(" "), /12\.000|PHU_LUC|app\.test|Ban quet|PDF 1/);
    assert.equal(change.archive.reports.length, 2);
    for (const expert of [legal, chief, accounting]) {
      const rows = ok(await expert.as(() => getAccountNotifications(1, expert.id))).rows;
      assert.equal(rows.length, 2);
      assert.ok(rows.every(r => r.reportId && !r.actionLabel && r.targetId === id));
      const previous = await loadContractDetail(expert.session, id, undefined, missing.archive.reportId);
      assert.equal(previous.archive.scan.id, missing.archive.scan.id);
      assert.equal(previous.archive.readOnly, true);
      assert.equal(previous.archive.canDecide, false);
      assert.equal(previous.pending, false);
    }
    assert.equal(await loadContractDetail(ctx.reader.session, id, undefined, change.archive.scan.id), null);
    fails(await decide(clerk, change, "hold", { reason: " " }));
    ok(await decide(clerk, change, "hold", { reason: "Cần đối chiếu phụ lục." }));
    const held = await current();
    assert.equal(held.status, "CHO_XAC_NHAN_LAI");
    assert.equal(held.archive.canCancel, true);
    await checkNoAccess(secondClerk, id);
    fails(await decide(secondClerk, held, "cancel", { reason: "Hủy" }));
    fails(await decide(clerk, held, "cancel", { reason: "" }));
    ok(await decide(clerk, held, "cancel", { reason: "Hai bên không thống nhất" }));
    const cancelled = await current();
    assert.equal(cancelled.status, "DA_HUY");
    assert.equal(cancelled.completedAt, null);
    assert.equal(cancelled.archive.reportId, reportId);
    assert.equal(cancelled.archive.reason, "Hai bên không thống nhất");
    assert.equal(cancelled.archive.canUpload, false);
    assert.equal((await db.hop_dong.findUniqueOrThrow({where:{id}})).tep_luu_tru_id, null);
    assert.equal(await db.thong_bao_cong_viec.count({where:{hop_dong_id:id}}), 6);
    assert.equal((await previewPdf(legal, cancelled, next.archive.scan.id)).status, 200);
    fails(await decide(clerk, held, "archive", { reason: "Mở lại" }));
  });

  test("Lưu trữ PC01 · AI lỗi, thay tệp khi đối chiếu, xác nhận sai khác sau trao đổi", async t => {
    const ctx = await setup(t);
    const { clerk, current, prints, id } = ctx;
    ok(await upload(clerk, await current(), prints[0]));
    ctx.onCall = () => { throw new Error("Mất kết nối thử nghiệm"); };
    fails(await compare(clerk, await current()));
    const retry = await current();
    assert.equal(retry.archive.canCompare, true);
    assert.equal(retry.archive.canDecide, false);
    assert.equal(retry.archive.reports.length, 0);
    const items = ok(await clerk.as(() => getAccountNotifications(1, clerk.id)));
    assert.match(items.rows[0].actionLabel, /thử lại/);
    const edited = await bundle(prints, true);
    ctx.onCall = async () => { ok(await upload(clerk, retry, edited)); };
    fails(await compare(clerk, retry));
    ctx.onCall = null;
    const replaced = await current();
    assert.notEqual(replaced.archive.scan.id, retry.archive.scan.id);
    assert.equal(replaced.archive.report, null);
    ok(await compare(clerk, replaced));
    const ready = await current();
    assert.equal(ready.archive.reports.length, 1);
    assert.equal(ready.archive.report.hasDifferences, true);
    assert.equal(ready.archive.report.blocked, false);
    fails(await decide(clerk, ready, "archive"));
    ok(await decide(clerk, ready, "hold", { reason: "Kiểm tra lại" }));
    const held = await current();
    await setRole(clerk, false);
    fails(await decide(clerk, held, "archive", { reason: "Đồng ý" }));
    await setRole(clerk, true);
    const outcomes = await Promise.all([1, 2].map(() => decide(clerk, held, "archive", { reason: "Đã trao đổi" })));
    assert.equal(outcomes.filter(o => o.success).length, 1);
    assert.equal((await current()).status, "HOAN_THANH");
    assert.equal((await current()).archive.reason, "Đã trao đổi");
    assert.equal(await db.thong_bao_cong_viec.count({where:{hop_dong_id:id, da_doc_luc:null}}), 3);
  });
};
