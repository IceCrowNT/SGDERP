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

test('four QR slots require the actual assigned accounts to confirm each visit', async () => {
  const signedGraph = structuredClone(graph);
  signedGraph.nodes = ['start', 'B', 'C2', 'D', 'F', 'end'].map(id => signedGraph.nodes.find(n => n.id === id));
  signedGraph.nodes.push({ ...signedGraph.nodes.at(-1), id: 'rejected', endStatus: 'REJECTED' });
  for (const node of signedGraph.nodes) {
    if (['B', 'C2', 'D', 'F'].includes(node.id)) node.qrSignature = true;
    if (['D', 'F'].includes(node.id)) node.kind = 'APPROVAL';
  }
  signedGraph.edges = [
    ['start', 'B'], ['B', 'C2'], ['C2', 'D'], ['C2', 'B'], ['C2', 'rejected'], ['D', 'F'], ['F', 'end'],
  ].map(([from, to]) => ({ id: `${from}-${to}`, from, to, label: `Sang ${to}`,
    ...(from === 'C2' && to === 'B' && { skipRequiredFields: true }) }));
  const { id: templateId } = ok(await as(manager, () => A.saveWorkflowTemplate({
    code: 'QR_SIGNATURES', name: 'Đề nghị thanh toán', description: '', diagram: signedGraph,
  })));
  const t = await db.mau_quy_trinh.findUniqueOrThrow({ where: { id: templateId } });
  ok(await as(manager, () => A.changeWorkflowTemplate({ id: t.id, version: t.updated_at.toISOString(), command: 'PUBLISH' })));
  async function submit() {
    const { id } = ok(await as(requester, () => A.saveWorkflowDraft({ templateId, title: 'Thanh toán', content: 'Phiếu thử' })));
    const r = await detail(id);
    ok(await as(requester, () => A.actOnWorkflow({ id, version: r.version, command: 'SUBMIT', reason: '' })));
    return id;
  }
  const signatures = async id => (await detail(id)).history.filter(event => event.details?.qrSignature === true);
  const act = (person, command) => as(person, () => A.actOnWorkflow(command));
  const sign = async (id, actor, node, edge) => ok(await act(actor, { ...await payload(id, node, edge), qrSignatureConfirmed: true }));
  const id = await submit();
  const first = await payload(id, 'B', 'B-C2');
  assert.equal((await act(requester, first)).success, false);
  assert.equal((await act(requester, { ...first, qrSignatureConfirmed: true, actorEmployeeId: c.employee_id })).success, false);
  assert.equal((await act(requester, { ...first, qrSignatureConfirmed: true, employeeId: c.employee_id })).success, false);
  assert.equal((await act(manager, { ...first, qrSignatureConfirmed: true })).success, false);
  assert.deepEqual(await signatures(id), []);
  const signedFirst = { ...first, qrSignatureConfirmed: true };
  const attempts = await Promise.all([act(requester, signedFirst), act(requester, signedFirst)]);
  assert.equal(attempts.filter(result => result.success).length, 1);
  const back = await payload(id, 'C2', 'C2-B');
  assert.equal((await act(c, { ...back, qrSignatureConfirmed: true })).success, false);
  ok(await act(c, back));
  assert.equal((await signatures(id)).length, 1);
  assert.equal((await act(requester, signedFirst)).success, false);
  await sign(id, requester, 'B', 'B-C2');
  await sign(id, c, 'C2', 'C2-D');
  await sign(id, d, 'D', 'D-F');
  const r = await detail(id);
  assert.equal(r.status, 'IN_PROGRESS');
  const pending = r.steps.find(s => s.nodeId === 'F');
  ok(await act(manager, { id, version: r.version, command: 'REASSIGN', stepId: pending.id, employeeId: c.employee_id, reason: 'Người ký thay' }));
  const last = { ...await payload(id, 'F', 'F-end'), qrSignatureConfirmed: true };
  assert.equal((await act(e, last)).success, false);
  ok(await act(c, last));
  assert.equal((await detail(id)).status, 'COMPLETED');
  assert.deepEqual((await signatures(id)).map(event => [
    event.action, event.details.nodeId, event.actorAccountId, event.actorEmployeeId, event.actor, Boolean(Date.parse(event.time)),
  ]), [['B', requester], ['B', requester], ['C2', c], ['D', d], ['F', c]].map(([node, account]) =>
    ['EDGE_FOLLOWED', node, account.id, account.employee_id, account.ten_hien_thi, true]));

  const rejectedId = await submit();
  await sign(rejectedId, requester, 'B', 'B-C2');
  const rejection = { ...await payload(rejectedId, 'C2', 'C2-rejected'), reason: 'Hồ sơ chưa hợp lệ' };
  assert.equal((await act(c, { ...rejection, qrSignatureConfirmed: true })).success, false);
  ok(await act(c, rejection));
  assert.equal((await detail(rejectedId)).status, 'REJECTED');
  assert.deepEqual((await signatures(rejectedId)).map(s => s.details.nodeId), ['B']);
});

test('text forms keep immutable start values, independent branch drafts and a snapshot on each return', async () => {
  const formGraph = structuredClone(graph);
  formGraph.nodes.find(node => node.id === 'D').qrSignature = true;
  const field = (key, label) => ({ key, label, type: 'text', required: true });
  for (const id of ['start', 'C', 'D']) {
    formGraph.nodes.find(node => node.id === id).formFields =
      id === 'start' ? [field('phone', 'Điện thoại')] : [field('report', 'Kết quả')];
  }
  const saved = ok(await as(manager, () => A.saveWorkflowTemplate({
    code: 'PARALLEL_FORM', name: 'Biểu mẫu theo lượt', description: '', diagram: formGraph,
  })));
  const t = await db.mau_quy_trinh.findUniqueOrThrow({ where: { id: saved.id } });
  ok(await as(manager, () => A.changeWorkflowTemplate({ id: t.id, version: t.updated_at.toISOString(), command: 'PUBLISH' })));
  const input = { templateId: t.id, title: 'Phiếu thử', content: '' };
  const { id } = ok(await as(requester, () => A.saveWorkflowDraft(input)));
  const submit = async () => {
    const r = await detail(id, requester);
    return as(requester, () => A.actOnWorkflow({ id, version: r.version, command: 'SUBMIT', reason: '' }));
  };
  assert.equal((await submit()).success, false);
  const draft = await detail(id, requester);
  const save = answers => as(requester, () => A.saveWorkflowDraft({ ...input, id, version: draft.version, formAnswers: answers }));
  assert.equal((await save({ extra: 'unknown' })).success, false);
  ok(await save({ phone: '0912345678' }));
  ok(await submit());
  assert.deepEqual((await detail(id)).formAnswers, { phone: '0912345678' });
  await assert.rejects(() => db.ho_so_quy_trinh.update({ where: { id }, data: { du_lieu_khoi_tao: { phone: 'changed' } } }));
  await move(id, requester, 'B', 'split');

  const saveCommand = async (nodeId, value) => {
    const r = await detail(id);
    const step = r.steps.find(s => s.nodeId === nodeId);
    return { id, version: r.version, stepId: step.id, stepVersion: step.version,
      command: 'SAVE_STEP_DRAFT', reason: '', formAnswers: { report: value } };
  };
  const saveC = await saveCommand('C', 'Bản C lần đầu');
  const saveD = await saveCommand('D', 'Bản D');
  assert.equal((await as(d, () => A.actOnWorkflow(saveC))).success, false);
  assert.equal((await as(c, async () => A.actOnWorkflow(await payload(id, 'C', 'C-C2')))).success, false);
  (await Promise.all([as(c, () => A.actOnWorkflow(saveC)), as(d, () => A.actOnWorkflow(saveD))])).forEach(ok);
  assert.equal((await as(c, () => A.actOnWorkflow(saveC))).success, false);
  assert.deepEqual((await detail(id, c)).steps.find(s => s.nodeId === 'C').formAnswers, { report: 'Bản C lần đầu' });
  assert.doesNotMatch(JSON.stringify(await detail(id, d)), /Bản C lần đầu/);
  assert.equal((await detail(id)).history.some(h => h.details?.qrSignature), false);
  ok(await as(d, async () => A.actOnWorkflow({ ...await payload(id, 'D', 'D-join'), qrSignatureConfirmed: true })));
  const signed = (await detail(id)).history.filter(h => h.details?.qrSignature);
  assert.deepEqual(signed.map(h => [h.actorAccountId, h.details.nodeId, h.details.formAnswers]), [[d.id, 'D', { report: 'Bản D' }]]);
  await move(id, c, 'C', 'C2');
  await move(id, c, 'C2', 'C');
  const second = await detail(id, c);
  const cStep = second.steps.find(s => s.nodeId === 'C');
  assert.deepEqual(cStep.formAnswers, {});
  ok(await as(c, async () => A.actOnWorkflow({
    ...await payload(id, 'C', 'C-C2'), formAnswers: { report: 'Bản C bổ sung' },
  })));
  const events = (await detail(id)).history.filter(event => event.stepId === cStep.id && event.action === 'EDGE_FOLLOWED');
  assert.deepEqual(events.map(event => event.details.formAnswers.report), ['Bản C lần đầu', 'Bản C bổ sung']);
});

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
