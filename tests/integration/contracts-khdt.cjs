/* eslint-disable @typescript-eslint/no-require-imports -- Dùng chung phiên và DB thử của contracts-review.test.cjs. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const { getContractProgress } = require("../../src/components/contracts/contract-progress.ts");

module.exports = function registerKhdtTests({
  db, setup, appraisalSetup, ok, fails, ready, send, decide, detail, checkRecipients, checkNoAccess, checkInbox,
  setRole, negotiate, upload, saveDraft, loadContractRegister,
}) {
  const setCode = (dept, code = "KHDT") =>
    db.phong_ban.update({ where: { id: dept.id }, data: { ma_phong_ban: code } });
  const viaBoard = { approvalRoute: "QUA_BQLDA" };

  test("KHĐT mặc định qua Trưởng phòng HR, Pháp chế và Kế toán, không gửi nhóm đặc thù", async () => {
    const { dept, team, account, direct, head, legal, second, chief, accounting } = await appraisalSetup();
    await setCode(dept);
    const special = await account("Duyệt đặc thù", team, ["KHDT_APPROVE", "BQLDA_APPROVE"]);
    const h = await ready(direct);
    const { id } = h;
    assert.equal(h.approvalRoute, "THONG_THUONG");
    assert.deepEqual(h.approvalPath.map(s => s.stepCode), ["CHO_TRUONG_PHONG"]);
    assert.equal(getContractProgress(h).khdt, undefined);
    ok(await send(direct, h));
    await checkRecipients(id, head);
    await checkInbox(head, id, 1);
    await checkNoAccess(special, id);
    assert.equal((await detail(direct, id)).approvalRoute, undefined);
    ok(await decide(head, await detail(head, id)));
    await checkRecipients(id, legal, second);
    ok(await decide(legal, await detail(legal, id)));
    await checkRecipients(id, chief);
    ok(await decide(chief, await detail(chief, id)));
    await checkRecipients(id, accounting);
    ok(await decide(accounting, await detail(accounting, id)));
    assert.equal((await detail(direct, id)).status, "THUONG_THAO");
    await checkNoAccess(special, id);
    const own = await ready(head);
    ok(await send(head, own));
    await checkRecipients(own.id, legal, second);
  });

  test("KHĐT chọn và đổi luồng trên nháp, gửi lặp phải cùng luồng, phòng trực thuộc không được chọn", async () => {
    const { dept, direct, author, head } = await setup();
    await setCode(dept);
    assert.equal((await loadContractRegister(direct.session, {})).canChooseApprovalRoute, true);
    assert.equal((await loadContractRegister(author.session, {})).canChooseApprovalRoute, false);
    fails(await saveDraft(author, viaBoard));
    const child = await ready(author);
    assert.equal(child.approvalRoute, undefined);
    fails(await saveDraft(author, { id: child.id, revision: child.revision, ...viaBoard }));
    fails(await saveDraft(direct, { approvalRoute: "KHDT" }));
    const requestId = randomUUID();
    const { id } = ok(await saveDraft(direct, { requestId }));
    assert.equal(ok(await saveDraft(direct, { requestId, approvalRoute: "THONG_THUONG" })).id, id);
    fails(await saveDraft(direct, { requestId, ...viaBoard }));
    const update = async (extra) => {
      const { revision } = await detail(direct, id);
      ok(await saveDraft(direct, { id, revision, ...extra }));
      return detail(direct, id);
    };
    const changed = await update(viaBoard);
    assert.deepEqual(changed.approvalPath.map(s => s.stepCode), ["CHO_DUYET_KHDT", "CHO_DUYET_BQLDA"]);
    assert.equal((await update({ partner: "Đối tác B" })).approvalRoute, "QUA_BQLDA");
    const normal = await update({ approvalRoute: "THONG_THUONG" });
    assert.equal(normal.approvalRoute, "THONG_THUONG");
    assert.deepEqual(normal.approvalPath.map(s => s.stepCode), ["CHO_TRUONG_PHONG"]);
    ok(await send(direct, await upload(direct, normal)));
    await checkRecipients(id, head);
  });

  test("KHĐT duyệt hai cấp theo quyền, chỉ một quyết định mỗi nhóm, đồng duyệt vẫn theo Trưởng phòng HR", async () => {
    const { dept, team, account, direct, head, legal, second, chief, accounting, reader } = await appraisalSetup();
    await setCode(dept);
    const first = await account("Quản lý KHĐT", team, ["KHDT_APPROVE"]);
    const other = await account("Dự phòng KHĐT", dept, ["KHDT_APPROVE"]);
    const board = await account("Ban QLDA", team, ["BQLDA_APPROVE"]);
    const spare = await account("Dự phòng Ban", dept, ["BQLDA_APPROVE"]);
    const h = await ready(direct, viaBoard);
    const { id } = h;
    assert.equal(h.approvalRoute, "QUA_BQLDA");
    assert.deepEqual(h.approvalPath.map(s => s.role), ["Trưởng phòng KHĐT", "Ban QLDA"]);
    assert.deepEqual(h.approvalPath.map(s => s.name), ["Quản lý KHĐT, Dự phòng KHĐT", "Ban QLDA, Dự phòng Ban"]);
    assert.deepEqual(getContractProgress(h).khdt.map(s => s.state), ["pending", "pending"]);
    await checkNoAccess(first, id);
    ok(await send(direct, h));
    await checkRecipients(id, first, other);
    await checkInbox(first, id, 1);
    await checkNoAccess(head, id);
    await checkNoAccess(board, id);
    const current = await detail(first, id);
    assert.equal(current.status, "CHO_DUYET_KHDT");
    assert.equal(current.approvalPath[0].name, "Nhóm tiếp nhận");
    assert.deepEqual(getContractProgress(current).khdt.map(s => s.state), ["active", "pending"]);
    assert.equal(current.commentRoleCode, "DUYET_KHDT");
    fails(await decide(reader, current));
    fails(await decide(board, current));
    const applicants = [first, other];
    const attempts = applicants.map(() => ({ requestId: randomUUID() }));
    const approve = (actor, i) => decide(actor, current, "approve", undefined, attempts[i]);
    const race = await Promise.all(applicants.map(approve));
    assert.equal(race.filter(r => r.success).length, 1);
    const winner = race.findIndex(r => r.success);
    ok(await approve(applicants[winner], winner));
    await checkNoAccess(applicants[1 - winner], id);
    assert.equal((await detail(applicants[winner], id)).canReview, false);
    await checkRecipients(id, board, spare);
    await checkInbox(board, id, 1);
    const next = await detail(board, id);
    assert.equal(next.status, "CHO_DUYET_BQLDA");
    assert.deepEqual(getContractProgress(next).khdt.map(s => s.state), ["done", "active"]);
    assert.equal(next.commentRoleCode, "DUYET_BQLDA");
    ok(await decide(board, next));
    await checkNoAccess(spare, id);
    await checkRecipients(id, legal, second);
    for (const actor of [legal, chief]) ok(await decide(actor, await detail(actor, id)));
    const last = await detail(accounting, id);
    // Một kết luận cấp 2 sai vai trò trên bản thử không được tính khi duyệt thẩm định.
    const where = { id: last.history.find(t => t.roleCode === "DUYET_BQLDA").id };
    await db.luot_xu_ly_hop_dong.update({ where, data: { vai_tro: "TRUONG_PHONG" } });
    assert.match((await decide(accounting, last)).error, /Chưa đủ kết luận/);
    await checkRecipients(id, accounting);
    await db.luot_xu_ly_hop_dong.update({ where, data: { vai_tro: "DUYET_BQLDA" } });
    ok(await decide(accounting, last));
    const negotiated = await detail(direct, id);
    assert.equal(negotiated.status, "THUONG_THAO");
    assert.deepEqual(getContractProgress(negotiated).khdt.map(s => s.state), ["done", "done"]);
    assert.deepEqual(negotiated.history.filter(t => t.outcomeCode === "DONG_Y").map(t => t.roleCode).reverse(),
      ["DUYET_KHDT", "DUYET_BQLDA", "PHAP_CHE", "KE_TOAN_TRUONG", "TRUONG_PHONG_KE_TOAN"]);
    ok(await negotiate(direct, negotiated));
    await checkRecipients(id, head, legal, chief, accounting);
    assert.equal((await detail(board, id)).pending, false);
  });

  test("KHĐT thiếu quyền không mất lượt, Ban QLDA trả bổ sung thì duyệt lại từ đầu trên bản mới", async () => {
    const { dept, team, account, direct } = await setup();
    await setCode(dept);
    const h = await ready(direct, viaBoard);
    const { id } = h;
    assert.match(h.submitBlockedReason, /Trưởng phòng KHĐT/);
    fails(await send(direct, h));
    assert.equal((await detail(direct, id)).versions.length, 0);
    const first = await account("Trưởng phòng", dept, ["KHDT_APPROVE"]);
    ok(await send(direct, await detail(direct, id)));
    const current = await detail(first, id);
    assert.match((await decide(first, current)).error, /Ban QLDA/);
    await checkRecipients(id, first);
    const board = await account("Ban", team, ["BQLDA_APPROVE"]);
    await setRole(first, false);
    fails(await decide(first, current));
    await setRole(first, true);
    ok(await decide(first, await detail(first, id)));
    // Hồ sơ đã trình trước khi có cột lựa chọn chỉ còn lịch sử lượt để xác định luồng.
    await db.hop_dong.update({ where: { id }, data: { luong_duyet_noi_bo: null } });
    ok(await decide(board, await detail(board, id), "return", "Sửa giá"));
    await checkRecipients(id, direct);
    const returned = await detail(direct, id);
    assert.deepEqual(getContractProgress(returned).khdt.map(s => s.state), ["done", "returned"]);
    assert.equal(returned.approvalRoute, undefined);
    fails(await saveDraft(direct, { id, revision: returned.revision, approvalRoute: "THONG_THUONG" }));
    ok(await saveDraft(direct, { id, revision: returned.revision, partner: "Đối tác B" }));
    await setCode(dept, "DA_DOI_MA");
    const changed = await upload(direct, await detail(direct, id), "PDF KHDT 2");
    ok(await send(direct, changed));
    const retry = await detail(first, id);
    assert.deepEqual(getContractProgress(retry).khdt.map(s => s.state), ["active", "pending"]);
    assert.deepEqual([retry.status, retry.round, retry.version], ["CHO_DUYET_KHDT", 2, 2]);
    await checkRecipients(id, first);
    assert.equal((await detail(board, id)).canReview, false);
    fails(await decide(first, current));
  });

  test("KHĐT chỉ tự duyệt cấp 1 khi chính Trưởng phòng có quyền, cấp 2 vẫn cần quyết định riêng", async () => {
    const { dept, account, head, setManager } = await setup();
    await setCode(dept);
    const dual = await account("Kiêm hai quyền", dept, ["CREATE", "KHDT_APPROVE", "BQLDA_APPROVE"]);
    for (const actor of [head, dual]) {
      const h = await ready(actor, viaBoard);
      assert.equal(h.approvalPath[0].auto, false);
      ok(await send(actor, h));
      assert.equal((await detail(dual, h.id)).status, "CHO_DUYET_KHDT");
    }
    await setManager(dept, dual);
    const auto = await ready(dual, viaBoard);
    assert.deepEqual(auto.approvalPath.map(s => s.auto), [true, false]);
    ok(await send(dual, auto));
    const current = await detail(dual, auto.id);
    assert.equal(current.status, "CHO_DUYET_BQLDA");
    assert.deepEqual(current.history.filter(t => t.outcomeCode === "TU_DUYET").map(t => t.roleCode), ["DUYET_KHDT"]);
    await checkRecipients(auto.id, dual);
    ok(await decide(dual, current));
    assert.equal((await detail(dual, auto.id)).status, "THAM_DINH_PHAP_CHE");
  });

  test("KHĐT không thay lộ trình hồ sơ đã trình theo HR hoặc nhận thay phòng trực thuộc", async () => {
    const { dept, team, account, direct, author, lead, head } = await setup();
    const h = await ready(direct);
    ok(await send(direct, h));
    ok(await decide(head, await detail(head, h.id), "return", "Giải trình"));
    await setCode(dept);
    await account("Duyệt đặc thù", team, ["KHDT_APPROVE", "BQLDA_APPROVE"]);
    ok(await send(direct, await detail(direct, h.id), { note: "Giữ nguyên" }));
    await checkRecipients(h.id, head);
    const other = await ready(author);
    ok(await send(author, other));
    await checkRecipients(other.id, lead);
  });
};
