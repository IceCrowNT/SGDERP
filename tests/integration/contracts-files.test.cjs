/* eslint-disable @typescript-eslint/no-require-imports -- Chạy Server Actions với phiên thử riêng trên PostgreSQL cách ly. */
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { createHash, randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { PDFDocument } = require("pdf-lib");
const { Document, Packer, Paragraph } = require("docx");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc01_test_\d+$/);
const folder = fs.mkdtempSync(path.resolve("outputs", "pc01-file-test-"));
Object.assign(process.env, {
  CONTRACT_STORAGE_DIR: path.join(folder, "contracts"), DOCUMENT_STORAGE_DIR: path.join(folder, "library"),
  SESSION_SECRET: randomUUID(), OFFICE_JWT_SECRET: randomUUID(),
  OFFICE_PUBLIC_URL: "http://office.test", OFFICE_INTERNAL_URL: "http://office.test", OFFICE_APP_URL: "http://app.test",
});
const request = new AsyncLocalStorage();
const previewJobs = [];
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: request.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  if (name === "next/server") return { ...load.call(this, name, ...args), after: job => previewJobs.push(job) };
  return load.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { readAccountSession } = require("../../src/lib/account-session.ts");
const { storeDocument } = require("../../src/lib/document-storage.ts");
const { getContractFilePair, readContractBytes, startContractOfficeLease, releaseContractOfficeLease } = require("../../src/lib/contract-files.ts");
const { listContractTemplates, importContractFile, openContractOffice } = require("../../src/actions/contract-files.ts");
const { readNewContractDraft } = require("../../src/actions/contract-ai.ts");
const { saveContractDraft } = require("../../src/actions/contract.ts");
const { signOfficePayload } = require("../../src/lib/shared/onlyoffice.ts");
const { GET: download } = require("../../src/app/api/contracts/[contractId]/files/[fileId]/route.ts");
const { GET: officeSource } = require("../../src/app/api/office/contracts/source/route.ts");
const { POST: callback } = require("../../src/app/api/office/contracts/callback/route.ts");
after(async () => {
  await db.$disconnect();
  fs.rmSync(folder, { recursive: true });
});

async function setup() {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "PC01 thử tệp" } });
  const company_id = company.id;
  const dept = await db.phong_ban.create({ data: { company_id, ma_phong_ban: "HC", ten_phong_ban: "Phòng thử" } });
  async function account(action, library = false) {
    const permissions = await db.quyen.findMany({ where: { OR: [
      { phan_he: "CONTRACT", hanh_dong: action }, ...(library ? [{ phan_he: "DOCUMENTS", hanh_dong: "VIEW" }] : []),
    ] } });
    assert.equal(permissions.length, library ? 2 : 1);
    const role = await db.vai_tro.create({ data: {
      company_id, ma_vai_tro: randomUUID(), ten_vai_tro: randomUUID(),
      danh_sach_quyen: { create: permissions.map(p => ({ permission_id: p.id })) },
    } });
    const person = await db.nhan_su.create({ data: {
      company_id, department_id: dept.id, ho_ten: "Nam", tinh_trang_lam_viec: "ACTIVE",
    } });
    const row = await db.tai_khoan.create({ data: { company_id, employee_id: person.id,
      ten_dang_nhap: randomUUID(), ten_hien_thi: "Nam", mat_khau_bam: "test-only", danh_sach_vai_tro: { create: { role_id: role.id } } } });
    const token = await createSessionToken(await readAccountSession(row.id));
    return { id: row.id, employeeId: person.id, as: fn => request.run(token, fn) };
  }
  const owner = await account("CREATE", true);
  const { id } = await db.hop_dong.create({ data: {
    company_id, department_id: dept.id, ten: "Thử tệp", tai_khoan_lap_id: owner.id,
    nhan_su_lap_id: owner.employeeId, ma_yeu_cau: randomUUID(),
  } });
  return { owner, company_id, account, id };
}
const form = (contractId, revision, value, requestId = randomUUID()) => {
  const body = new FormData();
  for (const [k, v] of Object.entries({ contractId, revision, requestId, ...value })) body.set(k, v);
  return body;
};
const read = (contractId, fileId, preview = false) => download(new Request("http://app.test/file" + (preview ? "?preview=1" : "")),
  { params: Promise.resolve({ contractId: String(contractId), fileId: String(fileId) }) });
async function pdf(text) {
  const doc = await PDFDocument.create();
  doc.addPage().drawText(text);
  return Buffer.from(await doc.save());
}
const word = text => Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph(text)] }] }));
const ok = v => { assert.equal(v.success, true, v.error); return v; };

function payload(values) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
const draft = () => ({ requestId: randomUUID(), title: "Tên đã sửa", number: "", type: "", partner: "",
  taxCode: "", amount: "", currency: "VND", signedOn: "", validFrom: "", validTo: "" });

test("Chọn Word trước khi có mã, lưu cùng nháp đúng một lần và không chấp nhận tráo tệp", async () => {
  const { company_id, owner } = await setup();
  const entries = () => fs.existsSync(process.env.CONTRACT_STORAGE_DIR) ? fs.readdirSync(process.env.CONTRACT_STORAGE_DIR).length : 0;
  const before = entries();
  const file = new File([await word("HỢP ĐỒNG THUÊ NHÀ")], "Thử.docx");
  const readForm = payload({file, aiRequestId:randomUUID()});
  const preview = ok(await owner.as(() => readNewContractDraft(readForm)));
  assert.equal(preview.reading.fields.title.value, "HỢP ĐỒNG THUÊ NHÀ");
  assert.equal(entries(), before);
  assert.equal(await db.hop_dong.count({where:{company_id}}), 1);
  readForm.append("file", file);
  assert.equal((await owner.as(() => readNewContractDraft(readForm))).success, false);
  const input = draft();
  const save = (source, changes = {}) => owner.as(() => saveContractDraft({...input, ...changes}, source));
  const source = payload({ file, sha256: preview.sha256 });
  assert.equal((await save(payload({ file: new File(["đổi"], "Thử.docx"), sha256:preview.sha256 }))).success, false);
  assert.equal((await save(source, { title: "" })).success, false);
  assert.equal(entries(), before);
  const [first, second] = await Promise.all([save(source), save(source)]);
  ok(first);
  assert.deepEqual(second, first);
  assert.equal((await save(undefined)).success, false);
  assert.equal(entries(), before + 2);
  const row = await db.hop_dong.findUniqueOrThrow({ where: { id:first.id, company_id } });
  assert.equal(row.ten, input.title);
  assert.equal(row.trang_thai, "NHAP");
  const pair = await getContractFilePair(db, first.id, company_id, row.tep_lam_viec_id);
  assert.equal(pair.source.sha256, preview.sha256);
  assert.notEqual(pair.source.id, pair.pdf.id);
  assert.equal(await db.phien_ban_hop_dong.count({where:{hop_dong_id:first.id}}), 0);
  assert.equal(await db.luot_xu_ly_hop_dong.count({where:{hop_dong_id:first.id}}), 0);
  assert.equal(await db.nhat_ky_hoat_dong.count({where:{company_id, phan_he:"CONTRACT", hanh_dong:"CREATE"}}), 1);
});

test("PDF thiếu lớp chữ vẫn lưu được, tệp hỏng bị chặn trước khi tạo nháp", async () => {
  const { owner, company_id } = await setup();
  const empty = await PDFDocument.create();
  empty.addPage();
  const file = new File([await empty.save()], "Bản quét.pdf");
  const preview = ok(await owner.as(() => readNewContractDraft(payload({file, aiRequestId:randomUUID()}))));
  assert.match(preview.notice, /lớp chữ/);
  assert.equal(preview.reviewed, false);
  const uploaded = ok(await owner.as(() => saveContractDraft(draft(), payload({file, sha256:preview.sha256}))));
  assert.equal(await db.tep_hop_dong.count({where:{hop_dong_id:uploaded.id}}), 1);
  const garbage = new File(["bad"], "x.pdf");
  const badForm = payload({ file: garbage, sha256: createHash("sha256").update("bad").digest("hex") });
  assert.equal((await owner.as(() => saveContractDraft(draft(), badForm))).success, false);
  assert.equal(await db.hop_dong.count({where:{company_id}}), 2);
});

test("Hồ sơ riêng, tệp sai định dạng, gửi đồng thời, tải lại đúng bản và chặn bản đã thay", async () => {
  const { id, owner, account, company_id } = await setup();
  const other = await account("CREATE"), reader = await account("READ_ALL");
  const bytes = await pdf("PC01");
  const first = form(id, 1, { file: new File([bytes], "Tệp.pdf") });
  assert.equal((await other.as(() => importContractFile(first))).success, false);
  assert.equal((await reader.as(() => importContractFile(first))).success, false);
  for (const file of [new File(["not-pdf"], "x.pdf"), new File([bytes], "x.docx"), new File([bytes], "x.exe")]) {
    assert.equal((await owner.as(() => importContractFile(form(id, 1, { file })))).success, false);
  }
  const [a, b] = await Promise.all([1, 2].map(() => owner.as(() => importContractFile(first))));
  ok(a);
  assert.deepEqual(a, b);
  assert.equal(await db.tep_hop_dong.count({ where: { hop_dong_id: id } }), 1);
  assert.equal((await other.as(() => read(id, a.fileId))).status, 404);
  assert.equal((await owner.as(() => read(id+1, a.fileId))).status, 404);
  const response = await reader.as(() => read(id, a.fileId));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  const updated = await pdf("PC01 next");
  const file = new File([updated], "next.pdf");
  assert.equal((await owner.as(() => importContractFile(form(id, 1, { file })))).success, false);
  assert.equal((await owner.as(() => importContractFile(form(id, a.revision, { file })))).success,false);
  assert.equal((await owner.as(() => importContractFile(form(id, a.revision, { file, purpose:"negotiated" })))).success,false);
  const next = a;
  assert.equal((await owner.as(() => read(id, a.fileId))).status, 200);
  const pair = await getContractFilePair(db, id, company_id, next.fileId);
  assert.equal(pair.source.id, pair.pdf.id);
  fs.writeFileSync(path.join(process.env.CONTRACT_STORAGE_DIR, pair.source.khoa_luu_tru), "corrupt");
  assert.equal((await owner.as(() => read(id, next.fileId))).status, 404);
  await assert.rejects(getContractFilePair(db, id, company_id, next.fileId), /khác với bản/);
});

test("Chọn mẫu từ Tài liệu theo quyền, chặn mẫu cũ và sao chép đúng lần lưu gần nhất", async () => {
  const { id, owner, company_id, account } = await setup();
  const other = await account("CREATE");
  const bytes = await pdf("Original"), copy = await pdf("Latest");
  const stored = async b => {
    const key = randomUUID();
    await storeDocument(key, b);
    return { khoa_luu_tru: key, sha256: createHash("sha256").update(b).digest("hex"), kich_thuoc: b.length };
  };
  const original = await stored(bytes);
  await db.khu_vuc_tai_lieu.createMany({ data: [{company_id, ma: "chung"}, {company_id, ma: "user-" + other.id, chu_so_huu_id: other.id}], skipDuplicates: true });
  const template = async (area, user, file) => db.tai_lieu.create({ data: {
    company_id, khu_vuc: area, nguoi_tao_id: user, ten: "Mẫu.pdf", ten_tep_goc: "Mẫu.pdf",
    loai_mime: "application/pdf", ma_yeu_cau: randomUUID(), ...file,
  } });
  const priv = await template("user-" + other.id, other.id, await stored(bytes));
  const t = await template("chung", owner.id, original);
  const choices = ok(await owner.as(() => listContractTemplates(id))).templates;
  assert.deepEqual(choices.map(c => c.id), [t.id]);
  const newChoices = ok(await owner.as(() => listContractTemplates(null))).templates;
  assert.deepEqual(newChoices, choices);
  const info = { templateId: t.id, templateRevision: 0 };
  const preview = ok(await owner.as(() => readNewContractDraft(payload({ ...info, aiRequestId:randomUUID() }))));
  const templatePayload = payload({ ...info, sha256: preview.sha256 });
  assert.equal((await other.as(() => saveContractDraft(draft(), templatePayload))).success, false);
  ok(await owner.as(() => saveContractDraft(draft(), templatePayload)));
  const select = (templateId, templateRevision) => owner.as(() =>
    importContractFile(form(id, 1, { templateId, templateRevision })));
  assert.equal((await select(priv.id, 0)).success, false);
  const latest = await db.phien_ban_tai_lieu.create({ data: {
    company_id, tai_lieu_id: t.id, nguoi_luu_id: owner.id, khoa_nguon: original.khoa_luu_tru, ...await stored(copy),
  } });
  assert.equal((await select(t.id, 0)).success, false);
  assert.equal((await owner.as(() => saveContractDraft(draft(), templatePayload))).success, false);
  const added = ok(await select(t.id, latest.id));
  const { source } = await getContractFilePair(db, id, company_id, added.fileId);
  assert.notEqual(source.khoa_luu_tru, latest.khoa_luu_tru);
  assert.deepEqual(await readContractBytes(source), copy);
});

for (const ext of ["pdf", "docx"]) {
  test("Khóa " + ext + " ngay khi lưu V0, từ chối cả phiên Office cũ nhưng vẫn cho xem PDF và sửa thông tin sổ", async () => {
    const { contractTicket, contractOfficeKey } = require("../../src/lib/contract-office.ts");
    const { id, owner, company_id, account } = await setup();
    const input = ext === "pdf" ? await pdf("30 days") : await word("Hợp đồng gốc");
    const file = new File([input], "Hop dong." + ext);
    const uploaded = ok(await owner.as(() => importContractFile(form(id, 1, { file }))));
    const args = { contractId: id, fileId: uploaded.fileId, revision: uploaded.revision, mobile: false };
    const { source, pdf:preview } = await getContractFilePair(db, id, company_id, uploaded.fileId);
    assert.equal((await (await account("READ_ALL")).as(() => openContractOffice(args))).success, false);
    assert.equal((await owner.as(() => openContractOffice(args))).success, false);
    assert.equal((await owner.as(() => listContractTemplates(id))).success, false);
    const bytes = await owner.as(() => read(id, source.id, true));
    assert.equal(bytes.headers.get("content-type"), "application/pdf");
    assert.deepEqual(Buffer.from(await bytes.arrayBuffer()), await readContractBytes(preview));
    ok(await owner.as(() => saveContractDraft({...draft(),id,revision:uploaded.revision,title:"Chỉ cập nhật thông tin"})));
    const lease = await startContractOfficeLease(id,source.id);
    const claims = {contractId:id,fileId:source.id,lease,companyId:company_id,userId:owner.id,employeeId:owner.employeeId,
      version:(await readAccountSession(owner.id)).sessionVersion ?? 0};
    const ticket = async purpose => "http://app.test/"+purpose+"?ticket="+await contractTicket(claims,purpose);
    const current=await officeSource(new Request(await ticket("source")));
    assert.equal(current.status,404);
    const payload = {key:contractOfficeKey(claims),status:2,filetype:ext,url:"http://office.test/cache/files/test/changed."+ext};
    const token = await signOfficePayload({payload});
    const req = new Request(await ticket("callback"), {method:"POST",headers:{authorization:"Bearer "+token},body:JSON.stringify(payload)});
    const fetch = global.fetch;
    let calls=0;
    global.fetch=async()=>{ calls++; throw Error("phiên đã khóa"); };
    try { assert.equal((await (await callback(req)).json()).error,1); }
    finally { global.fetch=fetch; await releaseContractOfficeLease(id,source.id,lease); }
    assert.equal(calls,0);
    assert.equal(previewJobs.length,0);
    assert.deepEqual(await readContractBytes(source),input);
    const row=await db.hop_dong.findUniqueOrThrow({where:{id}});
    assert.equal(row.tep_lam_viec_id,source.id);
    assert.equal(row.ten,"Chỉ cập nhật thông tin");
    assert.equal(row.so_phien_ban_hien_tai,0);
  });
}
