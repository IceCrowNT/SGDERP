/* eslint-disable @typescript-eslint/no-require-imports -- Server Actions trên PostgreSQL thử PC01. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { changeContractLifecycle } = require("../../src/actions/contract-lifecycle.ts");
const { contractVersionName } = require("../../src/lib/contract.ts");
const { runContractReminders } = require("../../src/lib/contract-reminders.ts");
const { startContractOfficeLease, releaseContractOfficeLease } = require("../../src/lib/contract-files.ts");

module.exports = ({ db, setup, appraisalSetup, ok, fails, ready, send, detail, comment, decide,
  toLegal, toNegotiation, negotiate, vote, finalActors, setRole, checkNoAccess, getDashboardInbox, suggest, quote,
  getAccountNotifications, loadContractRegister, saveDraft, auditCount, previewPdf }) => {
  const change = (actor, h, action, reason) =>
    actor.as(() => changeContractLifecycle({ id: h.id, revision: h.revision, action, reason }));
  const list = (actor, status) => loadContractRegister(actor.session, {status});
  const messages = async (actor, pending = false) => ok(await actor.as(() => getAccountNotifications(1, actor.id, pending)));

  test("HĐ-23 · Cất, lọc và làm tiếp đúng nháp, chặn sai người, quyền và phiên cũ", async () => {
    const { author, head, reader } = await setup();
    const draft = await ready(author);
    assert.equal(draft.lifecycle, "shelve");
    const row = (await list(author)).rows[0];
    assert.equal(row.revision, draft.revision);
    assert.equal((await detail(reader,draft.id)).lifecycle, undefined);
    fails(await change(reader, draft, "shelve"));
    fails(await change(head, draft, "shelve"));
    fails(await change(author, draft, "stop"));
    await setRole(author, false);
    fails(await change(author, draft, "shelve"));
    await setRole(author, true);
    const before = await auditCount(row.id, author);
    const pair = await Promise.all([change(author, row, "shelve"), change(author, row, "shelve")]);
    assert.equal(pair.filter(p => p.success).length, 1);
    assert.equal(await auditCount(row.id, author), before + 1);
    const hidden = await detail(author, row.id);
    assert.deepEqual([hidden.status, hidden.canEdit, hidden.lifecycle, hidden.attachmentTurnId], ["DA_CAT",false,"resume",undefined]);
    fails(await send(author, hidden));
    fails(await saveDraft(author, {id: hidden.id, revision: hidden.revision}));
    fails(await change(author, draft, "resume"));
    assert.deepEqual((await list(author)).counts, { all: 0, mine: 0, pending: 0 });
    assert.equal((await list(reader)).total, 0);
    assert.equal((await list(reader, "DA_CAT")).total, 1);
    ok(await change(author, (await list(author, "DA_CAT")).rows[0], "resume"));
    const restored = await detail(author, row.id);
    assert.deepEqual([restored.status,restored.canEdit,restored.workingFile.id,restored.history.length,restored.version],
      ["NHAP", true, draft.workingFile.id, 0, 0]);
    assert.equal((await list(author, "DA_CAT")).total, 0);
    ok(await send(author, restored));
  });

  test("HĐ-23 · Quản lý dừng hồ sơ cùng công ty, giữ quyền nháp và duyệt riêng", async () => {
    const { author, lead, reader, account, team } = await setup();
    const manager = await account("Quản lý", team, ["MANAGE"]);
    const other = await setup();
    const foreign = await other.account("Khác", other.team, ["MANAGE"]);
    const draft = await ready(author);
    assert.equal((await detail(manager,draft.id)).lifecycle, undefined);
    fails(await change(manager,draft,"shelve"));
    ok(await send(author,draft));
    const active = await detail(manager,draft.id);
    assert.equal(active.lifecycle,"stop");
    assert.equal((await list(manager)).rows[0].lifecycle,"stop");
    assert.equal(active.canReview,false);
    fails(await decide(manager,active));
    fails(await change(reader,active,"stop"));
    await checkNoAccess(foreign,draft.id);
    fails(await change(foreign,active,"stop"));
    await setRole(manager,false);
    fails(await change(manager,active,"stop"));
    await setRole(manager,true);
    ok(await change(manager,active,"stop","Dừng hồ sơ treo"));
    const stopped = await detail(author,draft.id);
    assert.equal(stopped.status,"DA_DUNG");
    assert.equal(stopped.history[0].actor,manager.session.fullName);
    assert.equal(stopped.history[0].role,"Quản lý hợp đồng");
    assert.equal(stopped.history[0].reason,"Dừng hồ sơ treo");
    assert.equal((await list(manager)).total,0);
    assert.equal((await messages(lead)).rows[0].summary,"Hồ sơ hợp đồng đã dừng.");
    assert.equal(await db.han_xu_ly_hop_dong.count({where:{hop_dong_id:draft.id,ket_thuc_luc:null}}),0);
  });

  test("HĐ-23 · Dừng khi chờ duyệt, giữ tệp, ý kiến và lịch sử, thay chuông công việc bằng kết quả", async () => {
    const { author, lead, reader } = await setup();
    const draft = await ready(author);
    ok(await send(author, draft));
    const h = await detail(lead, draft.id);
    ok(await comment(lead, h));
    const active = await detail(author, h.id);
    assert.equal(active.lifecycle, "stop");
    fails(await change(lead,active,"stop"));
    fails(await change(author,draft,"stop"));
    fails(await change(author,active,"shelve"));
    fails(await change(author,active,"stop","x".repeat(3001)));
    ok(await change(author,active,"stop","  Đối tác đã đổi kế hoạch.  "));
    fails(await decide(lead,h));
    fails(await comment(lead,h));
    const stopped = await detail(lead, h.id);
    assert.deepEqual([stopped.status,stopped.canReview,stopped.pending,stopped.canComment,stopped.comments.length],
      ["DA_DUNG",false,false,false,1]);
    assert.equal(stopped.history[0].outcomeCode,"DUNG_HO_SO");
    assert.equal(stopped.history[0].reason,"Đối tác đã đổi kế hoạch.");
    assert.equal(stopped.history[0].actor,author.session.fullName);
    assert.ok(stopped.history[0].endedAt);
    assert.deepEqual(stopped.versions,h.versions);
    assert.ok((await previewPdf(lead,stopped)).ok);
    fails(await change(author, stopped, "resume"));
    assert.equal((await list(reader)).total,0);
    assert.deepEqual((await list(author,"DA_DUNG")).counts,{all:1,mine:1,pending:0});
    assert.equal((await getDashboardInbox(lead.session)).total,0);
    assert.equal((await messages(lead,true)).total,0);
    const info = await messages(lead);
    assert.equal(info.total,1);
    assert.equal(info.rows[0].actionLabel,null);
    assert.match(info.rows[0].summary,/đã dừng/);
    assert.equal(await db.han_xu_ly_hop_dong.count({where:{hop_dong_id:h.id,ket_thuc_luc:null}}),0);
    assert.deepEqual(await runContractReminders({
      companyId: lead.session.companyId, now: new Date(Date.now() + 7 * 86400000),
    }), []);
  });

  test("HĐ-23 · Dừng lượt chung không biến ứng viên thành người tham gia", async () => {
    const { head, legal, second } = await setup();
    const id = await toLegal(head);
    const pc = await detail(legal, id);
    ok(await comment(legal,pc));
    ok(await change(head, await detail(head,id), "stop"));
    await checkNoAccess(second,id);
    assert.equal((await detail(legal,id)).comments.length,1);
    assert.equal(await db.luot_xu_ly_hop_dong.count({where:{hop_dong_id:id,ket_thuc_luc:null}}),0);
    assert.equal(await db.luot_xu_ly_hop_dong.count({where:{hop_dong_id:id,trang_thai:"DONG_NHOM"}}),2);
  });

  test("HĐ-23 · Dừng sau lúc tự chốt vẫn giữ bản hoàn thành thẩm định", async () => {
    const { head, legal, chief, accounting } = await appraisalSetup();
    const id = await toLegal(head);
    const review = await detail(legal, id);
    ok(await suggest(legal, review, quote("PDF 1"), "PDF sửa", "Kiểm tra"));
    for (const actor of [legal,chief,accounting]) ok(await decide(actor,await detail(actor,id)));
    const before = await detail(head,id);
    assert.equal(before.phase4.stage,"ready");
    ok(await change(head,before,"stop"));
    const after = await detail(head,id);
    assert.equal(contractVersionName(after),"Bản hoàn thành thẩm định");
    assert.equal(after.canNegotiate,false);
    assert.equal(after.phase4,undefined);
  });

  test("HĐ-23 · Dừng thương thảo sau khi máy chủ Word lưu xong, không gửi chuông cho chính người dừng", async () => {
    const ctx = await appraisalSetup();
    const h = await toNegotiation(ctx);
    const lease = await startContractOfficeLease(h.id, h.workingFile.id);
    const blocked = await change(ctx.author, h, "stop");
    fails(blocked);
    assert.match(blocked.error, /ONLYOFFICE/);
    await releaseContractOfficeLease(h.id, h.workingFile.id, lease);
    ok(await change(ctx.author, h, "stop"));
    assert.equal((await messages(ctx.author)).total,0);
    assert.equal((await detail(ctx.author,h.id)).status,"DA_DUNG");
    fails(await negotiate(ctx.author,h));
  });

  test("HĐ-23 · Quản lý và người lập cùng được dừng khi đã đủ 4/4 và đang chờ ký nháy", async () => {
    const ctx = await appraisalSetup();
    const manager = await ctx.account("Quản lý",ctx.team,["MANAGE"]);
    const h = await toNegotiation(ctx);
    ok(await negotiate(ctx.author,h));
    for (const [actor,role] of finalActors(ctx)) ok(await vote(actor,await detail(actor,h.id),role));
    const pending = await detail(manager,h.id);
    assert.equal(pending.status,"CHO_KY_NHAY");
    assert.equal(pending.lifecycle,"stop");
    assert.equal((await detail(ctx.author,h.id)).lifecycle,"stop");
    ok(await change(manager,pending,"stop"));
    const stopped = await detail(ctx.author,h.id);
    assert.equal(stopped.status,"DA_DUNG");
    assert.equal(stopped.history.filter(t => t.stepCode==="DUYET_DONG_THOI" && t.outcomeCode==="DONG_Y").length,4);
    assert.equal((await messages(ctx.author,true)).total,0);
  });

  test("HĐ-23 · Dừng tại 3/4, phiếu cũ không thể chuyển sang ký nháy", async () => {
    const ctx = await appraisalSetup();
    const h = await toNegotiation(ctx);
    ok(await negotiate(ctx.author,h));
    const actors = finalActors(ctx);
    for (const [actor, role] of actors.slice(0,3)) ok(await vote(actor,await detail(actor,h.id),role));
    const [last, role] = actors[3];
    const open = await detail(last,h.id);
    ok(await change(ctx.author,await detail(ctx.author,h.id),"stop"));
    fails(await vote(last,open,role));
    const stopped = await detail(ctx.author,h.id);
    assert.equal(stopped.status,"DA_DUNG");
    assert.equal(stopped.signing, undefined);
    assert.equal(stopped.history.filter(t => t.stepCode==="DUYET_DONG_THOI" && t.outcomeCode==="DONG_Y").length,3);
    assert.equal(stopped.history.filter(t => t.outcomeCode==="DUNG_HO_SO").length,1);
    assert.equal((await messages(last,true)).total,0);
    assert.equal((await messages(last)).total,1);
    assert.equal((await messages(ctx.chief)).total,0);
  });
};
