/* eslint-disable @typescript-eslint/no-require-imports -- Dùng chung phiên và DB thử của contracts-review.test.cjs. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { Document, Packer, Paragraph } = require("docx");
const { PDFDocument } = require("pdf-lib");
const { signContract } = require("../../src/actions/contract-sign.ts");
const { changeContractLifecycle } = require("../../src/actions/contract-lifecycle.ts");
const { readAccountSession } = require("../../src/lib/account-session.ts");
const { withPreparedContractFile, readContractBytes } = require("../../src/lib/contract-files.ts");
const { openPdf } = require("../../src/lib/contract-pdf-suggestion.ts");

module.exports = function registerSigningTests({
  db, appraisalSetup, ok, fails, detail, toNegotiation, negotiate, vote, finalActors, upload, setRole,
  draft, send, decide, uploadWordFile,
  checkHandoff, checkRecipients, checkNoAccess, checkInbox, notice, auditCount, previewPdf, download, readVersionQr,
}) {
  const sign = (actor, h, extra = {}) => actor.as(() => signContract({
    id: h.id, revision: h.revision, versionId: h.versions[0].id,
    recipientCount: h.signing?.recipientCount, requestId: randomUUID(), ...extra,
  }));
  const archiveUser = (ctx, name = "Vân") => ctx.account(name, ctx.dept, ["ARCHIVE"]);
  const signedFiles = (id) => db.tep_hop_dong.findMany({
    where: { hop_dong_id: id, loai_tep: "KY_NHAY" }, orderBy: { id: "asc" },
  });
  async function approve(ctx, h, owner = ctx.author) {
    ok(await negotiate(owner, h));
    for (const [actor, role] of finalActors(ctx)) {
      if (actor === owner && role === "TRUONG_PHONG") continue;
      ok(await vote(actor, await detail(actor, h.id), role));
    }
    await checkHandoff(owner, h.id);
    return detail(owner, h.id);
  }

  // Mô phỏng tệp đã gắn vào đúng bản trước khi đồng duyệt.
  async function attach(author, h, kind, pages = 1) {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    for (let i = 1; i <= pages; i++)
      pdf.addPage([600, 800]).drawText(kind + " " + i, { x: 75, y: 542, size: 18 });
    return attachFile(author, h, kind, { name: kind + ".pdf", bytes: Buffer.from(await pdf.save()) });
  }
  async function attachFile(author, h, kind, source) {
    const { file } = await withPreparedContractFile(source, async prepared => ({
      duplicate: false,
      file: await db.tep_hop_dong.create({ data: {
        company_id: author.session.companyId, hop_dong_id: h.id, tai_khoan_tao_id: author.id,
        phien_ban_id: h.versions[0].id, loai_tep: kind, loai_mime: prepared.mime,
        ten_tep_goc: prepared.safeName, ma_yeu_cau: randomUUID(), ...prepared.source,
      } }),
    }), source.name.endsWith(".docx") ? "draftWord" : "import");
    return file;
  }

  require("./contracts-archive.cjs")({
    db, appraisalSetup, ok, fails, detail, toNegotiation, approve, sign, attach, archiveUser, signedFiles,
    checkNoAccess, checkRecipients, setRole, previewPdf,
  });

  test("Ký nháy chỉ sau đủ bốn phiếu đúng đợt, người lập còn quyền và có Văn thư nhận", async () => {
    const ctx = await appraisalSetup();
    const { author, reader, head, accounting } = ctx;
    const h = await toNegotiation(ctx);
    const { id } = h;
    const scan = await ctx.account("Người nhập bản quét", ctx.team, ["UPLOAD_SCAN"]);
    const clerk = await archiveUser(ctx);
    ok(await negotiate(author, h));
    for (const [actor, role] of finalActors(ctx).slice(0, 3))
      ok(await vote(actor, await detail(actor, id), role));
    fails(await sign(author, await detail(author, id), { recipientCount: 1 }));
    await checkRecipients(id, accounting);
    ok(await vote(accounting, await detail(accounting, id), "TRUONG_PHONG_KE_TOAN"));
    await setRole(clerk, false);
    const blocked = await detail(author, id);
    assert.equal(blocked.signing.recipientCount, 0);
    assert.match(blocked.signing.blockedReason, /Kế toán.*Quản lý lưu trữ hợp đồng/);
    fails(await sign(author, blocked, { recipientCount: 1 }));
    await checkNoAccess(scan, id);
    await setRole(clerk, true);
    const waiting = await detail(author, id);
    assert.equal(waiting.signing.canSign, true);
    assert.equal(waiting.signing.blockedReason, null);
    assert.equal(waiting.signing.recipientCount, 1);
    await checkNoAccess(clerk, id);
    for (const actor of [reader, head, clerk, scan]) fails(await sign(actor, waiting));
    assert.equal((await detail(reader, id)).signing.canSign, false);
    fails(await sign(author, waiting, { revision: waiting.revision - 1 }));
    fails(await sign(author, waiting, { employeeId: reader.employee }));
    await setRole(author, false);
    fails(await sign(author, waiting));
    await setRole(author, true);
    const backup = await archiveUser(ctx, "Văn thư dự phòng");
    assert.equal((await detail(author, id)).signing.recipientCount, 2);
    fails(await sign(author, waiting));
    await setRole(backup, false);

    // Mô phỏng hồ sơ cũ có một phiếu lệch đợt hoặc không đồng ý, dù trạng thái đã chờ ký.
    const turn = await db.luot_xu_ly_hop_dong.findFirstOrThrow({
      where: { hop_dong_id: id, buoc: "DUYET_DONG_THOI", vai_tro: "PHAP_CHE", trang_thai: "DA_XU_LY" },
    });
    for (const data of [{ dot_xu_ly: waiting.round + 1 }, { dot_xu_ly: waiting.round, quyet_dinh: "YEU_CAU_SUA" }]) {
      await db.luot_xu_ly_hop_dong.update({ where: { id: turn.id }, data: { ...data, han_xu_ly_id: null } });
      fails(await sign(author, waiting));
    }
    await db.luot_xu_ly_hop_dong.update({ where: { id: turn.id }, data: { quyet_dinh: turn.quyet_dinh, han_xu_ly_id: turn.han_xu_ly_id } });
    assert.equal((await detail(author, id)).revision, waiting.revision);
    assert.deepEqual(await signedFiles(id), []);
    await checkRecipients(id, author);
    assert.equal(waiting.lifecycle, "stop");
    ok(await sign(author, waiting));
    const handed = await detail(author, id);
    assert.equal(handed.lifecycle, undefined);
    fails(await author.as(() => changeContractLifecycle({ id, revision: handed.revision, action: "stop" })));
    await checkRecipients(id, clerk);
  });

  test("Ký nháy giữ V đã duyệt, cấp QR riêng từng tệp và chuyển đúng nhóm Văn thư một lần", async () => {
    const ctx = await appraisalSetup();
    const { author, legal, reader } = ctx;
    const clerk = await archiveUser(ctx);
    const other = await archiveUser(ctx, "Huyền");
    const scan = await ctx.account("Người nhập bản quét", ctx.team, ["UPLOAD_SCAN"]);
    const initial = await toNegotiation(ctx);
    const { id } = initial;
    await attach(author, initial, "PHU_LUC");
    ok(await negotiate(author, await upload(author, initial, "PDF 2"), "PHAP_CHE"));
    ok(await vote(legal, await detail(legal, id), "PHAP_CHE"));
    const next = await detail(author, id);
    assert.equal(next.version, initial.version + 1);
    await attach(author, next, "PHU_LUC", 2);
    await attach(author, next, "CHUNG_TU");
    const waiting = await approve(ctx, next);
    const versionId = waiting.versions[0].id;
    assert.deepEqual([waiting.signing.recipientCount, waiting.signing.attachmentCount], [2, 2]);
    assert.deepEqual(waiting.signing.files, []);
    const before = Buffer.from(await (await previewPdf(author, waiting)).arrayBuffer());
    const audits = await auditCount(id, author);
    const request = { requestId: randomUUID() };
    fails(await sign(author, waiting, { versionId: initial.versions[0].id }));
    const retry = () => sign(author, waiting, request);
    const results = await Promise.all([retry(), retry()]);
    const { pdfId } = ok(results[0]);
    assert.equal(ok(results[1]).pdfId, pdfId);
    assert.equal(ok(await retry()).pdfId, pdfId);
    fails(await sign(author, waiting));
    fails(await sign(author, waiting, { ...request, versionId: initial.versions[0].id }));
    fails(await sign(reader, waiting, request));
    assert.equal(await auditCount(id, author), audits + 1);
    await checkRecipients(id, clerk, other);
    const done = await detail(author, id);
    assert.deepEqual([done.status, done.pending, done.revision, done.version, done.round, done.completedAt],
      ["CHO_BAN_QUET", false, waiting.revision + 1, waiting.version, waiting.round, null]);
    assert.deepEqual(done.versions, waiting.versions);
    assert.deepEqual(done.workingFile, waiting.workingFile);
    assert.deepEqual(Buffer.from(await (await previewPdf(author, done)).arrayBuffer()), before);
    assert.equal(done.signing.canSign, false);
    assert.equal(done.signing.signedBy, author.session.fullName);
    const turn = await db.luot_xu_ly_hop_dong.findFirstOrThrow({
      where: { hop_dong_id: id, buoc: "CHO_KY_NHAY", trang_thai: "DA_XU_LY" },
    });
    assert.deepEqual([turn.phien_ban_id, turn.dot_xu_ly, turn.tai_khoan_thuc_hien_id, turn.nhan_su_thuc_hien_id,
      turn.quyet_dinh, turn.ma_yeu_cau, turn.ket_thuc_luc.toISOString()],
    [versionId, waiting.round, author.id, author.employee, "KY_NHAY", request.requestId, done.signing.signedAt]);
    assert.equal(await db.luot_xu_ly_hop_dong.count({ where: {
      hop_dong_id: id, phien_ban_id: versionId, dot_xu_ly: waiting.round,
      buoc: "CHO_BAN_QUET", trang_thai: "CHO_NHOM", vai_tro: "VAN_THU",
    } }), 2);
    assert.deepEqual(done.assignees, ["Nhóm Kế toán"]);
    await notice(clerk, id, /ký nháy.*Kế toán.*bản quét/i);
    await checkInbox(clerk, id, 0);
    await checkNoAccess(scan, id);
    const received = await detail(clerk, id);
    assert.equal(received.pending, true);
    assert.equal(received.signing.canSign, false);
    assert.deepEqual(received.signing.files, done.signing.files);
    const files = await signedFiles(id);
    assert.equal(files.length, 3);
    assert.equal(files[0].ten_tep_goc, waiting.versions.at(-1).name.replace(/\.(pdf|docx)$/i, "-V" + waiting.version + "-Trinh-ky.pdf"));
    assert.equal(files[0].id, pdfId);
    assert.notEqual(pdfId, waiting.versions[0].pdfId);
    assert.deepEqual(done.signing.files, files.map(f => ({
      id: f.id, size: f.kich_thuoc, name: f.ten_tep_goc, versionId,
    })));
    for (const [i, file] of files.entries()) {
      assert.deepEqual([file.phien_ban_da_duyet_id, file.phien_ban_id, file.tai_khoan_tao_id, file.loai_mime],
        [versionId, null, author.id, "application/pdf"]);
      const bytes = await readContractBytes(file);
      const response = await clerk.as(() => download(new Request("http://app.test/file"), {
        params: Promise.resolve({ contractId: String(id), fileId: String(file.id) }),
      }));
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-disposition"), /^attachment/);
      assert.match(response.headers.get("cache-control"), /no-store/);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
      assert.deepEqual(Buffer.from(await (await previewPdf(reader, done, file.id)).arrayBuffer()), bytes);
      const expected = [["PDF 2"], ["PHU_LUC 1", "PHU_LUC 2"], ["CHUNG_TU 1"]][i];
      const { task, doc } = await openPdf(bytes);
      try {
        assert.equal(doc.numPages, expected.length);
        for (const [index, label] of expected.entries()) {
          const { items } = await (await doc.getPage(index + 1)).getTextContent();
          assert.ok(items.some(item => item.str === label), "Sai nội dung trang " + label);
          if (index === expected.length - 1)
            assert.ok(items.some(item => item.str === "Bản sau thương thảo"), "Cần ghi đúng tên bản đã duyệt khi ký nháy");
        }
      } finally { await task.destroy(); }
      for (let page = 1; page <= expected.length; page++)
        assert.equal(await readVersionQr(bytes, page), `http://app.test/contracts/${id}?versionId=${versionId}&fileId=${file.id}`);
      assert.equal(await readVersionQr(bytes, expected.length, "right"), `http://app.test/employees?employeeId=${author.employee}`);
      assert.equal((await previewPdf(scan, done, file.id)).status, 404);
    }
    await setRole(other, false);
    await checkNoAccess({ ...other, session: await readAccountSession(other.id) }, id);
    assert.equal((await previewPdf(other, done, pdfId)).status, 404);
    assert.equal((await previewPdf(clerk, done, pdfId)).status, 200);
  });

  test("Ký nháy không phát hành dở khi phụ lục lỗi, Trưởng phòng tự lập chỉ tạo một bộ in khi gửi cùng lúc", async () => {
    const ctx = await appraisalSetup();
    const { head } = ctx;
    const clerk = await archiveUser(ctx);
    const initial = await toNegotiation(ctx, head);
    const { id } = initial;
    const appendix = await attach(head, initial, "PHU_LUC");
    const waiting = await approve(ctx, initial, head);
    const where = { id: appendix.id };
    await db.tep_hop_dong.update({ where, data: { sha256: "0".repeat(64) } });
    fails(await sign(head, waiting));
    assert.deepEqual(await signedFiles(id), []);
    assert.equal((await detail(head, id)).revision, waiting.revision);
    await checkRecipients(id, head);
    await db.tep_hop_dong.update({ where, data: { sha256: appendix.sha256 } });
    const attempts = await Promise.all([sign(head, waiting), sign(head, waiting)]);
    assert.equal(attempts.filter(result => result.success).length, 1);
    assert.equal((await signedFiles(id)).length, 2);
    await checkRecipients(id, clerk);
  });

  test("Ký nháy hợp đồng Word dùng PDF đã duyệt và chuyển phụ lục Word thành bản in riêng, giữ nguyên hai tệp gốc", async () => {
    const ctx = await appraisalSetup();
    const { head, legal, chief, accounting } = ctx;
    const clerk = await archiveUser(ctx);
    const word = text => Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph(text)] }] }));
    const source = await word("Hợp đồng cấp nước");
    const id = await draft(head, { amount: "2000000000", currency: "VND" });
    ok(await send(head, await uploadWordFile(head, await detail(head, id), source)));
    for (const actor of [legal, chief, accounting]) ok(await decide(actor, await detail(actor, id)));
    const initial = await detail(head, id);
    const appendix = await word("Phụ lục cấp nước");
    const file = await attachFile(head, initial, "PHU_LUC", { name: "Phụ lục.docx", bytes: appendix });
    const waiting = await approve(ctx, initial, head);
    const { pdfId } = ok(await sign(head, waiting));
    const received = await detail(clerk, id);
    assert.deepEqual(received.versions, waiting.versions);
    const version = received.versions[0];
    assert.notEqual(version.sourceId, version.pdfId);
    assert.notEqual(pdfId, version.pdfId);
    const prints = await signedFiles(id);
    assert.equal(prints.length, 2);
    assert.equal(prints[0].id, pdfId);
    const audit = await db.nhat_ky_hoat_dong.findFirstOrThrow({ where: {
      phan_he: "CONTRACT", hanh_dong: "KY_NHAY", doi_tuong_id: String(id), account_id: head.id,
    } });
    assert.deepEqual(audit.du_lieu_moi.files, prints.map((print, i) => ({
      sourceId: i ? file.id : version.pdfId, pdfId: print.id, sha256: print.sha256,
    })));
    assert.deepEqual(await readContractBytes(file), appendix);
    assert.deepEqual(await readContractBytes(await db.tep_hop_dong.findUniqueOrThrow({ where: { id: version.sourceId } })), source);
    const bytes = await readContractBytes(prints[1]);
    assert.equal(await readVersionQr(bytes), `http://app.test/contracts/${id}?versionId=${version.id}&fileId=${prints[1].id}`);
    assert.equal(await readVersionQr(bytes, 1, "right"), `http://app.test/employees?employeeId=${head.employee}`);
  });
};
