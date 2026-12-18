/* eslint-disable @typescript-eslint/no-require-imports -- Chạy các Server Action trên bản sao PostgreSQL, với cookie riêng cho từng lượt. */
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const Module = require("node:module");
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc01_test_\d+$/);
const request = new AsyncLocalStorage();
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return {cookies:async () => ({get:()=>({value:request.getStore()})})};
  if (name === "next/cache") return {revalidatePath() {}};
  return load.call(this,name,...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { readAccountSession } = require("../../src/lib/account-session.ts");
const { saveContractDraft } = require("../../src/actions/contract.ts");
const { loadContractRegister, loadContractDetail } = require("../../src/lib/contract-queries.ts");
const { contractBackHref } = require("../../src/lib/validations/contract.ts");
after(()=>db.$disconnect());

async function fixture() {
  const {id:companyId} = await db.cong_ty.create({data:{ten_cong_ty:"Công ty thử nháp PC01"}});
  const department = await db.phong_ban.create({data:{
    company_id:companyId,ma_phong_ban:"HC",ten_phong_ban:"Hành chính",
  }});
  async function account(action, withPerson = true) {
    const p = await db.quyen.findFirstOrThrow({where:{phan_he:"CONTRACT",hanh_dong:action}});
    const role = await db.vai_tro.create({data:{
      company_id:companyId,ma_vai_tro:randomUUID(),ten_vai_tro:randomUUID(),
      danh_sach_quyen:{create:{permission_id:p.id}},
    }});
    const person = withPerson ? await db.nhan_su.create({data:{
      company_id:companyId,department_id:department.id,ho_ten:"Nam",tinh_trang_lam_viec:"ACTIVE",
    }}) : null;
    const u = await db.tai_khoan.create({data:{
      company_id:companyId,employee_id:person?.id,ten_dang_nhap:randomUUID(),ten_hien_thi:"Nam",
      mat_khau_bam:"test-only",danh_sach_vai_tro:{create:{role_id:role.id}},
    }});
    const user = await readAccountSession(u.id);
    const token = await createSessionToken(user);
    return {user, role, save:(v)=>request.run(token,()=>saveContractDraft(v))};
  }
  return {companyId,account};
}
function draft() {
  return {title:"Bảo trì hệ thống mạng",number:"",taxCode:"0012",type:"Dịch vụ",
    partner:"An Minh",currency:"VND",amount:"120000000",requestId:randomUUID()};
}

test("Gửi lặp đồng thời chỉ tạo một bản nháp, một nhật ký, không tạo phiên bản", async()=>{
  const {account,companyId}=await fixture();
  const {save,user}=await account("CREATE");
  const value=draft();
  const [a,b]=await Promise.all([save(value),save(value)]);
  assert.equal(a.success,true,JSON.stringify(a));
  assert.deepEqual(a,b);
  assert.equal((await save({...value,title:"Khác"})).success,false);
  const h=await db.hop_dong.findUniqueOrThrow({where:{id:a.id}});
  assert.equal(h.ma,"HD-"+a.id);
  assert.equal(h.company_id,companyId);
  assert.equal(h.tai_khoan_lap_id,user.userId);
  assert.equal(h.nhan_su_lap_id,user.employeeId);
  assert.equal(h.department_id,user.departmentId);
  const detail=await loadContractDetail(user,a.id);
  assert.equal(detail.canEdit,true);
  assert.equal(detail.taxCode,"0012");
  assert.equal(detail.amount,value.amount);
  assert.equal(detail.version,0);
  assert.equal(detail.history.length,0);
  assert.equal(await db.nhat_ky_hoat_dong.count({where:{company_id:companyId,phan_he:"CONTRACT"}}),1);
});

test("Chỉ chủ nháp còn quyền sửa, ghi cùng lúc không đè nhau, không sửa khi đã chuyển bước", async()=>{
  const {account}=await fixture();
  const nam=await account("CREATE"),other=await account("CREATE"),reader=await account("READ_ALL");
  const {id}=await nam.save(draft());
  const input={...draft(),id,revision:1,amount:"999999999999999999.99",currency:"USD"};
  assert.equal((await reader.save(input)).success,false);
  assert.equal((await other.save(input)).success,false);
  assert.equal((await loadContractDetail(reader.user,id)).canEdit,false);
  const writes=await Promise.all([nam.save(input),nam.save({...input,title:"Bản khác"})]);
  assert.equal(writes.filter(v=>v.success).length,1);
  const detail=await loadContractDetail(nam.user,id);
  assert.equal(detail.amount,input.amount);
  assert.equal(detail.revision,2);
  assert.equal(detail.version,0);
  await db.hop_dong.update({where:{id},data:{trang_thai:"DA_HUY"}});
  assert.equal((await nam.save({...input,revision:2})).success,false);
  await db.vai_tro_quyen.deleteMany({where:{role_id:nam.role.id}});
  assert.equal((await nam.save(draft())).success,false);
  assert.equal((await loadContractDetail(await readAccountSession(nam.user.userId),id)).canEdit,false);
});

test("Chặn trường giả mạo, VND lẻ, nháp thiếu tên, tài khoản chưa gắn nhân sự", async()=>{
  const {account}=await fixture();
  const {save}=await account("CREATE");
  for(const change of [{title:"   "},{companyId:123},{amount:"1.23"},{amount:"-1"},{currency:""},{revision:1}])
    assert.equal((await save({...draft(), ...change})).success,false);
  assert.equal((await (await account("CREATE",false)).save(draft())).success,false);
  assert.equal((await saveContractDraft(draft())).success,false);
});

test("Lọc kết hợp theo phạm vi, ngày tạo giờ Việt Nam và trang, bảo toàn ký tự tìm kiếm", async()=>{
  const {account}=await fixture();
  const {user,save}=await account("CREATE");
  const {id}=await save({...draft(),title:"Mức 20%_A"});
  await db.hop_dong.update({where:{id},data:{created_at:new Date("2026-12-16T17:00:00Z")}});
  await save({...draft(),title:"Mức 20XYA"});
  const params={partner:"minh",status:"NHAP",view:"mine",q:"%_A",page:"99"};
  const result=await loadContractRegister(user,params);
  assert.deepEqual(result.counts,{all:1,mine:1,pending:0});
  assert.equal(result.query.page,1);
  assert.equal((await loadContractRegister(user,{...params,from:"2026-12-17",to:"2026-12-17"})).total,1);
  assert.equal((await loadContractRegister(user,{...params,to:"2026-12-16"})).total,0);
  assert.equal(contractBackHref("https://example.org"),"/contracts");
  assert.equal(contractBackHref("/contracts?view=mine&q=Nam&back=123"),"/contracts?view=mine&q=Nam");
});
