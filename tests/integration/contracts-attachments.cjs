/* eslint-disable @typescript-eslint/no-require-imports -- Dùng phiên và DB thử của contracts-review.test.cjs. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { createCanvas } = require("@napi-rs/canvas");
const { Document, Packer, Paragraph } = require("docx");
const { PDFDocument } = require("pdf-lib");
const { uploadContractAttachment, removeContractAttachment } = require("../../src/actions/contract-attachments.ts");
const { contractWordType } = require("../../src/lib/contract.ts");

async function pdf(text) {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage([600, 800]).drawText(text, { x: 80, y: 580 });
  return new File([await doc.save()], "Hop dong cu.pdf", { type: "application/pdf" });
}

const upload = (actor, h, file, extra = {}) => {
  const form = new FormData();
  form.set("file", file);
  return actor.as(() => uploadContractAttachment({
    id: h.id, turnId: h.attachmentTurnId, requestId: randomUUID(), ...extra,
  }, form));
};
const remove = (actor, h, fileId) => actor.as(() => removeContractAttachment({
  id: h.id, turnId: h.attachmentTurnId, fileId, requestId: randomUUID(),
}));

// Tài liệu tham khảo không được làm thay đổi bản chính hoặc chuyển bước.
const baseline = ({ revision, round, version, status, workingFile, versions, comments }) =>
  ({ revision, round, version, status, workingFile, versions, comments });

module.exports = function registerAttachmentTests({
  db, setup, appraisalSetup, ok, fails, ready, detail, send, decide, toNegotiation, negotiate, vote, finalActors,
  checkRecipients, previewPdf, download, setRole,
}) {
  const original = (actor, h, fileId) => actor.as(() => download(new Request("http://app.test/file"), {
    params: Promise.resolve({ contractId: String(h.id), fileId: String(fileId) }),
  }));

  async function expectFile(response, mime, disposition, bytes) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), mime);
    assert.ok(response.headers.get("content-disposition")?.startsWith(disposition));
    assert.match(response.headers.get("cache-control"), /no-store/);
    const body = Buffer.from(await response.arrayBuffer());
    if (bytes) assert.ok(body.equals(bytes), "Tệp tải về phải giữ nguyên nội dung đã gửi");
    return body;
  }

  test("HĐ-27 nháp nhận ảnh, gửi lại một lần, tải và xem theo quyền hồ sơ, gỡ đúng tệp", async () => {
    const { head, reader, assistant } = await setup();
    const h = await ready(head);
    const another = await ready(head);
    assert.equal(h.attachmentTurnId, 0);
    assert.deepEqual(h.attachments, []);
    const bytes = createCanvas(24, 16).toBuffer("image/png");
    const image = new File([bytes], "Giay uy quyen.png", { type: "image/png" });
    const requestId = randomUUID();
    const [created, retried] = await Promise.all([upload(head, h, image, { requestId }), upload(head, h, image, { requestId })]);
    const { fileId } = ok(created);
    assert.equal(ok(retried).fileId, fileId);
    assert.equal(ok(await upload(head, h, image, { requestId })).fileId, fileId);
    fails(await upload(head, h, await pdf("Other file"), { requestId }));
    const updated = await detail(head, h.id);
    assert.deepEqual(baseline(updated), baseline(h));
    assert.equal(updated.attachments.length, 1);
    assert.equal(updated.attachments[0].author, h.author);
    const [file] = updated.attachments;
    assert.deepEqual([file.id, file.name, file.size, file.mime, file.preview, file.canRemove],
      [fileId, image.name, bytes.length, image.type, "image", true]);
    const view = await detail(reader, h.id);
    assert.equal(view.attachmentTurnId, undefined);
    assert.equal(view.attachments[0].canRemove, false);
    await expectFile(await original(reader, h, fileId), image.type, "attachment", bytes);
    await expectFile(await previewPdf(reader, h, fileId), image.type, "inline", bytes);
    fails(await upload(reader, h, await pdf("No editing rights")));
    fails(await remove(reader, h, fileId));
    assert.equal((await original(assistant, h, fileId)).status, 404);
    assert.equal((await previewPdf(assistant, h, fileId)).status, 404);
    assert.equal((await original(head, another, fileId)).status, 404);
    assert.equal((await previewPdf(head, another, fileId)).status, 404);
    fails(await upload(head, another, await pdf("Wrong contract"), { previousId: fileId }));
    fails(await remove(head, another, fileId));
    fails(await remove(head, h, h.workingFile.id));
    ok(await remove(head, h, fileId));
    ok(await remove(head, h, fileId));
    fails(await upload(head, h, image, { requestId }));
    assert.deepEqual((await detail(head, h.id)).attachments, []);
    assert.equal((await original(head, h, fileId)).status, 404);
    assert.equal((await previewPdf(reader, h, fileId)).status, 404);
    assert.deepEqual(baseline(await detail(head, h.id)), baseline(h));
  });

  test("HĐ-27 giữ lịch sử PDF, khóa người cùng nhóm và khóa lượt cũ khi hồ sơ trả lại", async () => {
    const { head, legal, second } = await appraisalSetup();
    const h = await ready(head);
    const old = await pdf("Original");
    const { fileId: first } = ok(await upload(head, h, old));
    ok(await send(head, h));
    const review = await detail(legal, h.id);
    const peer = await detail(second, h.id);
    assert.ok(review.attachmentTurnId > 0);
    assert.equal(review.attachments[0].canRemove, false);
    fails(await remove(head, h, first));
    fails(await upload(head, h, await pdf("Old tab")));
    fails(await remove(legal, review, first));
    const next = await pdf("Updated");
    const { fileId: revised } = ok(await upload(legal, review, next, { previousId: first }));
    const updated = await detail(legal, h.id);
    assert.deepEqual(baseline(updated), baseline(review));
    assert.deepEqual(updated.attachments.map(f => [f.id, f.canRemove]), [[revised, true], [first, false]]);
    assert.ok(updated.attachments[0].groupId);
    assert.equal(updated.attachments[0].groupId, review.attachments[0].groupId);
    await expectFile(await original(head, h, first), old.type, "attachment", Buffer.from(await old.arrayBuffer()));
    await expectFile(await previewPdf(second, h, revised), next.type, "inline", Buffer.from(await next.arrayBuffer()));
    fails(await upload(legal, review, await pdf("Stale parent"), { previousId: first }));
    fails(await remove(second, peer, revised));
    fails(await remove(second, review, revised));
    const { fileId: last } = ok(await upload(legal, updated, await pdf("Third"), { previousId: revised }));
    ok(await remove(legal, updated, last));
    assert.deepEqual((await detail(legal, h.id)).attachments.map(f => f.id), [revised, first]);
    await checkRecipients(h.id, legal, second);
    ok(await decide(legal, updated, "return", "Làm rõ nội dung hợp đồng cũ"));
    const returned = await detail(head, h.id);
    assert.ok(returned.attachmentTurnId > 0);
    assert.equal(returned.attachments.some(f => f.canRemove), false);
    fails(await remove(head, returned, first));
    fails(await remove(legal, updated, revised));
    ok(await send(head, returned, { note: "Đã bổ sung giải trình" }));
    const again = await detail(legal, h.id);
    assert.notEqual(again.attachmentTurnId, review.attachmentTurnId);
    assert.equal(again.version, review.version);
    assert.deepEqual(again.attachments.map(f => [f.id, f.canRemove]), [[revised, false], [first, false]]);
    fails(await remove(legal, again, revised));
    fails(await upload(legal, updated, await pdf("Late upload")));
  });

  test("HĐ-27 xem DOCX qua PDF, giữ bản gốc, tài liệu tham khảo không tự đi vào bộ trình ký", async () => {
    const ctx = await appraisalSetup();
    const { author, reader } = ctx;
    const h = await toNegotiation(ctx);
    const bytes = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("Thỏa thuận chấm dứt")] }] }));
    const word = new File([bytes], "Thoa thuan.docx", { type: contractWordType });
    const { fileId } = ok(await upload(author, h, word));
    const attached = await detail(author, h.id);
    assert.deepEqual(baseline(attached), baseline(h));
    assert.equal(attached.attachments[0].preview, "pdf");
    assert.equal(attached.fileCount, h.fileCount + 1);
    const { tep_xem_truoc_id: pdfId } = await db.tep_hop_dong.findUniqueOrThrow({ where: { id: fileId } });
    assert.ok(pdfId);
    assert.equal((await original(reader, h, pdfId)).status, 404);
    assert.equal((await previewPdf(reader, h, pdfId)).status, 404);
    await expectFile(await original(reader, h, fileId), word.type, "attachment", bytes);
    const pdfBytes = await expectFile(await previewPdf(reader, h, fileId), "application/pdf", "inline");
    assert.equal((await PDFDocument.load(pdfBytes)).getPageCount(), 1);
    await setRole(reader, false);
    assert.equal((await original(reader, h, fileId)).status, 404);
    assert.equal((await previewPdf(reader, h, fileId)).status, 404);
    ok(await negotiate(author, h));
    for (const [actor, role] of finalActors(ctx)) ok(await vote(actor, await detail(actor, h.id), role));
    const signing = await detail(author, h.id);
    assert.equal(signing.signing.attachmentCount, 0);
    assert.equal(signing.attachments[0].canRemove, false);
    fails(await remove(author, signing, fileId));
    await expectFile(await original(author, h, fileId), word.type, "attachment", bytes);
  });
};
