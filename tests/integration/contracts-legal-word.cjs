/* eslint-disable @typescript-eslint/no-require-imports -- Dùng chung phiên và DB thử của contracts-review.test.cjs. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const { Document, Packer, Paragraph } = require("docx");
const JSZip = require("jszip");
const { contractChangeGroups } = require("../../src/components/contracts/contract-change-groups.ts");
const { issueLegalWord, uploadLegalWord, discardLegalWord } = require("../../src/actions/contract-legal-word.ts");
const { importContractFile } = require("../../src/actions/contract-files.ts");
const { commentContract, getContractWordSelection } = require("../../src/actions/contract-review.ts");
const { removeContractAttachment } = require("../../src/actions/contract-attachments.ts");
const { contractWordType } = require("../../src/lib/contract.ts");
const { readContractBytes } = require("../../src/lib/contract-files.ts");

module.exports = function registerLegalWordTests({
  db, appraisalSetup, ok, fails, draft, detail, send, decide, assign, suggest, uploadWordFile, wordAnchor, wordXml,
  negotiate, vote, checkRecipients, previewPdf, download, setRole, toLegal,
}) {
  async function submitWord(actor, options) {
    const id = await draft(actor, options);
    const file = await Packer.toBuffer(new Document({ sections: [{ children: [
      new Paragraph("Giao hàng tại Hà Nội."), new Paragraph("Thời hạn là 30 ngày."),
    ] }] }));
    const h = await uploadWordFile(actor, await detail(actor, id), file);
    ok(await send(actor, h));
    return id;
  }
  const input = h => ({
    id: h.id, revision: h.revision, version: h.version, turnId: h.legalWord.turnId, requestId: randomUUID(),
  });
  const issue = (actor, h, extra) => actor.as(() => issueLegalWord({ ...input(h), ...extra }));
  const discard = (actor, h, extra) => actor.as(() => discardLegalWord({ ...input(h), ...extra }));
  const comment = (actor, h, data) => actor.as(() => commentContract({
    id: h.id, revision: h.revision, version: h.version, ...data,
  }));
  const draftAnchor = (h, text) => wordAnchor({
    version: h.version, versions: [{ version: h.version, pdfId: h.legalWord.draft.pdfId }],
  }, text);
  const legalSources = h => h.attachments.filter(f => f.legalSource === true).map(f => f.id);
  const upload = (actor, h, bytes, extra) => {
    const form = new FormData();
    if(h.legalWord?.draft || h.comments.some(c=>c.canDelete)) form.set("overwrite","true");
    form.set("file", new File([bytes], "Pháp chế đã sửa.docx", { type: contractWordType }));
    return actor.as(() => uploadLegalWord({ ...input(h), ...extra }, form));
  };
  const getFile = (actor, id, fileId, query = "") => actor.as(() =>
    download(new Request("http://app.test/file" + query), {
      params: Promise.resolve({ contractId: String(id), fileId: String(fileId) }),
    }));
  async function readWord(actor, id, fileId) {
    const response = await getFile(actor, id, fileId);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), contractWordType);
    assert.match(response.headers.get("content-disposition"), /^attachment/);
    return Buffer.from(await response.arrayBuffer());
  }
  // Sửa trực tiếp tệp đã tải bằng API, giữ lại những chỉnh sửa ERP đã áp dụng trước đó.
  async function changeDays(bytes, days, stopTracking = false) {
    const zip = await JSZip.loadAsync(bytes);
    const path = "word/document.xml";
    const xml = await zip.file(path).async("string");
    assert.match(xml, /30 ngày/);
    zip.file(path, xml.replace("30 ngày", `${days} ngày`));
    if (stopTracking) {
      const settings = await zip.file("word/settings.xml").async("string");
      zip.file("word/settings.xml", settings.replace(/<w:trackRevisions\b[^>]*\/>/, ""));
    }
    return zip.generateAsync({ type: "nodebuffer" });
  }

  async function trackedDays(bytes, from, to, address) {
    const zip = await JSZip.loadAsync(bytes);
    let xml = await zip.file("word/document.xml").async("string");
    if (address) xml = xml.replace(address[0], address[1]);
    assert.ok(xml.replace(/<[^>]+>/g, "").includes(`${from} ngày`));
    zip.file("word/document.xml", xml.replace(new RegExp(`${from}(?= ngày|</w:t>)`),
      `</w:t></w:r><w:del w:id="1" w:author="PC"><w:r><w:delText>${from}</w:delText></w:r></w:del>` +
      `<w:ins w:id="2" w:author="PC"><w:r><w:t>${to}</w:t></w:r></w:ins><w:r><w:t xml:space="preserve">`));
    return zip.generateAsync({ type: "nodebuffer" });
  }

  async function checkWord(bytes, tracking) {
    const zip = await JSZip.loadAsync(bytes);
    const settings = await zip.file("word/settings.xml").async("string");
    const tag = settings.match(/<w:trackRevisions\b[^>]*>/)?.[0] ?? "";
    assert.equal(!!tag && !/w:val="(?:false|0|off)"/.test(tag), tracking);
    const xml = await zip.file("word/document.xml").async("string");
    assert.doesNotMatch(xml, /<w:(?:ins|del|delText)\b/);
    return xml.replace(/<[^>]+>/g, "");
  }
  function checkChanges(h, days) {
    const { changes } = h.legalWord;
    assert.deepEqual([changes.status, changes.baseVersion, changes.edits.length], ["ready", h.version, 1]);
    const [change] = changes.edits;
    assert.deepEqual([change.anchor.quote, change.replacement], ["30", String(days)]);
    assert.equal(change.after?.[0].page, 1);
  }

  test("HĐ-26 tên theo người sửa, cấp chỉ duyệt và xem lại cùng tệp sau chốt", async () => {
    const {direct, head, legal, chief, accounting} = await appraisalSetup();
    const id = await submitWord(direct);
    ok(await decide(head,await detail(head,id)));
    const before = await detail(legal,id);
    const original = before.versions[0].name;
    const name = suffix => original.replace(/\.docx$/i, suffix);
    async function filename(actor,fileId,query) {
      const res = await getFile(actor,id,fileId,query);
      assert.equal(res.status,200);
      return decodeURIComponent(res.headers.get("content-disposition").split("''")[1]);
    }
    const issued = ok(await issue(legal,before));
    assert.equal(await filename(legal,issued.fileId),name("-V1-Soan-thao.docx"));
    const clean = await changeDays(await readWord(legal,id,issued.fileId),45);
    ok(await upload(legal,await detail(legal,id),clean));
    const own = await detail(legal,id);
    assert.equal(own.legalWord.draftLabel,"Bản Pháp chế · Nháp");
    ok(await decide(legal,own));
    for (const actor of [chief,accounting]) {
      const h = await detail(actor,id);
      assert.equal(h.versions.length,1);
      assert.equal(h.legalWord.draftLabel,"Bản Pháp chế");
      assert.equal(h.legalWord.draft.name,name("-V1-Phap-che.docx"));
      const copy = ok(await issue(actor,h));
      assert.equal(await filename(actor,copy.fileId),h.legalWord.draft.name);
      assert.equal(await filename(actor,h.legalWord.draft.pdfId),name("-V1-Phap-che.pdf"));
      ok(await decide(actor,await detail(actor,id)));
    }
    const done = await detail(direct,id);
    const [v2,v1] = done.versions;
    assert.equal(v1.name,original);
    assert.equal(v1.legalWord.draft.sourceId,v2.sourceId);
    assert.equal(await filename(direct,v2.sourceId),name("-V2-Hoan-thanh-tham-dinh.docx"));
    const context = "?review=" + v1.legalWord.history.turnId;
    assert.equal(await filename(direct,v2.sourceId,context),name("-V1-Phap-che.docx"));
    assert.equal(await filename(direct,v2.pdfId,context+"&preview=1"),name("-V1-Phap-che.pdf"));
    assert.equal((await getFile(direct,id,v2.sourceId,"?review=0")).status,404);
  });

  test("HĐ-26 Pháp chế nhận đủ hai sửa của Ban QLDA, nộp sửa thường và Track Changes trong cùng một tệp", async () => {
    const { account, direct, dept, legal, second, reader, assistant, chief } = await appraisalSetup();
    await db.phong_ban.update({ where: { id: dept.id }, data: { ma_phong_ban: "KHDT" } });
    const head = await account("Trưởng phòng KHĐT", dept, ["KHDT_APPROVE"]);
    const board = await account("Ban QLDA", dept, ["BQLDA_APPROVE"]);
    const id = await submitWord(direct, { approvalRoute: "QUA_BQLDA" });
    ok(await decide(head, await detail(head, id)));
    const before = await detail(board, id);
    assert.equal(before.status, "CHO_DUYET_BQLDA");
    const [original] = before.versions;
    for (const [from, to] of [["Hà Nội", "Đà Nẵng"], ["30 ngày", "20 ngày"]]) {
      ok(await suggest(board, await detail(board, id), await wordAnchor(before, from), to));
    }
    ok(await decide(board, await detail(board, id)));
    const { fileId } = ok(await issue(legal, await detail(legal, id)));
    const issued = await detail(legal, id);
    const bytes = await readWord(legal, id, fileId);
    assert.equal(await checkWord(bytes, true), "Giao hàng tại Đà Nẵng.Thời hạn là 20 ngày.");
    assert.equal(ok(await issue(legal, issued)).fileId, fileId);

    // Sửa địa điểm trực tiếp và chỉ theo dõi việc thay thời hạn. Cả hai đều phải được so
    // với bản đã gộp chỉnh sửa của Ban, không được dùng bản người lập làm mốc.
    const submitted = await trackedDays(bytes, 20, 45, ["Đà Nẵng", "Hải Phòng"]);
    const requestId = randomUUID();
    const saved = ok(await upload(legal, issued, submitted, { requestId }));
    assert.equal(ok(await upload(legal, issued, submitted, { requestId })).fileId, saved.fileId);
    const reviewing = await detail(legal, id);
    assert.equal(reviewing.revision, saved.revision);
    assert.equal(reviewing.legalWord.issuedWithOwnEdits, false);
    assert.equal(reviewing.legalWord.draft.sourceId, saved.fileId);
    assert.deepEqual(reviewing.legalWord.changes.edits.map(e => [e.anchor.quote, e.replacement, e.after?.[0].page]),
      [["Đà Nẵng", "Hải Phòng", 1], ["20", "45", 1]]);
    assert.equal(reviewing.comments.length, 2);
    const turn = await db.luot_xu_ly_hop_dong.findUniqueOrThrow({ where: { id: issued.legalWord.turnId } });
    const { submittedSourceId, comparison } = turn.ban_tham_dinh.draft;
    assert.equal(comparison.baseSourceId, fileId);
    assert.notEqual(submittedSourceId, saved.fileId);
    const raw = await db.tep_hop_dong.findUniqueOrThrow({ where: { id: submittedSourceId } });
    assert.deepEqual(await readContractBytes(raw), submitted);
    assert.deepEqual(legalSources(reviewing), [raw.id]);
    assert.equal(reviewing.attachments[0].legalTracked, true);
    assert.equal(reviewing.attachments[0].legalHistory, undefined);
    assert.equal(reviewing.attachments[0].canRemove, false);
    assert.deepEqual(await readWord(legal, id, raw.id), submitted);
    fails(await legal.as(() => removeContractAttachment({
      id, turnId: reviewing.attachmentTurnId, fileId: raw.id, requestId: randomUUID(),
    })));
    for (const actor of [second, direct, reader]) {
      assert.deepEqual((await detail(actor, id)).attachments, []);
      assert.equal((await getFile(actor, id, raw.id)).status, 404);
      assert.equal((await previewPdf(actor, reviewing, raw.id)).status, 404);
    }
    const clean = await readWord(legal, id, saved.fileId);
    assert.equal(await checkWord(clean, false), "Giao hàng tại Hải Phòng.Thời hạn là 45 ngày.");
    // Bản sạch cho cùng nội dung nhưng khác tệp gốc nên không được dùng lại mã yêu cầu cũ.
    fails(await upload(legal, reviewing, clean, { requestId }));
    ok(await decide(legal, reviewing));
    const handed = await detail(chief, id);
    assert.equal(handed.legalWord.draft.sourceId, saved.fileId);
    assert.deepEqual(await readWord(chief, id, saved.fileId), clean);
    for (const actor of [chief, direct, reader]) {
      assert.deepEqual(legalSources(await detail(actor, id)), [raw.id]);
      assert.deepEqual(await readWord(actor, id, raw.id), submitted);
    }
    assert.equal((await getFile(assistant, id, raw.id)).status, 404);
    assert.equal(await checkWord(await readWord(chief, id, original.sourceId), false),
      "Giao hàng tại Hà Nội.Thời hạn là 30 ngày.");
  });

  test("HĐ-26 Pháp chế góp ý và sửa trên nháp, Kế toán sửa tiếp, tự chốt đúng một lần", async () => {
    const { direct, head, legal, second, chief, accounting } = await appraisalSetup();
    const id = await submitWord(direct);
    const submitted = await detail(head, id);
    const [original] = submitted.versions;
    const address = await wordAnchor(submitted, "Hà Nội");
    const firstId = ok(await suggest(head, submitted, address, "Đà Nẵng")).id;
    ok(await decide(head, await detail(head, id)));
    const group = await detail(legal, id);
    assert.ok(group.legalWord.turnId);
    const { fileId } = ok(await issue(legal, group));
    const issued = await detail(legal, id);
    assert.equal(issued.legalWord.issued.sourceId, fileId);
    assert.equal(issued.legalWord.issued.name, original.name.replace(/\.docx$/, "-V1-Truong-phong.docx"));
    assert.equal(issued.fileCount,group.fileCount+1);
    assert.equal(issued.legalWord.issued.pdfId,original.pdfId);
    assert.notEqual(fileId, original.sourceId);
    assert.match(await wordXml(fileId), /Đà Nẵng/);
    assert.doesNotMatch(await wordXml(fileId), /Hà Nội/);
    const bytes = await readWord(legal, id, fileId);
    const returned = await changeDays(bytes, 45, true);
    const requestId = randomUUID();
    const saved = ok(await upload(legal, issued, returned, { requestId }));
    assert.equal(ok(await upload(legal, issued, returned, { requestId })).fileId, saved.fileId);
    const uploaded = await detail(legal, id);
    const file = uploaded.legalWord.draft;
    assert.equal(file.sourceId, saved.fileId);
    assert.notEqual(file.pdfId, original.pdfId);
    checkChanges(uploaded, 45);
    assert.deepEqual(legalSources(uploaded), []);
    assert.equal((await previewPdf(legal, uploaded, file.pdfId)).status, 200);
    const deadline = await draftAnchor(uploaded, "45 ngày");
    const selection = { id, version: uploaded.version, anchor: deadline };
    assert.equal(await legal.as(() => getContractWordSelection(selection)), "45 ngày");
    assert.equal(await second.as(() => getContractWordSelection(selection)), null);
    const noteId = ok(await comment(legal, uploaded, { anchor: deadline, body: "Cần kiểm tra thời hạn." })).id;
    const location = await draftAnchor(uploaded, "Đà Nẵng");
    const legalId = ok(await suggest(legal, await detail(legal, id), location, "Hải Phòng")).id;
    const editing = await detail(legal, id);
    const note = editing.comments.find(c => c.id === legalId);
    assert.equal(note.suggestion.canEdit, true);
    assert.equal(ok(await comment(legal, editing, {
      anchor: note.anchor, suggestion: { replacement: "Huế", reason: "" },
      edit: { commentId: note.id, updatedAt: note.updatedAt },
    })).id, legalId);
    const reviewed = await detail(legal, id);
    assert.deepEqual(reviewed.comments.map(c => [c.id, c.pdfId]), [
      [firstId, original.pdfId], [noteId, file.pdfId], [legalId, file.pdfId],
    ]);
    checkChanges(reviewed, 45);
    await checkRecipients(id, legal, second);
    for (const actor of [second, direct]) {
      const view = await detail(actor, id);
      assert.ok(!view.legalWord?.issued && !view.legalWord?.draft && !view.legalWord?.changes);
      assert.deepEqual(view.comments.map(c => c.id), [firstId]);
      assert.equal(view.commentCount, 1);
      assert.equal((await getFile(actor, id, fileId)).status, 404);
      assert.equal((await getFile(actor, id, file.sourceId)).status, 404);
      assert.equal((await previewPdf(actor, view, file.pdfId)).status, 404);
    }
    fails(await comment(second, await detail(second, id), { parentId: noteId, body: "Chưa nhận nháp" }));
    ok(await decide(legal, reviewed));
    await checkRecipients(id, chief);
    const handed = await detail(chief, id);
    assert.deepEqual([handed.version, handed.round, handed.versions.length, handed.versions[0].id],
      [submitted.version, submitted.round, 1, original.id]);
    assert.ok(handed.legalWord.turnId && !handed.legalWord.ownDraft && !handed.legalWord.canUpload);
    assert.equal(handed.legalWord.draft.sourceId, file.sourceId);
    assert.equal(handed.comments.find(c => c.id === legalId).suggestion.canEdit, false);
    assert.equal(handed.legalWord.history.turnId, group.legalWord.turnId);
    assert.equal(handed.legalWord.history.author, note.author);
    assert.equal(note.turnId, group.legalWord.turnId);
    assert.equal(note.round, group.round);
    checkChanges(handed, 45);
    assert.deepEqual(await readWord(chief, id, file.sourceId), returned);
    assert.equal((await previewPdf(chief, handed, original.pdfId)).status, 200);
    assert.equal((await previewPdf(chief, handed, file.pdfId)).status, 200);
    fails(await discard(legal, uploaded, { revision: handed.revision }));
    fails(await suggest(chief, handed, await wordAnchor(submitted, "30 ngày"), "90 ngày"));
    const newId = ok(await suggest(chief, handed, await draftAnchor(handed, "45 ngày"), "60 ngày")).id;
    ok(await decide(chief, await detail(chief, id)));
    const last = await detail(accounting, id);
    assert.equal(last.legalWord.draft.pdfId, file.pdfId);
    assert.deepEqual(last.comments.map(c => [c.id, c.pdfId]), [
      [firstId, original.pdfId], [noteId, file.pdfId], [legalId, file.pdfId], [newId, file.pdfId],
    ]);
    ok(await decide(accounting, last));
    const ready = await detail(direct, id);
    assert.equal(ready.version, submitted.version+1);
    assert.equal(ready.mandatoryChanges, 0);
    const done = await detail(direct, id);
    assert.deepEqual([done.phase4.stage, done.versions.length, done.versions[1].id], ["ready", 2, original.id]);
    const filename = original.name.replace(/\.docx$/, "-V2-Hoan-thanh-tham-dinh.docx");
    assert.equal(done.versions[0].name, filename);
    const wordResponse = await getFile(direct, id, done.versions[0].sourceId);
    assert.ok(decodeURIComponent(wordResponse.headers.get("content-disposition")).endsWith(filename));
    assert.deepEqual(done.comments.map(c => c.suggestion?.status), ["accepted", undefined, "accepted", "accepted"]);
    assert.deepEqual(done.comments.map(c => c.pdfId), [original.pdfId, file.pdfId, file.pdfId, file.pdfId]);
    const groups = contractChangeGroups(done);
    assert.deepEqual(groups.map(g => g.notes.map(n => n.id)), [[newId],[legalId],[firstId]]);
    assert.equal(groups[1].origin.version, submitted.version);
    assert.equal(groups[1].origin.changes.edits.length, 1);
    const xml = (await wordXml(done.workingFile.id)).replace(/<[^>]+>/g, "");
    assert.equal(xml, "Giao hàng tại Huế.Thời hạn là 60 ngày.");
    assert.match(await wordXml(original.sourceId), /Hà Nội.*30 ngày/s);
    assert.match(await wordXml(file.sourceId), /Đà Nẵng.*45 ngày/s);
    assert.equal((await previewPdf(direct, done, file.pdfId)).status, 200);
  });

  test("HĐ-26 chỉ người được giao thay hoặc gỡ nháp, tự chốt khi chỉ có tệp Pháp chế", async () => {
    const { head, legal, second, assistant, reader, chief, accounting } = await appraisalSetup();
    const id = await submitWord(head);
    const group = await detail(legal, id);
    fails(await issue(reader, group));
    fails(await issue(assistant, group));
    fails(await issue(second, group));
    fails(await issue(legal, group, { version: group.version + 1 }));
    ok(await assign(legal, group, assistant));
    const assigned = await detail(assistant, id);
    fails(await issue(legal, group, { revision: assigned.revision }));
    const { fileId } = ok(await issue(assistant, assigned));
    const issued = await detail(assistant, id);
    const bytes = await readWord(assistant, id, fileId);
    assert.notEqual(fileId, assigned.versions[0].sourceId);
    assert.match(await checkWord(bytes, true), /30 ngày/);
    const first = await trackedDays(bytes, 30, 45);
    fails(await upload(legal, issued, first));
    fails(await upload(assistant, issued, Buffer.from("Tệp không phải Word")));
    ok(await upload(assistant, issued, first));
    const opened = await detail(assistant, id);
    const [rawId] = legalSources(opened);
    const firstAnchor = await draftAnchor(opened, "45 ngày");
    const note = ok(await comment(assistant, opened, { anchor: firstAnchor, body: "Bản riêng 45 ngày" })).id;
    const edit = ok(await suggest(assistant, await detail(assistant, id), firstAnchor, "50 ngày")).id;
    const initial = await detail(assistant, id);
    checkChanges(initial, 45);
    const unchanged = await upload(assistant, initial, bytes);
    fails(unchanged);
    assert.match(unchanged.error, /trùng với bản đã trình/);
    const tracked = await JSZip.loadAsync(first);
    const xml = await tracked.file("word/document.xml").async("string");
    // Tệp lỗi có chữ xóa thiếu thẻ bao ngoài. Không được làm mất nháp đã nộp.
    tracked.file("word/document.xml", xml.replace("</w:p>", "<w:r><w:delText>Lỗi</w:delText></w:r></w:p>"));
    const rejected = await upload(assistant, initial, await tracked.generateAsync({ type: "nodebuffer" }));
    fails(rejected);
    assert.match(rejected.error, /Track Changes|dấu sửa/);
    const retained = await detail(assistant, id);
    assert.deepEqual(retained.legalWord.draft, initial.legalWord.draft);
    assert.deepEqual(retained.comments.map(c => c.id), [note, edit]);
    fails(await discard(legal, initial));
    fails(await discard(assistant, issued));
    await setRole(assistant, false);
    fails(await discard(assistant, initial));
    await setRole(assistant, true);
    ok(await upload(assistant, initial, await trackedDays(bytes, 30, 60)));
    const replacement = await detail(assistant, id);
    checkChanges(replacement, 60);
    assert.deepEqual(replacement.comments, []);
    const previous = replacement.attachments.find(f => f.id === rawId);
    assert.equal(previous.legalHistory, "replaced");
    assert.deepEqual(previous.legalNotes ?? [], []);
    assert.deepEqual(await readWord(assistant, id, rawId), first);
    assert.equal((await getFile(assistant, id, initial.legalWord.draft.sourceId)).status, 404);
    fails(await comment(assistant, replacement, { parentId: note, body: "Lỗi nhầm bản" }));
    const currentRawId = replacement.attachments.find(f => f.legalSource && !f.legalHistory).id;
    ok(await suggest(assistant, replacement, await draftAnchor(replacement, "60 ngày"), "75 ngày"));
    ok(await discard(assistant, await detail(assistant, id)));
    const removed = await detail(assistant, id);
    assert.ok(!removed.legalWord.draft && !removed.legalWord.changes);
    assert.deepEqual(removed.comments, []);
    assert.ok(!legalSources(removed).includes(currentRawId));
    assert.equal((await getFile(assistant, id, currentRawId)).status, 404);
    assert.equal((await previewPdf(assistant, removed, replacement.legalWord.draft.pdfId)).status, 404);
    const current = ok(await issue(assistant, removed));
    const latest = await detail(assistant, id);
    ok(await upload(assistant, latest, await changeDays(await readWord(assistant, id, current.fileId), 90)));
    for (const actor of [assistant, chief, accounting]) ok(await decide(actor, await detail(actor, id)));
    const ready = await detail(head, id);
    assert.equal(ready.comments.length, 0);
    assert.equal(ready.mandatoryChanges, 0);
    assert.deepEqual(legalSources(ready), []);
    for (const fileId of [rawId, currentRawId]) assert.equal((await getFile(head, id, fileId)).status, 404);
    assert.equal(ready.phase4.stage, "ready");
    fails(await negotiate(head, ready, null, { decision: "seal" }));
    const done = await detail(head, id);
    assert.equal(done.versions.length, 2);
    assert.match(await wordXml(done.versions[0].sourceId), /90 ngày/);
    assert.match(await wordXml(done.versions[1].sourceId), /30 ngày/);
  });

  test("HĐ-26 giao và thu hồi không bàn giao nháp riêng, người xử lý xem lại đúng tệp lượt trước", async () => {
    const { head, legal, assistant, chief } = await appraisalSetup();
    const id = await submitWord(head);
    async function privateDraft(actor, days) {
      const { fileId } = ok(await issue(actor, await detail(actor, id)));
      const bytes = await trackedDays(await readWord(actor, id, fileId), 30, days);
      ok(await upload(actor, await detail(actor, id), bytes));
      const h = await detail(actor, id);
      const [rawId] = legalSources(h);
      assert.deepEqual(await readWord(actor, id, rawId), bytes);
      const noteId = ok(await suggest(actor, h, await draftAnchor(h, `${days} ngày`), `${days + 1} ngày`)).id;
      return { ...h.legalWord.draft, rawId, bytes, noteId };
    }
    async function hidden(actor, draft) {
      const view = await detail(actor, id);
      assert.ok(!legalSources(view).includes(draft.rawId));
      assert.ok(!view.comments.some(c => c.id === draft.noteId));
      assert.equal((await getFile(actor, id, draft.rawId)).status, 404);
      assert.equal((await getFile(actor, id, draft.sourceId)).status, 404);
      assert.equal((await previewPdf(actor, view, draft.pdfId)).status, 404);
    }
    const first = await privateDraft(legal, 45);
    ok(await assign(legal, await detail(legal, id), assistant));
    await hidden(assistant, first);
    const next = await privateDraft(assistant, 60);
    await hidden(legal, next);
    ok(await assign(legal, await detail(legal, id)));
    await hidden(legal, next);
    await hidden(assistant, first);
    const recalled = await detail(legal, id);
    assert.ok(!recalled.legalWord.draft && !recalled.legalWord.changes);
    assert.deepEqual(recalled.comments, []);
    assert.deepEqual(legalSources(recalled), [first.rawId]);
    assert.equal(recalled.attachments[0].legalHistory, "previous");
    assert.deepEqual(recalled.attachments[0].legalNotes.map(c => c.id), [first.noteId]);
    assert.deepEqual(await readWord(legal, id, first.rawId), first.bytes);
    assert.equal((await getFile(legal, id, first.sourceId)).status, 404);
    assert.equal((await previewPdf(legal, recalled, first.pdfId)).status, 404);
    ok(await decide(legal, recalled));
    await hidden(chief, first);
    await hidden(chief, next);
    const handed = await detail(chief, id);
    assert.ok(!handed.legalWord?.draft);
    assert.deepEqual(handed.comments, []);
    assert.match(await wordXml(handed.versions[0].sourceId), /30 ngày/);
    const other = await db.tep_hop_dong.findUniqueOrThrow({ where: { id: next.rawId } });
    assert.deepEqual(await readContractBytes(other), next.bytes);
  });

  test("HĐ-26 Pháp chế trả bổ sung kèm bản Word, người lập trình lại đúng bản đã gồm sửa của Trưởng phòng", async () => {
    const { direct, head, legal, second } = await appraisalSetup();
    const id = await submitWord(direct);
    const submitted = await detail(head, id);
    const [original] = submitted.versions;
    const note = ok(await suggest(head, submitted, await wordAnchor(submitted, "Hà Nội"), "Đà Nẵng")).id;
    ok(await decide(head, await detail(head, id)));
    const { fileId } = ok(await issue(legal, await detail(legal, id)));
    const edited = await changeDays(await readWord(legal, id, fileId), 45, true);
    ok(await upload(legal, await detail(legal, id), edited));
    const reviewing = await detail(legal, id);
    const file = reviewing.legalWord.draft;
    ok(await decide(legal, reviewing, "return", "Bổ sung thời hạn giao hàng"));
    await checkRecipients(id, direct);
    const returned = await detail(direct, id);
    assert.deepEqual([returned.status, returned.version, returned.workingFile.id],
      ["BO_SUNG", submitted.version, file.sourceId]);
    assert.ok(returned.history.some(t => t.id === reviewing.legalWord.turnId && t.outcomeCode === "TRA_BO_SUNG"));
    assert.deepEqual(await readWord(direct, id, file.sourceId), edited);
    checkChanges(returned, 45);
    ok(await send(direct, returned, { note: "Đã bổ sung" }));
    await checkRecipients(id, head);
    const next = await detail(head, id);
    assert.equal(next.versions[0].name, original.name.replace(/\.docx$/, "-V2-Bo-sung.docx"));
    assert.deepEqual([next.round, next.version, next.versions.length], [submitted.round + 1, submitted.version + 1, 2]);
    assert.deepEqual([next.versions[0].sourceId, next.versions[0].pdfId, next.versions[1].id],
      [file.sourceId, file.pdfId, original.id]);
    assert.deepEqual(next.comments.map(c => [c.id, c.pdfId, c.suggestion.status]), [[note, original.pdfId, "accepted"]]);
    assert.match(await wordXml(file.sourceId), /Đà Nẵng.*45 ngày/s);
    assert.match(await wordXml(original.sourceId), /Hà Nội.*30 ngày/s);
    ok(await decide(head, next));
    await checkRecipients(id, legal, second);
    const again = await detail(legal, id);
    assert.notEqual(again.legalWord.turnId, reviewing.legalWord.turnId);
    assert.ok(!again.legalWord.draft && !again.legalWord.issued);
    const reissued = ok(await issue(legal, again));
    assert.notEqual(reissued.fileId, file.sourceId);
    assert.match(await checkWord(await readWord(legal, id, reissued.fileId), true), /Đà Nẵng.*45 ngày/);
  });

  test("HĐ-26 chỉnh sửa mới của người cùng nhóm làm mốc Word cũ hết hiệu lực", async () => {
    const { head, legal, second } = await appraisalSetup();
    const id = await submitWord(head);
    const group = await detail(legal, id);
    const { fileId } = ok(await issue(legal, group));
    const bytes = await readWord(legal, id, fileId);
    const other = await detail(second, id);
    ok(await suggest(second, other, await wordAnchor(other, "Hà Nội"), "Hải Phòng"));
    const latest = await detail(legal, id);
    fails(await upload(legal, latest, await changeDays(bytes, 45)));
    assert.ok(!(await detail(legal, id)).legalWord.draft);
    const fresh = ok(await issue(legal, latest));
    assert.notEqual(fresh.fileId, fileId);
    // Tab cũ vẫn thuộc cùng lượt Pháp chế nhưng người dùng đã tải bản Word mới ở tab khác.
    fails(await upload(legal, latest, await changeDays(bytes, 45)));
    assert.match(await wordXml(fresh.fileId), /Hải Phòng/);
    assert.match(await wordXml(fileId), /Hà Nội/);
    await checkRecipients(id, legal, second);
  });

  async function reviewedWord({ head, legal, chief, accounting }) {
    const id = await submitWord(head);
    for (const actor of [legal, chief, accounting]) ok(await decide(actor, await detail(actor, id)));
    return detail(head, id);
  }

  test("HĐ-26 bản cấp giữ dấu vết sửa của Pháp chế trước khi tải Word kể cả sau khi nộp",async()=>{
    const {direct,head,legal,chief}=await appraisalSetup();
    const id=await submitWord(direct);
    ok(await decide(head,await detail(head,id)));
    const group=await detail(legal,id);
    ok(await suggest(legal,group,await wordAnchor(group,"Hà Nội"),"Hải Phòng"));
    const {fileId}=ok(await issue(legal,await detail(legal,id)));
    const bytes=await readWord(legal,id,fileId);
    assert.equal(await checkWord(bytes,true),"Giao hàng tại Hải Phòng.Thời hạn là 30 ngày.");
    ok(await upload(legal,await detail(legal,id),await changeDays(bytes,45)));
    const saved=await detail(legal,id);
    assert.equal(saved.legalWord.issuedWithOwnEdits,true);
    assert.equal(saved.comments.length,0);
    ok(await decide(legal,saved));
    const next=await detail(chief,id);
    assert.equal(next.legalWord.issuedWithOwnEdits,true);
    assert.match(await wordXml(next.legalWord.draft.sourceId),/Hải Phòng.*45 ngày/s);
  });

  test("Ghi đè Pháp chế chỉ dọn nháp của mình dù thêm sửa sau khi tải Word",async()=>{
    const {legal,second,head,chief,accounting}=await appraisalSetup();
    const id=await submitWord(head);
    const peer=await detail(second,id);
    const keep=ok(await comment(second,peer,{body:"Ý kiến cùng nhóm"})).id;
    const issued=ok(await issue(legal,await detail(legal,id)));
    const active=await detail(legal,id);
    ok(await suggest(legal,active,await wordAnchor(active,"Hà Nội"),"Hải Phòng"));
    const changed=await changeDays(await readWord(legal,id,issued.fileId),45);
    fails(await upload(legal,active,changed));
    ok(await upload(legal,await detail(legal,id),changed));
    const submitted=await detail(legal,id);
    assert.equal(submitted.legalWord.issuedWithOwnEdits,false);
    assert.deepEqual(submitted.comments.map(c=>c.id),[keep]);
    for(const actor of [legal,chief,accounting]) ok(await decide(actor,await detail(actor,id)));
    const returned=await detail(head,id);
    assert.equal(returned.workingFile.id,submitted.legalWord.draft.sourceId);
    assert.equal(returned.fileCount,submitted.fileCount);
    assert.match(await wordXml(returned.workingFile.id),/Hà Nội.*45 ngày/s);
  });

  test("Tự gộp Word theo yêu cầu và ghi đè đúng lượt người lập sau thương thảo", async () => {
    const ctx=await appraisalSetup();
    const {head,legal}=ctx;
    const base=await reviewedWord(ctx);
    const {id}=base;
    const source=base.workingFile.id;
    const bytes=await readWord(head,id,source);
    ok(await comment(head,base,{body:"Nhắc người lập"}));
    ok(await suggest(head,base,await wordAnchor(base,"Hà Nội"),"Đà Nẵng"));
    const pending=await detail(head,id);
    assert.equal(pending.phase4.stage,"ready");
    assert.equal(pending.phase4.required,true);
    fails(await negotiate(head,pending));
    const merged=(h,fileId)=>head.as(()=>download(new Request("http://app.test/file?merge=1&revision="+h.revision),
      {params:Promise.resolve({contractId:String(id),fileId:String(fileId)})}));
    assert.match(await checkWord(Buffer.from(await (await merged(pending,source)).arrayBuffer()),false),/Đà Nẵng/);
    assert.equal((await detail(head,id)).fileCount,base.fileCount);
    const replace=(file,confirm)=>{
      const form=new FormData();
      form.set("purpose","negotiated");
      form.set("contractId",String(id));
      form.set("requestId",randomUUID());
      form.set("revision",String(pending.revision));
      form.set("file",new File([file],"Bản đối tác.docx"));
      if(confirm) form.set("overwrite","true");
      return head.as(()=>importContractFile(form));
    };
    const raw=await trackedDays(bytes,30,45);
    fails(await replace(raw,false));
    fails(await replace(Buffer.from("Lỗi Word"),true));
    assert.equal((await detail(head,id)).comments.length,2);
    ok(await replace(raw,true));
    const current=await detail(head,id);
    assert.equal(current.comments.length,0);
    assert.equal(current.negotiationDraft.edits.length,1);
    assert.equal(current.attachments.length,1);
    assert.deepEqual(await readWord(head,id,current.attachments[0].id),raw);
    assert.equal((await merged(pending,source)).status,404);
    const anchor=await wordAnchor({version:current.version,versions:[{version:current.version,pdfId:current.workingFile.pdfId}]},"45 ngày");
    ok(await suggest(head,current,anchor,"60 ngày"));
    const edited=await detail(head,id);
    assert.equal(edited.comments[0].suggestion.canEdit,true);
    assert.equal(edited.comments[0].pdfId,current.workingFile.pdfId);
    const file=await merged(edited,current.workingFile.id);
    assert.equal(await checkWord(Buffer.from(await file.arrayBuffer()),false),"Giao hàng tại Hà Nội.Thời hạn là 60 ngày.");
    ok(await negotiate(head,edited,"PHAP_CHE"));
    const review=await detail(legal,id);
    assert.equal(review.version,2);
    assert.match((await wordXml(review.versions[0].sourceId)).replace(/<[^>]+>/g,""),/60 ngày/);
    assert.equal(review.versions[0].negotiationChanges.edits[0].replacement,"60");
    const issued=ok(await issue(legal,review));
    const local=await JSZip.loadAsync(await readWord(legal,id,issued.fileId));
    const xml=await local.file("word/document.xml").async("string");
    local.file("word/document.xml",xml.replace(">60<",">70<"));
    const tracked=await local.generateAsync({type:"nodebuffer"});
    ok(await upload(legal,await detail(legal,id),tracked));
    const last=await detail(legal,id);
    ok(await suggest(legal,last,await draftAnchor(last,"70 ngày"),"80 ngày"));
    ok(await vote(legal,last,"PHAP_CHE"));
    const finished=await detail(head,id);
    assert.equal(finished.phase4.stage,"ready");
    assert.equal(finished.version,3);
    assert.match((await wordXml(finished.workingFile.id)).replace(/<[^>]+>/g,""),/80 ngày/);
    ok(await negotiate(head,finished));
  });

  test("HĐ-26 thẩm định lại nhận đúng Word sau thương thảo, bàn giao bản sạch rồi gộp sửa của Kế toán", async () => {
    const ctx = await appraisalSetup();
    const { head, legal, chief, accounting } = ctx;
    const base = await reviewedWord(ctx);
    const { id } = base;
    const original = base.versions[0].sourceId;
    const form = new FormData();
    form.set("contractId", String(id));
    form.set("revision", String(base.revision));
    form.set("requestId", randomUUID());
    form.set("purpose", "negotiated");
    form.set("file", new File([await changeDays(await readWord(head, id, original), 45)], "Sau thương thảo.docx"));
    ok(await head.as(() => importContractFile(form)));
    ok(await negotiate(head, await detail(head, id), "CA_HAI"));
    await checkRecipients(id, legal);
    const pc = await detail(legal, id);
    assert.equal(pc.version, 2);
    const negotiated = pc.versions[0];
    assert.equal(negotiated.negotiationChanges.edits[0].replacement, "45");
    ok(await suggest(legal, pc, await wordAnchor(pc, "Hà Nội"), "Huế"));
    const { fileId } = ok(await issue(legal, await detail(legal, id)));
    const issued = await detail(legal, id);
    const bytes = await readWord(legal, id, fileId);
    assert.equal(await checkWord(bytes, true), "Giao hàng tại Huế.Thời hạn là 45 ngày.");
    const marked = await trackedDays(bytes, 45, 60);
    ok(await upload(legal, issued, marked));
    fails(await vote(legal, issued, "PHAP_CHE"));
    const reviewing = await detail(legal, id);
    const [rawId] = legalSources(reviewing);
    const clean = reviewing.legalWord.draft;
    assert.equal((await getFile(chief, id, rawId)).status, 404);
    assert.equal((await getFile(chief, id, clean.sourceId)).status, 404);
    assert.deepEqual(reviewing.legalWord.changes.edits.map(e => [e.anchor.quote, e.replacement]), [["45", "60"]]);
    const noteId = ok(await comment(legal, reviewing, {
      anchor: await draftAnchor(reviewing, "60 ngày"), body: "Rà soát thời hạn mới.",
    })).id;
    ok(await vote(legal, await detail(legal, id), "PHAP_CHE"));
    await checkRecipients(id, chief);
    const handed = await detail(chief, id);
    assert.ok(handed.legalWord.turnId && !handed.legalWord.ownDraft && !handed.legalWord.canUpload);
    assert.deepEqual(handed.legalWord.draft, clean);
    assert.equal(handed.comments.find(c => c.id === noteId).pdfId, clean.pdfId);
    assert.deepEqual(handed.versions[0].negotiationChanges, negotiated.negotiationChanges);
    assert.deepEqual(await readWord(chief, id, rawId), marked);
    assert.equal(await checkWord(await readWord(chief, id, clean.sourceId), false), "Giao hàng tại Huế.Thời hạn là 60 ngày.");
    ok(await suggest(chief, handed, await draftAnchor(handed, "60 ngày"), "75 ngày"));
    ok(await vote(chief, await detail(chief, id), "KE_TOAN_TRUONG"));
    await checkRecipients(id, accounting);
    const last = await detail(accounting, id);
    assert.deepEqual(last.legalWord.draft, clean);
    ok(await vote(accounting, last, "TRUONG_PHONG_KE_TOAN"));
    await checkRecipients(id, head);
    const ready = await detail(head, id);
    assert.equal(ready.phase4.stage, "ready");
    fails(await negotiate(head, ready, null, { decision: "seal" }));
    const done = await detail(head, id);
    assert.equal(done.version, 3);
    assert.equal(await checkWord(await readWord(head, id, done.workingFile.id), false), "Giao hàng tại Huế.Thời hạn là 75 ngày.");
    assert.match(await wordXml(original), /Hà Nội.*30 ngày/s);
    assert.match(await wordXml(negotiated.sourceId), /Hà Nội.*45 ngày/s);
  });

  test("HĐ-26 thẩm định lại thay, gỡ, giao và thu hồi nháp, yêu cầu sửa kèm Word rồi trình riêng Pháp chế", async () => {
    const ctx = await appraisalSetup();
    const { head, legal, assistant } = ctx;
    const base = await reviewedWord(ctx);
    const { id } = base;
    ok(await negotiate(head, base));
    const final = await detail(legal, id);
    assert.ok(!final.legalWord?.turnId);
    const amend = { decision: "return", note: "Cần điều chỉnh thời hạn." };
    ok(await vote(legal, final, "PHAP_CHE", amend));
    ok(await negotiate(head, await detail(head, id), "CA_HAI"));
    const pc = await detail(legal, id);
    const { fileId } = ok(await issue(legal, pc));
    const bytes = await readWord(legal, id, fileId);
    ok(await upload(legal, await detail(legal, id), await trackedDays(bytes, 30, 45)));
    const first = await detail(legal, id);
    const [firstRaw] = legalSources(first);
    ok(await upload(legal, first, await trackedDays(bytes, 30, 60)));
    const replaced = await detail(legal, id);
    checkChanges(replaced, 60);
    assert.equal(replaced.attachments.find(f => f.id === firstRaw).legalHistory, "replaced");
    const removedId = replaced.attachments.find(f => !f.legalHistory).id;
    ok(await discard(legal, replaced));
    const removed = await detail(legal, id);
    assert.ok(!removed.legalWord.draft && !removed.legalWord.changes);
    assert.equal((await getFile(legal, id, removedId)).status, 404);
    ok(await assign(legal, removed, assistant));
    const assigned = await detail(assistant, id);
    const fresh = ok(await issue(assistant, assigned));
    ok(await upload(assistant, await detail(assistant, id), await changeDays(await readWord(assistant, id, fresh.fileId), 80)));
    ok(await assign(legal, await detail(legal, id)));
    const recalled = await detail(legal, id);
    assert.ok(!recalled.legalWord.draft);
    assert.equal((await getFile(legal, id, fresh.fileId)).status, 404);
    const reissued = ok(await issue(legal, recalled));
    const marked = await trackedDays(await readWord(legal, id, reissued.fileId), 30, 90);
    ok(await upload(legal, await detail(legal, id), marked));
    const review = await detail(legal, id);
    ok(await vote(legal, review, "PHAP_CHE", amend));
    await checkRecipients(id, head);
    const back = await detail(head, id);
    assert.deepEqual([back.phase4.stage, back.phase4.required], ["decide", true]);
    assert.deepEqual(back.legalWord.draft, review.legalWord.draft);
    assert.match(await wordXml(back.workingFile.id), /90/);
    ok(await negotiate(head, back, null, { decision: "seal" }));
    ok(await negotiate(head, await detail(head, id), "PHAP_CHE"));
    const again = await detail(legal, id);
    assert.ok(again.legalWord.turnId && !again.legalWord.draft && !again.legalWord.issued);
    const latest = ok(await issue(legal, again));
    assert.equal(await checkWord(await readWord(legal, id, latest.fileId), true), "Giao hàng tại Hà Nội.Thời hạn là 90 ngày.");
    ok(await vote(legal, await detail(legal, id), "PHAP_CHE"));
    await checkRecipients(id, head);
  });

  test("HĐ-26 nối ba lượt Word, giữ từng cặp đối chiếu, chốt cả sửa ERP trên từng PDF", async () => {
    const { head, legal, chief, accounting } = await appraisalSetup();
    const id = await submitWord(head);
    const turns = [
      [legal, "Pháp chế", 30, 40, "Hà Nội", "Huế"],
      [chief, "Kế toán trưởng", 40, 50, "Huế", "Đà Nẵng"],
      [accounting, "Trưởng phòng Kế toán", 50, 60, "Đà Nẵng", "Hải Phòng"],
    ];
    const pdfs = [];
    for (const [actor, label, from, to, city, next] of turns) {
      const start = await detail(actor, id);
      assert.equal(start.legalWord.sessionRole, label);
      assert.ok(!start.legalWord.canUpload && !start.legalWord.ownDraft);
      const { fileId } = ok(await issue(actor, start));
      const bytes = await readWord(actor, id, fileId);
      assert.equal(await checkWord(bytes, true), `Giao hàng tại ${city}.Thời hạn là ${from} ngày.`);
      const issued = await detail(actor, id);
      assert.ok(issued.legalWord.canUpload);
      assert.equal(issued.legalWord.draft?.pdfId, pdfs.at(-1));
      const marked = await trackedDays(bytes, from, to);
      ok(await upload(actor, issued, marked));
      let saved = await detail(actor, id);
      if (actor === chief) {
        assert.equal((await getFile(head, id, saved.legalWord.draft.sourceId)).status, 404);
        ok(await discard(actor, saved));
        const restored = await detail(actor, id);
        assert.equal(restored.legalWord.draft.pdfId, pdfs[0]);
        assert.equal(restored.legalWord.role, "Pháp chế");
        ok(await upload(actor, restored, marked));
        saved = await detail(actor, id);
      }
      const word = saved.legalWord;
      assert.ok(word.ownDraft);
      assert.equal(word.role, label);
      assert.equal(word.issued.sourceId, fileId);
      assert.deepEqual(word.changes.edits.map(e => [e.anchor.quote,e.replacement]), [[String(from),String(to)]]);
      assert.deepEqual((word.previous ?? []).map(v => v.draft.pdfId), pdfs);
      pdfs.push(word.draft.pdfId);
      assert.equal(await checkWord(await readWord(actor, id, word.draft.sourceId), false),
        `Giao hàng tại ${city}.Thời hạn là ${to} ngày.`);
      ok(await suggest(actor, saved, await draftAnchor(saved, city), next));
      ok(await decide(actor, await detail(actor, id)));
    }
    const done = await detail(head, id);
    assert.equal(done.version, 2);
    assert.equal(await checkWord(await readWord(head, id, done.workingFile.id), false),
      "Giao hàng tại Hải Phòng.Thời hạn là 60 ngày.");
    assert.deepEqual(done.comments.map(c => [c.pdfId,c.suggestion.status]), pdfs.map(pdf => [pdf,"accepted"]));
    assert.deepEqual(contractChangeGroups(done).map(g => [g.role,g.origin.draftPdfId,g.notes.length]),
      turns.map(([,role],i) => [role,pdfs[i],1]).reverse());
    assert.equal(legalSources(done).length, 3);
    for (const pdfId of pdfs) assert.equal((await previewPdf(head, done, pdfId)).status, 200);
  });

  test("HĐ-26 Kế toán trưởng trả Word, trình lại giữ sửa của Pháp chế và đúng mốc đối chiếu", async () => {
    const { head, legal, chief } = await appraisalSetup();
    const id = await submitWord(head);
    const first = await detail(legal, id);
    const note = ok(await suggest(legal, first, await wordAnchor(first, "Hà Nội"), "Huế")).id;
    ok(await decide(legal, await detail(legal, id)));
    const { fileId } = ok(await issue(chief, await detail(chief, id)));
    const bytes = await readWord(chief, id, fileId);
    assert.equal(await checkWord(bytes, true), "Giao hàng tại Huế.Thời hạn là 30 ngày.");
    ok(await upload(chief, await detail(chief, id), await changeDays(bytes, 45, true)));
    const saved = await detail(chief, id);
    checkChanges(saved, 45);
    ok(await decide(chief, saved, "return", "Kiểm tra lại thời hạn giao hàng"));
    const returned = await detail(head, id);
    assert.equal(returned.workingFile.id, saved.legalWord.draft.sourceId);
    ok(await send(head, returned, { note: "Đã kiểm tra" }));
    const next = await detail(legal, id);
    assert.equal(next.version, first.version + 1);
    assert.deepEqual(next.comments.map(c => [c.id, c.suggestion.status]), [[note, "accepted"]]);
    const reissued = ok(await issue(legal, next));
    assert.equal(await checkWord(await readWord(legal, id, reissued.fileId), true),
      "Giao hàng tại Huế.Thời hạn là 45 ngày.");
  });

  test("HĐ-26 thẩm định lại riêng Kế toán nhận Word ở cả hai cấp, khóa khi đồng duyệt", async () => {
    const ctx = await appraisalSetup();
    const { head, chief, accounting } = ctx;
    const base = await reviewedWord(ctx);
    const { id } = base;
    const form = new FormData();
    form.set("contractId", String(id));
    form.set("revision", String(base.revision));
    form.set("requestId", randomUUID());
    form.set("purpose", "negotiated");
    form.set("file", new File([await changeDays(await readWord(head, id, base.workingFile.id), 45)], "Thương thảo.docx"));
    ok(await head.as(() => importContractFile(form)));
    ok(await negotiate(head, await detail(head, id), "KE_TOAN"));
    const actors = [[chief,"KE_TOAN_TRUONG",45,60],[accounting,"TRUONG_PHONG_KE_TOAN",60,75]];
    for (const [actor,role,from,to] of actors) {
      const h = await detail(actor, id);
      const bytes = await readWord(actor, id, ok(await issue(actor, h)).fileId);
      ok(await upload(actor, await detail(actor, id), await trackedDays(bytes, from, to)));
      const saved = await detail(actor, id);
      assert.deepEqual(saved.legalWord.changes.edits.map(e => [e.anchor.quote,e.replacement]), [[String(from),String(to)]]);
      ok(await vote(actor, saved, role));
    }
    const ready = await detail(head, id);
    assert.equal(ready.version, 3);
    assert.equal(await checkWord(await readWord(head, id, ready.workingFile.id), false),
      "Giao hàng tại Hà Nội.Thời hạn là 75 ngày.");
    ok(await negotiate(head, ready));
    for (const [actor,role] of actors) {
      const h = await detail(actor, id);
      assert.ok(!h.legalWord?.turnId);
      const turnId = h.phase4.turns.find(t => t.role === role && t.mine).id;
      fails(await issue(actor, {...h,legalWord:{turnId}}));
    }
  });

  test("HĐ-26 hồ sơ chỉ có PDF tiếp tục đi theo luồng thẩm định trên ERP", async () => {
    const { head, legal, chief } = await appraisalSetup();
    const id = await toLegal(head);
    const h = await detail(legal, id);
    assert.ok(!h.legalWord?.turnId);
    const { id: turnId } = await db.luot_xu_ly_hop_dong.findFirstOrThrow({
      where: { hop_dong_id: id, tai_khoan_nhan_id: legal.id, buoc: "THAM_DINH_PHAP_CHE" },
    });
    fails(await issue(legal, { ...h, legalWord: { turnId } }));
    ok(await decide(legal, h));
    await checkRecipients(id, chief);
  });
};
