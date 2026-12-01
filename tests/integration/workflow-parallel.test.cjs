/* eslint-disable @typescript-eslint/no-require-imports -- PostgreSQL/auth are real; only Next request/cache context is mocked. */
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const Module = require('node:module');
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_assets_test_\d+$/);
const context = new AsyncLocalStorage(), load = Module._load;
Module._load = function(name, ...args) {
  if (name === 'next/headers') return { cookies: async () => ({ get: () => context.getStore() ? { value: context.getStore() } : undefined }) };
  if (name === 'next/cache') return { revalidatePath() {} };
  return load.call(this, name, ...args);
};
const { db } = require('../../src/lib/db.ts');
const { createSessionToken } = require('../../src/lib/session-token.ts');
const A = require('../../src/actions/workflow.ts');
const { parallelDiagram } = require('../helpers/workflow-parallel.ts');
const as = async (a, fn) => context.run(a ? await createSessionToken({ userId: a.id, companyId: a.company_id, sessionVersion: a.phien_ban_dang_nhap }) : undefined, fn);
const ok = r => { assert.equal(r.success, true, JSON.stringify(r)); return r; };
let company, department, manager, requester, c, d, e, foreign, outsider, template, graph;
const detail = async (id, account = manager) => ok(await as(account, () => A.getWorkflowDetail(id))).record;
const openSteps = r => r.steps.filter(s => ['PENDING', 'BLOCKED'].includes(s.status));
async function payload(id, nodeId, edgeId) {
  const r = await detail(id), s = r.steps.find(s => s.nodeId === nodeId);
  return { id, version: r.version, stepId: s.id, stepVersion: s.version, command: 'FOLLOW_EDGE', edgeId, reason: '' };
}
async function move(id, account, node, target) { return ok(await as(account, async () => A.actOnWorkflow(await payload(id, node, `${node}-${target}`)))); }
async function start() {
  const draft = ok(await as(requester, () => A.saveWorkflowDraft({ templateId: template, title: 'Parallel integration', content: 'Independent work' })));
  const r = await detail(draft.id);
  ok(await as(requester, () => A.actOnWorkflow({ id: r.id, version: r.version, command: 'SUBMIT', reason: '' })));
  await move(r.id, requester, 'B', 'split');
  return r.id;
}
before(async () => {
  const run = randomUUID().slice(0, 8);
  company = await db.cong_ty.create({ data: { ten_cong_ty: `Parallel ${run}` } });
  department = await db.phong_ban.create({ data: { company_id: company.id, ma_phong_ban: 'IT', ten_phong_ban: 'IT' } });
  async function account(name, actions, tenant = company.id) {
    const person = await db.nhan_su.create({ data: { company_id: tenant, department_id: tenant === company.id ? department.id : null, ho_ten: name, tinh_trang_lam_viec: 'ACTIVE' } });
    const permissions = await db.quyen.findMany({ where: { OR: actions.map(a => { const [phan_he, hanh_dong] = a.split(':'); return { phan_he, hanh_dong }; }) } });
    assert.equal(permissions.length, actions.length);
    const role = await db.vai_tro.create({ data: { company_id: tenant, ma_vai_tro: name, ten_vai_tro: name, danh_sach_quyen: { create: permissions.map(p => ({ permission_id: p.id })) } } });
    return db.tai_khoan.create({ data: { company_id: tenant, employee_id: person.id, ten_dang_nhap: `parallel-${run}-${name}`, ten_hien_thi: name, mat_khau_bam: 'disabled', danh_sach_vai_tro: { create: { role_id: role.id } } } });
  }
  const worker = ['WORKFLOW:VIEW', 'WORKFLOW:EXECUTE', 'WORKFLOW:APPROVE'];
  manager = await account('MANAGER', ['WORKFLOW:VIEW', 'WORKFLOW:MANAGE', 'ACCOUNTS:MANAGE', 'ROLES:MANAGE']);
  requester = await account('REQUESTER', ['WORKFLOW:VIEW', 'WORKFLOW:CREATE', 'WORKFLOW:EXECUTE']);
  c = await account('C', worker); d = await account('D', worker); e = await account('E', worker);
  outsider = await account('OUTSIDER', worker);
  const other = await db.cong_ty.create({ data: { ten_cong_ty: 'Parallel foreign' } });
  foreign = await account('FOREIGN', ['WORKFLOW:VIEW', 'WORKFLOW:MANAGE'], other.id);
  graph = parallelDiagram({ C: c.employee_id, C2: c.employee_id, D: d.employee_id, E: e.employee_id, F: e.employee_id });
  template = ok(await as(manager, () => A.saveWorkflowTemplate({ code: 'PARALLEL', name: 'Parallel test', description: '', diagram: graph }))).id;
  const t = await db.mau_quy_trinh.findUniqueOrThrow({ where: { id: template } });
  ok(await as(manager, () => A.changeWorkflowTemplate({ id: t.id, version: t.updated_at.toISOString(), command: 'PUBLISH' })));
});
after(() => db.$disconnect());

test('SP-01/02/03/08: every completion order, local returns, duplicate decisions, independent versions, one join/notification', async () => {
  for (const order of [['C','D','E'],['C','E','D'],['D','C','E'],['D','E','C'],['E','C','D'],['E','D','C']]) {
    const id = await start();
    assert.deepEqual(openSteps(await detail(id)).map(s => s.nodeId), ['C','D','E']);
    const staleD = await payload(id, 'D', 'D-join'), staleE = await payload(id, 'E', 'E-join');
    for (const [index, branch] of order.entries()) {
      if (branch === 'C') {
        const staleC = await payload(id, 'C', 'C-C2');
        await move(id,c,'C','C2'); await move(id,c,'C2','C');
        assert.equal((await as(c, () => A.actOnWorkflow(staleC))).success, false);
        await move(id,c,'C','C2'); await move(id,c,'C2','join');
      } else {
        const command = branch === 'D' ? staleD : staleE, actor = branch === 'D' ? d : e;
        ok(await as(actor, () => A.actOnWorkflow(command)));
        assert.equal((await as(actor, () => A.actOnWorkflow(command))).success, false);
      }
      const r = await detail(id);
      assert.equal(r.parallelRounds[0].branches.filter(b => b.arrived).length, index + 1);
      assert.equal(openSteps(r).some(s => s.nodeId === 'F'), index === 2);
    }
    const r = await detail(id);
    assert.equal(r.history.filter(h => h.action === 'PARALLEL_JOINED').length, 1);
    const f = r.steps.find(s => s.nodeId === 'F');
    const notices = await db.thong_bao_cong_viec.count({ where: { ho_so_quy_trinh_id: id, tai_khoan_nhan_id: e.id, su_kien_quy_trinh: { buoc_xu_ly_quy_trinh_id: f.id, hanh_dong: 'STEP_ASSIGNED' } } });
    assert.equal(notices, 1);
    await move(id,e,'F','end'); assert.equal((await detail(id)).status, 'COMPLETED');
  }
});

test('SP-08: two final branches complete concurrently; second round does not reuse previous arrivals', async () => {
  const id = await start(); await move(id,c,'C','C2'); await move(id,c,'C2','join');
  const pd = await payload(id,'D','D-join'), pe = await payload(id,'E','E-join');
  (await Promise.all([as(d,()=>A.actOnWorkflow(pd)),as(e,()=>A.actOnWorkflow(pe))])).forEach(ok);
  assert.deepEqual(openSteps(await detail(id)).map(s=>s.nodeId),['F']);
  await move(id,e,'F','B'); await move(id,requester,'B','split');
  const r = await detail(id); assert.equal(r.parallelRounds.length,2); assert(r.parallelRounds[0].closed); assert(r.parallelRounds[1].branches.every(b=>!b.arrived));
  assert.equal((await as(d,()=>A.actOnWorkflow(pd))).success,false);
});

test('SP-04/05: permissions, tenant, stale reassignment and the replacement worker', async () => {
  const id = await start(), pd = await payload(id,'D','D-join');
  for (const a of [manager, c, outsider, foreign, null]) assert.equal((await as(a,()=>A.actOnWorkflow(pd))).success,false);
  assert.equal((await as(foreign,()=>A.getWorkflowDetail(id))).success,false);
  const rr = await db.tai_khoan_vai_tro.findFirstOrThrow({ where: { account_id: d.id } });
  const permission = await db.quyen.findFirstOrThrow({ where: { phan_he:'WORKFLOW',hanh_dong:'EXECUTE' } });
  await db.vai_tro_quyen.delete({where:{role_id_permission_id:{role_id:rr.role_id,permission_id:permission.id}}});
  try {
    const r = await detail(id); assert(r.steps.find(s=>s.nodeId==='D').issue); assert.equal(r.steps.find(s=>s.nodeId==='C').issue,null);
    assert.equal((await as(d,()=>A.actOnWorkflow(pd))).success,false);
    await move(id,c,'C','C2'); // another branch still works
    ok(await as(manager,()=>A.actOnWorkflow({...pd,command:'REASSIGN',edgeId:undefined,employeeId:e.employee_id,reason:'Replacement'})));
    assert.equal((await as(d,()=>A.actOnWorkflow(pd))).success,false);
    await move(id,e,'D','join');
    assert.deepEqual(openSteps(await detail(id)).map(s=>s.nodeId).sort(), ['C2','E']);
  } finally { await db.vai_tro_quyen.create({data:{role_id:rr.role_id,permission_id:permission.id}}); }
});

test('SP-06: DB guards reject early join/open F, duplicate branch and cross-record references; cancellation closes round', async () => {
  const id = await start(), otherId = await start(), r = await detail(id), round = r.parallelRounds[0];
  await assert.rejects(()=>db.luot_song_song.update({where:{id:round.id},data:{ket_thuc_luc:new Date()}}));
  const cStep = r.steps.find(s=>s.nodeId==='C');
  await assert.rejects(()=>db.nhanh_song_song.update({where:{id:cStep.branchId},data:{da_den_luc:new Date()}}));
  const otherBranch = (await detail(otherId)).parallelRounds[0].branches[0];
  await assert.rejects(()=>db.buoc_xu_ly_quy_trinh.update({where:{id:cStep.id},data:{nhanh_song_song_id:otherBranch.id}}));
  const f = await db.buoc_mau_quy_trinh.findFirstOrThrow({where:{mau_quy_trinh_id:template,ten:'F'}});
  await assert.rejects(()=>db.buoc_xu_ly_quy_trinh.create({data:{company_id:company.id,ho_so_quy_trinh_id:id,mau_quy_trinh_id:template,buoc_mau_quy_trinh_id:f.id,trang_thai:'PENDING',nguoi_duoc_giao_id:e.employee_id}}));
  ok(await as(manager,()=>A.actOnWorkflow({id,version:r.version,command:'CANCEL',reason:'Cancel group'})));
  const cancelled = await detail(id); assert.equal(cancelled.status,'CANCELLED');assert.equal(openSteps(cancelled).length,0);assert(cancelled.parallelRounds[0].closed);
});

test('history failure rolls back last arrival, join, next assignment and notifications', async () => {
  const id = await start(); await move(id,c,'C','C2');await move(id,c,'C2','join');await move(id,d,'D','join');
  const pe=await payload(id,'E','E-join');const before=await detail(id);
  await db.$executeRawUnsafe(`CREATE FUNCTION quy_trinh.test_parallel_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.ho_so_quy_trinh_id=${id} AND NEW.hanh_dong='PARALLEL_JOINED' THEN RAISE EXCEPTION 'test rollback'; END IF; RETURN NEW; END $$`);
  await db.$executeRawUnsafe('CREATE TRIGGER test_parallel_fail BEFORE INSERT ON quy_trinh.lich_su_quy_trinh FOR EACH ROW EXECUTE FUNCTION quy_trinh.test_parallel_fail()');
  try { assert.equal((await as(e,()=>A.actOnWorkflow(pe))).success,false);assert.deepEqual(await detail(id),before); }
  finally { await db.$executeRawUnsafe('DROP TRIGGER test_parallel_fail ON quy_trinh.lich_su_quy_trinh');await db.$executeRawUnsafe('DROP FUNCTION quy_trinh.test_parallel_fail()'); }
  ok(await as(e,()=>A.actOnWorkflow(pe)));
});

test('missing assignee permission at split blocks only that branch; reassign resumes it', async () => {
  const role=await db.tai_khoan_vai_tro.findFirstOrThrow({where:{account_id:d.id}});
  const permission=await db.quyen.findFirstOrThrow({where:{phan_he:'WORKFLOW',hanh_dong:'EXECUTE'}});
  await db.vai_tro_quyen.delete({where:{role_id_permission_id:{role_id:role.role_id,permission_id:permission.id}}});
  try {
    const id=await start(), r=await detail(id), ds=r.steps.find(s=>s.nodeId==='D');
    assert.equal(ds.status,'BLOCKED');assert.equal(r.steps.find(s=>s.nodeId==='E').status,'PENDING');
    await move(id,e,'E','join');assert.equal((await detail(id)).parallelRounds[0].branches.filter(b=>b.arrived).length,1);
    ok(await as(manager,()=>A.actOnWorkflow({id,version:r.version,stepId:ds.id,stepVersion:ds.version,command:'REASSIGN',employeeId:e.employee_id,reason:'Delegate blocked branch'})));
    await move(id,e,'D','join');assert.equal((await detail(id)).parallelRounds[0].branches.filter(b=>b.arrived).length,2);
  } finally {await db.vai_tro_quyen.create({data:{role_id:role.role_id,permission_id:permission.id}});}
});

test('duplicate final decisions complete the joined workflow only once', async () => {
  const id=await start();
  await move(id,c,'C','C2');await move(id,c,'C2','join');await move(id,d,'D','join');await move(id,e,'E','join');
  const pf=await payload(id,'F','F-end');
  const results=await Promise.all([as(e,()=>A.actOnWorkflow(pf)),as(e,()=>A.actOnWorkflow(pf))]);
  assert.equal(results.filter(r=>r.success).length,1);
  const completed=await detail(id);
  assert.equal(completed.status,'COMPLETED');
  assert.equal(completed.history.filter(event=>event.action==='FINISHED').length,1);
});
