/* eslint-disable @typescript-eslint/no-require-imports -- Dùng chung phiên và DB thử của contracts-review.test.cjs. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { Document, Packer, Paragraph } = require("docx");
const { openContractOffice, contractOfficeStatus, discardContractOffice } = require("../../src/actions/contract-files.ts");
const { contractOfficeLease, readContractBytes, startContractOfficeLease } = require("../../src/lib/contract-files.ts");
const { contractOfficeKey, contractTicket } = require("../../src/lib/contract-office.ts");
const { signOfficePayload } = require("../../src/lib/shared/onlyoffice.ts");
const { GET: source } = require("../../src/app/api/office/contracts/source/route.ts");
const { POST: callback } = require("../../src/app/api/office/contracts/callback/route.ts");

const word = days => Packer.toBuffer(new Document({ sections: [{ children: [
  new Paragraph(`Thời hạn thanh toán là ${days} ngày làm việc.`),
] }] }));
const args = h => ({ contractId: h.id, fileId: h.workingFile.id, revision: h.revision, mobile: false });
const open = (actor, h) => actor.as(() => openContractOffice(args(h)));
// Tạo lại vé của một phiên đã mở trước khi tạm tắt trình sửa Word.
async function existingSession({ session: user }, h) {
  const { contractId, fileId } = args(h);
  const lease = await startContractOfficeLease(contractId, fileId);
  const data = { contractId, fileId, lease, companyId: user.companyId, userId: user.userId,
    employeeId: user.employeeId, version: user.sessionVersion ?? 0 };
  const url = async purpose => `http://app.test/api/office/contracts/${purpose}?ticket=${await contractTicket(data, purpose)}`;
  return { lease, config: { document: { key: contractOfficeKey(data), url: await url("source") },
    editorConfig: { callbackUrl: await url("callback") } } };
}
const read = session => source(new Request(session.config.document.url));
const check = (h, session) => ({ contractId: h.id, fileId: h.workingFile.id, lease: session.lease });
const url = "http://office.test/cache/files/document/negotiated.docx";
async function notify(session, status) {
  const payload = { key: session.config.document.key, status, ...(status === 2 && { url, filetype: "docx" }) };
  const token = await signOfficePayload({ payload });
  const response = await callback(new Request(session.config.editorConfig.callbackUrl, {
    method: "POST", headers: { authorization: "Bearer " + token }, body: JSON.stringify(payload),
  }));
  return (await response.json()).error;
}

module.exports = function registerNegotiationOfficeTests({
  db, appraisalSetup, ok, fails, draft, detail, send, decide, uploadWordFile, negotiate, previewPdf, importPdf,
}) {
  test("Word sau thương thảo tạm tắt mở phiên mới, vẫn nhận bản lưu của phiên cũ và đối chiếu với bản chốt", async t => {
    const env = { OFFICE_PUBLIC_URL: "http://office.test", OFFICE_INTERNAL_URL: "http://office.test",
      OFFICE_APP_URL: "http://app.test", OFFICE_JWT_SECRET: randomUUID() };
    for (const [key, value] of Object.entries(env)) {
      const before = process.env[key];
      t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
      process.env[key] = value;
    }
    const { head, legal, chief, accounting, author } = await appraisalSetup();
    const id = await draft(head);
    const original = await word(30);
    const first = await uploadWordFile(head, await detail(head, id), original);
    fails(await open(head, first));
    ok(await send(head, first));
    for (const actor of [legal, chief, accounting]) ok(await decide(actor, await detail(actor, id)));
    const sealed = await detail(head, id);
    const state = async (h, session) => ok(await head.as(() => contractOfficeStatus(check(h, session)))).state;
    fails(await open(author, sealed));
    fails(await open(head, first));
    assert.equal(sealed.canEditNegotiationWord, false);
    const blocked = await open(head, sealed);
    fails(blocked);
    assert.match(blocked.error, /Tạm dừng sửa Word trực tiếp/);
    assert.ok(!await contractOfficeLease(id, sealed.workingFile.id));
    const closed = await existingSession(head, sealed);
    assert.equal(await notify(closed, 4), 0);
    assert.equal(await state(sealed, closed), "closed");
    assert.equal((await detail(head, id)).revision, sealed.revision);

    const discarded = await existingSession(head, sealed);
    ok(await head.as(() => discardContractOffice({ ...check(sealed, discarded), confirm: true })));
    const session = await existingSession(head, sealed);
    assert.equal((await read(discarded)).status, 404);
    assert.equal(await notify(discarded, 2), 1);
    assert.equal(await state(sealed, session), "pending");
    assert.deepEqual(Buffer.from(await (await read(session)).arrayBuffer()), original);
    fails(await importPdf(head, sealed, "PDF 2", "negotiated"));
    fails(await negotiate(head, sealed));

    // Chỉ giả lập phần tải bản lưu từ Office. Chữ ký, lưu trữ và xuất PDF đều dùng luồng thật.
    let bytes = await word(45);
    const download = t.mock.method(global, "fetch", async target => {
      assert.equal(target, url);
      return new Response(bytes);
    });
    assert.equal(await notify(session, 2), 0);
    assert.equal(await notify(session, 2), 0);
    assert.equal(download.mock.callCount(), 1);
    assert.equal(await state(sealed, session), "saved");
    const edited = await detail(head, id);
    assert.equal(edited.revision, sealed.revision + 1);
    assert.equal(edited.version, sealed.version);
    assert.equal(edited.phase4.stage, "external");
    assert.equal((await previewPdf(head, edited, edited.workingFile.id)).status, 200);
    assert.equal((await previewPdf(legal, edited, edited.workingFile.id)).status, 404);
    assert.equal(edited.canEditNegotiationWord, false);
    fails(await open(head, edited));
    const next = await existingSession(head, edited);
    assert.deepEqual(Buffer.from(await (await read(next)).arrayBuffer()), bytes);
    bytes = await word(60);
    assert.equal(await notify(next, 2), 0);
    const latest = await detail(head, id);
    const changes = latest.negotiationDraft;
    assert.equal(changes.source, "word");
    assert.equal(changes.baseVersion, sealed.version);
    assert.equal(changes.edits.length, 1);
    assert.match(changes.edits[0].anchor.quote, /30/);
    assert.match(changes.edits[0].replacement, /60/);
    ok(await negotiate(head, latest, "PHAP_CHE"));
    fails(await open(head, latest));
    const reviewed = await detail(legal, id);
    assert.deepEqual(reviewed.versions[0].negotiationChanges, changes);
    const base = await db.tep_hop_dong.findUniqueOrThrow({ where: { id: sealed.workingFile.id } });
    assert.deepEqual(await readContractBytes(base), original);
  });
};
