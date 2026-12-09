/* eslint-disable @typescript-eslint/no-require-imports -- Cookie theo từng request, Prisma dùng DB kiểm thử. */
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const Module = require("node:module");
const { PDFDocument } = require("pdf-lib");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/dntt_m2_test_\d+$/);
const request = new AsyncLocalStorage();
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: request.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return load.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { unlinkPaymentFile } = require("../../src/lib/payment-request-storage.ts");
const actions = require("../../src/actions/payment-request.ts");
const bell = require("../../src/actions/support-task.ts");
const { GET } = require("../../src/app/api/accounting/requests/[id]/attachments/[fileId]/route.ts");
const { GET: printDocument } = require("../../src/app/api/accounting/requests/[id]/document/route.ts");
after(() => db.$disconnect());

async function account(companyId, module, departmentId) {
  let role;
  if (module) {
    const permission = await db.quyen.findFirstOrThrow({ where: { phan_he: module } });
    role = await db.vai_tro.create({ data: {
      company_id: companyId, ma_vai_tro: randomUUID(), ten_vai_tro: "KT", danh_sach_quyen: { create: { permission_id: permission.id } },
    } });
  }
  const employee=await db.nhan_su.create({data:{company_id:companyId,ho_ten:"Người thử nghiệm",department_id:departmentId,tinh_trang_lam_viec:"ACTIVE"}});
  const user = await db.tai_khoan.create({ data: {
    company_id: companyId, employee_id:employee.id, ten_dang_nhap: randomUUID(), ten_hien_thi: "Người thử nghiệm", mat_khau_bam: "test-only",
    ...(role && { danh_sach_vai_tro: { create: { role_id: role.id } } }),
  } });
  const token = await createSessionToken({ userId: user.id, companyId, sessionVersion: user.phien_ban_dang_nhap });
  return Object.assign((fn, ...args) => request.run(token, () => fn(...args)), {employeeId:employee.id,accountId:user.id});
}
function success(result) {
  assert.equal(result.success, true, result.message);
  return result;
}

test("Đề nghị thanh toán cá nhân, chứng từ riêng, kiểm soát đồng thời và hàng đợi tiếp nhận", async t => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "ĐNTT QA" } });
  const otherCompany = await db.cong_ty.create({ data: { ten_cong_ty: "ĐNTT QA 2" } });
  const dept=await db.phong_ban.create({data:{company_id:company.id,ma_phong_ban:"QA",ten_phong_ban:"Phòng QA"}});
  const author = await account(company.id,undefined,dept.id);
  const head=await account(company.id);
  const chief=await account(company.id,"PAYMENT_CHIEF");
  const director=await account(company.id,"PAYMENT_DIRECTOR");
  await db.phong_ban.update({where:{id:dept.id},data:{nguoi_phu_trach_id:head.employeeId}});
  const colleague = await account(company.id);
  const accountant = await account(company.id, "PAYMENT_ACCOUNTANT");
  const outsider = await account(otherCompany.id, "PAYMENT_ACCOUNTANT");
  const sop = await db.sop_ke_toan.create({ data: {
    company_id: company.id, ma: "TT", ten: "Thanh toán", trang_thai: "DA_PHAT_HANH", loai_nghiep_vu: "THANH_TOAN",
    chung_tu_can_nop: ["Hóa đơn"], luu_y: "Kiểm tra người thụ hưởng.",
  } });
  const input = {
    token: randomUUID(), intent: "draft", sopId: sop.id, description: "Mua văn phòng phẩm", beneficiary: "NCC",
    method: "CHUYEN_KHOAN", bankAccount: "001212", bankName: "Ngân hàng", project: "", dueDate: "2026-12-31",
    amount:200000, lines: [{ description: "VPP", documentNumber: "001", documentDate: "2026-12-08", amount: 200000 }],
  };
  const workflowPermission=await db.quyen.upsert({where:{phan_he_hanh_dong:{phan_he:"WORKFLOW",hanh_dong:"VIEW"}},
    create:{phan_he:"WORKFLOW",hanh_dong:"VIEW",pham_vi:"ALL",ten_quyen:"QA"},update:{}});
  await db.vai_tro.create({data:{company_id:company.id,ma_vai_tro:"QA_WORKFLOW",ten_vai_tro:"Xem đề xuất",
    danh_sach_quyen:{create:{permission_id:workflowPermission.id}},danh_sach_tai_khoan:{create:{account_id:author.accountId}}}});
  const template=await db.mau_quy_trinh.create({data:{company_id:company.id,ma:"QT_MUA_HD",ten:"QT đề xuất mua sắm",tai_khoan_tao_id:author.accountId}});
  const proposalFields={company_id:company.id,mau_quy_trinh_id:template.id,tai_khoan_tao_id:author.accountId,
    nguoi_gui_id:author.employeeId,phong_nguoi_gui_id:dept.id,tieu_de:"Mua vật tư",noi_dung:"Thử liên kết"};
  const proposal=await db.ho_so_quy_trinh.create({data:{...proposalFields,trang_thai:"COMPLETED"}});
  const unapproved=await db.ho_so_quy_trinh.create({data:{...proposalFields,trang_thai:"DRAFT"}});
  input.proposalId=proposal.id;
  assert.equal((await author(actions.savePaymentRequest,{...input,proposalId:unapproved.id})).success,false);
  assert.deepEqual((await colleague(actions.getPaymentRequestFormContext)).proposals,[]);
  const context = await author(actions.getPaymentRequestFormContext);
  assert.deepEqual(context.proposals.map(p=>p.id),[proposal.id]);
  assert.deepEqual(context.sops[0].documents, ["Hóa đơn"]);
  const [first, retry] = await Promise.all([author(actions.savePaymentRequest, input), author(actions.savePaymentRequest, input)]);
  assert.deepEqual(success(first), success(retry));
  assert.equal((await author(actions.savePaymentRequest, { ...input, description: "Nội dung khác cùng mã gửi" })).success, false);
  const { id } = first;
  let version = first.version;
  const update = (more = {}) => author(actions.savePaymentRequest, { ...input, id, version, ...more });
  const read = who => who(actions.getPaymentRequest, id);
  const render=(who,fmt="pdf",v=version)=>who(printDocument,new Request("http://erp.test/document?format="+fmt+"&v="+v,{headers:{host:"erp.test"}}),{params:Promise.resolve({id:String(id)})});
  assert.equal((await render(author)).status, 404);
  const changed = await read(author);
  assert.equal(changed.total, 200000);
  assert.match(changed.requestedDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(changed.beneficiary, "NCC");
  assert.equal(changed.method, "CHUYEN_KHOAN");
  assert.equal(changed.bankAccount, "001212");
  for (const who of [colleague, accountant, outsider]) assert.equal(await read(who), null);
  const noLogin = await actions.getPaymentRequest(id);
  assert.equal(noLogin, null);
  assert.equal((await colleague(actions.savePaymentRequest, { ...input, id, version })).success, false);
  assert.equal((await update({ intent: "submit", bankAccount: "" })).success, false);
  assert.equal((await update({ intent: "submit", lines: [] })).success, false);
  assert.equal((await update({ dueDate: "2026-02-31" })).success, false);
  const edits = await Promise.all([update(), update()]);
  assert.equal(edits.filter(x => x.success).length, 1);
  version = (await read(author)).version;
  const pdf = await PDFDocument.create();
  pdf.addPage([345,456]);
  const file = new File([await pdf.save()], "Hóa đơn.pdf", { type: "application/pdf" });
  const form = (token, v, source = file) => {
    const data = new FormData();
    for (const [k, value] of Object.entries({ requestId: id, version: v, token })) data.set(k, String(value));
    data.set("file", source);
    return data;
  };
  const getFile = (who, fileId, docId = id) => who(GET, new Request("https://erp.test/attachment"), {
    params: Promise.resolve({ id: String(docId), fileId: String(fileId) }),
  });

  await t.test("cùng mã tải chỉ lưu một lần, gỡ tệp nháp và kiểm tra quyền đọc tệp", async () => {
    assert.equal((await accountant(actions.uploadPaymentRequestFile, form(randomUUID(), version))).success, false);
    assert.equal((await author(actions.uploadPaymentRequestFile, form(randomUUID(), version, new File(["abc"], "fake.pdf")))).success, false);
    const uploadToken = randomUUID();
    const originalVersion = version;
    version = success(await author(actions.uploadPaymentRequestFile, form(uploadToken, version))).version;
    assert.equal(success(await author(actions.uploadPaymentRequestFile, form(uploadToken, originalVersion))).version, version);
    const files = (await read(author)).files;
    assert.equal(files.length, 1);
    assert.equal((await getFile(author, files[0].id)).status, 200);
    assert.equal((await getFile(accountant, files[0].id)).status, 404);
    const wrong = await colleague(actions.removePaymentRequestFile, { requestId: id, fileId: files[0].id, version });
    assert.equal(wrong.success, false);
    version = success(await author(actions.removePaymentRequestFile, { requestId: id, fileId: files[0].id, version })).version;
    assert.equal((await getFile(author, files[0].id)).status, 404);
  });
  version = success(await author(actions.uploadPaymentRequestFile, form(randomUUID(), version))).version;
  const fileId = (await read(author)).files[0].id;
  const savedFile = await db.tep_de_nghi_ke_toan.findUniqueOrThrow({ where: { id: fileId } });
  t.after(() => unlinkPaymentFile(savedFile.khoa_luu_tru));
  await t.test("AI chỉ đọc chứng từ của bản nháp hiện tại và không điền thay số tiền đề nghị", async t=>{
    const fs=require("node:fs/promises");
    const tmp=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"dntt-ai-test-"));
    const oldDir=process.env.AI_SECRET_STORAGE_DIR;
    process.env.AI_SECRET_STORAGE_DIR=tmp;
    t.after(async()=>{if(oldDir) process.env.AI_SECRET_STORAGE_DIR=oldDir;else delete process.env.AI_SECRET_STORAGE_DIR;await fs.rm(tmp,{recursive:true,force:true});});
    const key=await require("../../src/lib/ai-secret-store.ts").storeAiSecret(company.id,"sk-test-"+randomUUID());
    await db.ket_noi_ai.create({data:{company_id:company.id,ten_ket_noi:"QA",la_mac_dinh:true,
      model_mac_dinh:"gpt-test",tham_chieu_bi_mat:key,hau_to_khoa:"test"}});
    const {readPaymentInvoices}=require("../../src/actions/payment-invoice.ts");
    assert.ok((await outsider(readPaymentInvoices,id,version)).error);
    assert.ok((await author(readPaymentInvoices,id,version-1)).error);
    const calls=t.mock.method(global,"fetch",async(url,options)=>{
      assert.equal(url,"https://api.openai.com/v1/responses");
      const payload=JSON.parse(options.body);
      assert.equal(payload.store,false);
      assert.equal(payload.input[0].content[0].type,"input_file");
      return Response.json({id:"qa-response",status:"completed",usage:{input_tokens:9,output_tokens:3},
        output:[{type:"message",content:[{type:"output_text",text:JSON.stringify({description:"Văn phòng phẩm",lines:[{...input.lines[0],amount:190000}]})}]}]});
    });
    const extracted=await author(readPaymentInvoices,id,version);
    assert.equal(extracted.data?.lines[0].amount,190000,extracted.error);
    assert.equal((await read(author)).total,200000);
    assert.equal(calls.mock.callCount(),1);
  });
  await t.test("Ảnh, Word và bảng tính đính kèm đọc tại chỗ rồi in sau phiếu", async () => {
    const { Document, Packer, Paragraph } = require("docx");
    const { Workbook } = require("exceljs");
    const book = new Workbook();
    book.addWorksheet("Chi tiết").getCell("A1").value = "Chứng từ";
    const sources = [
      ["Ảnh.png", await require("sharp")({create:{width:80,height:40,channels:3,background:"white"}}).png().toBuffer(), "image/png"],
      ["Chứng từ.docx", await Packer.toBuffer(new Document({sections:[{children:[new Paragraph("Khoản chi")]}]})), "application/pdf"],
      ["Bảng đối chiếu.xlsx", await book.xlsx.writeBuffer(), "application/pdf"],
    ];
    for (const [name, bytes, mime] of sources) {
      version = success(await author(actions.uploadPaymentRequestFile, form(randomUUID(),version,new File([bytes],name)))).version;
      const newest = (await read(author)).files.at(-1);
      const stored = await db.tep_de_nghi_ke_toan.findUniqueOrThrow({where:{id:newest.id}});
      t.after(() => unlinkPaymentFile(stored.khoa_luu_tru));
      const res = await getFile(author,newest.id);
      assert.equal(res.status,200,name);
      assert.equal(res.headers.get("Content-Type"),mime);
      assert.equal(res.headers.get("Content-Disposition"),"inline");
    }
  });
  // Nháp giữ phiên bản SOP gốc. Hồ sơ mới chỉ được chọn phiên bản đang phát hành.
  await db.sop_ke_toan.update({ where: { id: sop.id }, data: { trang_thai: "NGUNG_SU_DUNG" } });
  assert.equal((await author(actions.savePaymentRequest, { ...input, token: randomUUID() })).success, false);
  const sevenLines = Array.from({ length: 7 }, (_, i) => ({ ...input.lines[0], description: "Khoản số " + (i + 1) }));
  const decide=(who,decision,reason="")=>who(actions.decidePaymentRequest,{id,version,decision,reason});
  version=success(await update({lines:sevenLines})).version;
  assert.equal((await decide(author,"SUBMIT")).success,false,"Lệch tiền phải chặn trên máy chủ");
  version=success(await update({lines:sevenLines,amount:1400000})).version;
  const submissions=await Promise.all([decide(author,"SUBMIT"),decide(author,"SUBMIT")]);
  assert.equal(submissions.filter(r=>r.success).length,1);
  version=(await read(author)).version;
  assert.equal((await read(head)).status,"TRUONG_PHONG");
  assert.equal(await read(accountant),null);
  assert.equal((await decide(chief,"APPROVE")).success,false);
  version=success(await decide(head,"RETURN","Bổ sung hóa đơn")).version;
  assert.equal((await read(author)).status,"BO_SUNG");
  version=success(await decide(author,"SUBMIT")).version;
  version=success(await decide(head,"APPROVE")).version;
  const final=await read(author);
  assert.equal(final.status,"KE_TOAN");
  assert.equal(final.submissionCount,2);
  assert.equal((await read(accountant)).isOwner, false);
  for (const who of [colleague, outsider]) assert.equal(await read(who), null);
  assert.deepEqual((await accountant(actions.listMyPaymentRequests)), []);
  assert.deepEqual((await accountant(actions.listReceivedPaymentRequests)).map(r => r.id), [id]);
  assert.deepEqual((await outsider(actions.listReceivedPaymentRequests)), []);
  assert.deepEqual((await colleague(actions.listReceivedPaymentRequests)), []);
  const response = await getFile(accountant, fileId);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  assert.equal((await response.arrayBuffer()).byteLength, file.size);
  assert.equal((await getFile(accountant, fileId, id + 1)).status, 404);
  assert.equal((await getFile(outsider, fileId)).status, 404);
  assert.equal((await update({ version: final.version })).success, false);
  assert.equal((await author(actions.removePaymentRequestFile, { requestId: id, fileId, version: final.version })).success, false);
  assert.equal(await db.thong_bao_cong_viec.count({ where: { de_nghi_ke_toan_id: id } }), 3);
  assert.equal((await render(accountant)).status,404);
  assert.equal((await render(author,"docx")).status,404);
  await t.test("chuông chỉ hiển thị và đánh dấu từng hồ sơ thuộc quyền tiếp nhận hiện tại", async () => {
    const pulse = success(await accountant(bell.getTaskNotificationPulse, 0));
    assert.equal(pulse.newCount, 1);
    assert.equal(pulse.latest.source, "paymentRequest");
    assert.equal(pulse.latest.targetId, id);
    assert.equal(pulse.latest.title, `Đề nghị thanh toán ${final.code}`);
    assert.equal(success(await outsider(bell.getTaskNotificationPulse, 0)).unread, 0);

    const sop2 = await db.sop_ke_toan.create({ data: {
      company_id: company.id, ma: "TT", phien_ban: 2, ten: "Thanh toán", trang_thai: "DA_PHAT_HANH", loai_nghiep_vu: "THANH_TOAN",
    } });
    const defaults = { ...input, token: randomUUID(), sopId: sop2.id, description: "", beneficiary: "  ", method: "" };
    const draft = success(await author(actions.savePaymentRequest, defaults));
    const savedDraft = await author(actions.getPaymentRequest, draft.id);
    assert.equal(savedDraft.beneficiary, context.authorName);
    assert.equal(savedDraft.method, "TIEN_MAT");
    const sent=success(await author(actions.decidePaymentRequest,{id:draft.id,version:draft.version,decision:"SUBMIT"}));
    const second=success(await head(actions.decidePaymentRequest,{...{id:sent.id,version:sent.version},decision:"APPROVE"}));
    const received = await accountant(actions.getPaymentRequest, second.id);
    assert.equal(received.description, "");
    assert.equal(received.beneficiary, context.authorName);
    assert.equal(received.method, "TIEN_MAT");
    assert.equal(received.bankAccount, "");
    const actionable = success(await accountant(bell.getTaskNotifications, 1, undefined, true));
    assert.equal(actionable.total, 2);
    assert.deepEqual(actionable.rows.map(n => n.targetId), [second.id, id]);
    const noticeId = actionable.rows[0].id;
    success(await outsider(bell.readTaskNotification, noticeId, undefined, "task"));
    assert.equal(success(await accountant(bell.getTaskNotificationPulse)).unread, 2);
    success(await accountant(bell.readTaskNotification, noticeId, undefined, "task"));
    assert.equal(success(await accountant(bell.getTaskNotificationPulse)).unread, 1);
    assert.equal(success(await colleague(bell.getTaskNotifications)).total, 0);

    const stale=version;
    version=success(await decide(accountant,"APPROVE")).version;
    assert.equal((await accountant(actions.decidePaymentRequest,{id,version:stale,decision:"APPROVE"})).success,false);
    version=success(await decide(chief,"APPROVE")).version;
    version=success(await decide(director,"APPROVE")).version;
    const complete=await read(author);
    assert.equal(complete.status,"DA_DUYET");
    assert.equal(complete.decisions.filter(d=>d.round===2).length,5);
    assert.equal((await render(outsider)).status,404);
    assert.equal((await render(colleague)).status,404);
    assert.equal((await render(author,"pdf",stale)).status,409);
    assert.equal((await render(author,"docx")).status,404);
    const {renderPaymentWord}=require("../../src/lib/payment-request-word.ts");
    const word=await renderPaymentWord(complete,"http://erp.test");
    const zip=await require("jszip").loadAsync(word);
    const xml=await zip.file("word/document.xml").async("string");
    assert.ok(!xml.includes("<w:sdt>") && xml.includes("001212") && xml.includes("Khoản số 7") && xml.includes(proposal.ma));
    const pdf=await render(author,"pdf");
    assert.equal(pdf.status,200);
    const pages=(await PDFDocument.load(await pdf.arrayBuffer())).getPages();
    assert.ok(pages.length>=5);
    assert.equal(pages.at(-4).getWidth(), 345);
    assert.ok(pages.at(-3).getWidth() > pages.at(-3).getHeight());
    for (const who of [head, accountant, chief, director]) assert.equal((await render(who)).status,200);
  });
});
