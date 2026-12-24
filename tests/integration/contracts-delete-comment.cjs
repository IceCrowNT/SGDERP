/* eslint-disable @typescript-eslint/no-require-imports -- Dùng chung phiên và DB thử của contracts-review.test.cjs. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Document, Packer, Paragraph } = require("docx");
const { changeContractCommentVisibility } = require("../../src/actions/contract-review.ts");

module.exports = ({ db, setup, ok, fails, ready, send, detail, comment, suggest, revise, decide, region, quote,
  draft, uploadWordFile, wordAnchor, wordXml, toLegal }) => {
  const change = (actor, h, note, action = "delete") => actor.as(() => changeContractCommentVisibility({
    id: h.id, revision: h.revision, version: h.version, commentId: note.id, updatedAt: note.updatedAt, action,
  }));

  test("HĐ-25 · Xóa ý kiến chung và ghi chú, chỉ hoàn tác khi còn đúng lượt", async () => {
    const { author, lead, reader, head } = await setup();
    const id = ok(await send(author, await ready(author))).id;
    const turn = await detail(lead, id);
    ok(await comment(lead, turn));
    ok(await comment(lead, turn, {anchor: region}));
    const [general, area] = (await detail(lead, id)).comments;
    assert.ok(general.canDelete && area.canDelete);
    assert.ok((await detail(reader, id)).comments.every(note => !note.canDelete));
    fails(await change(reader, turn, general));
    fails(await change(lead, turn, {...general, updatedAt: new Date(0).toISOString()}));
    const attempts = await Promise.all([change(lead, turn, general), change(lead, turn, general)]);
    assert.equal(attempts.filter(result => result.success).length, 1);
    const removed = ok(await change(lead, turn, area));
    const empty = await detail(lead, id);
    assert.deepEqual(empty.comments, []);
    assert.equal(empty.commentCount, 0);
    ok(await change(lead, turn, removed, "restore"));
    fails(await change(lead, turn, removed, "restore"));
    const restored = await detail(lead, id);
    assert.deepEqual(restored.comments.map(note => note.anchor), [area.anchor]);
    assert.equal(restored.comments[0].id, area.id);
    ok(await decide(lead, restored));
    const next = await detail(lead, id);
    assert.ok(!next.comments[0].canDelete);
    fails(await change(lead, next, next.comments[0]));
    fails(await change(lead, next, attempts.find(result => result.success), "restore"));
    fails(await change(head, next, next.comments[0]));
    assert.equal(await db.nhat_ky_hoat_dong.count({ where: {
      phan_he: "CONTRACT", doi_tuong_id: String(id), account_id: lead.id,
      hanh_dong: { in: ["XOA_Y_KIEN", "KHOI_PHUC_Y_KIEN"] },
    } }), 3);
  });

  test("HĐ-25 · Giữ phản hồi, ẩn nội dung đã xóa và kiểm tra chồng vùng khi hoàn tác", async () => {
    const { head, legal, second } = await setup();
    const id = await toLegal(head);
    const turn = await detail(legal, id);
    const key = ok(await suggest(legal, turn, quote("PDF 1"), "PDF 2", "Lý do riêng")).id;
    const other = await detail(second, id);
    assert.ok(!other.comments[0].canDelete);
    fails(await change(second, other, other.comments[0]));
    const reply = ok(await comment(second, other, {parentId: key})).id;
    const [note, answer] = (await detail(legal, id)).comments;
    assert.ok(note.canDelete && !answer.canDelete);
    const removed = ok(await change(legal, turn, note));
    const after = await detail(second, id);
    assert.equal(after.commentCount, 1);
    assert.deepEqual(after.comments.map(c => c.id), [key, reply]);
    const placeholder = after.comments[0];
    assert.ok(placeholder.deleted && !placeholder.canDelete);
    assert.equal(placeholder.body, "Ý kiến đã được xóa");
    assert.equal(placeholder.anchor, null);
    assert.equal(placeholder.suggestion, undefined);
    assert.deepEqual(after.comments[1], answer);
    fails(await comment(second, other, {parentId: key}));
    fails(await revise(legal, turn, note, "PDF 3"));
    fails(await change(second, other, removed, "restore"));
    ok(await suggest(second, after, quote("PDF 1"), "PDF 3"));
    const conflict = await change(legal, turn, removed, "restore");
    fails(conflict);
    assert.match(conflict.error, /chồng/);
    ok(await change(second, after, (await detail(second, id)).comments[2]));
    ok(await change(legal, turn, removed, "restore"));
    const restored = await detail(legal, id);
    assert.equal(restored.commentCount, 2);
    assert.deepEqual(restored.comments[0].suggestion, note.suggestion);
    assert.deepEqual(restored.comments[0].anchor, note.anchor);
    assert.deepEqual(restored.comments[1], answer);
    // Rút ý kiến không xóa lịch sử tham gia khi một người khác đóng lượt chung.
    ok(await change(legal, restored, restored.comments[0]));
    ok(await decide(second, await detail(second, id), "return", "Làm rõ thời hạn."));
    const history = await detail(legal, id);
    assert.equal(history.canReview, false);
    assert.deepEqual(history.comments.map(c => c.body), ["Ý kiến đã được xóa", answer.body]);
  });

  test("HĐ-25 · Trình lại bản Word chỉ áp dụng các chỉnh sửa còn hiệu lực", async () => {
    const { author, lead } = await setup();
    const id = await draft(author);
    const bytes = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("Hạn 15 ngày. Phạt 2%.")] }] }));
    ok(await send(author, await uploadWordFile(author, await detail(author, id), bytes)));
    const turn = await detail(lead, id);
    ok(await suggest(lead, turn, await wordAnchor(turn, "15 ngày"), "30 ngày"));
    ok(await suggest(lead, turn, await wordAnchor(turn, "2%"), "5%"));
    const [note] = (await detail(lead, id)).comments;
    ok(await change(lead, turn, note));
    ok(await decide(lead, turn, "return", "Cập nhật mức phạt"));
    const returned = await detail(author, id);
    assert.equal(returned.mandatoryChanges, 1);
    ok(await send(author, returned));
    const done = await detail(author, id);
    assert.match(await wordXml(done.workingFile.id), /Hạn 15 ngày. Phạt 5%/);
    const hidden = await db.y_kien_hop_dong.findUniqueOrThrow({ where: { id: note.id } });
    assert.equal(hidden.trang_thai, "DA_XOA");
    assert.equal(hidden.noi_dung, "30 ngày");
    assert.equal(hidden.xac_nhan_luc, null);
  });
};
