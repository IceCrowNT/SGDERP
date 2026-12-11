/* eslint-disable @typescript-eslint/no-require-imports -- Exercise real ERP actions; replace only the provider and Next request context. */
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const Module = require("node:module");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_(?:ai_workflow|assets)_test_\d+$/);
const context = new AsyncLocalStorage();
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: context.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return load.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { getSession } = require("../../src/lib/auth.ts");
const { getDashboardInbox } = require("../../src/lib/dashboard-inbox.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { storeAiSecret } = require("../../src/lib/ai-secret-store.ts");
const { askAi } = require("../../src/actions/ai.ts");
const { archiveAiChat, getAiChat } = require("../../src/actions/ai-chat.ts");
const { changeWorkflowTemplate, confirmAiWorkflowProposal, getWorkflowWorkspace, saveWorkflowTemplate } = require("../../src/actions/workflow.ts");
const originalFetch = global.fetch;
const originalStorage = process.env.AI_SECRET_STORAGE_DIR;
const run = randomUUID().slice(0, 8);
const designerGrants = [["WORKFLOW", "MANAGE"], ["ACCOUNTS", "MANAGE"], ["ROLES", "MANAGE"]];
let company, department, admin, author, manager, reader, other, noRights, storage, transport;

const ok = (result) => {
  assert.equal(result.success, true, result.message);
  return result;
};
const as = async (account, fn) => context.run(await createSessionToken({
  userId: account.id, companyId: account.company_id, sessionVersion: account.phien_ban_dang_nhap,
}), fn);
async function makeAccount(name, grants, tenant = company.id) {
  const person = await db.nhan_su.create({ data: {
    company_id: tenant, ho_ten: name, tinh_trang_lam_viec: "ACTIVE",
    department_id: tenant === company.id ? department.id : null,
  } });
  const permissions = grants.length ? await db.quyen.findMany({ where: {
    OR: grants.map(([phan_he, hanh_dong]) => ({ phan_he, hanh_dong })),
  } }) : [];
  assert.equal(permissions.length, grants.length);
  const role = await db.vai_tro.create({ data: {
    company_id: tenant, ma_vai_tro: name, ten_vai_tro: name,
    danh_sach_quyen: { create: permissions.map(p => ({ permission_id: p.id })) },
  } });
  return db.tai_khoan.create({ data: {
    company_id: tenant, employee_id: person.id, ten_dang_nhap: `ai-workflow-${run}-${name}`,
    ten_hien_thi: name, mat_khau_bam: "disabled", danh_sach_vai_tro: { create: { role_id: role.id } },
  } });
}
const functionCall = (name, args) => ({
  type: "function_call", name, call_id: randomUUID(), arguments: JSON.stringify(args),
});
function nextTurn(account, tool, args, { job, allow = true, inspect, conversationId, inspectInput, message = "Kiểm tra quy trình" } = {}) {
  const requestId = randomUUID();
  let advertised, calls = 0, output, input;
  transport = body => {
    if (calls++ === 0) {
      advertised = body.tools.some(t => t.name === tool);
      input = body.input;
      return functionCall(tool, args);
    }
    const last = body.input.filter(entry => entry.type === "function_call_output").at(-1);
    assert(last);
    output = JSON.parse(last.output);
    return { type: "message", content: [{ type: "output_text", text: "Đã tra cứu." }] };
  };
  return as(account, async () => {
    const response = await askAi({ requestId, conversationId, message, job: job || "GENERAL" });
    assert.equal(advertised, allow, `tool ${tool}: ${response.message || ""}`);
    if (!allow) {
      assert.equal(response.success, false);
      return;
    }
    ok(response);
    if (inspectInput) inspectInput(input);
    if (inspect) inspect(output);
    return { conversationId: response.conversationId, requestId };
  });
}
const confirm = (account, proposal) => as(account, () => confirmAiWorkflowProposal(proposal));
const history = (account, proposal) => as(account, () => getAiChat({ id: proposal.conversationId }));
const templateInput = suffix => ({
  code: "CHAT_" + suffix, name: "Đăng ký taxi " + suffix, description: "Đi công tác",
  steps: [{ name: "Duyệt chuyến đi", kind: "APPROVAL", assignment: "REQUESTER_DEPARTMENT_HEAD" }],
});
before(async () => {
  storage = await mkdtemp(join(tmpdir(), "sdg-ai-workflow-test-"));
  process.env.AI_SECRET_STORAGE_DIR = storage;
  company = await db.cong_ty.create({ data: { ten_cong_ty: "AI Quy trình " + run } });
  department = await db.phong_ban.create({ data: {
    company_id: company.id, ma_phong_ban: "HCNS", ten_phong_ban: "Hành chính nhân sự",
  } });
  const foreign = await db.cong_ty.create({ data: { ten_cong_ty: "Đơn vị kiểm thử khác " + run } });
  const workflow = actions => actions.map(action => ["WORKFLOW", action]);
  admin = await makeAccount("DESIGNER", designerGrants);
  author = await makeAccount("AUTHOR", workflow(["VIEW", "CREATE"]));
  manager = await makeAccount("HEAD", [...workflow(["VIEW", "APPROVE"]), ["SUPPORT_TASK", "VIEW"], ["SUPPORT_TASK", "EXECUTE"]]);
  reader = await makeAccount("READER", workflow(["VIEW"]));
  noRights = await makeAccount("DEFAULT_AI", []);
  other = await makeAccount("FOREIGN", designerGrants, foreign.id);
  await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: manager.employee_id } });
  for (const companyId of [company.id, foreign.id]) {
    await db.ket_noi_ai.create({ data: {
      company_id: companyId, ten_ket_noi: "Mock Workflow", la_mac_dinh: true, model_mac_dinh: "fake-workflow",
      tham_chieu_bi_mat: await storeAiSecret(companyId, "sk-test-workflow-secret-0000"), hau_to_khoa: "0000",
    } });
  }
  global.fetch = async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    return Response.json({ status: "completed", output: [transport(JSON.parse(options.body))], usage: { input_tokens: 10, output_tokens: 2 } });
  };
});
after(async () => {
  global.fetch = originalFetch;
  if (originalStorage === undefined) delete process.env.AI_SECRET_STORAGE_DIR;
  else process.env.AI_SECRET_STORAGE_DIR = originalStorage;
  if (storage) await rm(storage, { recursive: true, force: true });
  await db.$disconnect();
});

test("chat designs and publishes a template, drafts a record, submits and completes the assigned approval only after confirmation", async () => {
  const input = templateInput("TAXI");
  const design = await nextTurn(admin, "prepare_workflow_template", input);
  assert.equal(await db.mau_quy_trinh.count({ where: { company_id: company.id } }), 0);
  assert(ok(await history(admin, design)).messages.at(-1).workflowProposal);
  assert.equal((await confirm(other, design)).success, false);
  assert.equal((await confirm(author, design)).success, false);
  const [first, repeated] = await Promise.all([confirm(admin, design), confirm(admin, design)]);
  assert.equal(ok(first).id, ok(repeated).id);
  const templateId = first.id;
  const storedTemplate = () => db.mau_quy_trinh.findUniqueOrThrow({ where: { id: templateId } });
  assert.equal((await storedTemplate()).trang_thai, "DRAFT");
  assert(ok(await history(admin, design)).messages.at(-1).workflowResult);
  assert.equal(await db.mau_quy_trinh.count({ where: { company_id: company.id } }), 1);
  await nextTurn(author, "search_workflow_templates", { search: input.name }, {
    inspect: result => assert.equal(result.rows.length, 0),
  });
  const publish = await nextTurn(admin, "prepare_workflow_publication", { id: templateId }, {
    conversationId: design.conversationId, inspectInput: input => {
      const context = JSON.stringify(input);
      assert(context.includes("workflowResult") && context.includes("Đã lưu mẫu quy trình"));
    },
  });
  assert.equal((await storedTemplate()).trang_thai, "DRAFT");
  ok(await confirm(admin, publish));
  assert.equal((await storedTemplate()).trang_thai, "PUBLISHED");
  await nextTurn(author, "search_workflow_templates", { search: input.name }, {
    job: "LOOKUP", inspect: result => assert(result.rows.some(row => row.id === templateId)),
  });
  const draft = await nextTurn(author, "prepare_workflow_record", {
    templateId, title: "Taxi công tác thứ hai", content: "07:30 từ văn phòng đi công tác",
  });
  assert.equal(await db.ho_so_quy_trinh.count({ where: { company_id: company.id } }), 0);
  const [saved, replay] = await Promise.all([confirm(author, draft), confirm(author, draft)]);
  const id = ok(saved).id;
  assert.equal(ok(replay).id, id);
  const record = () => db.ho_so_quy_trinh.findUniqueOrThrow({ where: { id } });
  assert.equal((await record()).trang_thai, "DRAFT");
  let version;
  await nextTurn(author, "get_workflow_record", { id }, { inspect: result => { version = result.version; } });
  const updated = { id, version, templateId, title: "Taxi công tác sáng", content: "08:30 sau khi đổi giờ" };
  const edit = await nextTurn(author, "prepare_workflow_record", updated, { conversationId: draft.conversationId });
  const stale = await nextTurn(author, "prepare_workflow_record", { ...updated, content: "Dữ liệu cũ" });
  assert.equal(ok(await confirm(author, edit)).id, id);
  assert.equal((await confirm(author, stale)).success, false);
  assert.equal((await record()).noi_dung, updated.content);
  assert.equal(await db.ho_so_quy_trinh.count({ where: { company_id: company.id } }), 1);
  const submit = await nextTurn(author, "prepare_workflow_action", { id, command: "SUBMIT" });
  assert.equal(await db.thong_bao_cong_viec.count({ where: { ho_so_quy_trinh_id: id } }), 0);
  ok(await confirm(author, submit));
  assert.equal(await db.thong_bao_cong_viec.count({ where: { ho_so_quy_trinh_id: id, tai_khoan_nhan_id: manager.id } }), 1);
  const current = await storedTemplate();
  const replacement = ok(await as(admin, () => changeWorkflowTemplate({ id: templateId, version: current.updated_at.toISOString(), command: "COPY" })));
  ok(await confirm(admin, await nextTurn(admin, "prepare_workflow_publication", { id: replacement.id })));
  assert.equal((await storedTemplate()).trang_thai, "RETIRED");
  ok(await history(author, draft));
  await nextTurn(author, "get_workflow_record", { id }, { conversationId: draft.conversationId, inspect: result => {
    assert.equal(result.content, updated.content);
    assert.equal(result.templateId, templateId);
    assert.deepEqual(result.history.slice(0, 3).map(event => event.action), ["DRAFT_CREATED", "DRAFT_UPDATED", "SUBMITTED"]);
  } });
  await nextTurn(manager, "search_workflow_records", { scope: "assigned", search: "Taxi công tác" }, {
    inspect: result => assert(result.rows.some(row => row.id === id)),
  });
  for (const outsider of [reader, other]) {
    await nextTurn(outsider, "get_workflow_record", { id }, { inspect: result => {
      assert(result.error);
      assert(!JSON.stringify(result).includes(updated.content));
    } });
  }
  let action;
  await nextTurn(manager, "get_workflow_record", { id }, { inspect: result => {
    action = result.availableActions.find(option => option.command === "FOLLOW_EDGE" || option.command === "APPROVE");
    assert(action);
  } });
  const decision = await nextTurn(manager, "prepare_workflow_action", {
    id, command: action.command, stepId: action.stepId, ...(action.edgeId && { edgeId: action.edgeId }),
  });
  assert.notEqual((await record()).trang_thai, "COMPLETED");
  ok(await confirm(manager, decision));
  assert.equal((await record()).trang_thai, "COMPLETED");
});

test("tool exposure and confirmation follow the current workflow role, including revocation and read-only chat jobs", async () => {
  const input = templateInput("REVOKE");
  await nextTurn(noRights, "search_workflow_templates", {}, { allow: false });
  await nextTurn(author, "prepare_workflow_template", input, { allow: false });
  await nextTurn(admin, "prepare_workflow_template", input, { job: "LOOKUP", allow: false });
  const proposal = await nextTurn(admin, "prepare_workflow_template", input);
  const grant = await db.vai_tro_quyen.findFirstOrThrow({ where: {
    vai_tro: { company_id: company.id, ma_vai_tro: "DESIGNER" }, quyen: { phan_he: "ROLES", hanh_dong: "MANAGE" },
  } });
  try {
    await db.vai_tro_quyen.delete({ where: { role_id_permission_id: { role_id: grant.role_id, permission_id: grant.permission_id } } });
    assert.equal((await confirm(admin, proposal)).success, false);
    assert.equal((await history(admin, proposal)).success, false);
    assert.equal(await db.mau_quy_trinh.count({ where: { company_id: company.id, ma: input.code } }), 0);
    await nextTurn(admin, "prepare_workflow_template", input, { allow: false });
  } finally {
    await db.vai_tro_quyen.create({ data: grant });
  }
  ok(await confirm(admin, proposal));
});

test("template department is optional, tenant-scoped and carried into a new draft revision", async () => {
  const legacy = templateInput("OWNER");
  legacy.steps = legacy.steps.map(step => ({ ...step, instructions: "", employeeId: null }));
  const input = { ...legacy, ownerDepartmentId: department.id };
  const foreign = await db.phong_ban.create({ data: {
    company_id: other.company_id, ma_phong_ban: "FOREIGN", ten_phong_ban: "Phòng khác công ty",
  } });
  assert.equal((await as(admin, () => saveWorkflowTemplate({ ...input, ownerDepartmentId: foreign.id }))).success, false);
  const { id } = ok(await as(admin, () => saveWorkflowTemplate(input)));
  const stored = rowId => db.mau_quy_trinh.findUniqueOrThrow({ where: { id: rowId } });
  const versionOf = async rowId => (await stored(rowId)).updated_at.toISOString();
  const workspace = ok(await as(admin, getWorkflowWorkspace));
  assert(workspace.departments.some(d => d.id === department.id));
  assert(!workspace.departments.some(d => d.id === foreign.id));
  assert.equal(workspace.templates.find(t => t.id === id).ownerDepartmentName, department.ten_phong_ban);

  // Older callers submit the template fields they know.
  const legacyInput = { ...legacy, id, version: await versionOf(id) };
  ok(await as(admin, () => saveWorkflowTemplate(legacyInput)));
  assert.equal((await stored(id)).phong_chu_quan_id, department.id);
  const publish = { id, version: await versionOf(id), command: "PUBLISH" };
  ok(await as(admin, () => changeWorkflowTemplate(publish)));
  const published = { ...input, id, version: await versionOf(id) };
  assert.equal((await as(admin, () => saveWorkflowTemplate({ ...published, ownerDepartmentId: null }))).success, false);
  const copy = ok(await as(admin, () => changeWorkflowTemplate({ id, version: published.version, command: "COPY" })));
  assert.equal((await stored(copy.id)).phong_chu_quan_id, department.id);
  const draft = { ...input, id: copy.id, version: await versionOf(copy.id), ownerDepartmentId: null };
  ok(await as(admin, () => saveWorkflowTemplate(draft)));
  assert.equal((await stored(copy.id)).phong_chu_quan_id, null);
  assert.equal((await stored(id)).phong_chu_quan_id, department.id);
});

test("archived proposals require restoration, and competing template edits preserve the confirmed version", async () => {
  const editor = await makeAccount("EDITOR", designerGrants);
  const input = templateInput("EDIT");
  const design = await nextTurn(editor, "prepare_workflow_template", input);
  const archive = archived => as(editor, () => archiveAiChat({ id: design.conversationId, archived }));
  ok(await archive(true));
  assert.equal((await confirm(editor, design)).success, false);
  assert.equal(await db.mau_quy_trinh.count({ where: { company_id: company.id, ma: input.code } }), 0);
  ok(await archive(false));
  const { id } = ok(await confirm(editor, design));
  let version;
  await nextTurn(editor, "get_workflow_template", { id }, { inspect: result => {
    assert.equal(result.name, input.name);
    version = result.version;
  } });
  const both = { ...input, id, version };
  const first = await nextTurn(editor, "prepare_workflow_template", { ...both, name: "Đã xác nhận phiên bản mới" });
  const stale = await nextTurn(editor, "prepare_workflow_template", { ...both, name: "Phiên bản cũ" });
  ok(await confirm(editor, first));
  assert.equal((await confirm(editor, stale)).success, false);
  const row = await db.mau_quy_trinh.findUniqueOrThrow({ where: { id } });
  assert.equal(row.ten, "Đã xác nhận phiên bản mới");
  assert.equal(row.trang_thai, "DRAFT");
});

test("AI edits retain hand-placed nodes in the preview and the saved draft", async () => {
  const editor = await makeAccount("LAYOUT_EDITOR", designerGrants);
  const input = { code: "CHAT_LAYOUT", name: "Xử lý công văn", description: "" };
  const edge = (from, to) => ({ id: from + "-" + to, from, to, label: "" });
  const diagram = {
    nodes: [
      { id: "start", kind: "START", name: "Bắt đầu" },
      { id: "receive", kind: "TASK", name: "Tiếp nhận", assignment: "REQUESTER" },
      { id: "end", kind: "END", name: "Hoàn tất" },
    ],
    edges: [edge("start", "receive"), edge("receive", "end")],
  };
  const { id } = ok(await confirm(editor, await nextTurn(editor, "prepare_workflow_template", { ...input, diagram })));
  const stored = () => db.mau_quy_trinh.findUniqueOrThrow({ where: { id } });
  const first = await stored();
  assert.equal(first.so_do.orientation, "vertical");
  assert(first.so_do.nodes[0].y < first.so_do.nodes[1].y);
  const nodes = first.so_do.nodes.map((node, index) => ({ ...node, x: 750 + index * 11, y: 320 + index * 360 }));
  const fields = [{ key: "so_van_ban", label: "Số văn bản", type: "text", required: true }];
  nodes.find(node => node.id === "receive").formFields = fields;
  nodes.find(node => node.id === "receive").qrSignature = true;
  const positions = graph => graph.nodes.filter(node => node.id !== "check").map(({ id, x, y }) => ({ id, x, y }));
  ok(await as(editor, () => saveWorkflowTemplate({ ...input, id, version: first.updated_at.toISOString(), diagram: { ...first.so_do, returnRouting: "near-branch", nodes } })));
  async function edit(design) {
    const version = (await stored()).updated_at.toISOString();
    const turn = await nextTurn(editor, "prepare_workflow_template", { ...input, id, version, diagram: design });
    const preview = ok(await history(editor, turn)).messages.at(-1).workflowProposal.values.diagram;
    assert.equal(preview.returnRouting, "near-branch");
    assert.deepEqual(positions(preview), positions({ nodes }));
    assert.deepEqual(preview.nodes.find(node => node.id === "receive").formFields, fields);
    assert.equal(preview.nodes.find(node => node.id === "receive").qrSignature, design.nodes.find(node => node.id === "receive").qrSignature ?? true);
    ok(await confirm(editor, turn));
    const saved = await stored();
    assert.deepEqual(saved.so_do, preview);
    return preview;
  }
  diagram.nodes[1].name = "Tiếp nhận công văn";
  assert.equal((await edit(diagram)).nodes[1].name, diagram.nodes[1].name);
  diagram.nodes.push({ id: "check", kind: "TASK", name: "Đối chiếu", assignment: "REQUESTER" });
  diagram.edges = [edge("start", "receive"), edge("receive", "check"), edge("check", "end")];
  const inserted = (await edit(diagram)).nodes.find(node => node.id === "check");
  assert(inserted.y > nodes[1].y && inserted.y < nodes[2].y);
  diagram.nodes[1].qrSignature = false;
  assert.equal((await edit(diagram)).nodes[1].qrSignature, false);
});

test("an assigned requester sees their approval on the dashboard and explicitly signs the QR decision in chat", async () => {
  const designer = await makeAccount("SELF_APPROVAL_DESIGNER", designerGrants);
  const approver = await makeAccount("REQUESTER_APPROVER", [
    ["WORKFLOW", "VIEW"], ["WORKFLOW", "CREATE"], ["WORKFLOW", "APPROVE"],
  ]);
  const input = templateInput("REQUESTER_APPROVER");
  input.steps[0].assignment = "REQUESTER";
  input.steps[0].qrSignature = true;
  const { id: templateId } = ok(await confirm(designer, await nextTurn(designer, "prepare_workflow_template", input)));
  ok(await confirm(designer, await nextTurn(designer, "prepare_workflow_publication", { id: templateId })));
  const { id } = ok(await confirm(approver, await nextTurn(approver, "prepare_workflow_record", {
    templateId, title: "Đề xuất đi công tác", content: "Xác nhận theo mẫu",
  })));
  ok(await confirm(approver, await nextTurn(approver, "prepare_workflow_action", { id, command: "SUBMIT" })));
  const actionable = () => as(approver, async () => getDashboardInbox(await getSession(), "actionable"));
  const inbox = await actionable();
  assert.equal(inbox.total, 1);
  const ownRow = inbox.rows.find(row => row.kind === "workflow" && row.id === id);
  assert.deepEqual(ownRow?.steps, ["Tôi cần duyệt · Duyệt chuyến đi"]);
  let decision;
  await nextTurn(approver, "get_workflow_record", { id }, { inspect: result => {
    decision = result.availableActions.find(option => option.label === "Ký xác nhận · Duyệt");
    assert(decision);
  } });
  const proposal = await nextTurn(approver, "prepare_workflow_action", {
    id, command: decision.command, stepId: decision.stepId, edgeId: decision.edgeId,
  });
  const record = () => db.ho_so_quy_trinh.findUniqueOrThrow({ where: { id } });
  const signatures = () => db.lich_su_quy_trinh.findMany({ where: { ho_so_quy_trinh_id: id,
    hanh_dong: "EDGE_FOLLOWED", chi_tiet: { path: ["qrSignature"], equals: true } } });
  const card = ok(await history(approver, proposal)).messages.at(-1).workflowProposal;
  assert.equal(card.actionLabel, decision.label);
  assert.equal(card.values.qrSignatureConfirmed, true);
  assert.equal((await record()).trang_thai, "IN_PROGRESS");
  assert.deepEqual(await signatures(), []);
  (await Promise.all([confirm(approver, proposal), confirm(approver, proposal)])).forEach(ok);
  assert.deepEqual((await signatures()).map(e => [e.nhan_su_thao_tac_id, e.tai_khoan_thao_tac_id]), [[approver.employee_id, approver.id]]);
  await nextTurn(approver, "get_workflow_record", { id }, { job: "LOOKUP", inspect: result => {
    assert.deepEqual(result.history.filter(e => e.qrSignature).map(e => [e.actor, e.stepName]),
      [[approver.ten_hien_thi, input.steps[0].name]]);
  } });
  assert.equal((await record()).trang_thai, "COMPLETED");
  assert.equal((await actionable()).total, 0);
});

test("invalid assignments and graphs never produce a confirmable proposal", async () => {
  const designer = await makeAccount("INVALID_DESIGN", designerGrants);
  const input = templateInput("INVALID");
  for (const invalid of [
    { ...input, steps: [{ name: "Thiếu người duyệt", kind: "APPROVAL", assignment: "SPECIFIC_EMPLOYEE" }] },
    { ...input, steps: [{ name: "Đích khác công ty", kind: "TASK", assignment: "SPECIFIC_EMPLOYEE", employeeId: other.employee_id }] },
    { code: input.code, name: input.name, diagram: { nodes: [
      { id: "start", kind: "START", name: "Bắt đầu" },
      { id: "task", kind: "TASK", name: "Xử lý", assignment: "REQUESTER" },
      { id: "end", kind: "END", name: "Xong" },
    ], edges: [{ id: "bad", from: "start", to: "missing", label: "" }] } },
  ]) {
    const turn = await nextTurn(designer, "prepare_workflow_template", invalid, { inspect: result => assert(result.error) });
    assert.equal(ok(await history(designer, turn)).messages.at(-1).workflowProposal, undefined);
    assert.equal((await confirm(designer, turn)).success, false);
  }
  assert.equal(await db.mau_quy_trinh.count({ where: { company_id: company.id, ma: input.code } }), 0);
});

test("workflow assignees resolve the designated department head, subject to the selected step permission", async () => {
  const sales = await db.phong_ban.create({ data: {
    company_id: company.id, ma_phong_ban: "KD", ten_phong_ban: "Kinh doanh",
  } });
  const namesake = await makeAccount("OTHER_HEAD", [["WORKFLOW", "VIEW"], ["WORKFLOW", "APPROVE"]]);
  await db.nhan_su.update({ where: { id: namesake.employee_id }, data: {
    department_id: sales.id, chuc_vu: "Trưởng phòng HCNS",
  } });
  const lookup = (args, ids) => nextTurn(admin, "lookup_workflow_assignees", args, {
    inspect: result => assert.deepEqual(result.rows.map(person => person.id), ids),
  });
  await lookup({ kind: "APPROVAL", search: "trưởng phòng HCNS" }, [manager.employee_id]);
  await lookup({ kind: "APPROVAL", search: "HCNS", departmentHeadOnly: true }, [manager.employee_id]);
  await lookup({ kind: "TASK", search: "trưởng phòng HCNS" }, []);
  await lookup({ kind: "APPROVAL", search: "trưởng phòng KD" }, []);
});

test("selecting a workflow assignee keeps the turn in workflow; a later explicit support request can open its own draft", async () => {
  const designer = await makeAccount("WORKFLOW_AND_SUPPORT", [...designerGrants, ["SUPPORT_TASK", "VIEW"], ["SUPPORT_TASK", "CREATE"]]);
  const ticket = {
    title: "Kiểm tra máy in", description: "Nhờ hỗ trợ kiểm tra máy in",
    targetType: "CA_NHAN", targetId: manager.employee_id, acceptance: "KHONG_CAN",
  };
  const requestId = randomUUID();
  const calls = [];
  transport = body => {
    const tools = body.tools.map(tool => tool.name);
    const output = body.input.filter(entry => entry.type === "function_call_output").at(-1);
    calls.push({ tools, output: output && JSON.parse(output.output) });
    switch (calls.length) {
      case 1:
        return functionCall("lookup_workflow_assignees", { kind: "APPROVAL", search: "trưởng phòng HCNS" });
      case 2:
        // Simulate a provider replaying its old choice despite a narrower advertised tool list.
        return functionCall("lookup_support_targets", { kind: "people", search: "HCNS" });
      case 3:
        return functionCall("prepare_support_ticket", ticket);
      case 4:
        return functionCall("prepare_workflow_template", {
          ...templateInput("DEXUAT"), steps: [{
            name: "Duyệt đề xuất", kind: "APPROVAL", assignment: "SPECIFIC_EMPLOYEE", employeeId: manager.employee_id,
          }],
        });
      default:
        assert.fail("Expected a confirmable workflow draft");
    }
  };
  const result = ok(await as(designer, () => askAi({
    requestId, job: "GENERAL", message: "Tạo mẫu đề xuất, bước duyệt giao trưởng phòng HCNS.",
  })));
  assert(calls[0].tools.includes("lookup_workflow_assignees"));
  assert.deepEqual(calls[1].output.rows.map(person => person.id), [manager.employee_id]);
  assert(!calls[1].tools.includes("lookup_support_targets"));
  assert(!calls[1].tools.includes("prepare_support_ticket"));
  assert.equal(calls.length, 4);
  for (const call of calls.slice(2)) assert.match(JSON.stringify(call.output), /quy trình|lookup_workflow_assignees/i);
  assert.equal(result.workflowProposal.kind, "template");
  const conversationId = result.conversationId;
  const last = async () => ok(await history(designer, { conversationId })).messages.at(-1);
  const proposal = await last();
  assert.equal(proposal.workflowProposal.kind, "template");
  assert.equal(proposal.supportTaskDraft, undefined);
  assert.equal(proposal.supportTargets?.length ?? 0, 0);

  await nextTurn(designer, "lookup_support_targets", { kind: "people", search: "HEAD" }, {
    conversationId, message: "Giờ tạo riêng một yêu cầu hỗ trợ máy in, tìm người nhận tên HEAD.",
  });
  const support = await last();
  assert(support.supportTargets.some(person => person.id === manager.employee_id));
  await nextTurn(designer, "prepare_support_ticket", ticket, { conversationId, message: "Soạn yêu cầu hỗ trợ cho HEAD." });
  assert.equal((await last()).supportTaskDraft.values.targetId, manager.employee_id);
  assert.equal(await db.cong_viec_ho_tro.count({ where: { company_id: company.id } }), 0);

  // Re-open a historical mixed reply in either order, without rewriting the source data on read.
  const raw = id => db.tin_nhan_ai.findUniqueOrThrow({ where: { id }, select: { du_lieu_kem_theo: true } }).then(row => row.du_lieu_kem_theo);
  const workflowMetadata = await raw(proposal.id);
  const supportMetadata = await raw(support.id);
  const workflowLookup = workflowMetadata.ngu_canh.find(trace => trace.tool === "lookup_workflow_assignees");
  assert(workflowLookup);
  const receipt = ok(await confirm(designer, { conversationId, requestId }));
  const savedMetadata = await raw(proposal.id);
  assert.equal(savedMetadata.workflowResult.id, receipt.id);
  for (const oldMetadata of [
    { ...savedMetadata, ngu_canh: [...savedMetadata.ngu_canh, ...supportMetadata.ngu_canh] },
    { ...savedMetadata, ngu_canh: [...supportMetadata.ngu_canh, ...savedMetadata.ngu_canh] },
    { version: 1, ngu_canh: [workflowLookup, ...supportMetadata.ngu_canh] },
  ]) {
    await db.tin_nhan_ai.update({ where: { id: proposal.id }, data: { du_lieu_kem_theo: oldMetadata } });
    const messages = ok(await history(designer, { conversationId })).messages;
    const reopened = messages.find(message => message.id === proposal.id);
    assert.equal(reopened.supportTargets?.length ?? 0, 0);
    assert.equal(reopened.workflowProposal?.kind, oldMetadata.workflowProposal?.kind);
    assert.deepEqual(reopened.workflowResult, oldMetadata.workflowResult);
    assert(messages.find(message => message.id === support.id).supportTargets.length > 0);
    assert.deepEqual(await raw(proposal.id), oldMetadata);
  }
});

test("parallel proposals bind to distinct assigned steps; accepting a branch leaves the other prepared decision valid", async () => {
  const designer = await makeAccount("PARALLEL_DESIGN", designerGrants);
  const workerGrants = [["WORKFLOW", "VIEW"], ["WORKFLOW", "EXECUTE"]];
  const first = await makeAccount("FIRST_BRANCH", workerGrants);
  const second = await makeAccount("SECOND_BRANCH", workerGrants);
  const staff = await makeAccount("PARALLEL_AUTHOR", [["WORKFLOW", "VIEW"], ["WORKFLOW", "CREATE"]]);
  const diagram = {
    nodes: [
      { id: "start", kind: "START", name: "Bắt đầu" },
      { id: "split", kind: "PARALLEL_SPLIT", name: "Phân công", joinId: "join" },
      { id: "first", kind: "TASK", name: "Kiểm tra xe", assignment: "SPECIFIC_EMPLOYEE", employeeId: first.employee_id },
      { id: "second", kind: "TASK", name: "Kiểm tra lịch", assignment: "SPECIFIC_EMPLOYEE", employeeId: second.employee_id },
      { id: "join", kind: "PARALLEL_JOIN", name: "Đợi đủ" },
      { id: "end", kind: "END", name: "Hoàn tất" },
    ],
    edges: [["start", "split"], ["split", "first"], ["split", "second"], ["first", "join"], ["second", "join"], ["join", "end"]]
      .map(([from, to]) => ({ id: from + "-" + to, from, to, label: to })),
  };
  const design = await nextTurn(designer, "prepare_workflow_template", { code: "CHAT_PARALLEL", name: "Kiểm tra song song", diagram });
  const templateId = ok(await confirm(designer, design)).id;
  ok(await confirm(designer, await nextTurn(designer, "prepare_workflow_publication", { id: templateId })));
  const draft = await nextTurn(staff, "prepare_workflow_record", { templateId, title: "Chuyến taxi", content: "Hai nhánh kiểm tra" });
  const id = ok(await confirm(staff, draft)).id;
  ok(await confirm(staff, await nextTurn(staff, "prepare_workflow_action", { id, command: "SUBMIT" })));
  async function decision(person, edgeId) {
    let stepId;
    await nextTurn(person, "get_workflow_record", { id }, { inspect: result => {
      const choices = result.availableActions.filter(option => option.command === "FOLLOW_EDGE");
      assert.deepEqual(choices.map(option => option.edgeId), [edgeId]);
      stepId = choices[0].stepId;
    } });
    return nextTurn(person, "prepare_workflow_action", { id, command: "FOLLOW_EDGE", stepId, edgeId });
  }
  const branch1 = await decision(first, "first-join");
  const branch2 = await decision(second, "second-join");
  ok(await confirm(first, branch1));
  const state = () => db.ho_so_quy_trinh.findUniqueOrThrow({ where: { id } });
  assert.equal((await state()).trang_thai, "IN_PROGRESS");
  ok(await confirm(second, branch2));
  assert.equal((await state()).trang_thai, "COMPLETED");
  assert.equal(await db.lich_su_quy_trinh.count({ where: { ho_so_quy_trinh_id: id, hanh_dong: "PARALLEL_JOINED" } }), 1);
});
