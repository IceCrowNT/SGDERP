/* eslint-disable @typescript-eslint/no-require-imports -- Dùng chung phiên và DB thử của contracts-review.test.cjs. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { Document, LineRuleType, Packer, Paragraph } = require("docx");
const { saveNegotiationDraft } = require("../../src/actions/contract-negotiation-draft.ts");
const { importContractFile } = require("../../src/actions/contract-files.ts");
const { readContractBytes } = require("../../src/lib/contract-files.ts");

module.exports = function registerNegotiationDraftTests({
  db, appraisalSetup, ok, fails, draft, detail, send, decide, suggest, uploadWordFile, wordAnchor, wordXml,
  toNegotiation, quote, negotiate, vote, checkRecipients, previewPdf, upload, importPdf,
}) {
  const change = (actor, h, input) => actor.as(() => saveNegotiationDraft({
    id: h.id, revision: h.revision, version: h.version, requestId: randomUUID(), ...input,
  }));
  const save = (anchor, replacement, extra = {}) => ({ action: "save", anchor, replacement, reason: "", ...extra });
  const bytes = async id => readContractBytes(await db.tep_hop_dong.findUniqueOrThrow({ where: { id } }));
  const uploadAgain = (actor, h, file, requestId = randomUUID()) => {
    const form = new FormData();
    form.set("contractId", String(h.id));
    form.set("revision", String(h.revision));
    form.set("requestId", requestId);
    form.set("purpose", "negotiated");
    if(h.phase4.stage==="external" && h.negotiationDraft?.source==="word") form.set("overwrite","true");
    form.set("file", new File([file], "Đối tác gửi lại.docx"));
    return actor.as(() => importContractFile(form));
  };

  test("Nhận Word khi bản chốt là PDF vẫn giữ nháp riêng và báo chưa có kết quả đối chiếu", async () => {
    const ctx = await appraisalSetup();
    const base = await toNegotiation(ctx);
    const word = await Packer.toBuffer(new Document({sections:[{children:[new Paragraph("Điều kiện giao hàng")]}]}));
    ok(await uploadAgain(ctx.author, base, word));
    const next = await detail(ctx.author, base.id);
    assert.equal(next.negotiationDraft.status, "unavailable");
    assert.deepEqual(next.negotiationDraft.edits, []);
    assert.equal((await previewPdf(ctx.legal, next, next.workingFile.id)).status, 404);
    ok(await negotiate(ctx.author, next, "PHAP_CHE"));
    const checked = await detail(ctx.legal, base.id);
    assert.equal(checked.versions[0].negotiationChanges.status, "unavailable");
    assert.equal((await previewPdf(ctx.legal, checked)).status, 200);
  });

  test("Word tải lại dùng đúng mốc thương thảo qua nhiều lần nhập, bỏ nháp và gửi hai đợt", async () => {
    const { head, legal, chief, accounting } = await appraisalSetup();
    const id = await draft(head);
    const word = (days, shifted = false) => Packer.toBuffer(new Document({ sections:[{ children:[
      new Paragraph("Bên A báo trước 30 ngày."),
      new Paragraph({ text:"Thời hạn của Bên B", pageBreakBefore:shifted }),
      new Paragraph("Bên B báo trước " + days + " ngày."),
    ] }] }));
    const original = await word(30);
    ok(await send(head, await uploadWordFile(head, await detail(head, id), original)));
    for (const actor of [legal, chief, accounting]) ok(await decide(actor, await detail(actor, id)));
    const base = await detail(head, id);
    fails(await uploadAgain(legal, base, original));
    assert.equal(ok(await uploadAgain(head, base, original)).sameAsBaseline, true);
    const identical = await detail(head, id);
    assert.equal(identical.phase4.stage, "ready");
    assert.equal(identical.version, base.version);
    ok(await uploadAgain(head, identical, await word(30, true)));
    const formatted = await detail(head, id);
    assert.equal(formatted.negotiationDraft.status, "ready");
    assert.deepEqual(formatted.negotiationDraft.edits, []);
    ok(await change(head, formatted, {action:"discard"}));
    const restored = await detail(head, id);
    assert.equal(restored.workingFile.id, base.versions[0].sourceId);

    const once = await word(45, true), key = randomUUID();
    const saved = ok(await uploadAgain(head, restored, once, key));
    assert.equal(ok(await uploadAgain(head, restored, once, key)).fileId, saved.fileId);
    const first = await detail(head, id);
    assert.equal(first.negotiationDraft.source, "word");
    assert.equal((await previewPdf(legal, first, first.workingFile.id)).status, 404);
    assert.ok(!(await detail(legal, id)).negotiationDraft);
    fails(await change(head, first, {action:"remove", editId:first.negotiationDraft.edits[0].id}));
    ok(await uploadAgain(head, first, await word(60, true)));
    const second = await detail(head, id);
    const changes = second.negotiationDraft;
    assert.equal(changes.status, "ready");
    assert.equal(changes.baseVersion, base.version);
    assert.equal(changes.edits.length, 1);
    const [edit] = changes.edits;
    assert.deepEqual([edit.anchor.quote, edit.replacement], ["30", "60"]);
    assert.deepEqual([edit.anchor.page, edit.after?.[0].page], [1, 2]);
    assert.equal(second.commentCount, base.commentCount);
    ok(await negotiate(head, second, "PHAP_CHE"));
    const reviewed = await detail(legal, id);
    assert.deepEqual(reviewed.versions[0].negotiationChanges, changes);
    assert.equal((await previewPdf(legal, reviewed, reviewed.versions[0].sourceId)).status, 200);
    ok(await vote(legal, reviewed, "PHAP_CHE"));
    const newBase = await detail(head, id);
    ok(await uploadAgain(head, newBase, await word(90)));
    const next = await detail(head, id);
    assert.equal(next.negotiationDraft.baseVersion, newBase.version);
    assert.deepEqual(next.negotiationDraft.edits.map(e => [e.anchor.quote, e.replacement]), [["60","90"]]);
    assert.deepEqual(next.versions[0].negotiationChanges, changes);
    assert.deepEqual(await bytes(base.versions[0].sourceId), original);
  });

  test("Nháp sau thương thảo Word giữ bản chốt, sửa nhiều vị trí và chuyển đúng thay đổi sang thẩm định lại", async () => {
    const { head, legal, chief, accounting, reader } = await appraisalSetup();
    const id = await draft(head);
    const file = await Packer.toBuffer(new Document({ sections: [{ children: [
      new Paragraph("Địa chỉ 12 Nguyễn Trãi."), new Paragraph("Báo trước 30 ngày."),
    ] }] }));
    const first = await uploadWordFile(head, await detail(head, id), file);
    ok(await send(head, first));
    const pc = await detail(legal, id);
    ok(await suggest(legal, pc, await wordAnchor(pc, "12 Nguyễn Trãi"), "18 Lê Lợi"));
    for (const actor of [legal, chief, accounting]) ok(await decide(actor, await detail(actor, id)));
    const sealed = await detail(head, id);
    assert.equal(sealed.phase4.stage, "ready");
    assert.deepEqual([pc.version, sealed.version], [1, 2]);
    assert.equal(pc.versions[0].name, "Thử nhận sửa.docx");
    assert.equal(sealed.workingFile.name, "Thử nhận sửa-V2-Hoan-thanh-tham-dinh.docx");
    const base = sealed.versions[0];
    const original = await bytes(base.sourceId);
    const pdf = await bytes(base.pdfId);
    const address = await wordAnchor(sealed, "18 Lê Lợi");
    const deadline = await wordAnchor(sealed, "30 ngày");
    const firstEdit = save(address, "20 Lê Lợi");
    fails(await change(reader, sealed, firstEdit));
    fails(await change(head, sealed, { ...firstEdit, version: pc.version }));
    assert.equal(ok(await change(head, sealed, firstEdit)).changed, true);
    const one = await detail(head, id);
    assert.deepEqual([one.phase4.stage, one.version, one.versions.length], ["external", sealed.version, sealed.versions.length]);
    assert.notEqual(one.workingFile.id, base.sourceId);
    assert.equal(one.negotiationDraft.baseVersion, sealed.version);
    assert.equal(one.negotiationDraft.edits.length, 1);
    assert.equal((await previewPdf(head, one, one.workingFile.id)).status, 200);
    assert.equal((await previewPdf(legal, one, one.workingFile.id)).status, 404);
    const visible = await detail(legal, id);
    assert.ok(!visible.negotiationDraft && !visible.workingFile);
    const editId = one.negotiationDraft.edits[0].id;
    const correction = save(address, "22 Lê Lợi", { editId, reason: "Thống nhất lại địa chỉ" });
    fails(await change(legal, one, correction));
    fails(await change(head, sealed, save(deadline, "45 ngày")));
    fails(await change(head, one, { ...correction, anchor: deadline }));
    ok(await change(head, one, correction));
    const revised = await detail(head, id);
    assert.equal(revised.negotiationDraft.edits.length, 1);
    assert.equal(revised.negotiationDraft.edits[0].id, editId);
    assert.equal(ok(await change(head, revised, correction)).changed, false);
    const unchanged = await detail(head, id);
    assert.deepEqual([unchanged.revision, unchanged.fileCount], [revised.revision, revised.fileCount]);

    // Vị trí thứ hai vẫn lấy trên PDF đã chốt, kể cả khi lần sửa trước làm dàn lại trang.
    ok(await change(head, revised, save(deadline, "45 ngày")));
    const both = await detail(head, id);
    assert.equal(both.negotiationDraft.edits.length, 2);
    const other = both.negotiationDraft.edits.find(edit => edit.id !== editId);
    assert.equal(ok(await change(head, both, { action: "remove", editId: other.id })).draft, true);
    const remaining = await detail(head, id);
    assert.deepEqual(remaining.negotiationDraft.edits, revised.negotiationDraft.edits);
    const reverted = await wordXml(remaining.workingFile.id);
    assert.match(reverted, /22 Lê Lợi/);
    assert.match(reverted, /30 ngày/);
    ok(await change(head, remaining, save(deadline, "60 ngày")));
    const two = await detail(head, id);
    assert.equal(two.negotiationDraft.edits.length, 2);
    const xml = await wordXml(two.workingFile.id);
    assert.match(xml, /22 Lê Lợi/);
    assert.match(xml, /60 ngày/);
    assert.doesNotMatch(xml, /18 Lê Lợi|20 Lê Lợi|30 ngày|45 ngày/);
    const draftChanges = two.negotiationDraft;
    fails(await importPdf(head, two, "PDF 3", "negotiated"));
    fails(await negotiate(head, two));
    await checkRecipients(id, head);
    ok(await negotiate(head, two, "PHAP_CHE"));
    const review = await detail(legal, id);
    assert.equal(review.status, "THAM_DINH_LAI");
    assert.equal(review.versions.length, sealed.versions.length + 1);
    assert.equal(review.versions[0].sourceId, two.workingFile.id);
    assert.deepEqual(review.versions.map(v => v.name), [
      "Thử nhận sửa-V3-Sau-thuong-thao.docx", "Thử nhận sửa-V2-Hoan-thanh-tham-dinh.docx", "Thử nhận sửa.docx",
    ]);
    for (const version of review.versions) {
      const response = await previewPdf(legal, review, version.pdfId);
      assert.ok(decodeURIComponent(response.headers.get("content-disposition")).endsWith(version.name.replace(/\.docx$/, ".pdf")));
    }
    assert.equal((await previewPdf(legal, review, two.workingFile.id)).status, 200);
    assert.equal((await previewPdf(head, review, one.workingFile.id)).status, 404);
    assert.deepEqual(review.versions[0].negotiationChanges, draftChanges);
    const updated = review.versions[0].negotiationChanges.edits.find(edit => edit.id === editId);
    assert.deepEqual([updated.anchor.quote, updated.replacement, updated.reason],
      ["18 Lê Lợi", correction.replacement, correction.reason]);
    assert.ok(!review.versions[1].negotiationChanges);
    assert.ok(!(await detail(head, id)).negotiationDraft);
    fails(await change(head, await detail(head, id), { action: "discard" }));
    ok(await vote(legal, review, "PHAP_CHE"));
    const reviewed = await detail(head, id);
    assert.deepEqual(reviewed.versions[0].negotiationChanges, draftChanges);
    assert.deepEqual(await bytes(base.sourceId), original);
    assert.deepEqual(await bytes(base.pdfId), pdf);
    assert.match(await wordXml(first.workingFile.id), /12 Nguyễn Trãi/);
    ok(await negotiate(head, reviewed));
  });

  test("HĐ-22 gộp danh sách ở lượt thẩm định, nhấn Enter trên nháp và sửa lại đúng hai mục mới", async () => {
    const { head, legal, chief, accounting, assistant } = await appraisalSetup();
    const { getContractWordSelection } = require("../../src/actions/contract-review.ts");
    const id = await draft(head);
    const original = await Packer.toBuffer(new Document({ sections: [{ children: [
      ...["Quy định nội bộ", "Văn bản liên quan", "Nhu cầu hai bên."].map(text => new Paragraph({ text, bullet: { level: 0 } })),
      new Paragraph("Đoạn tiếp theo."),
    ] }] }));
    ok(await send(head, await uploadWordFile(head, await detail(head, id), original)));
    const pc = await detail(legal, id);
    const { openPdf, projectPdfPage } = require("../../src/lib/contract-pdf-suggestion.ts");
    const pdf = await openPdf(await bytes(pc.versions[0].pdfId));
    let quote;
    try {
      const { text } = await projectPdfPage(pdf, await pdf.doc.getPage(1));
      quote = text.match(/Quy định nội bộ.*Nhu cầu hai bên/u)[0];
    } finally { await pdf.task.destroy(); }
    const input = { id, version: pc.version, anchor: { page: 1, quote, rects: [{x:0,y:0,width:1,height:1}] } };
    assert.equal(await assistant.as(() => getContractWordSelection(input)), null);
    assert.equal(await legal.as(() => getContractWordSelection({...input, version: pc.version + 1})), null);
    const selected = await legal.as(() => getContractWordSelection(input));
    assert.equal(selected.split("\n").length, 3);
    assert.equal(selected.replaceAll("\n", " "), quote);
    const joined = "Quy định chung Điều khoản riêng";
    ok(await suggest(legal, pc, {...input.anchor, quote: selected}, joined));
    for (const actor of [legal, chief, accounting]) ok(await decide(actor, await detail(actor, id)));
    fails(await negotiate(head, await detail(head, id), null, { decision: "seal" }));
    const sealed = await detail(head, id);
    const source = await wordXml(sealed.versions[0].sourceId);
    assert.equal(source.match(/<w:numPr>/g).length, 1);
    assert.ok(source.replace(/<[^>]+>/g, "").endsWith(joined + ".Đoạn tiếp theo."));

    const anchor = await wordAnchor(sealed, joined);
    ok(await change(head, sealed, save(anchor, "Quy định chung\nĐiều khoản riêng")));
    const split = await detail(head, id);
    const edit = split.negotiationDraft.edits[0];
    assert.equal(edit.after.length, 1);
    assert.match(edit.after[0].quote, /^Quy định chung .+ Điều khoản riêng$/u);
    assert.equal((await wordXml(split.workingFile.id)).match(/<w:numPr>/g).length, 2);
    ok(await negotiate(head, split, "PHAP_CHE"));
    const review = await detail(legal, id);
    ok(await suggest(legal, review, edit.after[0], "Văn bản nội bộ"));
    assert.deepEqual(await bytes(pc.versions[0].sourceId), original);
    assert.equal(await wordXml(sealed.versions[0].sourceId), source);
  });

  test("Nháp sau thương thảo Word định vị lại đoạn trùng khi dồn hai trang và cho Pháp chế sửa đúng đoạn mới", async () => {
    const { head, legal, chief, accounting } = await appraisalSetup();
    const id = await draft(head);
    const lines = [
      "Danh mục bàn giao.", "7.1. Đối chiếu Phụ lục 10.", "7.2. Bàn giao theo Phụ lục 01.",
      "7.3. Tham khảo Phụ lục 10.", "7.4. Lưu Phụ lục 01.",
    ];
    const file = await Packer.toBuffer(new Document({
      styles: { default: { document: { run: { font: "Times New Roman", size: 26 } } } },
      sections: [{ children: lines.map(text => new Paragraph({
        text, widowControl: false, spacing: { line: 420, lineRule: LineRuleType.EXACT, before: 0, after: 0 },
      })) }],
    }));
    ok(await send(head, await uploadWordFile(head, await detail(head, id), file)));
    for (const actor of [legal, chief, accounting]) ok(await decide(actor, await detail(actor, id)));
    const sealed = await detail(head, id);

    // Chọn đúng dòng 7.2. Cả chữ trước và sau khi sửa đều xuất hiện ở những dòng khác.
    const target = { ...await wordAnchor(sealed, "7.2. Bàn giao"), quote: "Phụ lục 01" };
    fails(await change(head, sealed, save(target, "Phụ lục 10", { after: [target] })));
    ok(await change(head, sealed, save(target, "Phụ lục 10")));
    const first = await detail(head, id);
    const edit = first.negotiationDraft.edits[0];
    assert.match(edit.bookmark, /^SDG[a-f0-9]{32}$/i);
    assert.deepEqual(edit.after.map(a => [a.page, a.quote]), [[1, "Phụ lục 10"]]);

    // Sửa phía trên sau cùng để buộc tính lại vị trí của cả thay đổi đã lưu.
    const extra = Array.from({ length: 69 }, (_, i) => `Địa điểm ${i + 1}.`).join("\n");
    ok(await change(head, first, save(await wordAnchor(sealed, lines[0]), extra)));
    const moved = await detail(head, id);
    const expansion = moved.negotiationDraft.edits.find(e => e.id !== edit.id);
    assert.deepEqual(expansion.after.map(a => a.page), [1, 2, 3]);
    assert.equal(expansion.after.map(a => a.quote).join(" ").replace(/\s+/g, " "), extra.replace(/\n/g, " "));
    ok(await negotiate(head, moved, "PHAP_CHE"));
    const review = await detail(legal, id);
    const current = review.versions[0].negotiationChanges.edits.find(e => e.id === edit.id);
    assert.deepEqual(current.anchor, edit.anchor);
    assert.equal(current.bookmark, edit.bookmark);
    assert.deepEqual(current.after.map(a => [a.page, a.quote]), [[3, "Phụ lục 10"]]);
    fails(await suggest(legal, review, edit.after[0], "Phụ lục 11"));
    const noteId = ok(await suggest(legal, review, current.after[0], "Phụ lục 11")).id;
    const updated = await detail(legal, id);
    const note = updated.comments.find(c => c.id === noteId);
    assert.equal(note.version, review.version);
    assert.deepEqual(note.anchor, current.after[0]);
    ok(await vote(legal, updated, "PHAP_CHE", { decision: "return", note: "Sửa số phụ lục tại mục 7.2" }));
    ok(await negotiate(head, await detail(head, id), null, { decision: "seal" }));
    const final = await detail(head, id);
    const text = (await wordXml(final.versions[0].sourceId)).replace(/<[^>]+>/g, "");
    assert.ok(text.endsWith(lines.slice(1).join("").replace("theo Phụ lục 01", "theo Phụ lục 11")));
    assert.deepEqual(await bytes(sealed.versions[0].sourceId), file);
  });

  test("Nháp sau thương thảo PDF chống gửi lặp, bỏ một thay đổi và bỏ nháp đều khôi phục đúng bản gốc", async () => {
    const ctx = await appraisalSetup();
    const { author, reader } = ctx;
    const sealed = await toNegotiation(ctx);
    const initial = await bytes(sealed.workingFile.id);
    const edit = save(quote("PDF 1"), "PDF 2", { requestId: randomUUID() });
    const retry = () => change(author, sealed, edit);
    const results = await Promise.all([retry(), retry()]);
    results.forEach(ok);
    assert.deepEqual(results[0], results[1]);
    assert.deepEqual(await retry(), results[0]);
    fails(await change(author, sealed, { ...edit, replacement: "PDF 3" }));
    const one = await detail(author, sealed.id);
    assert.equal(one.negotiationDraft.edits.length, 1);
    const [changed] = one.negotiationDraft.edits;
    assert.deepEqual(changed.after.map(a => [a.page, a.quote]), [[1, "PDF 2"]]);
    assert.equal(changed.bookmark, undefined);
    assert.equal(one.fileCount, sealed.fileCount + 1);
    assert.notDeepEqual(await bytes(one.workingFile.id), initial);
    const remove = { action: "remove", editId: one.negotiationDraft.edits[0].id, requestId:randomUUID() };
    fails(await change(reader, one, remove));
    fails(await change(author, one, { ...remove, editId: randomUUID() }));
    assert.equal(ok(await change(author, one, remove)).draft, false);
    assert.equal(ok(await change(author, one, remove)).draft, false);
    const restored = await detail(author, sealed.id);
    assert.ok(!restored.negotiationDraft);
    assert.equal(restored.workingFile.id, sealed.workingFile.id);
    assert.equal(restored.phase4.stage, "ready");
    ok(await change(author, restored, save(quote("PDF 1"), "PDF 3")));
    const again = await detail(author, sealed.id);
    fails(await change(reader, again, { action: "discard" }));
    fails(await change(author, one, { action: "discard" }));
    const reset = { action:"discard", requestId:randomUUID() };
    assert.equal(ok(await change(author, again, reset)).draft, false);
    assert.equal(ok(await change(author, again, reset)).draft, false);
    fails(await change(author, again, { action:"discard" }));
    const done = await detail(author, sealed.id);
    assert.ok(!done.negotiationDraft);
    assert.equal(done.workingFile.id, sealed.workingFile.id);
    assert.deepEqual(await bytes(done.workingFile.id), initial);
    assert.deepEqual(done.versions, sealed.versions);
    fails(await negotiate(author, done, "PHAP_CHE"));
    ok(await negotiate(author, done));
  });

  test("Nháp sau thương thảo phân biệt tệp ngoài và lấy đúng bản mới nhất ở vòng tiếp theo", async () => {
    const ctx = await appraisalSetup();
    const { author, legal } = ctx;
    const base = await toNegotiation(ctx);
    const external = await upload(author, base, "PDF 2");
    assert.ok(!external.negotiationDraft);
    fails(await change(author, external, save(quote("PDF 1"), "PDF 3")));
    ok(await change(author, external, { action:"discard" }));
    const restored = await detail(author, base.id);
    assert.equal(restored.workingFile.id, base.workingFile.id);
    const fresh = await upload(author, restored, "PDF 2");
    ok(await negotiate(author, fresh, "PHAP_CHE"));
    const review = await detail(legal, base.id);
    assert.ok(!review.versions[0].negotiationChanges);
    ok(await vote(legal, review, "PHAP_CHE"));
    const ready = await detail(author, base.id);
    assert.equal(ready.version, base.version + 1);
    fails(await change(author, ready, save(quote("PDF 1"), "PDF 3")));
    ok(await change(author, ready, save(quote("PDF 2"), "PDF 3")));
    const next = await detail(author, base.id);
    assert.equal(next.negotiationDraft.baseVersion, ready.version);
    assert.equal(next.negotiationDraft.edits.length, 1);
    fails(await change(author, next, save(quote("PDF 2"), "PDF 4")));
    const unchanged = await detail(author, base.id);
    assert.equal(unchanged.revision, next.revision);
    assert.deepEqual(unchanged.negotiationDraft, next.negotiationDraft);
    ok(await negotiate(author, next, "PHAP_CHE"));
    const submitted = await detail(legal, base.id);
    assert.deepEqual(submitted.versions[0].negotiationChanges, next.negotiationDraft);
    assert.ok(!submitted.versions[1].negotiationChanges);
    ok(await vote(legal, submitted, "PHAP_CHE"));
    const last = await detail(author, base.id);
    assert.ok(!last.negotiationDraft);
    assert.equal(last.phase4.stage, "ready");
    const location = submitted.versions[0].negotiationChanges.edits[0].after[0];
    ok(await change(author, last, save(location, "PDF 4")));
    const third = await detail(author, base.id);
    assert.equal(third.negotiationDraft.baseVersion, last.version);
    assert.deepEqual(third.negotiationDraft.edits.map(e => e.anchor.quote), ["PDF 3"]);
    ok(await change(author, third, { action:"discard" }));
    const done = await detail(author, base.id);
    assert.deepEqual(done.versions, last.versions);
    assert.equal(done.workingFile.id, last.workingFile.id);
  });
};
