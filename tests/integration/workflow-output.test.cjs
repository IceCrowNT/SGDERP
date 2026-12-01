/* eslint-disable @typescript-eslint/no-require-imports -- Real DB/session and Next handlers with a local request context. */
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID, createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const JSZip = require("jszip");
const { Document, Packer, Paragraph, Table, TableCell, TableRow } = require("docx");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_assets_test_\d+$/);
const context = new AsyncLocalStorage();
const origin = "https://erp-test.example:8543";
const headers = new Headers({ host: new URL(origin).host, origin, referer: origin + "/workflows" });
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return {
    cookies: async () => ({ get: () => context.getStore() ? { value: context.getStore() } : undefined }),
    headers: async () => headers,
  };
  if (name === "next/cache") return { revalidatePath() {} };
  return load.call(this, name, ...args);
};

const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const workflow = require("../../src/actions/workflow.ts");
const storage = require("../../src/lib/workflow-document-storage.ts");
const { diagramFromSteps } = require("../../src/lib/workflow-diagram.ts");
const { GET } = require("../../src/app/api/workflows/[id]/output/route.ts");
const { GET: getPreview } = require("../../src/app/api/workflows/[id]/output/preview/route.ts");

async function as(user, fn) {
  const token = user && await createSessionToken({
    userId: user.id, companyId: user.company_id, sessionVersion: user.phien_ban_dang_nhap,
  });
  return context.run(token, fn);
}
function ok(response) {
  assert.equal(response.success, true, JSON.stringify(response));
  return response;
}
async function testTemplate() {
  if (process.env.WORKFLOW_TEST_FORM_PATH) return fs.readFile(process.env.WORKFLOW_TEST_FORM_PATH);
  const field = key => new Paragraph("{{" + key + "}}");
  const body = ["ten_quy_trinh", "ma_ho_so", "ngay_lap", "nguoi_lap", "phong_ban", "trang_thai",
    "ngay_xuat", "tieu_de", "noi_dung", "ket_qua_ho_so"].map(field);
  const cells = ["buoc_xu_ly", "nguoi_xu_ly", "thoi_diem", "ket_qua_buoc"].map(key =>
    new TableCell({ children: [field(key)] }));
  body.push(new Table({ rows: [new TableRow({ children: cells })] }));
  return Packer.toBuffer(new Document({ sections: [{ children: body }] }));
}

let company, requester, processor, manager, outsider, foreign, graphId, legacyId, directory;
const previous = process.env.WORKFLOW_DOCUMENT_STORAGE_DIR;
before(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "sgd-workflow-output-"));
  process.env.WORKFLOW_DOCUMENT_STORAGE_DIR = directory;
  const suffix = randomUUID().slice(0, 8);
  company = await db.cong_ty.create({ data: { ten_cong_ty: "Output test " + suffix } });
  const department = await db.phong_ban.create({ data: {
    company_id: company.id, ma_phong_ban: "TEST", ten_phong_ban: "Phòng thử đầu ra",
  } });
  async function account(name, permissions, tenant = company.id) {
    const employee = await db.nhan_su.create({ data: {
      company_id: tenant, department_id: tenant === company.id ? department.id : null,
      ho_ten: name, tinh_trang_lam_viec: "ACTIVE",
    } });
    const grants = await db.quyen.findMany({ where: { OR: permissions.map(pair => {
      const [phan_he, hanh_dong] = pair.split(":");
      return { phan_he, hanh_dong };
    }) } });
    assert.equal(grants.length, permissions.length);
    const role = await db.vai_tro.create({ data: {
      company_id: tenant, ma_vai_tro: name, ten_vai_tro: name,
      danh_sach_quyen: { create: grants.map(grant => ({ permission_id: grant.id })) },
    } });
    return db.tai_khoan.create({ data: {
      company_id: tenant, employee_id: employee.id, ten_dang_nhap: suffix + "-" + name,
      ten_hien_thi: name, mat_khau_bam: "disabled", danh_sach_vai_tro: { create: { role_id: role.id } },
    } });
  }
  manager = await account("manager", ["WORKFLOW:VIEW", "WORKFLOW:MANAGE", "ROLES:MANAGE", "ACCOUNTS:MANAGE"]);
  processor = await account("processor", ["WORKFLOW:VIEW", "WORKFLOW:EXECUTE"]);
  requester = await account("requester", ["WORKFLOW:VIEW", "WORKFLOW:CREATE"]);
  outsider = await account("outsider", ["WORKFLOW:VIEW"]);
  const other = await db.cong_ty.create({ data: { ten_cong_ty: "Foreign test " + suffix } });
  foreign = await account("foreign-manager", ["WORKFLOW:MANAGE", "WORKFLOW:VIEW"], other.id);

  const steps = [{ name: "Xác nhận bàn giao", instructions: "", kind: "TASK", assignment: "SPECIFIC_EMPLOYEE", employeeId: processor.employee_id }];
  const diagram = diagramFromSteps(steps);
  diagram.nodes[2].name = "Hồ sơ đã bàn giao";
  diagram.nodes[2].output = "Đơn vị nhận đã xác nhận.";
  diagram.edges[1].label = "Xác nhận giao";
  diagram.edges[1].requiredNoteLabel = "Biên nhận";
  async function published(code, config) {
    const { id } = ok(await as(manager, () => workflow.saveWorkflowTemplate({ code, name: "Mẫu " + code, description: "", ...config })));
    const t = await db.mau_quy_trinh.findUniqueOrThrow({ where: { id } });
    ok(await as(manager, () => workflow.changeWorkflowTemplate({ id, version: t.updated_at.toISOString(), command: "PUBLISH" })));
    return id;
  }
  graphId = await published("TEST_GRAPH", { diagram });
  legacyId = await published("TEST_LEGACY", { steps });

  const form = await testTemplate();
  await storage.installWorkflowOutputTemplate({
    companyId: company.id, sourceId: 1, sourceVersionId: null, fileName: "Phieu-ho-so-quy-trinh.docx",
    size: form.length, sha256: createHash("sha256").update(form).digest("hex"),
  }, form);
});
after(async () => {
  await db.$disconnect();
  if (previous === undefined) delete process.env.WORKFLOW_DOCUMENT_STORAGE_DIR;
  else process.env.WORKFLOW_DOCUMENT_STORAGE_DIR = previous;
  if (directory) await fs.rm(directory, { recursive: true, force: true });
});

const record = async id => ok(await as(requester, () => workflow.getWorkflowDetail(id))).record;
const download = (id, actor) => as(actor, () =>
  GET(new Request(origin + "/api/workflows/" + id + "/output", { headers }), { params: Promise.resolve({ id: String(id) }) }));
const preview = (id, actor) => as(actor, () =>
  getPreview(new Request(origin + "/api/workflows/" + id + "/output/preview", { headers }), { params: Promise.resolve({ id: String(id) }) }));
async function begin(templateId) {
  const draft = ok(await as(requester, () => workflow.saveWorkflowDraft({
    templateId, title: "Đề nghị xuất phiếu", content: "Giao vào thứ Sáu",
  })));
  assert.equal((await download(draft.id, requester)).status, 409);
  assert.equal((await preview(draft.id, requester)).status, 409);
  const r = await record(draft.id);
  ok(await as(requester, () => workflow.actOnWorkflow({ id: r.id, version: r.version, command: "SUBMIT", reason: "" })));
  assert.equal((await download(r.id, processor)).status, 409);
  assert.equal((await preview(r.id, processor)).status, 409);
  assert.equal(await storage.hasWorkflowOutput(company.id, r.id), false);
  return r.id;
}
async function finish(id, graph) {
  const r = await record(id);
  return ok(await as(processor, () => workflow.actOnWorkflow({
    id, version: r.version, stepId: r.steps[0].id, reason: "BIEN-NHAN-104",
    ...(graph ? { command: "FOLLOW_EDGE", edgeId: "edge-1" } : { command: "COMPLETE" }),
  })));
}

test("completing either a diagram or a legacy template already stores a populated Word file before the first download", async () => {
  for (const template of [graphId, legacyId]) {
    const id = await begin(template);
    await finish(id, template === graphId);
    const saved = await storage.readWorkflowOutput(company.id, id);
    assert.ok(saved, "The action itself must generate the file.");
    const r = await record(id);
    assert.equal(r.status, "COMPLETED");
    const archive = await JSZip.loadAsync(saved);
    const xml = await archive.file("word/document.xml").async("string");
    if (process.env.WORKFLOW_TEST_FORM_PATH) {
      const sharp = require("sharp");
      const jsQR = require("jsqr");
      let destination;
      for (const file of archive.file(/^word\/media\/.*\.png$/)) {
        const image = await file.async("nodebuffer");
        const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        destination = jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data;
        if (destination) break;
      }
      assert.equal(destination, origin + "/workflows/" + id);
    }
    for (const text of [r.code, "Đề nghị xuất phiếu", "Giao vào thứ Sáu", "Xác nhận bàn giao", "BIEN-NHAN-104", "processor"]) {
      assert.ok(xml.includes(text), text);
    }
    if (template === graphId) {
      assert.ok(xml.includes("Đơn vị nhận đã xác nhận."));
      assert.ok(xml.includes("Biên nhận"));
    }
    for (const account of [requester, processor, manager]) {
      const response = await download(id, account);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("Cache-Control"), "private, no-store");
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), saved);
    }
    for (const account of [null, outsider, foreign]) {
      const denied = await download(id, account);
      assert.equal(denied.status, 404);
    }
  }
});

test("the private inline PDF prints the archived Word and rechecks access on cached previews", async () => {
  const id = await begin(graphId);
  await finish(id, true);
  const { code } = await record(id);
  const word = await storage.readWorkflowOutput(company.id, id);
  assert.ok(word);

  // Opening an already-issued form must still work when its original blank template is unavailable.
  const template = path.join(directory, String(company.id), "template");
  await fs.rename(template, template + "-hidden");
  try {
    const response = await preview(id, requester);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/pdf");
    const disposition = response.headers.get("content-disposition");
    assert.match(disposition, /^inline;/);
    assert.ok(decodeURIComponent(disposition).includes(code));
    assert.match(disposition, /\.pdf$/i);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const pdf = Buffer.from(await response.arrayBuffer());
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = getDocument({ data: new Uint8Array(pdf), isEvalSupported: false });
    try {
      const document = await task.promise;
      const text = [];
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        text.push(...content.items.map(item => item.str));
      }
      const printed = text.join("").replace(/\s+/g, "");
      assert.ok(printed.includes(code));
      assert.ok(printed.includes("BIEN-NHAN-104"));
    } finally {
      await task.destroy();
    }
    for (const actor of [null, outsider, foreign]) {
      const denied = await preview(id, actor);
      assert.equal(denied.status, 404);
      assert.equal(denied.headers.get("cache-control"), "private, no-store");
    }
    const repeat = await preview(id, processor);
    assert.equal(repeat.status, 200);
    assert.deepEqual(Buffer.from(await repeat.arrayBuffer()), pdf);
    const original = await download(id, requester);
    assert.match(original.headers.get("content-disposition"), /^attachment;/);
    assert.deepEqual(Buffer.from(await original.arrayBuffer()), word);
  } finally {
    await fs.rename(template + "-hidden", template);
  }
});

test("a temporary disk error leaves the workflow complete; two authorized downloads repair it once", async () => {
  const id = await begin(graphId);
  const outputDirectory = path.join(directory, String(company.id), "outputs");
  const backup = outputDirectory + "-before";
  await fs.mkdir(outputDirectory, { recursive: true });
  await fs.rename(outputDirectory, backup);
  let fault;
  try {
    await fs.writeFile(outputDirectory, "simulate unavailable directory");
    fault = await finish(id, true);
    assert.equal((await download(id, requester)).status, 503);
  } finally {
    await fs.rm(outputDirectory, { force: true });
    await fs.rename(backup, outputDirectory);
  }
  assert.match(fault.message, /phiếu/i);
  assert.equal((await record(id)).status, "COMPLETED");
  assert.equal(await storage.hasWorkflowOutput(company.id, id), false);
  assert.equal((await download(id, outsider)).status, 404);
  assert.equal(await storage.hasWorkflowOutput(company.id, id), false);
  const downloads = await Promise.all([download(id, requester), download(id, processor)]);
  const stored = await storage.readWorkflowOutput(company.id, id);
  assert.ok(stored);
  for (const response of downloads) {
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), stored);
  }
});

test("installer validates the form fields before publishing and accepts a renamed, compatible DOCX", async () => {
  const execute = require("node:util").promisify(require("node:child_process").execFile);
  const sharedFiles = path.join(directory, "test-source");
  await fs.mkdir(sharedFiles, { mode: 0o700 });
  const companyId = foreign.company_id;
  await db.khu_vuc_tai_lieu.createMany({ data: [{ company_id: companyId, ma: "chung" }], skipDuplicates: true });

  async function shared(name, bytes) {
    const key = randomUUID();
    await fs.writeFile(path.join(sharedFiles, key), bytes, { mode: 0o600 });
    return db.tai_lieu.create({ data: {
      company_id: companyId, nguoi_tao_id: foreign.id, ten: name, ten_tep_goc: name, khu_vuc: "chung",
      khoa_luu_tru: key, ma_yeu_cau: randomUUID(), kich_thuoc: bytes.length,
      loai_mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sha256: createHash("sha256").update(bytes).digest("hex"),
    } });
  }
  const install = id => execute(process.execPath, ["--import", "tsx", "scripts/install-workflow-output-template.ts",
    String(companyId), String(id)], { env: { ...process.env, DOCUMENT_STORAGE_DIR: sharedFiles } });
  const incomplete = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("{{ma_ho_so}}")] }] }));
  const wrong = await shared("Phieu-ho-so-quy-trinh.docx", incomplete);
  await assert.rejects(install(wrong.id), /dòng mẫu/);
  assert.equal(await storage.getWorkflowOutputTemplate(companyId), null);

  const compatible = await testTemplate();
  const renamed = await shared("Mẫu đã đổi tên.DOCX", compatible);
  await install(renamed.id);
  const template = await storage.getWorkflowOutputTemplate(companyId);
  assert.equal(template.fileName, renamed.ten_tep_goc);
  assert.equal(template.sourceId, renamed.id);
  assert.deepEqual(await storage.readWorkflowOutputTemplate(companyId), compatible);
  await install(renamed.id);
  assert.deepEqual(await storage.getWorkflowOutputTemplate(companyId), template);
});
