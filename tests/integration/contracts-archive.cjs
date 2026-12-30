/* eslint-disable @typescript-eslint/no-require-imports -- Dùng phiên và DB cô lập của contracts-review.test.cjs. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { PDFDocument } = require("pdf-lib");
const { readContractBytes } = require("../../src/lib/contract-files.ts");
const { loadContractDetail, loadContractRegister } = require("../../src/lib/contract-queries.ts");
const { uploadContractScan, compareContractScan, decideContractArchive } = require("../../src/actions/contract-archive.ts");
const { getContractRegisterEdit, updateContractRegister } = require("../../src/actions/contract-register.ts");
const { GET: progress } = require("../../src/app/api/contracts/[contractId]/compare-progress/route.ts");
const { storeAiSecret } = require("../../src/lib/ai-secret-store.ts");
const { getAccountNotifications } = require("../../src/actions/notification.ts");
const { saveDeadlineSettings } = require("../../src/actions/contract-deadlines.ts");
const { defaultDeadlineDays, contractDueAt } = require("../../src/lib/contract-deadlines.ts");
const { runContractReminders } = require("../../src/lib/contract-reminders.ts");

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
      assert.ok(body.text.format.schema.properties.pairs.items.required.includes("fields"));
      assert.equal(body.store, false);
      const content = body.input[0].content;
      const pairs = content.filter(c => c.type === "input_text").map((_, i) => ({ pair: i + 1, readConfidence: 99, issues: [], fields: [] }));
      assert.ok(pairs.length > 0);
      assert.equal(content.filter(c => c.type === "input_image").length, pairs.length * 2);
      if (ctx.onCall) await ctx.onCall();
      if (ctx.invalid) pairs.length = 0;
      if (ctx.edited) pairs[0].issues.push({ kind: "change", before: "", after: "12.000 VND", changeConfidence: 99,
        evidence: "clear", title: "Giá trị hợp đồng", clause: "Điều 3" });
      return Response.json({ id: "resp_pc01", status: "completed", usage: { input_tokens: 12, output_tokens: 7 },
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ pairs }) }] }] });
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

  test("Lưu trữ PC01 · người lập nhập, thay bộ thiếu, thử lại và nhắc đúng Kế toán từ lần nhập cuối", async t => {
    const ctx = await setup(t, true);
    const {author, clerk, secondClerk, delegate, id, prints} = ctx;
    const other = await ctx.account("Người khác", ctx.team, ["CREATE","READ_ALL"]);
    const manager = await ctx.account("Cài đặt", ctx.team, ["MANAGE_DEADLINES"]);
    const own = () => detail(author, id);
    const open = () => db.han_xu_ly_hop_dong.findMany({where:{hop_dong_id:id,ket_thuc_luc:null}});
    const initial = await own();
    assert.equal(initial.archive.canUpload, true);
    assert.equal(initial.archive.canAssign, false);
    assert.deepEqual(await open(), []);
    assert.equal((await detail(other,id)).archive.canUpload, false);
    fails(await upload(other, initial, prints[0]));
    await setRole(author, false);
    fails(await upload(author, initial, prints[0]));
    await setRole(author, true);
    const requestId = randomUUID();
    const first = ok(await upload(author, initial, prints[0], {requestId}));
    assert.equal(ok(await upload(author, initial, prints[0], {requestId})).pdfId, first.pdfId);
    const before = await own();
    assert.equal(before.archive.canCompare, true);
    assert.equal(before.pending, false);
    assert.equal((await open()).length, 1);
    const [old] = await open();
    assert.equal(old.so_ngay, 2);
    assert.equal(old.bat_dau_luc.toISOString(), before.archive.scan.createdAt);
    assert.deepEqual(old.den_han_luc, contractDueAt(old.bat_dau_luc, 2, false));
    const notice = async actor => ok(await actor.as(() => getAccountNotifications(1, actor.id))).rows
      .find(row => row.targetId === id && !row.reportId);
    assert.match((await notice(clerk)).actionLabel, /Đã nhận bản quét.*Hạn/);
    fails(await compare(other,before));
    ok(await compare(author,before));
    const blocked = await own();
    assert.equal(blocked.archive.report.blocked, true);
    assert.equal(blocked.archive.canUpload, true);
    assert.equal(blocked.archive.canDecide, false);
    const days = {...defaultDeadlineDays,CHO_LUU_TRU:3};
    ok(await manager.as(() => saveDeadlineSettings({version:null,days})));
    const full = await bundle(prints);
    ok(await upload(author, blocked, full));
    const submitted = await own();
    const [limit] = await open();
    assert.notEqual(limit.id, old.id);
    assert.equal(limit.so_ngay, 3);
    assert.equal(limit.bat_dau_luc.toISOString(), submitted.archive.scan.createdAt);
    assert.deepEqual(limit.den_han_luc, contractDueAt(limit.bat_dau_luc, 3, false));
    assert.ok((await db.han_xu_ly_hop_dong.findUniqueOrThrow({where:{id:old.id}})).ket_thuc_luc);
    ctx.invalid = true;
    fails(await compare(author,submitted));
    ctx.invalid = false;
    assert.equal((await own()).archive.canCompare, true);
    const job = randomUUID();
    const read = actor => actor.as(() => progress(new Request(
      `http://app.test/api/contracts/${id}/compare-progress?scanId=${submitted.archive.scan.id}&requestId=${job}`),
    {params:Promise.resolve({contractId:String(id)})}));
    ctx.onCall = async () => {
      assert.equal((await read(other)).status,404);
      for (let i=0;i<50;i++) {
        if ((await read(author)).status === 200) return;
        await new Promise(resolve => setTimeout(resolve,20));
      }
      assert.fail("Người lập chưa đọc được tiến độ.");
    };
    ok(await compare(author, submitted,{requestId:job}));
    const reviewed = await own();
    assert.equal(reviewed.archive.report.blocked,false);
    assert.equal(reviewed.archive.canUpload,false);
    assert.equal(reviewed.archive.canDecide,false);
    assert.equal(reviewed.archive.reports.length,2);
    fails(await upload(author,reviewed,full));
    fails(await decide(author,reviewed,"archive"));
    fails(await decide(author,reviewed,"hold",{reason:"Kiểm tra"}));
    fails(await decide(author,reviewed,"assign",{accountId:delegate.id,employeeId:delegate.employee}));
    assert.match((await notice(secondClerk)).actionLabel,/Đã đối chiếu.*Hạn/);
    assert.equal((await open()).length,1);
    assert.equal((await open())[0].id,limit.id);
    assert.equal((await ctx.current()).deadlines[0].due,limit.den_han_luc.toISOString());
    const remind = async now => (await runContractReminders({companyId:author.session.companyId,now}))
      .map(r=>r.accountId).sort((a,b)=>a-b);
    assert.deepEqual(await remind(limit.nhac_luc),[clerk.id,secondClerk.id]);
    assert.deepEqual(await remind(limit.nhac_luc),[]);
    ok(await decide(clerk,reviewed,"archive"));
    assert.deepEqual(await open(),[]);
    assert.deepEqual(await remind(new Date(+limit.den_han_luc+1)),[]);
  });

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
    assert.equal((await detail(ctx.author,id)).archive.canCompare,false);
    fails(await compare(ctx.author,submitted));
    assert.equal((await db.luot_xu_ly_hop_dong.findFirstOrThrow({
      where:{hop_dong_id:id,vai_tro:"NHAP_BAN_QUET",trang_thai:"CHO_XU_LY"},
    })).han_xu_ly_id,null);
    fails(await compare(reader, submitted));
    fails(await compare(delegate, submitted, { scanId: first.pdfId + 1 }));
    const comparisonId = randomUUID();
    const readProgress = actor => actor.as(() => progress(
      new Request(`http://app.test/api/contracts/${id}/compare-progress?scanId=${first.pdfId}&requestId=${comparisonId}`),
      { params: Promise.resolve({contractId: String(id)}) }));
    ctx.onCall = async () => {
      for (let i = 0; i < 50; i++) {
        const response = await readProgress(delegate);
        if (response.ok && response.status !== 204) {
          const value = await response.json();
          if (value.stage === "ai") {
            assert.ok(value.total > 0 && value.pages.length > 0);
            assert.deepEqual(Object.keys(value).sort(), ["completed", "kinds", "pages", "stage", "total"]);
            assert.match(response.headers.get("cache-control"), /no-store/);
            assert.equal((await readProgress(clerk)).status, 204);
            assert.equal((await readProgress(reader)).status, 404);
            return;
          }
        }
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert.fail("Chưa đọc được tiến độ AI");
    };
    assert.equal(ok(await compare(delegate, submitted, { requestId: comparisonId })).usedAi, true);
    ctx.onCall = null;
    assert.equal((await readProgress(delegate)).status, 204);
    const firstCalls = ctx.calls.length;
    assert.ok(firstCalls > 0);
    ok(await compare(delegate, submitted, { requestId: comparisonId }));
    assert.equal(ctx.calls.length, firstCalls);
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
    ctx.edited = true;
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

  test("Lưu trữ PC01 · chọn vị trí cùng công ty và lưu khi có cảnh báo mà không cần lý do", async t => {
    const ctx = await setup(t);
    ctx.edited = true;
    const { clerk, author, current, prints, id } = ctx;
    const createPlace = (name, parent_id = null, active = true) => db.vi_tri.create({ data: {
      company_id: clerk.session.companyId, ten_vi_tri: name, parent_id, dang_su_dung: active,
      loai_vi_tri: parent_id ? "KHU_VUC" : "PHONG",
    } });
    const room = await createPlace("Phòng Kế toán");
    const cabinet = await createPlace("Tủ giấy", room.id);
    const closed = await createPlace("Phòng cũ", null, false);
    ok(await upload(clerk, await current(), await bundle(prints, true)));
    ok(await compare(clerk, await current()));
    const ready = await current();
    assert.equal(ready.archive.report.hasDifferences, true);
    const amount = ready.archive.report.pages[0].issues.find(i => i.kind === "amount");
    assert.equal(amount.confidence, 99);
    assert.equal(amount.evidence, "clear");
    assert.equal(amount.title, "Giá trị hợp đồng");
    assert.equal(amount.clause, "Điều 3");
    assert.deepEqual(ready.archive.locations.map(l => l.label), ["Phòng Kế toán", "Phòng Kế toán / Tủ giấy"]);
    assert.deepEqual((await detail(author, id)).archive.locations, []);
    fails(await decide(clerk, ready, "archive", { locationId: closed.id }));
    fails(await decide(clerk, ready, "archive", { locationId: 2147483647 }));
    ok(await decide(clerk, ready, "archive", { locationId: cabinet.id }));
    await db.vi_tri.update({ where: {id: cabinet.id}, data: {ten_vi_tri: "Tủ mới"} });
    const done = await current();
    assert.equal(done.archiveLocation, "Phòng Kế toán / Tủ giấy");
    assert.equal(done.archive.reason, null);
    assert.deepEqual(done.archive.locations, []);
  });

  test("Lưu trữ PC01 · bổ sung sổ, sửa sau lưu theo quyền, bảo toàn tệp và phiên bản", async t => {
    const { clerk, author, delegate, head, reader, current, prints, id, team, account } = await setup(t);
    const manager = await account("Quản lý",team,["MANAGE"]);
    assert.equal((await detail(manager,id)).lifecycle,undefined);
    const edit = actor => actor.as(() => getContractRegisterEdit(id));
    const change = (actor, input) => actor.as(() => updateContractRegister(input));
    ok(await upload(clerk, await current(), await bundle(prints)));
    ok(await compare(clerk, await current()));
    const ready = await current();
    fails(await edit(manager));
    fails(await decide(manager, ready, "archive"));
    fails(await edit(clerk));
    fails(await edit(author));
    fails(await decide(author, ready, "archive"));
    const fields = {title:ready.title, type:"Mua bán", number:"TEST-2026", partner:"Đơn vị kiểm thử", taxCode:"0123456789",
      amount:"123456789012345678",currency:"VND",signedOn:"2026-12-23",validFrom:"2026-12-24",validTo:"2027-12-24"};
    fails(await decide(clerk, ready, "archive", { fields:{...fields,validTo:"2025-12-24"} }));
    assert.equal((await current()).revision,ready.revision);
    ok(await decide(clerk, ready, "archive", { fields }));
    const saved = await current();
    assert.equal(saved.canEditRegister,true);
    assert.equal(saved.amount,fields.amount);
    assert.equal(saved.registerHistory.length,1);
    assert.equal((await detail(author,id)).canEditRegister,true);
    for (const actor of [author,clerk,head,reader,manager]) {
      const list = await loadContractRegister(actor.session,{q:saved.code});
      assert.equal(list.rows.find(row => row.id === id).canEditRegister,actor === author || actor === clerk || actor === manager);
    }
    const record = ok(await edit(clerk));
    assert.deepEqual(ok(await edit(manager)).fields,fields);
    assert.deepEqual(ok(await edit(author)).fields,fields);
    assert.deepEqual(record.fields,fields);
    assert.equal(record.scanId,ready.archive.scan.id);
    const input = {id,revision:record.revision, fields:{...fields,amount:"23000000",title:"Tên cập nhật"}, location:"Tủ 3"};
    for (const actor of [delegate,head,reader]) {
      fails(await edit(actor));
      fails(await change(actor,input));
    }
    await setRole(manager,false);
    fails(await change(manager,input));
    await setRole(manager,true);
    await setRole(author,false);
    fails(await edit(author));
    fails(await change(author,input));
    await setRole(author,true);
    fails(await change(clerk,{...input,scanId:1}));
    fails(await change(clerk,{...input,locationId:2147483647}));
    const results = await Promise.all([change(author,input),change(clerk,input)]);
    assert.equal(results.filter(r => r.success).length,1);
    const after = await current();
    assert.equal(after.status,"HOAN_THANH");
    assert.equal(after.archiveLocation,"Tủ 3");
    assert.equal(after.title,input.fields.title);
    assert.equal(after.registerHistory.length,2);
    assert.deepEqual(after.registerHistory[0].changes.find(c => c.field === "amount"),
      {field:"amount",before:fields.amount,after:input.fields.amount});
    assert.equal(after.completedAt,saved.completedAt);
    assert.deepEqual(after.versions,saved.versions);
    assert.equal(after.archive.scan.id,record.scanId);
    assert.equal(after.archive.reportId,ready.archive.reportId);
    ok(await change(clerk,{...input,revision:after.revision}));
    assert.equal((await current()).revision,after.revision);
    ok(await change(author,{...input,revision:after.revision,fields:{...input.fields,amount:"24000000"}}));
    const final = await current();
    assert.equal(final.registerHistory[0].actor,author.session.fullName);
    assert.equal(final.amount,"24000000");
    assert.deepEqual(final.versions,saved.versions);
    assert.equal(final.archive.scan.id,record.scanId);
    ok(await change(manager,{...input,revision:final.revision,fields:{...input.fields,amount:"25000000"}}));
    const updated = await current();
    assert.equal(updated.registerHistory[0].actor,manager.session.fullName);
    assert.equal(updated.amount,"25000000");
    assert.deepEqual(updated.versions,saved.versions);
    assert.equal(updated.archive.scan.id,record.scanId);
    const log = await db.nhat_ky_hoat_dong.findFirstOrThrow({where:{hanh_dong:"CAP_NHAT_THONG_TIN",doi_tuong_id:String(id)}});
    assert.doesNotMatch(JSON.stringify(log),/23000000|Tên cập nhật|Tủ 3/);
  });

  test("Lưu trữ PC01 · chuyển sang dự phòng khi mất kết nối AI", async t => {
    const ctx = await setup(t);
    const { clerk, current, prints } = ctx;
    ok(await upload(clerk, await current(), prints[0]));
    ctx.onCall = () => { throw new TypeError("Mất kết nối thử nghiệm"); };
    ok(await compare(clerk, await current()));
    assert.equal((await current()).archive.report.method, "ocr");
  });

  test("Lưu trữ PC01 · AI lỗi, thay tệp khi đối chiếu, xác nhận sai khác sau trao đổi", async t => {
    const ctx = await setup(t);
    const { clerk, current, prints, id } = ctx;
    ok(await upload(clerk, await current(), prints[0]));
    ctx.invalid = true;
    fails(await compare(clerk, await current()));
    const retry = await current();
    ctx.invalid = false;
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
    ctx.edited = true;
    ok(await compare(clerk, replaced));
    const ready = await current();
    assert.equal(ready.archive.reports.length, 1);
    assert.equal(ready.archive.report.hasDifferences, true);
    assert.equal(ready.archive.report.blocked, false);
    fails(await decide(clerk, ready, "archive", { received: false }));
    fails(await decide(clerk, ready, "hold", { reason: "" }));
    ok(await decide(clerk, ready, "hold", { reason: "Kiểm tra lại" }));
    const held = await current();
    await setRole(clerk, false);
    fails(await decide(clerk, held, "archive", { reason: "Đồng ý" }));
    await setRole(clerk, true);
    const outcomes = await Promise.all([1, 2].map(() => decide(clerk, held, "archive")));
    assert.equal(outcomes.filter(o => o.success).length, 1);
    assert.equal((await current()).status, "HOAN_THANH");
    assert.equal((await current()).archive.reason, null);
    assert.equal((await current()).archiveLocation, "");
    assert.equal(await db.thong_bao_cong_viec.count({where:{hop_dong_id:id, da_doc_luc:null}}), 3);
  });
};
