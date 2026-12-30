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
const bell = require("../../src/actions/notification.ts");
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
async function inDesk(who, id, view = "approve") {
  const { getSession } = require("../../src/lib/auth.ts");
  const { getDashboardInbox } = require("../../src/lib/dashboard-inbox.ts");
  const inbox = await who(async () => getDashboardInbox(await getSession(), view));
  assert.equal(inbox.view, view);
  assert.equal(inbox.total, inbox.filters.find(f => f.key === view).count);
  return inbox.rows.some(row => row.kind === "payment" && row.id === id);
}
function success(result) {
  assert.equal(result.success, true, result.message);
  return result;
}

test("Đề nghị thanh toán cá nhân, chứng từ riêng, kiểm soát đồng thời và hàng đợi tiếp nhận", async t => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "ĐNTT QA" } });
  const otherCompany = await db.cong_ty.create({ data: { ten_cong_ty: "ĐNTT QA 2" } });
  const dept=await db.phong_ban.create({data:{company_id:company.id,ma_phong_ban:"QA",ten_phong_ban:"Phòng QA"}});
  const author = await account(company.id,"PAYMENT_CREATE",dept.id);
  const reader = await account(company.id,"PAYMENT_VIEW_ALL");
  const foreignReader = await account(otherCompany.id,"PAYMENT_VIEW_ALL");
  const legacyReader = await account(company.id,"ACCOUNTING_REQUEST");
  const head=await account(company.id);
  const chief=await account(company.id,"PAYMENT_CHIEF");
  let cfo;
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
  const template=await db.mau_quy_trinh.create({data:{company_id:company.id,ma:"QT_NGHIEM_THU",ten:"Quy trình nghiệm thu",tai_khoan_tao_id:author.accountId}});
  const proposalFields={company_id:company.id,mau_quy_trinh_id:template.id,tai_khoan_tao_id:author.accountId,
    nguoi_gui_id:author.employeeId,phong_nguoi_gui_id:dept.id,tieu_de:"Mua vật tư",noi_dung:"Thử liên kết"};
  const proposal=await db.ho_so_quy_trinh.create({data:{...proposalFields,trang_thai:"COMPLETED"}});
  const unapproved=await db.ho_so_quy_trinh.create({data:{...proposalFields,trang_thai:"DRAFT"}});
  const privateWorkflow = await db.ho_so_quy_trinh.create({data:{
    ...proposalFields, nguoi_gui_id:colleague.employeeId, tai_khoan_tao_id:colleague.accountId, trang_thai:"COMPLETED",
  }});
  assert.equal((await author(actions.savePaymentRequest,{...input,proposalId:privateWorkflow.id})).success,false);
  input.proposalId=proposal.id;
  assert.equal((await author(actions.savePaymentRequest,{...input,proposalId:unapproved.id})).success,false);
  await assert.rejects(colleague(actions.getPaymentRequestFormContext), /quyền tạo ĐNTT/);
  assert.equal((await reader(actions.savePaymentRequest, {...input, proposalId:null})).success, false);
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
  assert.equal(await read(reader), null);
  assert.deepEqual(await reader(actions.listSubmittedPaymentRequests), []);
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
    let expectedType="input_file";
    const payee = {name:"NCC thử nghiệm",bankAccount:"001212",bankName:"Ngân hàng thử nghiệm"};
    let metadata = {payees:[payee],sopCode:sop.ma};
    const calls=t.mock.method(global,"fetch",async(url,options)=>{
      assert.equal(url,"https://api.openai.com/v1/responses");
      const payload=JSON.parse(options.body);
      assert.equal(payload.store,false);
      const [prompt, attachment] = payload.input[0].content;
      assert.equal(payload.text.format.type,"json_object");
      assert.equal(prompt.type,"input_text");
      assert.match(prompt.text,/JSON/);
      assert.equal(attachment.type,expectedType);
      if (expectedType === "input_image") {
        assert.equal(attachment.detail,"high");
        assert.match(attachment.image_url,/^data:image\/jpeg;base64,\/9j\//);
      }
      return Response.json({id:"qa-response",status:"completed",usage:{input_tokens:9,output_tokens:3},
        output:[{type:"message",content:[{type:"output_text",text:JSON.stringify({...metadata,description:"Văn phòng phẩm",lines:[{...input.lines[0],amount:190000}]})}]}]});
    });
    const extracted=await author(readPaymentInvoices,id,version);
    assert.equal(extracted.data?.lines[0].amount,190000,extracted.error);
    assert.equal((await read(author)).total,200000);
    expectedType="input_image";
    const imageDraft=success(await author(actions.savePaymentRequest,{...input,token:randomUUID()}));
    const image=await require("sharp")({create:{width:64,height:64,channels:3,background:"white"}}).jpeg().toBuffer();
    const upload=form(randomUUID(),imageDraft.version,new File([image],"hoa-don.jpg",{type:"image/jpeg"}));
    upload.set("requestId",String(imageDraft.id));
    const added=success(await author(actions.uploadPaymentRequestFile,upload));
    const fileRow=await db.tep_de_nghi_ke_toan.findFirstOrThrow({where:{de_nghi_id:imageDraft.id}});
    t.after(()=>unlinkPaymentFile(fileRow.khoa_luu_tru));
    const imageResult=await author(readPaymentInvoices,imageDraft.id,added.version);
    assert.equal(imageResult.data?.lines[0].amount,190000,imageResult.error);
    const {POST} = require("../../src/app/api/accounting/requests/read-invoices/route.ts");
    function scanRequest() {
      const body = new FormData();
      body.append("file",new File([image],"scan.jpg",{type:"image/jpeg"}));
      return new Request("http://erp.test/api/accounting/requests/read-invoices",{method:"POST",headers:{"x-dntt-read":"1"},body});
    }
    assert.equal((await POST(scanRequest())).status,401);
    const before = await db.de_nghi_ke_toan.count();
    const result = await (await author(POST,scanRequest())).json();
    assert.equal(result.data?.sopId,sop.id,result.error);
    assert.equal(result.data.supplier,payee.name);
    assert.deepEqual(result.data.bank,payee);
    assert.equal(await db.de_nghi_ke_toan.count(),before,"Đọc trước khi chọn SOP không tạo phiếu");
    metadata = {payees:[payee,{...payee,bankAccount:"998822"}],sopCode:"SOP-KHONG-HOP-LE"};
    const ambiguous = await (await author(POST,scanRequest())).json();
    assert.equal(ambiguous.data?.sopId,null,ambiguous.error);
    assert.equal(ambiguous.data.bank,null);
    assert.equal(ambiguous.data.ambiguous,true);
    assert.equal(calls.mock.callCount(),4);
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
  assert.equal((await read(reader)).canReview, false);
  assert.equal((await decide(reader, "APPROVE")).success, false);
  assert.equal(await read(foreignReader), null);
  assert.equal(await read(legacyReader), null);
  assert.deepEqual(await foreignReader(actions.listSubmittedPaymentRequests), []);
  assert.deepEqual(await author(actions.listSubmittedPaymentRequests), []);
  assert.deepEqual(await reader(actions.listReceivedPaymentRequests), []);
  assert.deepEqual((await reader(actions.listSubmittedPaymentRequests)).map(row=>row.id), [id]);
  assert.equal(await read(accountant),null);
  assert.equal((await decide(chief,"APPROVE")).success,false);
  version=success(await decide(head,"RETURN","Bổ sung hóa đơn")).version;
  assert.equal((await read(author)).status,"BO_SUNG");
  assert.equal((await read(reader)).status,"BO_SUNG");
  assert.equal((await getFile(reader, fileId)).status, 200);
  assert.equal((await getFile(foreignReader, fileId)).status, 404);
  assert.equal((await render(reader)).status, 404);
  assert.equal((await getFile(head, fileId)).status, 200);
  assert.equal((await getFile(colleague, fileId)).status, 404);
  assert.equal(await read(outsider), null);
  assert.equal(await inDesk(head, id), false);
  assert.equal(await inDesk(author, id), false);
  assert.equal(await inDesk(author, id, "actionable"), true);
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
    const pulse = success(await accountant(bell.getNotificationPulse, 0));
    assert.equal(pulse.newCount, 1);
    assert.equal(pulse.latest.source, "paymentRequest");
    assert.equal(pulse.latest.targetId, id);
    assert.equal(pulse.latest.title, `Đề nghị thanh toán ${final.code}`);
    assert.equal(success(await outsider(bell.getNotificationPulse, 0)).unread, 0);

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
    const actionable = success(await accountant(bell.getAccountNotifications, 1, undefined, true));
    assert.equal(actionable.total, 2);
    assert.deepEqual(actionable.rows.map(n => n.targetId), [second.id, id]);
    const noticeId = actionable.rows[0].id;
    success(await outsider(bell.markNotificationRead, noticeId, undefined, "task"));
    assert.equal(success(await accountant(bell.getNotificationPulse)).unread, 2);
    success(await accountant(bell.markNotificationRead, noticeId, undefined, "task"));
    assert.equal(success(await accountant(bell.getNotificationPulse)).unread, 1);
    assert.equal(success(await colleague(bell.getAccountNotifications)).total, 0);

    const stale=version;
    version=success(await decide(accountant,"APPROVE")).version;
    assert.equal((await accountant(actions.decidePaymentRequest,{id,version:stale,decision:"APPROVE"})).success,false);
    const missing = await decide(chief,"APPROVE");
    assert.equal(missing.success,false);
    assert.match(missing.message,/Giám Đốc Tài Chính/);
    assert.equal((await read(author)).status,"KE_TOAN_TRUONG");
    cfo=await account(company.id,"PAYMENT_CFO");
    assert.equal((await decide(cfo,"APPROVE")).success,false);
    version=success(await decide(chief,"APPROVE")).version;
    assert.equal((await read(cfo)).status,"GIAM_DOC_TAI_CHINH");
    assert.equal((await decide(director,"APPROVE")).success,false);
    assert.equal((await decide(chief,"APPROVE")).success,false);
    assert.ok(success(await cfo(bell.getAccountNotifications,1,undefined,true)).rows.some(n=>n.targetId===id));
    version=success(await decide(cfo,"APPROVE")).version;
    assert.equal((await read(author)).dueDate,"");
    version=success(await decide(director,"APPROVE")).version;
    const complete=await read(author);
    assert.equal(complete.status,"DA_DUYET");
    assert.equal(complete.decisions.filter(d=>d.round===2).length,6);
    assert.equal((await render(outsider)).status,404);
    assert.equal((await render(colleague)).status,404);
    assert.equal((await render(author,"pdf",stale)).status,409);
    assert.equal((await render(author,"docx")).status,404);
    const {renderPaymentWord}=require("../../src/lib/payment-request-word.ts");
    const word=await renderPaymentWord(complete,"http://erp.test");
    const zip=await require("jszip").loadAsync(word);
    const xml=await zip.file("word/document.xml").async("string");
    assert.ok(!xml.includes("<w:sdt>") && xml.includes("001212") && xml.includes("Khoản số 7") && xml.includes(proposal.ma));
    assert.ok(xml.includes("Giám Đốc Tài Chính") && xml.includes("ky_giam_doc_tai_chinh_qr"));
    const legacy = {...complete, decisions:complete.decisions.filter(d=>d.step!=="GIAM_DOC_TAI_CHINH")};
    const { paymentSigners }=require("../../src/lib/payment-request.ts");
    assert.equal(paymentSigners(legacy).length,5);
    for (const record of [complete, legacy]) {
      assert.deepEqual(paymentSigners(record).at(-1), ["GIAM_DOC", "Tổng Giám Đốc"]);
      for (const method of ["TIEN_MAT", "CHUYEN_KHOAN"]) {
        const bytes = await renderPaymentWord({...record, method}, "http://erp.test");
        const archive = await require("jszip").loadAsync(bytes);
        const document = await archive.file("word/document.xml").async("string");
        assert.match(document, />Tổng Giám Đốc<\/w:t>/);
        assert.doesNotMatch(document, />Giám đốc<\/w:t>/i);
      }
    }
    assert.equal(paymentSigners({...legacy,status:"GIAM_DOC"}).length,5);
    assert.equal(paymentSigners({...legacy,status:"BO_SUNG"}).length,6);
    const legacyZip=await require("jszip").loadAsync(await renderPaymentWord(legacy,"http://erp.test"));
    assert.ok(!(await legacyZip.file("word/document.xml").async("string")).includes("Giám Đốc Tài Chính"));
    const pdf=await render(author,"pdf");
    assert.equal(pdf.status,200);
    const pages=(await PDFDocument.load(await pdf.arrayBuffer())).getPages();
    assert.ok(pages.length>=5);
    assert.equal(pages.at(-4).getWidth(), 345);
    assert.ok(pages.at(-3).getWidth() > pages.at(-3).getHeight());
    for (const who of [head, accountant, chief, cfo, director, reader]) assert.equal((await render(who)).status,200);
    assert.equal(await inDesk(reader, id, "completed"), false);
  });

  await t.test("ĐNTT thiếu SOP và dự án vẫn trình được, hạn bắt đầu từ lần duyệt cuối", async () => {
    const { paymentDueDate } = require("../../src/lib/payment-request.ts");
    for (const [priority, expected] of [["THONG_THUONG", "2027-01-08"], ["GAP", "2027-01-06"], ["KHAN_CAP", "2027-01-04"]]) {
      assert.equal(paymentDueDate(new Date("2026-12-31T17:01:00Z"), priority).toISOString().slice(0, 10), expected);
    }
    const draft = { ...input, token: randomUUID(), sopId: null, project: undefined };
    let saved = success(await author(actions.savePaymentRequest, draft));
    const readDraft = () => author(actions.getPaymentRequest, saved.id);
    assert.equal((await readDraft()).priority, "THONG_THUONG");
    saved = success(await author(actions.savePaymentRequest, { ...draft, id: saved.id, version: saved.version, priority: "KHAN_CAP" }));
    assert.equal((await readDraft()).sop, null);
    assert.ok((await author(actions.listMyPaymentRequests)).some(row => row.id === saved.id));
    assert.equal(await outsider(actions.getPaymentRequest, saved.id), null);
    for (const actor of [author, head, accountant, chief, cfo, director]) {
      for (const who of [author, head, accountant, chief, cfo, director, outsider, colleague]) {
        assert.equal(await inDesk(who, saved.id), who === actor && actor !== author);
      }
      assert.equal(await inDesk(actor, saved.id, "actionable"), actor !== author);
      assert.equal((await readDraft()).dueDate, "");
      saved = success(await actor(actions.decidePaymentRequest, {
        id: saved.id, version: saved.version, decision: actor === author ? "SUBMIT" : "APPROVE",
      }));
    }
    assert.equal(await inDesk(director, saved.id), false);
    const approved = await readDraft();
    const decision = approved.decisions.find(d => d.step === "GIAM_DOC" && d.decision === "APPROVE");
    assert.equal(approved.priority, "KHAN_CAP");
    assert.equal(approved.dueDate, paymentDueDate(new Date(decision.at), "KHAN_CAP").toISOString().slice(0, 10));
  });

  await t.test("Phòng một người lập phiếu và duyệt từng bước theo quyền", async () => {
    const singleCompany = await db.cong_ty.create({ data: { ten_cong_ty: "Phòng một người" } });
    const department = await db.phong_ban.create({ data: {
      company_id: singleCompany.id, ma_phong_ban: "TP", ten_phong_ban: "Phòng tự lập phiếu",
    } });
    const manager = await account(singleCompany.id, "PAYMENT_ACCOUNTANT", department.id);
    await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: manager.employeeId } });
    const financeGrants = await db.quyen.findMany({ where: {
      phan_he: { in: ["PAYMENT_CREATE", "PAYMENT_CHIEF", "PAYMENT_CFO", "PAYMENT_DIRECTOR"] }, hanh_dong: "MANAGE", pham_vi: "ALL",
    } });
    assert.equal(financeGrants.length, 4);
    await db.vai_tro.create({ data: {
      company_id: singleCompany.id, ma_vai_tro: "FINANCE", ten_vai_tro: "Duyệt tài chính",
      danh_sach_quyen: { create: financeGrants.map(p => ({ permission_id: p.id })) },
      danh_sach_tai_khoan: { create: { account_id: manager.accountId } },
    } });
    const draft = success(await manager(actions.savePaymentRequest, { ...input, token: randomUUID(), sopId: null, proposalId: null }));
    const id = draft.id;
    const submitted = success(await manager(actions.decidePaymentRequest, { id, version: draft.version, decision: "SUBMIT" }));
    const waiting = await manager(actions.getPaymentRequest, id);
    assert.equal(waiting.status, "TRUONG_PHONG");
    assert.equal(waiting.canReview, true);
    assert.equal(waiting.decisions.length, 1);
    assert.equal(await inDesk(manager, id), true);
    assert.ok(success(await manager(bell.getAccountNotifications, 1, undefined, true)).rows.some(n => n.targetId === id));
    const approval = { id, version: submitted.version, decision: "APPROVE" };
    assert.equal((await head(actions.decidePaymentRequest, approval)).success, false);
    const approved = success(await manager(actions.decidePaymentRequest, approval));
    const record = await manager(actions.getPaymentRequest, id);
    assert.deepEqual(record.decisions.map(d => [d.step, d.decision, d.employeeId, d.round]), [
      ["NGUOI_LAP", "SUBMIT", manager.employeeId, 1], ["TRUONG_PHONG", "APPROVE", manager.employeeId, 1],
    ]);
    assert.equal(record.status, "KE_TOAN");
    assert.equal((await manager(actions.decidePaymentRequest, approval)).success, false);
    let version = approved.version;
    const steps = ["KE_TOAN", "KE_TOAN_TRUONG", "GIAM_DOC_TAI_CHINH", "GIAM_DOC"];
    for (const step of steps) {
      const current = await manager(actions.getPaymentRequest, id);
      assert.equal(current.status, step);
      assert.equal(current.canReview, true);
      assert.equal(await inDesk(manager, id), true);
      assert.ok(success(await manager(bell.getAccountNotifications, 1, undefined, true)).rows.some(n => n.targetId === id));
      version = success(await manager(actions.decidePaymentRequest, { id, version, decision: "APPROVE" })).version;
    }
    const done = await manager(actions.getPaymentRequest, id);
    assert.equal(done.status, "DA_DUYET");
    assert.deepEqual(done.decisions.map(d => d.step), ["NGUOI_LAP", "TRUONG_PHONG", ...steps]);
    assert.ok(done.decisions.every(d => d.employeeId === manager.employeeId));
    assert.equal(await inDesk(manager, id), false);
  });

  await t.test("Danh mục nhà cung cấp, cặp tài khoản và ngưỡng chuyển khoản", async () => {
    const {saveSupplier,getSupplierCatalog} = require("../../src/actions/accounting-supplier.ts");
    await db.quyen.upsert({where:{phan_he_hanh_dong:{phan_he:"SUPPLIERS",hanh_dong:"MANAGE"}},
      create:{phan_he:"SUPPLIERS",hanh_dong:"MANAGE",pham_vi:"ALL",ten_quyen:"Quản lý nhà cung cấp"},update:{}});
    const manager = await account(company.id,"SUPPLIERS");
    const banks = ["00123","00456","00789"].map((account,i)=>({account,bank:"Ngân hàng " + (i+1)}));
    const supplier = {name:"Nhà cung cấp QA",taxCode:"QA001",email:"",phone:"",address:"",active:true,banks};
    assert.ok((await author(saveSupplier,supplier)).error);
    assert.ok((await manager(saveSupplier,{...supplier,banks:[banks[0],banks[1],{account:"009",bank:""}]})).error);
    assert.equal((await manager(saveSupplier,supplier)).error,null);
    const [row] = (await manager(getSupplierCatalog)).rows;
    assert.deepEqual(row.banks,banks);
    assert.equal((await outsider(getSupplierCatalog)).rows.length,0);
    const payment = {...input,token:randomUUID(),sopId:null,proposalId:null,supplierId:row.id,beneficiary:supplier.name,
      bankAccount:banks[2].account,bankName:banks[2].bank,amount:5000000,lines:[{...input.lines[0],amount:5000000}]};
    assert.equal((await author(actions.savePaymentRequest,{...payment,method:"TIEN_MAT"})).success,false);
    assert.equal((await author(actions.savePaymentRequest,{...payment,bankName:banks[1].bank})).success,false);
    assert.equal((await outsider(actions.savePaymentRequest,payment)).success,false);
    const draft = success(await author(actions.savePaymentRequest,payment));
    success(await author(actions.decidePaymentRequest,{id:draft.id,version:draft.version,decision:"SUBMIT"}));
    success(await author(actions.savePaymentRequest,{...payment,token:randomUUID(),amount:4999999,method:"TIEN_MAT"}));
    assert.equal((await manager(saveSupplier,{...row,active:false})).error,null);
    assert.ok((await manager(saveSupplier,{...row,name:"Bản cũ"})).error);
    assert.equal((await author(actions.getPaymentRequestFormContext)).suppliers.length,0);
    const saved = await author(actions.getPaymentRequest,draft.id);
    assert.equal(saved.bankAccount,banks[2].account);
    assert.equal(saved.bankName,banks[2].bank);
  });
});

test("Thẻ chat ĐNTT gắn đúng tài khoản, chứng từ và phiên bản trước khi xác nhận", async t => {
  const { execute, assertAccess } = require("../../src/lib/ai-payment-server.ts");
  const { openPaymentExtension } = require("../../src/actions/ai-payment.ts");
  const { getSession } = require("../../src/lib/auth.ts");
  const { writeAttachment, removeAttachmentBytes } = require("../../src/lib/ai-attachment-storage.ts");
  t.mock.method(globalThis, "fetch", async () => {throw Error("QA ngoại tuyến");});
  const company = await db.cong_ty.create({data:{ten_cong_ty:"Kiểm thử thẻ ĐNTT"}});
  const dept = await db.phong_ban.create({data:{company_id:company.id,ma_phong_ban:"HC",ten_phong_ban:"Hành chính"}});
  const author = await account(company.id,"PAYMENT_CREATE",dept.id);
  const manager = await account(company.id);
  const outsider = await account(company.id);
  await db.phong_ban.update({where:{id:dept.id},data:{nguoi_phu_trach_id:manager.employeeId}});
  const sop = await db.sop_ke_toan.create({data:{ma:"TT",ten:"Chi phí",company_id:company.id,trang_thai:"DA_PHAT_HANH",loai_nghiep_vu:"THANH_TOAN"}});
  const deptChat = async who => db.hoi_thoai_ai.create({data:{company_id:company.id,account_id:who.accountId}});
  const thread = await deptChat(author), other = await deptChat(outsider), approval = await deptChat(manager);
  const session = await author(getSession);
  async function propose(who,thread,name,input,files=[]) {
    const requestId=randomUUID(), conversationId=thread.id;
    const result=await execute(name,input,{session:await who(getSession),job:"GENERAL",requestId,conversationId,attachmentIds:files});
    if (result.card) await db.tin_nhan_ai.create({data:{company_id:company.id,hoi_thoai_id:conversationId,
      ma_yeu_cau:requestId,vai_tro:"TRO_LY",trang_thai:"HOAN_TAT",noi_dung:result.card.title,
      du_lieu_kem_theo:{version:1,ngu_canh:[result.trace],extensionCard:result.card}}});
    return {result,source:{conversationId,requestId}};
  }
  const pdf=await PDFDocument.create(); pdf.addPage();
  const bytes=Buffer.from(await pdf.save()), storageKey=randomUUID();
  const msg=await db.tin_nhan_ai.create({data:{company_id:company.id,hoi_thoai_id:thread.id,ma_yeu_cau:randomUUID(),vai_tro:"NGUOI_DUNG",trang_thai:"HOAN_TAT",noi_dung:"Hóa đơn"}});
  await writeAttachment(storageKey,bytes,{note:"PDF"}); t.after(()=>removeAttachmentBytes(storageKey));
  const file=await db.tep_dinh_kem_ai.create({data:{company_id:company.id,account_id:author.accountId,hoi_thoai_id:thread.id,tin_nhan_id:msg.id,
    ma_tai_len:randomUUID(),ten_tep:"Hóa đơn.pdf",loai_tep:"pdf",dung_luong:bytes.length,khoa_luu_tru:storageKey,tom_tat:{note:"PDF"}}});
  await assert.rejects(propose(outsider,other,"prepare_payment_draft",{}));
  await assert.rejects(propose(author,approval,"prepare_payment_draft",{fileIds:[file.id]}));
  const {source,result}=await propose(author,thread,"prepare_payment_draft",{amount:1200},[file.id]);
  assert.equal(await db.de_nghi_ke_toan.count({where:{company_id:company.id}}),0);
  assert.deepEqual(result.card.data.files,["Hóa đơn.pdf"]);
  const input={token:source.requestId,intent:"draft",sopId:sop.id,amount:1200,method:"TIEN_MAT",bankName:"",bankAccount:"",
    project:"",dueDate:"",description:"Chi văn phòng",beneficiary:"Nhà cung cấp",lines:[{description:"Giấy",documentNumber:"001",documentDate:"",amount:1200}]};
  assert.equal((await outsider(openPaymentExtension,source)).type,"error");
  assert.equal((await outsider(actions.savePaymentRequest,input,source)).success,false);
  await db.hoi_thoai_ai.update({where:{id:thread.id},data:{trang_thai:"LUU_TRU"}});
  assert.equal((await author(actions.savePaymentRequest,input,source)).success,false);
  await db.hoi_thoai_ai.update({where:{id:thread.id},data:{trang_thai:"DANG_MO"}});
  await removeAttachmentBytes(storageKey);
  assert.equal((await author(actions.savePaymentRequest,input,source)).success,false);
  assert.equal(await db.de_nghi_ke_toan.count({where:{company_id:company.id}}),0);
  await writeAttachment(storageKey,bytes,{note:"PDF"});
  const [one,two]=await Promise.all([author(actions.savePaymentRequest,input,source),author(actions.savePaymentRequest,input,source)]);
  assert.deepEqual(success(one),success(two));
  const evidence=await db.tep_de_nghi_ke_toan.findMany({where:{de_nghi_id:one.id}});
  assert.equal(evidence.length,1); t.after(()=>unlinkPaymentFile(evidence[0].khoa_luu_tru));
  const savedCard = await author(openPaymentExtension, source);
  assert.equal(savedCard.type, "savedDraft");
  assert.equal(savedCard.detail.id, one.id);
  assert.equal(savedCard.detail.files[0].name, file.ten_tep);
  assert.equal((await outsider(openPaymentExtension, source)).type, "error");
  const proposed=await propose(author,thread,"prepare_payment_decision",{id:one.id,decision:"SUBMIT"});
  const decision={id:one.id,version:one.version,decision:"SUBMIT",reason:""};
  assert.equal((await author(actions.decidePaymentRequest,{...decision,decision:"APPROVE"},proposed.source)).success,false);
  const edit = {...input, id:one.id, version:one.version};
  const otherDraft = success(await author(actions.savePaymentRequest, {...input, token:randomUUID()}));
  await db.vai_tro_quyen.deleteMany({where:{
    vai_tro:{danh_sach_tai_khoan:{some:{account_id:author.accountId}}}, quyen:{phan_he:"PAYMENT_CREATE"},
  }});
  await assert.rejects(propose(author,thread,"prepare_payment_draft",{}));
  assert.equal((await author(actions.savePaymentRequest,{...input,token:randomUUID()})).success,false);
  assert.equal((await author(openPaymentExtension,source)).type,"savedDraft");
  assert.equal((await author(actions.savePaymentRequest, {...edit, id:otherDraft.id}, source)).success, false);
  assert.equal((await author(actions.decidePaymentRequest, {...decision, id:otherDraft.id}, source)).success, false);
  assert.equal((await author(actions.decidePaymentRequest, {...decision, decision:"APPROVE"}, source)).success, false);
  await db.hoi_thoai_ai.update({where:{id:thread.id}, data:{trang_thai:"LUU_TRU"}});
  assert.equal((await author(actions.savePaymentRequest,edit,source)).success,false);
  assert.equal((await author(actions.decidePaymentRequest,decision,source)).success,false);
  assert.equal((await author(actions.removePaymentRequestFile, {requestId:one.id, fileId:evidence[0].id, version:one.version}, source)).success, false);
  await db.hoi_thoai_ai.update({where:{id:thread.id}, data:{trang_thai:"DANG_MO"}});
  const updated=success(await author(actions.savePaymentRequest,edit,source));
  assert.equal((await author(actions.decidePaymentRequest,decision,source)).success,false);
  assert.equal((await author(actions.decidePaymentRequest,decision,proposed.source)).success,false);
  const confirmSaved = {...decision, version:updated.version};
  const sent=success(await author(actions.decidePaymentRequest,confirmSaved,source));
  assert.equal((await author(actions.decidePaymentRequest,confirmSaved,source)).success,false);
  const reopened = await author(openPaymentExtension, source);
  assert.equal(reopened.type, "savedDraft");
  assert.equal(reopened.detail.status, "TRUONG_PHONG");
  assert.deepEqual(reopened.result, savedCard.result);
  await assert.rejects(propose(author,thread,"prepare_payment_decision",{id:one.id,decision:"APPROVE"}));
  const found=await propose(manager,approval,"search_payment_requests",{scope:"inbox"});
  assert.equal(found.result.output.items[0].id,one.id);
  const linkedDetail = await propose(manager, approval, "get_payment_request", { id: one.id });
  const returned=await propose(manager,approval,"prepare_payment_decision",{id:one.id,decision:"RETURN"});
  const fields={id:sent.id,version:sent.version,decision:"RETURN",reason:""};
  assert.equal((await manager(actions.decidePaymentRequest,fields,returned.source)).success,false);
  success(await manager(actions.decidePaymentRequest,{...fields,reason:"Bổ sung bảng kê"},returned.source));
  await assertAccess(db, await manager(getSession), found.result.trace);
  await assert.rejects(assertAccess(db, await outsider(getSession), found.result.trace));
  const linked = await manager(openPaymentExtension, linkedDetail.source);
  assert.equal(linked.type, "payment");
  assert.equal(linked.detail.id, one.id);
  assert.equal(linked.detail.status, "BO_SUNG");
  assert.equal(linked.detail.canReview, false);
  assert.equal(linked.detail.isOwner, false);
  assert.equal((await manager(actions.decidePaymentRequest, {
    id: one.id, version: linked.detail.version, decision: "APPROVE",
  })).success, false);
  await assertAccess(db,session,proposed.result.trace);
  const resubmit=await propose(author,thread,"prepare_payment_decision",{id:one.id,decision:"SUBMIT"});
  success(await author(actions.decidePaymentRequest,{...decision,version:resubmit.result.card.data.version},resubmit.source));
  const approve=await propose(manager,approval,"prepare_payment_decision",{id:one.id,decision:"APPROVE"});
  const approvalInput={...fields,decision:"APPROVE",version:approve.result.card.data.version};
  assert.equal((await manager(actions.decidePaymentRequest,approvalInput,approve.source)).success,false);
  await account(company.id,"PAYMENT_ACCOUNTANT");
  const approved=success(await manager(actions.decidePaymentRequest,approvalInput,approve.source));
  assert.equal((await db.de_nghi_ke_toan.findUnique({where:{id:approved.id}})).trang_thai,"KE_TOAN");
  await assert.rejects(propose(author,thread,"search_accounting_sops",{}));
  await t.test("bản sửa SOP gắn đúng phiên bản, còn quyền mới được phát hành, phát hành lặp trả cùng kết quả", async () => {
    const {saveAccountingSop} = require("../../src/actions/accounting-sop.ts");
    const grant = await db.quyen.upsert({where:{phan_he_hanh_dong:{phan_he:"ACCOUNTING_SOP",hanh_dong:"MANAGE"}},
      create:{phan_he:"ACCOUNTING_SOP",hanh_dong:"MANAGE",pham_vi:"ALL",ten_quyen:"SOP"},update:{}});
    const role = await db.vai_tro.create({data:{company_id:company.id,ma_vai_tro:"SOP",ten_vai_tro:"SOP",
      danh_sach_quyen:{create:{permission_id:grant.id}},danh_sach_tai_khoan:{create:{account_id:manager.accountId}}}});
    const edit = await propose(manager,approval,"prepare_accounting_sop_edit",{id:sop.id,changes:{notes:"Chứng từ gốc"}});
    const panel = await manager(openPaymentExtension,edit.source);
    assert.equal(panel.type,"sop");
    const {version:sopVersion,status,...values} = panel.row;
    assert.equal(sopVersion,1); assert.equal(status,"DA_PHAT_HANH");
    const updated = {...values,notes:"Chứng từ gốc"};
    assert.equal((await manager(saveAccountingSop,{...updated,updatedAt:new Date().toISOString()},edit.source)).success,false);
    await db.tai_khoan_vai_tro.deleteMany({where:{account_id:manager.accountId,role_id:role.id}});
    assert.equal((await manager(openPaymentExtension,edit.source)).type,"error");
    assert.equal((await manager(saveAccountingSop,updated,edit.source)).success,false);
    await db.tai_khoan_vai_tro.create({data:{account_id:manager.accountId,role_id:role.id}});
    const [first,second] = await Promise.all([manager(saveAccountingSop,updated,edit.source),manager(saveAccountingSop,updated,edit.source)]);
    assert.deepEqual(success(first),success(second));
    assert.equal(await db.sop_ke_toan.count({where:{company_id:company.id,ma:sop.ma}}),2);
    assert.equal((await manager(openPaymentExtension,edit.source)).result.id,first.id);
    assert.equal((await outsider(openPaymentExtension,edit.source)).type,"error");
  });
});
