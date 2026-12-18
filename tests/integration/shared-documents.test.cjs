/* eslint-disable @typescript-eslint/no-require-imports -- Only the Next request and cache context are simulated. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { mkdtemp, rm, readdir } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const { PDFDocument } = require("pdf-lib");

test("concurrent uploads and removals retain one file and one audit per operation", async () => {
  assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_test_library_\d+$/);
  const storage = await mkdtemp(path.join(tmpdir(), "sdg-document-test-"));
  process.env.DOCUMENT_STORAGE_DIR = storage;
  process.env.OFFICE_PUBLIC_URL ??= "http://localhost:8088";
  process.env.OFFICE_APP_URL ??= "http://localhost:4000";
  process.env.OFFICE_JWT_SECRET ??= randomUUID();
  const { db } = require("../../src/lib/db.ts");
  const { createSessionToken } = require("../../src/lib/session-token.ts");
  const original = Module._load;
  let token;
  Module._load = function (name, ...args) {
    if (name === "next/headers") return { cookies: async () => ({ get: () => ({value: token}) }) };
    if (name === "next/cache") return { revalidatePath() {} };
    return original.call(this, name, ...args);
  };
  const { renameDocument, copyDocument, uploadDocument, removeDocument, restoreDocument, createDocumentFolder, moveLibraryDocument } = require("../../src/actions/documents.ts");
  try {
    const company = await db.cong_ty.create({ data: { ten_cong_ty: "Library test " + randomUUID() } });
    const permission = await db.quyen.findFirstOrThrow({ where: { phan_he: "DOCUMENTS", hanh_dong: "MANAGE" } });
    const role = await db.vai_tro.create({ data: { company_id: company.id, ma_vai_tro: "LIB", ten_vai_tro: "Library QA",
      danh_sach_quyen: { create: { permission_id: permission.id } } } });
    const user = await db.tai_khoan.create({ data: { company_id: company.id, ten_dang_nhap: randomUUID(),
      ten_hien_thi: "QA", mat_khau_bam: "disabled-for-login", danh_sach_vai_tro: { create: { role_id: role.id } } } });
    token = await createSessionToken({ userId: user.id, companyId: company.id, sessionVersion: user.phien_ban_dang_nhap });
    const bytes = await (await PDFDocument.create()).save();
    const form = new FormData();
    form.set("requestId", randomUUID()); form.set("title", "Phiếu mẫu");
    form.set("file", new File([bytes], "phieu.pdf", { type: "application/pdf" }));
    const uploads = await Promise.all([uploadDocument(form), uploadDocument(form)]);
    assert.ok(uploads.every(result => result.success), JSON.stringify(uploads));
    form.set("title", "Tên khác");
    assert.equal((await uploadDocument(form)).success, false);
    const rows = await db.tai_lieu.findMany({ where: { company_id: company.id } });
    assert.equal(rows.length, 1);
    assert.deepEqual(await readdir(storage), [rows[0].khoa_luu_tru]);
    const remove = () => removeDocument(rows[0].id, rows[0].updated_at.toISOString());
    assert.ok((await Promise.all([remove(), remove()])).every(result => result.success));
    assert.equal(await db.nhat_ky_hoat_dong.count({ where: { company_id: company.id, phan_he: "DOCUMENTS" } }), 2);
    const privateArea = "user-" + user.id;
    const location = new FormData();
    location.set("area", privateArea);
    location.set("name", "Báo cáo");
    assert.equal((await createDocumentFolder(location)).success, true);
    assert.equal((await createDocumentFolder(location)).success, false);
    const parent = await db.thu_muc_tai_lieu.findFirstOrThrow({ where: { company_id: company.id, khu_vuc: privateArea } });
    location.set("folder", String(parent.id));
    location.set("name", "Tuần 48");
    assert.equal((await createDocumentFolder(location)).success, true);
    const nested = await db.thu_muc_tai_lieu.findFirstOrThrow({ where: { parent_id: parent.id } });
    form.set("area", privateArea);
    form.set("folder", String(nested.id));
    form.set("requestId", randomUUID());
    assert.equal((await uploadDocument(form)).success, true);
    const doc = await db.tai_lieu.findFirstOrThrow({ where: { thu_muc_id: nested.id } });
    location.set("area", "chung");
    assert.equal((await moveLibraryDocument(doc.id, doc.updated_at.toISOString(), location)).success, false);
    location.set("area", privateArea);
    assert.equal((await moveLibraryDocument(doc.id, doc.updated_at.toISOString(), location)).success, true);
    const another = await db.tai_khoan.create({ data: { company_id: company.id, ten_dang_nhap: randomUUID(),
      ten_hien_thi: "QA", mat_khau_bam: "disabled-for-login", danh_sach_vai_tro: { create: { role_id: role.id } } } });
    const { GET } = require("../../src/app/media/documents/[id]/route.ts");
    const download = () => GET(new Request("http://localhost"), {params: Promise.resolve({id: String(doc.id)})});
    assert.equal((await download()).status, 200);
    token = await createSessionToken({ userId: another.id, companyId: company.id, sessionVersion: another.phien_ban_dang_nhap });
    assert.equal((await download()).status, 404);
    assert.equal((await createDocumentFolder(location)).success, false);
    assert.equal((await removeDocument(doc.id, doc.updated_at.toISOString())).success, false);
    // Exercise the real signed Office protocol without an external document server.
    token = await createSessionToken({ userId: user.id, companyId: company.id, sessionVersion: user.phien_ban_dang_nhap });
    const { getDocumentHistory, openLibraryOffice } = require("../../src/actions/document-office.ts");
    const { POST } = require("../../src/app/api/office/library/callback/route.ts");
    const { signOfficePayload, officeEnvironment } = require("../../src/lib/shared/onlyoffice.ts");
    const { Document, Packer, Paragraph } = require("docx");
    const word = text => Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph(text)] }] }));
    const makeRequest = async (config, url) => new Request(config.editorConfig.callbackUrl, {
      method: "POST", body: JSON.stringify({ token: await signOfficePayload({ key: config.document.key, status: 2, url }) }) });
    form.set("area", "chung"); form.delete("folder"); form.set("requestId", randomUUID());
    const uploadedBytes = await word("Nguồn");
    form.set("file", new File([uploadedBytes], "giao-ban.docx"));
    assert.equal((await uploadDocument(form)).success, true);
    const shared = await db.tai_lieu.findFirstOrThrow({where: {company_id: company.id, ten_tep_goc: "giao-ban.docx"}});
    const { GET: officeSource } = require("../../src/app/api/office/library/source/route.ts");
    assert.deepEqual((await getDocumentHistory(shared.id)).map(v => v.id), [0]);
    const first = await openLibraryOffice(shared.id, false);
    assert.ok(first.success, first.message);
    token = await createSessionToken({ userId: another.id, companyId: company.id, sessionVersion: another.phien_ban_dang_nhap });
    const second = await openLibraryOffice(shared.id, false);
    assert.equal(first.config.document.key, second.config.document.key);
    const url = officeEnvironment().publicUrl + "/cache/files/test.docx";
    const bytesEdited = await word("Đã chỉnh sửa");
    const realFetch = global.fetch;
    try {
      global.fetch = async () => new Response(bytesEdited);
      for (const cfg of [first.config, second.config]) {
        const result = await POST(await makeRequest(cfg, url));
        assert.equal((await result.json()).error, 0);
      }
      assert.equal(await db.phien_ban_tai_lieu.count({ where: { tai_lieu_id: shared.id } }), 1);
      const latest = await GET(new Request("http://localhost"), {params: Promise.resolve({id: String(shared.id)})});
      assert.deepEqual(Buffer.from(await latest.arrayBuffer()), bytesEdited);
      assert.notEqual((await openLibraryOffice(shared.id, false)).config.document.key, first.config.document.key);
      const history = await getDocumentHistory(shared.id);
      assert.deepEqual(history.map(v => v.label), ["Bản lưu 1", "Bản tải lên"]);
      for (const [index, expected] of [bytesEdited, uploadedBytes].entries()) {
        const view = await openLibraryOffice(shared.id, false, history[index].id);
        assert.equal(view.config.editorConfig.mode, "view");
        assert.equal(view.config.document.permissions.edit, false);
        const source = await officeSource(new Request(view.config.document.url));
        assert.equal(source.status, 200);
        assert.deepEqual(Buffer.from(await source.arrayBuffer()), expected);
        assert.equal((await (await POST(await makeRequest(view.config, url))).json()).error, 1);
      }
      assert.equal((await openLibraryOffice(shared.id, false, history[0].id + 1)).success, false);
      await assert.rejects(() => getDocumentHistory(doc.id));
      global.fetch = async () => new Response(await word("Bản cũ gửi lại khác nội dung"));
      assert.equal((await (await POST(await makeRequest(first.config, url))).json()).error, 1);
    } finally { global.fetch = realFetch; }
    const readDoc = id => db.tai_lieu.findUniqueOrThrow({ where: { id } });
    const media = (id, trash) => GET(new Request("http://localhost/" + (trash ? "?trash=1" : "")),
      { params: Promise.resolve({ id: String(id) }) });
    const sharedBefore = await readDoc(shared.id);
    assert.ok((await removeDocument(shared.id, sharedBefore.updated_at.toISOString())).success);
    const removed = await readDoc(shared.id);
    assert.equal((await media(shared.id, false)).status, 404);
    assert.equal((await openLibraryOffice(shared.id, false)).success, false);
    await assert.rejects(() => getDocumentHistory(shared.id));
    const history = await getDocumentHistory(shared.id, true);
    assert.equal(history.length, 2);
    for (const [revision, expected] of [[undefined, bytesEdited], [0, uploadedBytes]]) {
      const view = await openLibraryOffice(shared.id, false, revision, true);
      assert.equal(view.config.editorConfig.mode, "view");
      assert.deepEqual(Buffer.from(await (await officeSource(new Request(view.config.document.url))).arrayBuffer()), expected);
      assert.equal((await (await POST(await makeRequest(view.config, url))).json()).error, 1);
    }
    assert.equal((await restoreDocument(shared.id, sharedBefore.updated_at.toISOString())).success, false);
    const restore = () => restoreDocument(shared.id, removed.updated_at.toISOString());
    assert.ok((await Promise.all([restore(), restore()])).every(result => result.success));
    assert.equal(await db.nhat_ky_hoat_dong.count({ where: { company_id: company.id, doi_tuong_id: "tai_lieu:" + shared.id, hanh_dong: "RESTORE" } }), 1);
    assert.deepEqual(await getDocumentHistory(shared.id), history);
    assert.equal((await media(shared.id, true)).status, 404);

    const renameVersion = (await readDoc(shared.id)).updated_at.toISOString();
    assert.ok((await renameDocument(shared.id, renameVersion, "Báo cáo tuần 48")).success);
    assert.equal((await renameDocument(shared.id, renameVersion, "Tên từ bản cũ")).success, false);
    assert.equal((await readDoc(shared.id)).ten_tep_goc, "giao-ban.docx");
    assert.deepEqual(await getDocumentHistory(shared.id), history);
    const newName = "Báo cáo tuần 48.docx";
    assert.equal((await openLibraryOffice(shared.id, false)).config.document.title, newName);
    assert.ok(decodeURIComponent((await media(shared.id, false)).headers.get("Content-Disposition")).endsWith(newName));

    const signIn = account => createSessionToken({ userId: account.id, companyId: company.id,
      sessionVersion: account.phien_ban_dang_nhap });
    token = await signIn(user);
    location.set("folder", String(nested.id));
    assert.ok((await moveLibraryDocument(doc.id, (await readDoc(doc.id)).updated_at.toISOString(), location)).success);
    const privateBefore = await readDoc(doc.id);
    assert.equal(privateBefore.thu_muc_id, nested.id);
    assert.ok((await removeDocument(doc.id, privateBefore.updated_at.toISOString())).success);
    const privateRemoved = await readDoc(doc.id);
    assert.match((await media(doc.id, true)).headers.get("Content-Disposition"), /^inline/);
    token = await signIn(another);
    assert.equal((await media(doc.id, true)).status, 404);
    assert.equal((await restoreDocument(doc.id, privateRemoved.updated_at.toISOString())).success, false);
    token = await signIn(user);
    assert.ok((await restoreDocument(doc.id, privateRemoved.updated_at.toISOString())).success);
    assert.equal((await readDoc(doc.id)).thu_muc_id, privateBefore.thu_muc_id);

    const department = await db.phong_ban.create({ data: { company_id: company.id, ma_phong_ban: "TEST", ten_phong_ban: "Phòng thử" } });
    const employee = await db.nhan_su.create({ data: { company_id: company.id, department_id: department.id, ma_nhan_su: "QA-A", ho_ten: "QA" } });
    await db.tai_khoan.update({ where: { id: user.id }, data: { employee_id: employee.id } });
    form.set("area", "phong-" + department.id);
    form.set("requestId", randomUUID());
    assert.ok((await uploadDocument(form)).success);
    const deptDoc = await db.tai_lieu.findFirstOrThrow({ where: { company_id: company.id, khu_vuc: "phong-" + department.id } });
    assert.ok((await removeDocument(deptDoc.id, deptDoc.updated_at.toISOString())).success);
    const deptRemoved = await readDoc(deptDoc.id);
    const deptView = await openLibraryOffice(deptDoc.id, false, undefined, true);
    assert.ok(deptView.success);
    token = await signIn(another);
    assert.equal((await media(deptDoc.id, true)).status, 404);
    token = await signIn(user);
    const collab = await db.quyen.findMany({ where: { OR: [
      { phan_he: "DOCUMENTS", hanh_dong: "VIEW" }, { phan_he: "DOCUMENT_COLLAB", hanh_dong: "MANAGE" },
    ] } });
    assert.equal(collab.length, 2);
    await db.vai_tro_quyen.deleteMany({ where: { role_id: role.id } });
    await db.vai_tro_quyen.createMany({ data: collab.map(right => ({ role_id: role.id, permission_id: right.id })) });
    assert.equal((await media(deptDoc.id, true)).status, 404);
    await assert.rejects(() => getDocumentHistory(deptDoc.id, true));
    assert.equal((await openLibraryOffice(deptDoc.id, false, 0, true)).success, false);
    assert.equal((await officeSource(new Request(deptView.config.document.url))).status, 404);
    assert.equal((await restoreDocument(deptDoc.id, deptRemoved.updated_at.toISOString())).success, false);
    assert.equal((await renameDocument(shared.id, (await readDoc(shared.id)).updated_at.toISOString(), "Đổi trái quyền")).success, false);
    const copyForm = new FormData();
    copyForm.set("requestId", randomUUID());
    copyForm.set("base", "Báo cáo tuần 49");
    copyForm.set("area", "chung");
    assert.equal((await copyDocument(shared.id, copyForm)).success, false);
    copyForm.set("area", privateArea);
    copyForm.set("folder", String(nested.id));
    assert.equal((await copyDocument(deptDoc.id, copyForm)).success, false);
    const copyResults = await Promise.all([copyDocument(shared.id, copyForm), copyDocument(shared.id, copyForm)]);
    assert.ok(copyResults.every(entry => entry.success), JSON.stringify(copyResults));
    const copies = await db.tai_lieu.findMany({ where: { company_id: company.id, ma_yeu_cau: copyForm.get("requestId") } });
    assert.equal(copies.length, 1);
    assert.equal(copies[0].ten, "Báo cáo tuần 49.docx");
    assert.equal(copies[0].thu_muc_id, nested.id);
    assert.notEqual(copies[0].khoa_luu_tru, (await readDoc(shared.id)).khoa_luu_tru);
    assert.deepEqual(Buffer.from(await (await media(copies[0].id, false)).arrayBuffer()), bytesEdited);
    assert.equal((await getDocumentHistory(copies[0].id)).length, 1);
    assert.equal((await copyDocument(doc.id, copyForm)).success, false);
    token = await signIn(another);
    assert.equal((await media(copies[0].id, false)).status, 404);
    token = await signIn(user);
    await db.vai_tro_quyen.deleteMany({ where: { role_id: role.id } });
    assert.equal((await remove()).success, false);
    assert.equal((await uploadDocument(form)).success, false);
  } finally {
    Module._load = original;
    await db.$disconnect();
    await rm(storage, { recursive: true, force: true });
  }
});
