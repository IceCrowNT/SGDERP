/* eslint-disable @typescript-eslint/no-require-imports -- Dùng chung cơ sở dữ liệu kiểm thử PC01. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { getAccountNotifications } = require("../../src/actions/notification.ts");
const { runContractReminders } = require("../../src/lib/contract-reminders.ts");
const { contractReminderAt } = require("../../src/lib/contract-deadlines.ts");

module.exports = ({
  db, setup, appraisalSetup, ok, ready, send, detail, decide, assign, toLegal, toNegotiation, negotiate, vote,
  getNotificationPulse, markNotificationRead,
}) => {
  const open = hop_dong_id => db.han_xu_ly_hop_dong.findFirstOrThrow({ where: { hop_dong_id, ket_thuc_luc: null } });
  const run = (ctx, now, dryRun) => runContractReminders({ companyId: ctx.head.session.companyId, now, dryRun });
  const pulse = async actor => ok(await actor.as(() => getNotificationPulse(0, actor.id)));
  const read = async (actor, id) => ok(await actor.as(() => markNotificationRead(id, actor.id, "task")));
  const ids = result => result.map(r => r.accountId).sort((a, b) => a - b);
  const stamps = id => db.lan_nhac_hop_dong.findMany({ where: { han_xu_ly_id: id }, orderBy: { id: "asc" } });

  test("HĐ-21 hai máy cùng quét, chạy thử, đã đọc hoặc xóa tin, đúng hạn và khi quá hạn", async () => {
    const ctx = await setup();
    const { author, lead } = ctx;
    const h = await ready(author);
    ok(await send(author, h));
    const limit = await open(h.id);
    assert.deepEqual(limit.nhac_luc, contractReminderAt(limit.bat_dau_luc, limit.so_ngay, limit.thu_bay_ca_ngay));
    const original = (await pulse(lead)).latest;
    const inbox = async (filter, chat = false) => ok(await lead.as(() =>
      getAccountNotifications(1, lead.id, filter, undefined, chat)));
    async function checkFilter(current) {
      for (const filter of ["all", "new", "upcoming", "overdue"]) {
        const result = await inbox(filter);
        const expected = current && (filter === "all" || filter === current) ? [h.id] : [];
        assert.deepEqual(result.rows.map(row => row.targetId), expected, filter);
        assert.equal(result.total, expected.length);
      }
    }
    await checkFilter("new");
    await read(lead, original.id);
    // Đặt hạn quanh giờ chạy thử để kiểm cả nhãn trên chuông lẫn thời điểm phát.
    const now = Date.now();
    const early = new Date(now - 30000);
    const due = new Date(now + 600000);
    await db.han_xu_ly_hop_dong.update({
      where: { id: limit.id },
      data: { bat_dau_luc: new Date(now - 86400000), nhac_luc: early, den_han_luc: due },
    });
    await db.luot_xu_ly_hop_dong.updateMany({
      where: { han_xu_ly_id: limit.id }, data: { created_at: new Date(now - 86400000) },
    });
    assert.deepEqual(await run(ctx, new Date(+early - 1)), []);
    assert.deepEqual(ids(await run(ctx, early, true)), [lead.id]);
    assert.deepEqual(await stamps(limit.id), []);
    assert.equal((await pulse(lead)).unread, 0);
    const both = await Promise.all([run(ctx, early), run(ctx, early)]);
    assert.deepEqual(ids(both.flat()), [lead.id]);
    const upcoming = await pulse(lead);
    assert.equal(upcoming.unread, 1);
    assert.equal(upcoming.latest.targetId, h.id);
    assert.match(upcoming.latest.actionLabel, /Sắp đến hạn/);
    assert.ok(upcoming.latest.id > original.id);
    await checkFilter("upcoming");
    assert.equal((await inbox("upcoming", true)).total, 0);
    await read(lead, upcoming.latest.id);
    assert.equal((await inbox("upcoming")).rows[0].unreadCount, 0);
    await db.thong_bao_cong_viec.delete({ where: { id: upcoming.latest.id } });
    assert.deepEqual(await run(ctx, new Date(+early + 1000)), []);
    assert.deepEqual(await run(ctx, due), []);
    assert.equal((await pulse(lead)).unread, 0);
    const overdue = new Date(now - 1000);
    await db.han_xu_ly_hop_dong.update({ where: { id: limit.id }, data: { den_han_luc: overdue } });
    assert.deepEqual(ids(await run(ctx, new Date(+overdue + 1))), [lead.id]);
    assert.deepEqual(await run(ctx, due), []);
    const late = await pulse(lead);
    assert.equal(late.unread, 1);
    assert.match(late.latest.actionLabel, /Quá hạn/);
    await checkFilter("overdue");
    assert.deepEqual((await stamps(limit.id)).map(r => r.loai_nhac), ["TRUOC_HAN", "QUA_HAN"]);
    ok(await decide(lead, await detail(lead, h.id)));
    await checkFilter(null);
    assert.equal((await pulse(lead)).unread, 0);
    assert.ok((await db.han_xu_ly_hop_dong.findUniqueOrThrow({ where: { id: limit.id } })).ket_thuc_luc);
  });

  test("HĐ-21 chỉ nhắc người còn quyền và giữ lượt, không nhắc bù trước khi nhận, không nhắc sau trả sửa", async () => {
    const ctx = await appraisalSetup();
    const { head, legal, second, assistant } = ctx;
    const id = await toLegal(head);
    const limit = await open(id);
    const { nhac_luc: early, den_han_luc: due } = limit;
    assert.deepEqual(early, contractReminderAt(limit.bat_dau_luc, 2, false));
    const foreign = await setup();
    assert.deepEqual(await run(foreign, early), []);
    await db.tai_khoan_vai_tro.deleteMany({ where: { account_id: second.id } });
    assert.deepEqual(ids(await run(ctx, early)), [legal.id]);
    assert.equal((await pulse(second)).unread, 0);
    assert.deepEqual(await run(ctx, early), []);
    ok(await assign(legal, await detail(legal, id), assistant));
    assert.equal((await pulse(legal)).unread, 0);
    await db.luot_xu_ly_hop_dong.updateMany({
      where: { han_xu_ly_id: limit.id, tai_khoan_nhan_id: assistant.id }, data: { created_at: new Date(+early + 100) },
    });
    assert.deepEqual(await run(ctx, new Date(+early + 200)), []);
    assert.deepEqual(ids(await run(ctx, new Date(+due + 1))), [assistant.id]);
    const returned = await decide(assistant, await detail(assistant, id), "return", "Đề nghị bổ sung");
    ok(returned);
    assert.deepEqual(await run(ctx, new Date(+due + 10000)), []);
    assert.equal((await pulse(assistant)).unread, 0);
  });

  test("HĐ-21 chạy bù sau hạn chung chỉ báo trễ, gộp hai vai trò, không nhắc phiếu đã xong", async () => {
    const ctx = await setup();
    const { head, legal } = ctx;
    const dual = await ctx.account("Kế toán", ctx.team, ["CHIEF_APPROVE", "ACCOUNTING_APPROVE"]);
    const h = await toNegotiation({ ...ctx, chief: dual, accounting: dual }, head);
    ok(await negotiate(head, h));
    const shared = await open(h.id);
    ok(await vote(legal, await detail(legal, h.id), "PHAP_CHE"));
    const late = new Date(+shared.den_han_luc + 1000);
    assert.deepEqual(ids(await run(ctx, late)), [dual.id]);
    assert.equal((await pulse(dual)).unread, 1);
    assert.deepEqual((await stamps(shared.id)).map(r => r.loai_nhac), ["QUA_HAN"]);
    ok(await vote(dual, await detail(dual, h.id), "KE_TOAN_TRUONG"));
    assert.deepEqual(await run(ctx, late), []);
    assert.equal((await pulse(dual)).unread, 1);
    ok(await vote(dual, await detail(dual, h.id), "TRUONG_PHONG_KE_TOAN"));
    assert.equal((await pulse(dual)).unread, 0);
    assert.deepEqual(await run(ctx, late), []);
  });
};
