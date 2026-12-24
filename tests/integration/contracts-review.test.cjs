/* eslint-disable @typescript-eslint/no-require-imports -- Chạy Server Actions thật trong DB thử PC01. */
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { AsyncLocalStorage } = require("node:async_hooks");
const { createHash, randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { PDFDocument } = require("pdf-lib");
const { Document, Packer, Paragraph } = require("docx");
const JSZip = require("jszip");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc01_test_\d+$/);
const folder = fs.mkdtempSync(path.resolve("outputs", "pc01-review-"));
process.env.SESSION_SECRET = randomUUID();
process.env.CONTRACT_STORAGE_DIR = folder;
const request = new AsyncLocalStorage();
// Tách phản hồi lưu Word khỏi tác vụ sau phản hồi để thử nhiều lần sửa liên tiếp.
const previewJobs = [];
async function runPreviewJobs() {
  assert.ok(previewJobs.length, "Chưa đăng ký xuất PDF sau khi lưu nháp Word");
  await Promise.all(previewJobs.splice(0).map(job => job()));
}
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return {
    cookies: async () => ({ get: () => ({ value: request.getStore() }) }),
    headers: async () => new Headers({ host: "app.test", origin: "http://app.test" }),
  };
  if (name === "next/cache") return { revalidatePath() {} };
  if (name === "next/server") return { ...load.call(this, name, ...args), after: job => previewJobs.push(job) };
  return load.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { readAccountSession } = require("../../src/lib/account-session.ts");
const { contractVersionName, versionLabel } = require("../../src/lib/contract.ts");
const { loadContractDetail, loadContractRegister } = require("../../src/lib/contract-queries.ts");
const { getDashboardInbox } = require("../../src/lib/dashboard-inbox.ts");
const {
  getNotificationPulse,
  getAccountNotifications,
  markNotificationRead,
} = require("../../src/actions/notification.ts");
const { getDeadlineSettings, saveDeadlineSettings } = require("../../src/actions/contract-deadlines.ts");
const { defaultDeadlineDays, contractDueAt } = require("../../src/lib/contract-deadlines.ts");
const { saveContractDraft } = require("../../src/actions/contract.ts");
const { importContractFile } = require("../../src/actions/contract-files.ts");
const { resolveContractSuggestion } = require("../../src/actions/contract-suggestion.ts");
const { contractOfficeFile } = require("../../src/lib/contract-office.ts");
const { writeContractFile, getContractFilePair, readContractBytes, startContractOfficeLease, releaseContractOfficeLease } = require("../../src/lib/contract-files.ts");
const { GET: download } = require("../../src/app/api/contracts/[contractId]/files/[fileId]/route.ts");
const preview = require("../../src/app/api/contracts/[contractId]/preview/route.ts");
const {
  submitContract,
  reviewContract,
  commentContract,
  assignContractReview,
  negotiateContract,
  decideContractTurn,
} = require("../../src/actions/contract-review.ts");

after(async () => {
  await db.$disconnect();
  fs.rmSync(folder, { recursive: true });
});

async function setup() {
  const { id: company_id } = await db.cong_ty.create({ data: { ten_cong_ty: "Đơn vị thử PC01" } });
  const unit = (name, parent_id) =>
    db.phong_ban.create({ data: { company_id, parent_id, ma_phong_ban: name, ten_phong_ban: name } });
  const dept = await unit("Kinh doanh");
  const team = await unit("Dự án", dept.id);
  async function account(name, org, actions) {
    const grants = await db.quyen.findMany({
      where: { phan_he: "CONTRACT", hanh_dong: { in: actions }, pham_vi: "ALL" },
    });
    assert.equal(grants.length, actions.length);
    const role = await db.vai_tro.create({
      data: {
        company_id,
        ma_vai_tro: randomUUID(),
        ten_vai_tro: randomUUID(),
        danh_sach_quyen: { create: grants.map((g) => ({ permission_id: g.id })) },
      },
    });
    const person = await db.nhan_su.create({
      data: {
        company_id,
        department_id: org.id,
        ho_ten: name,
        tinh_trang_lam_viec: "ACTIVE",
      },
    });
    const row = await db.tai_khoan.create({
      data: {
        company_id,
        employee_id: person.id,
        ten_dang_nhap: randomUUID(),
        ten_hien_thi: name,
        mat_khau_bam: "test-only",
        danh_sach_vai_tro: { create: { role_id: role.id } },
      },
    });
    const session = await readAccountSession(row.id);
    const token = await createSessionToken(session);
    return { id: row.id, role: role.id, employee: person.id, session, as: (fn) => request.run(token, fn) };
  }
  const author = await account("Nam", team, ["CREATE"]);
  const direct = await account("Mai", dept, ["CREATE"]);
  const lead = await account("Linh", team, ["CREATE"]);
  const head = await account("Trung", dept, ["CREATE"]);
  const setManager = (org, manager) =>
    db.phong_ban.update({ where: { id: org.id }, data: { nguoi_phu_trach_id: manager?.employee ?? null } });
  await setManager(team, lead);
  await setManager(dept, head);
  const legal = await account("Minh", dept, ["LEGAL_REVIEW", "LEGAL_ASSIGN"]);
  const second = await account("An", dept, ["LEGAL_REVIEW", "LEGAL_ASSIGN"]);
  const assistant = await account("Bình", dept, ["LEGAL_REVIEW"]);
  const reader = await account("Sơn", team, ["READ_ALL"]);
  return { team, dept, author, direct, lead, head, legal, second, reader, assistant, setManager, account };
}

async function appraisalSetup() {
  const ctx = await setup();
  const chief = await ctx.account("Hoa", ctx.team, ["CHIEF_APPROVE"]);
  const accounting = await ctx.account("Khánh", ctx.dept, ["ACCOUNTING_APPROVE"]);
  return { ...ctx, chief, accounting };
}

const ok = (result) => {
  assert.equal(result.success, true, result.error);
  return result;
};
const fails = (result) => assert.equal(result.success, false);
const blockedByPdf = result => {
  fails(result);
  assert.match(result.error, /PDF/);
};
const fields = {
  title: "Hợp đồng đầu tư",
  type: "",
  number: "",
  partner: "",
  taxCode: "",
  amount: "",
  currency: "",
};
const detail = (actor, id) => loadContractDetail(actor.session, id);
const previewPdf = (actor, h, fileId = h.versions[0].pdfId) => actor.as(() =>
  download(new Request("http://app.test/file?preview=1"), {
    params: Promise.resolve({ contractId: String(h.id), fileId: String(fileId) }),
  }),
);
async function readVersionQr(bytes, pageNumber = 1, corner = "left") {
  const { createCanvas } = require("@napi-rs/canvas");
  const jsQR = require("jsqr");
  const { openPdf } = require("../../src/lib/contract-pdf-suggestion.ts");
  const { task, doc } = await openPdf(bytes);
  try {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 4 });
    const canvas = createCanvas(340, 340);
    const x = corner === "right" ? 340 - viewport.width : 0;
    await page.render({ canvas, viewport, transform: [1, 0, 0, 1, x, 340 - viewport.height] }).promise;
    const { data } = canvas.getContext("2d").getImageData(0, 0, 340, 340);
    return jsQR(data, 340, 340)?.data;
  } finally { await task.destroy(); }
}
const requestPreview = (actor, h, action, origin = "http://localhost") => actor.as(() => {
  const method = action ? "POST" : "GET";
  const url = `http://localhost/api/contracts/${h.id}/preview?fileId=${h.workingFile.id}`;
  const req = new Request(url, { method, ...(action && {
    headers: { origin, host: "localhost", "content-type": "application/json" }, body: JSON.stringify({ action }),
  }) });
  return preview[method](req, { params: Promise.resolve({ contractId: String(h.id) }) });
});
async function checkPreview(actor, h, status, action) {
  const response = await requestPreview(actor, h, action);
  assert.ok(response.ok, `${action ?? "GET"} trả về HTTP ${response.status}`);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const result = await response.json();
  assert.equal(result.status, status);
  return result;
}
const saveDraft = (actor, extra = {}) =>
  actor.as(() => saveContractDraft({ ...fields, requestId: randomUUID(), ...extra }));
const draft = async (actor, extra) => ok(await saveDraft(actor, extra)).id;
const args = (h) => ({
  id: h.id,
  revision: h.revision,
  requestId: randomUUID(),
  legalRecipientCount: h.legalRecipientCount,
});
const send = (actor, h, extra = {}) => actor.as(() => submitContract({ ...args(h), ...extra }));
const decide = (actor, h, decision = "approve", note, extra = {}) =>
  actor.as(() => reviewContract({ ...args(h), nextRecipientCount: h.nextRecipientCount, decision, note, ...extra }));
const assign = (actor, h, target, extra = {}) =>
  actor.as(() => assignContractReview({
    id: h.id,
    revision: h.revision,
    requestId: randomUUID(),
    ...(target ? { decision: "assign", accountId: target.id, employeeId: target.employee } : { decision: "recall" }),
    ...extra,
  }));
const comment = (actor, h, extra = {}) =>
  actor.as(() =>
    commentContract({
      id: h.id,
      revision: h.revision,
      version: h.version,
      body: "Kiểm tra điều 3",
      ...extra,
    }),
  );
async function importPdf(actor, h, text, purpose) {
  // Không đóng dấu thời gian để hai PDF cùng nội dung có cùng SHA-256.
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage([600, 800]).drawText(text, { x: 75, y: 542, size: 18 });
  return importPdfBytes(actor, h, await doc.save(), purpose);
}
async function importPdfBytes(actor, h, bytes, purpose) {
  const body = new FormData();
  body.set("contractId", String(h.id));
  body.set("revision", String(h.revision));
  body.set("requestId", randomUUID());
  if (purpose) body.set("purpose", purpose);
  if (purpose && h.phase4?.stage==="external" && !h.negotiationDraft) body.set("overwrite","true");
  body.set("file", new File([bytes], "Hop dong.pdf", { type: "application/pdf" }));
  return actor.as(() => importContractFile(body));
}
async function upload(actor, h, text = "PDF 1") {
  ok(await importPdf(actor, h, text, h.status === "THUONG_THAO" ? "negotiated" : undefined));
  return detail(actor, h.id);
}
async function ready(actor, extra) {
  return upload(actor, await detail(actor, await draft(actor, extra)));
}
const suggest = (actor, h, anchor, replacement, reason = "") => actor.as(() => commentContract({
  id: h.id, revision: h.revision, version: h.version, anchor, suggestion: { replacement, reason },
}));
const revise = (actor, h, note, replacement, reason = "") => actor.as(() => commentContract({
  id: h.id, revision: h.revision, version: h.version, anchor: note.anchor, suggestion: { replacement, reason },
  edit: { commentId: note.id, updatedAt: note.updatedAt },
}));
const resolve = (actor, h, commentId, decision) => actor.as(() => resolveContractSuggestion({
  id: h.id, revision: h.revision, version: h.version, commentId, decision,
}));
const resolveGroup = (actor, h, commentIds, decision) => actor.as(() => resolveContractSuggestion({
  id: h.id, revision: h.revision, version: h.version, commentIds, decision,
}));
const region = { page: 1, rects: [{ x: 0.12, y: 0.3, width: 0.68, height: 0.03 }] };
const quote = (text) => ({ ...region, quote: text });
// Bản xem được dựng từ Word có lề và phông riêng. Đọc đúng dòng trên
// PDF của bản vừa trình thay vì dùng tọa độ mẫu cố định của hợp đồng PDF.
async function wordAnchor(h, text) {
  const { openPdf } = require("../../src/lib/contract-pdf-suggestion.ts");
  const { pdfId } = h.versions.find(v => v.version === h.version);
  const file = await db.tep_hop_dong.findUniqueOrThrow({ where: { id: pdfId } });
  const pdf = await openPdf(await readContractBytes(file));
  try {
    const page = await pdf.doc.getPage(1);
    const { width, height } = page.getViewport({ scale: 1 });
    const rows = new Map();
    for (const item of (await page.getTextContent()).items) {
      if (!("str" in item) || !item.str) continue;
      const [, , , size, x, y] = item.transform;
      if (!rows.has(y)) rows.set(y, { text: "", rects: [] });
      const row = rows.get(y);
      row.text += item.str;
      if (item.width > 0 && size > 0)
        row.rects.push({ x: x / width, y: 1 - (y + size) / height, width: item.width / width, height: size * 1.3 / height });
    }
    const matches = [...rows.values()].filter(row => row.text.normalize("NFC").includes(text));
    assert.equal(matches.length, 1);
    return { page: 1, quote: text, rects: matches[0].rects };
  } finally { await pdf.task.destroy(); }
}
const wordXml = async (id) => {
  const file = await db.tep_hop_dong.findUniqueOrThrow({ where: { id } });
  return (await JSZip.loadAsync(await readContractBytes(file))).file("word/document.xml").async("string");
};
async function uploadWordFile(actor, h, file) {
  const body = new FormData();
  body.set("contractId", String(h.id));
  body.set("revision", String(h.revision));
  body.set("requestId", randomUUID());
  body.set("file", new File([file], "Thử nhận sửa.docx"));
  ok(await actor.as(() => importContractFile(body)));
  return detail(actor, h.id);
}

test("Đề xuất trên PDF giữ đúng người, lượt, phiên bản, không cho tự động ghi vào vùng khoanh", async () => {
  const { author, lead, reader } = await setup();
  const draft = await ready(author);
  const id = ok(await send(author, draft)).id;
  const h = await detail(lead, id);
  fails(await suggest(reader, h, region, "A"));
  fails(await suggest(author, h, region, "A"));
  fails(await suggest(lead, h, undefined, "A"));
  fails(await suggest(lead, h, quote("Đổi nội dung"), "Đổi   nội dung"));
  fails(await suggest(lead, h, region, "  "));
  fails(await suggest(lead, h, { ...region, suggestion: { reason: "Giả trạng thái" } }, "A"));
  fails(await suggest(lead, h, region, "Sửa điều kiện bàn giao"));
  ok(await comment(lead, h, { anchor: region }));
  const text = ok(await suggest(lead, h, quote("PDF 1"), "PDF 2", "Thiếu thời hạn")).id;
  fails(await resolve(author, h, text, "keep"));
  ok(await decide(lead, h, "return", "Xem lại thời hạn"));
  const returned = await detail(author, id);
  assert.equal(returned.mandatoryChanges, 1);
  assert.equal(returned.comments[1].body, "Thiếu thời hạn");
  assert.equal(returned.comments[1].suggestion.role, "Trưởng bộ phận");
  fails(await suggest(author, returned, quote("PDF 1"), "Tự đề xuất"));
  for (const decision of ["keep", "agree", "accept", "undo", "confirm"]) {
    fails(await resolve(author, returned, text, decision));
  }
  fails(await importPdf(author, returned, "PDF 3"));
  ok(await send(author, returned));
  const resubmitted = await detail(author, id);
  assert.equal(versionLabel(resubmitted.version), "V1");
  assert.equal(contractVersionName(resubmitted), "Bản soạn thảo lần 2");
  assert.equal(resubmitted.comments[1].suggestion.status, "accepted");
  assert.equal(resubmitted.versions[1].sourceId, returned.workingFile.id);
  assert.notEqual(resubmitted.workingFile.id, returned.workingFile.id);
  assert.equal(resubmitted.round, 2);
  assert.equal(resubmitted.status, "CHO_TRUONG_BO_PHAN");
});

test("Trình lại bản Word bổ sung áp dụng đồng thời toàn bộ chỉnh sửa, lỗi không ghi dở", async () => {
  const { author, lead, team, setManager } = await setup();
  const id = await draft(author);
  const file = await Packer.toBuffer(new Document({sections:[{children:[new Paragraph("Hạn 15 ngày. Phạt 2%.")]}]}));
  ok(await send(author, await uploadWordFile(author, await detail(author, id), file)));
  const reviewing = await detail(lead, id);
  ok(await suggest(lead, reviewing, await wordAnchor(reviewing, "15 ngày"), "30 ngày"));
  ok(await suggest(lead, reviewing, await wordAnchor(reviewing, "2%"), "5%"));
  ok(await decide(lead, reviewing, "return", "Cập nhật các mức đã ghi"));
  const returned = await detail(author, id);
  assert.equal(returned.mandatoryChanges, 2);
  await setManager(team, null);
  fails(await send(author, returned));
  await setManager(team, lead);
  const same = await detail(author, id);
  assert.deepEqual([same.revision,same.fileCount,same.mandatoryChanges],[returned.revision,returned.fileCount,2]);
  ok(await send(author, returned));
  const done = await detail(author, id);
  assert.equal(done.versions.length, 2);
  assert.match(await wordXml(done.workingFile.id), /Hạn 30 ngày. Phạt 5%/);
  assert.match(await wordXml(returned.workingFile.id), /Hạn 15 ngày. Phạt 2%/);
  assert.ok(done.comments.every(c => c.suggestion.batchSize === 2 && !c.suggestion.canUndo));
});

test("Nháp Word cũ thiếu PDF vẫn được tạo lại bản xem đúng tệp, đúng quyền", async () => {
  const { author, reader, direct } = await setup();
  const id = await draft(author);
  const file = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("Bảo hành 3 năm.")] }] }));
  const {withPreparedContractFile,insertContractFile} = require("../../src/lib/contract-files.ts");
  const {scheduleContractPreview} = require("../../src/lib/contract-preview.ts");
  const sourceId = await withPreparedContractFile({name:"cu.docx",bytes:file}, async prepared => {
    const source = await insertContractFile(db, author.session, id, randomUUID(), prepared);
    await db.hop_dong.update({where:{id},data:{tep_lam_viec_id:source.id}});
    return {duplicate:false, id:source.id};
  }, "draftWord");
  scheduleContractPreview(author.session,id,sourceId.id);
  const pending = await detail(author, id);
  await checkPreview(reader, pending, "pending");
  const jobs = previewJobs.length;
  for (const denied of [
    await requestPreview(direct, pending),
    await requestPreview(reader, pending, "now"),
    await requestPreview(author, pending, "now", "https://other.test"),
  ]) assert.ok([403, 404].includes(denied.status), `HTTP ${denied.status}`);
  const other = { ...pending, id: (await ready(author)).id };
  await checkPreview(author, other, "stale");
  await checkPreview(author, other, "stale", "now");
  assert.equal(previewJobs.length, jobs);

  // Mô phỏng kho tạm mất kết nối chỉ trên bản thử. Phục hồi tệp trước khi bấm thử lại.
  const source = await db.tep_hop_dong.findUniqueOrThrow({ where: { id: pending.workingFile.id } });
  const key = path.join(folder, source.khoa_luu_tru);
  fs.renameSync(key, key + ".offline");
  try { await runPreviewJobs(); }
  finally { fs.renameSync(key + ".offline", key); }
  const failed = await detail(author, id);
  assert.equal(failed.workingFile.pdfStatus, "error");
  assert.equal(failed.revision, pending.revision);
  assert.match(await wordXml(failed.workingFile.id), /3 năm/);
  const { error } = await checkPreview(author, failed, "error");
  assert.ok(error && !error.includes(folder) && !error.includes(source.khoa_luu_tru));
  blockedByPdf(await send(author, failed));
  await checkPreview(author, failed, "pending", "retry");
  await runPreviewJobs();
  const done = await detail(author, id);
  await checkPreview(author, done, "ready");
  assert.deepEqual([done.workingFile.id, done.workingFile.pdfStatus, done.revision],
    [source.id, "ready", pending.revision]);
  ok(await send(author, done));
});

async function toLegal(head) {
  const draft = await ready(head);
  return ok(await send(head, draft)).id;
}
async function checkRecipients(id, ...actors) {
  const filter = { hop_dong_id: id };
  const expected = actors.map((a) => a.id).sort((a, b) => a - b);
  const recipients = { select: { tai_khoan_nhan_id: true }, orderBy: { tai_khoan_nhan_id: "asc" } };
  const notices = await db.thong_bao_cong_viec.findMany({ where: filter, ...recipients });
  const turns = await db.luot_xu_ly_hop_dong.findMany({
    where: { ...filter, trang_thai: { in: ["CHO_XU_LY", "CHO_NHOM"] } },
    ...recipients,
  });
  // Một người kiêm hai vai trò vẫn nhận một chuông cho cùng hồ sơ.
  assert.deepEqual(notices.map((row) => row.tai_khoan_nhan_id), [...new Set(expected)]);
  assert.deepEqual(turns.map((row) => row.tai_khoan_nhan_id), expected);
}
const auditCount = (id, actor) => db.nhat_ky_hoat_dong.count({
  where: { phan_he: "CONTRACT", doi_tuong_id: String(id), account_id: actor.id },
});
async function checkNoAccess(actor, id) {
  assert.equal(await detail(actor, id), null);
  const register = await loadContractRegister(actor.session, {});
  assert.equal(register?.counts.all ?? 0, 0);
  assert.equal((await getDashboardInbox(actor.session)).total, 0);
  assert.equal(ok(await actor.as(() => getAccountNotifications(1, actor.id))).total, 0);
}
async function checkInbox(actor, id, expectedApprovals) {
  const { rows, filters } = await getDashboardInbox(actor.session, "actionable");
  assert.ok(rows.some((r) => r.kind === "contract" && r.id === id));
  assert.equal(filters.find((item) => item.key === "approve")?.count ?? 0, expectedApprovals);
}
async function setRole(actor, enabled) {
  const data = { account_id: actor.id, role_id: actor.role };
  if (enabled) await db.tai_khoan_vai_tro.create({ data });
  else await db.tai_khoan_vai_tro.delete({ where: { account_id_role_id: data } });
}
async function notice(actor, id, actionLabel) {
  const pulse = ok(await actor.as(() => getNotificationPulse(0, actor.id)));
  assert.equal(pulse.latest.source, "contract");
  assert.equal(pulse.latest.targetId, id);
  const dossier = await detail(actor, id);
  const label = dossier.status === "THUONG_THAO" && dossier.levelOneVersion === dossier.version
    ? "Đợt " + dossier.round : contractVersionName(dossier);
  assert.equal(pulse.latest.summary, "Hợp đồng · " + label);
  if (actionLabel) assert.match(pulse.latest.actionLabel, actionLabel);
  const list = ok(await actor.as(() => getAccountNotifications(1, actor.id, true)));
  assert.equal(list.total, 1);
  assert.equal(list.rows[0].targetId, id);
  const { execute } = require("../../src/lib/ai-admin-extension-server.ts");
  const chat = await actor.as(() =>
    execute("list_my_notifications", { page: 1 }, { session: actor.session, job: "LOOKUP", conversationId: 1 }),
  );
  assert.deepEqual(chat.output.rows, []);
  assert.equal(chat.card, undefined);
  ok(await actor.as(() => markNotificationRead(list.rows[0].id, actor.id, "task")));
  assert.equal(ok(await actor.as(() => getNotificationPulse(null, actor.id))).unread, 0);
  const inbox = await getDashboardInbox(actor.session);
  assert.equal(inbox.available, true);
  assert.equal(inbox.rows[0].kind, "contract");
  assert.equal(inbox.rows[0].id, id);
}

test("HĐ-15 · Lập phụ lục theo quyền đọc gốc, lưu lặp và sửa nháp giữ đúng liên kết", async () => {
  const { author, reader, direct, dept, account } = await setup();
  await db.phong_ban.update({ where: { id: dept.id }, data: { ma_phong_ban: "KHDT" } });
  const creator = await account("Người lập phụ lục", dept, ["CREATE", "READ_ALL"]);
  const root = await ready(author, {
    number: "08/HĐ", partner: "Đối tác A", taxCode: "1234567890", amount: "500000", currency: "VND", validTo: "2026-12-31",
  });
  const input = { parentId: root.id, requestId: randomUUID(), title: "Gia hạn", number: "PL01" };
  assert.equal(root.canCreateAppendix, false);
  fails(await saveDraft(creator, input));
  const archive = (h) => db.hop_dong.update({
    where: { id: h.id },
    data: { trang_thai: "HOAN_THANH", tep_luu_tru_id: h.workingFile.id, hoan_thanh_luc: new Date() },
  });
  const original = await archive(root);
  const register = await loadContractRegister(creator.session, { view: "all" });
  assert.equal(register.rows[0].canCreateAppendix, true);
  assert.equal(register.rows[0].taxCode, root.taxCode);
  assert.equal(register.canChooseApprovalRoute, true);
  assert.equal((await detail(creator, root.id)).canChooseApprovalRoute, true);
  assert.equal((await detail(author, root.id)).canChooseApprovalRoute, false);
  assert.equal((await detail(reader, root.id)).canCreateAppendix, false);
  assert.equal(await detail(direct, root.id), null);
  fails(await saveDraft(reader, input));
  fails(await saveDraft(direct, input));
  const otherCompany = await setup();
  const foreign = await otherCompany.account("Người lập công ty khác", otherCompany.dept, ["CREATE", "READ_ALL"]);
  fails(await saveDraft(foreign, input));

  const [id, retry] = await Promise.all([draft(creator, input), draft(creator, input)]);
  assert.equal(id, retry);
  assert.equal(await auditCount(id, creator), 1);
  const child = await detail(creator, id);
  assert.equal(child.status, "NHAP");
  assert.equal(child.isAppendix, true);
  assert.equal(child.canCreateAppendix, false);
  assert.equal(child.approvalRoute, "THONG_THUONG");
  assert.equal(child.amount, "");
  assert.equal(child.validTo, "");
  assert.notEqual(child.code, root.code);
  assert.deepEqual(child.appendixParent, { id: root.id, code: root.code, title: root.title, number: root.number });
  assert.equal(await detail(author, id), null);
  const other = await archive(await ready(author));
  fails(await saveDraft(creator, { ...input, parentId: other.id }));
  fails(await saveDraft(creator, { ...input, parentId: undefined }));
  fails(await saveDraft(creator, { id, revision: child.revision, parentId: other.id }));
  ok(await saveDraft(creator, { id, revision: child.revision, title: "Gia hạn lần 1" }));
  assert.equal((await detail(creator, id)).appendixParent.id, root.id);

  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = await pdf.save();
  const form = new FormData();
  form.set("file", new File([bytes], "PL02.pdf", { type: "application/pdf" }));
  form.set("sha256", createHash("sha256").update(bytes).digest("hex"));
  const withFile = { ...fields, ...input, number: "PL02", requestId: randomUUID(), approvalRoute: "QUA_BQLDA" };
  const saveFile = () => creator.as(() => saveContractDraft(withFile, form));
  const second = await detail(creator, ok(await saveFile()).id);
  assert.equal(ok(await saveFile()).id, second.id);
  assert.equal(second.approvalRoute, "QUA_BQLDA");
  assert.notEqual(second.workingFile.id, root.workingFile.id);
  await archive(second);
  assert.equal((await detail(creator, second.id)).canCreateAppendix, false);
  fails(await saveDraft(creator, { parentId: second.id }));
  assert.equal(await db.hop_dong.count({ where: { parent_id: root.id } }), 2);
  assert.deepEqual(await db.hop_dong.findUnique({ where: { id: root.id } }), original);

  await db.vai_tro_quyen.deleteMany({
    where: { role_id: creator.role, quyen: { phan_he: "CONTRACT", hanh_dong: "READ_ALL" } },
  });
  const restricted = { session: await readAccountSession(creator.id) };
  assert.ok(restricted.session.contractActions.includes("CREATE"));
  assert.equal((await detail(restricted, id)).appendixParent, undefined);
  assert.equal(await detail(restricted, root.id), null);
  fails(await saveFile());
  fails(await saveDraft(creator, { ...input, requestId: randomUUID() }));
});

test("HĐ-21 chỉ áp dụng bản lưu theo công ty cho bước mới, giao Pháp chế giữ hạn", async () => {
  const { author, lead, head, legal, assistant, reader, account, team, dept } = await appraisalSetup();
  const manager = await account("Cấu hình HĐ", team, ["MANAGE_DEADLINES"]);
  const other = await setup();
  const foreign = await other.account("Cấu hình HĐ", other.team, ["MANAGE_DEADLINES"]);
  const read = () => manager.as(getDeadlineSettings);
  const save = input => manager.as(() => saveDeadlineSettings(input));
  const initial = await read();
  assert.deepEqual(initial, { version: null, days: defaultDeadlineDays });
  assert.equal(await reader.as(getDeadlineSettings), null);
  fails(await reader.as(() => saveDeadlineSettings(initial)));
  fails(await save({ ...initial, companyId: foreign.session.companyId }));
  fails(await save({ ...initial, days: { ...initial.days, CHO_TRUONG_PHONG: 0 } }));
  assert.equal(await loadContractRegister(manager.session, {}), null);
  await db.phong_ban.update({ where: { id: dept.id }, data: { ma_phong_ban: "QLDA_NDV" } });
  const draft = await ready(author);
  const { id } = draft;
  ok(await send(author, draft));
  assert.equal(await detail(manager, id), null);
  const open = () => db.han_xu_ly_hop_dong.findMany({ where: { hop_dong_id: id, ket_thuc_luc: null } });
  const [first] = await open();
  assert.equal(first.so_ngay, 1);
  assert.equal(first.cau_hinh_han_id, null);
  assert.equal(first.thu_bay_ca_ngay, true);
  assert.deepEqual(first.den_han_luc, contractDueAt(first.bat_dau_luc, 1, true));
  assert.equal((await detail(lead, id)).deadlines[0].due, first.den_han_luc.toISOString());
  assert.equal((await getDashboardInbox(lead.session, "actionable")).rows[0].deadline, +first.den_han_luc);
  assert.match(ok(await lead.as(() => getNotificationPulse(0, lead.id))).latest.actionLabel, /Hạn /);
  const results = await Promise.all([3, 4].map(days => save({
    version: null, days: { ...initial.days, CHO_TRUONG_BO_PHAN: 5, CHO_TRUONG_PHONG: days, THAM_DINH_PHAP_CHE: 6 },
  })));
  assert.equal(results.filter(r => r.success).length, 1);
  assert.match(results.find(r => !r.success).error, /đã thay đổi/);
  const current = await read();
  assert.deepEqual(ok(await save(current)).settings, current);
  await assert.rejects(db.cau_hinh_han_hop_dong.create({
    data: {
      company_id: manager.session.companyId, tai_khoan_tao_id: manager.id,
      so_ngay_tung_buoc: { ...current.days, CHO_TRUONG_PHONG: [1] },
    },
  }), /hd_han_kieu_so/);
  assert.deepEqual(await foreign.as(getDeadlineSettings), initial);
  assert.equal(await db.nhat_ky_hoat_dong.count({ where: { account_id: manager.id, hanh_dong: "MANAGE_DEADLINES" } }), 1);
  assert.deepEqual(await open(), [first]);
  ok(await decide(lead, await detail(lead, id)));
  const [second] = await open();
  assert.equal(second.so_ngay, current.days.CHO_TRUONG_PHONG);
  assert.equal(second.cau_hinh_han_id, current.version);
  ok(await decide(head, await detail(head, id)));
  const [legalLimit] = await open();
  assert.equal(legalLimit.so_ngay, 6);
  assert.equal(legalLimit.thu_bay_ca_ngay, false);
  ok(await save({ version: current.version, days: initial.days }));
  ok(await assign(legal, await detail(legal, id), assistant));
  assert.deepEqual(await open(), [legalLimit]);
  assert.equal((await detail(assistant, id)).deadlines[0].due, legalLimit.den_han_luc.toISOString());
  ok(await assign(legal, await detail(legal, id)));
  assert.deepEqual(await open(), [legalLimit]);
});

test("HĐ-21 giao lại một lượt cũ không tự phát sinh hạn, cấp sau nhận hạn mới", async () => {
  const { head, legal, assistant } = await appraisalSetup();
  const id = await toLegal(head);
  // Giả lập nhóm đang chờ từ trước migration.
  await db.luot_xu_ly_hop_dong.updateMany({ where: { hop_dong_id: id }, data: { han_xu_ly_id: null } });
  await db.han_xu_ly_hop_dong.deleteMany({ where: { hop_dong_id: id } });
  ok(await assign(legal, await detail(legal, id), assistant));
  const delegated = await detail(assistant, id);
  assert.deepEqual(delegated.deadlines, []);
  ok(await decide(assistant, delegated));
  const limits = await db.han_xu_ly_hop_dong.findMany({ where: { hop_dong_id: id } });
  assert.deepEqual(limits.map(row => [row.buoc, row.so_ngay]), [["KE_TOAN_TRUONG", 2]]);
});

test("Hai cấp, chuông, ý kiến theo bản, giải trình V0 và trình V1 từ đầu", async () => {
  const { author, lead, head, reader, legal, second, assistant } = await setup();
  const id = await draft(author);
  const empty = await detail(author, id);
  assert.match(empty.submitBlockedReason, /PDF/);
  assert.equal("otherReaderCount" in empty, false);
  fails(await send(author, empty));
  fails(
    await author.as(() =>
      saveContractDraft({ ...fields, requestId: randomUUID(), validFrom: "2026-05-01", validTo: "2026-04-01" }),
    ),
  );
  const h = await upload(author, empty);
  assert.equal(h.submitBlockedReason, null);
  assert.equal(h.legalRecipientCount, 2);
  assert.equal(await detail(lead, id), null);
  const same = args(h);
  const results = await Promise.all([send(author, h, same), send(author, h, same)]);
  results.forEach(ok);
  fails(await send(author, h));
  await notice(lead, id);
  assert.equal((await getDashboardInbox(lead.session, "approve")).view, "approve");
  const v1 = await detail(lead, id);
  assert.equal(v1.status, "CHO_TRUONG_BO_PHAN");
  assert.equal(v1.versions.length, 1);
  assert.equal(v1.canReview, true);
  assert.equal("otherReaderCount" in v1, false);
  assert.equal(await detail(head, id), null);
  assert.equal(await detail(legal, id), null);
  fails(await decide(reader, v1));
  fails(await decide(author, v1));
  fails(await decide(lead, v1, "return", " "));
  fails(await comment(reader, v1));
  const anchor = { page: 1, quote: "Điều 3", rects: [{ x: 0.1, y: 0.2, width: 0.2, height: 0.1 }] };
  fails(await comment(lead, v1, { anchor: { ...anchor, page: 2 } }));
  fails(await comment(lead, v1, { anchor: { ...anchor, rects: [{ x: 0.9, y: 0.2, width: 0.3, height: 0.1 }] } }));
  const parentId = ok(await comment(lead, v1, { anchor })).id;
  ok(await decide(lead, v1, "return", "Cần giải trình"));
  fails(await decide(lead, v1));
  await notice(author, id);
  const supplement = await detail(author, id);
  assert.equal(supplement.canEdit, true);
  assert.deepEqual(supplement.comments[0].anchor, anchor);
  ok(await comment(author, supplement, { parentId, body: "Đã kiểm tra" }));
  ok(await send(author, supplement, { note: "Giải trình, giữ nguyên tệp" }));
  const round2 = await detail(lead, id);
  assert.deepEqual([round2.round, round2.version, round2.versions.length], [2, 1, 1]);
  ok(await decide(lead, round2));
  assert.equal((await getDashboardInbox(lead.session)).total, 0);
  await notice(head, id);
  ok(await decide(head, await detail(head, id), "return", "Điều chỉnh thời hạn"));
  const old = await detail(author, id);
  ok(
    await author.as(() =>
      saveContractDraft({ ...fields, revision: old.revision, id, requestId: randomUUID(), partner: "Đối tác B" }),
    ),
  );
  const changed = await upload(author, await detail(author, id), "PDF 2");
  ok(await send(author, changed));
  const round3 = await detail(lead, id);
  assert.deepEqual(
    [round3.status, round3.round, round3.version, round3.versions.length],
    ["CHO_TRUONG_BO_PHAN", 3, 2, 2],
  );
  assert.equal(round3.versions.find((v) => v.version === 1).snapshot.partner, "");
  assert.equal(round3.versions.find((v) => v.version === 2).snapshot.partner, "Đối tác B");
  assert.equal(round3.comments.filter((c) => c.version === 1).length, 2);
  fails(await comment(lead, round3, { parentId }));
  ok(await decide(lead, round3));
  const final = await detail(head, id);
  const race = await Promise.all([decide(head, final), decide(head, final, "return", "Sửa tiếp")]);
  assert.equal(race.filter((r) => r.success).length, 1);
  if (race[1].success) {
    ok(await send(author, await detail(author, id)));
    ok(await decide(lead, await detail(lead, id)));
    ok(await decide(head, await detail(head, id)));
  }
  for (const actor of [legal, second]) {
    await notice(actor, id);
    const group = await detail(actor, id);
    assert.equal(group.status, "THAM_DINH_PHAP_CHE");
    assert.equal(group.pending, true);
    assert.equal(group.canReview, true);
    assert.equal(group.canAssign, true);
    fails(await decide(assistant, group));
  }
  assert.equal(await detail(assistant, id), null);
  assert.equal((await detail(lead, id)).canReview, false);
  assert.equal(await db.thong_bao_cong_viec.count({ where: { hop_dong_id: id } }), 2);
});

test("Đơn vị độc lập và người phụ trách tự lập, chỉ tự duyệt đúng cấp lúc trình", async () => {
  const { direct, head, lead } = await setup();
  for (const actor of [direct, lead, head]) {
    const h = await ready(actor);
    assert.equal(h.history.length, 0);
    ok(await send(actor, h));
    const submitted = await detail(actor, h.id);
    assert.equal(submitted.status, actor === head ? "THAM_DINH_PHAP_CHE" : "CHO_TRUONG_PHONG");
    const auto = submitted.history.filter((s) => s.outcome === "Tự duyệt");
    assert.equal(auto.length, actor === direct ? 0 : 1);
    if (auto.length) assert.equal(auto[0].role, actor === head ? "Trưởng phòng" : "Trưởng bộ phận");
    assert.equal(submitted.pending, false);
    if (actor !== head) assert.equal((await detail(head, h.id)).canReview, true);
  }
});

test("Khuyết cấp, đổi người quản lý, thay đổi nhóm nhận và thiếu Pháp chế đều không chuyển sai lượt", async () => {
  const { team, author, lead, head, direct, legal, second, setManager } = await setup();
  await setManager(team, null);
  const h = await ready(author);
  assert.match(h.submitBlockedReason, /Trưởng bộ phận/);
  fails(await send(author, h));
  assert.equal((await detail(author, h.id)).version, 0);
  await setManager(team, lead);
  ok(await send(author, h));
  const first = await detail(lead, h.id);
  await setManager(team, direct);
  fails(await decide(lead, first));
  assert.equal((await detail(lead, h.id)).pending, false);
  assert.equal(ok(await lead.as(() => getAccountNotifications(1, lead.id))).total, 0);
  await setManager(team, lead);
  ok(await decide(lead, first));
  const last = await detail(head, h.id);
  for (const target of [legal, second]) {
    await db.tai_khoan.update({ where: { id: target.id }, data: { cho_phep_dang_nhap: false } });
    fails(await decide(head, last));
    const again = await detail(head, h.id);
    assert.equal(again.canReview, true);
    assert.equal(again.revision, last.revision);
  }
  assert.equal(await db.thong_bao_cong_viec.count({ where: { hop_dong_id: h.id } }), 1);
});

test("Chỉ định quản lý trực tiếp ở HR áp dụng đúng cấp, vẫn qua phòng cha", async () => {
  const { author, lead, direct, head } = await setup();
  await db.nhan_su.update({ where: { id: author.employee }, data: { quan_ly_truc_tiep_id: direct.employee } });
  const h = await ready(author);
  assert.deepEqual(
    h.approvalPath.map((m) => m.name),
    [direct.session.fullName, head.session.fullName],
  );
  ok(await send(author, h));
  assert.equal(await detail(lead, h.id), null);
  const assigned = await detail(direct, h.id);
  assert.equal(assigned.canReview, true);
  ok(await decide(direct, assigned));
  assert.equal((await detail(head, h.id)).status, "CHO_TRUONG_PHONG");
});

test("Không tự duyệt theo tên chức vụ hoặc tự chọn một trong hai tài khoản của quản lý", async () => {
  const { author, lead } = await setup();
  await db.nhan_su.update({ where: { id: author.employee }, data: { chuc_vu: "Trưởng bộ phận" } });
  const h = await ready(author);
  assert.equal(h.approvalPath[0].auto, false);
  const other = await db.tai_khoan.create({
    data: {
      company_id: lead.session.companyId,
      employee_id: lead.employee,
      ten_dang_nhap: randomUUID(),
      ten_hien_thi: "Linh 2",
      mat_khau_bam: "test-only",
    },
  });
  fails(await send(author, h));
  const blocked = await detail(author, h.id);
  assert.match(blocked.submitBlockedReason, /nhiều tài khoản/);
  assert.equal(blocked.version, 0);
  await db.tai_khoan.update({ where: { id: other.id }, data: { cho_phep_dang_nhap: false } });
  ok(await send(author, h));
  assert.equal((await detail(lead, h.id)).canReview, true);
});

test("Pháp chế giao đích danh, giao lại và thu hồi đúng người, quyền và phiên xử lý", async () => {
  const { head, legal, second, assistant, reader, chief, account, team } = await appraisalSetup();
  const replacement = await account("Vy", team, ["LEGAL_REVIEW"]);
  const foreign = (await setup()).assistant;
  const id = await toLegal(head);
  const group = await detail(legal, id);
  await checkNoAccess(assistant, id);
  assert.equal((await previewPdf(assistant, group)).status, 404);
  assert.equal((await previewPdf(second, group)).status, 200);
  await checkInbox(legal, id, 0);
  assert.ok(group.legalCandidates.some((c) => c.accountId === replacement.id && c.employeeId === replacement.employee));
  assert.ok(!group.legalCandidates.some((c) => [foreign.id, reader.id].includes(c.accountId)));
  assert.deepEqual((await detail(reader, id)).legalCandidates, []);
  for (const invalid of [foreign, reader, legal, { ...assistant, employee: replacement.employee }]) {
    fails(await assign(legal, group, invalid));
  }
  fails(await assign(reader, group, assistant));
  fails(await assign(assistant, group, replacement));
  await checkRecipients(id, legal, second);
  const request = { requestId: randomUUID(), note: "Xem điều 3" };
  const retry = () => assign(legal, group, assistant, request);
  (await Promise.all([retry(), retry()])).forEach(ok);
  fails(await assign(legal, group, replacement, request));
  assert.equal(await auditCount(id, legal), 1);
  fails(await decide(second, group));
  await checkNoAccess(second, id);
  assert.equal((await previewPdf(second, group)).status, 404);
  assert.equal((await previewPdf(assistant, group)).status, 200);
  await checkRecipients(id, assistant);
  await notice(assistant, id);
  const first = await detail(assistant, id);
  assert.deepEqual([first.pending, first.canReview, first.canComment, first.canAssign], [true, true, true, false]);
  fails(await assign(assistant, first, replacement));
  fails(await assign(second, first));
  const owner = await detail(legal, id);
  assert.deepEqual([owner.pending, owner.canReview, owner.canRecall], [false, false, true]);
  fails(await decide(legal, owner));
  ok(await assign(legal, owner, replacement));
  await checkRecipients(id, replacement);
  fails(await decide(assistant, first));
  fails(await comment(assistant, first));
  assert.equal((await detail(assistant, id)).pending, false);
  assert.equal((await previewPdf(assistant, group)).status, 200);
  const reassigned = await detail(replacement, id);
  assert.equal(reassigned.canReview, true);
  ok(await assign(legal, await detail(legal, id)));
  await checkRecipients(id, legal);
  const recalled = await detail(legal, id);
  assert.equal(recalled.canReview, true);
  assert.equal(recalled.canAssign, true);
  fails(await decide(replacement, reassigned));
  assert.equal((await detail(replacement, id)).canReview, false);
  ok(await assign(legal, recalled, assistant));
  fails(await decide(assistant, first));
  const last = await detail(assistant, id);
  ok(await comment(assistant, last));
  ok(await decide(assistant, last));
  await checkRecipients(id, chief);
  const closed = await detail(legal, id);
  assert.equal(closed.canRecall, false);
  fails(await assign(legal, closed));
  fails(await assign(legal, closed, replacement));
  const transfers = closed.history
    .filter((t) => t.stepCode === "THAM_DINH_PHAP_CHE")
    .reverse()
    .map((t) => [t.outcomeCode, t.actor, t.recipient]);
  assert.deepEqual(transfers, [
    ["GIAO_VIEC", legal.session.fullName, assistant.session.fullName],
    ["GIAO_LAI", legal.session.fullName, replacement.session.fullName],
    ["THU_HOI", legal.session.fullName, legal.session.fullName],
    ["GIAO_VIEC", legal.session.fullName, assistant.session.fullName],
    ["DONG_Y", assistant.session.fullName, assistant.session.fullName],
  ]);
  assert.ok(!closed.history.some((t) => t.recipient === second.session.fullName));
});

test("Hai người Pháp chế cùng kết luận, hai cấp Kế toán nhận riêng và bàn giao đúng bản cho người lập", async () => {
  const { head, legal, second, reader, chief, accounting, account, team } = await appraisalSetup();
  const otherChief = await account("Phúc", team, ["CHIEF_APPROVE"]);
  const otherAccounting = await account("Quỳnh", team, ["ACCOUNTING_APPROVE"]);
  const id = await toLegal(head);
  const group = await detail(legal, id);
  assert.equal(group.nextRecipientCount, 2);
  assert.equal(group.levelOneVersion, null);
  await checkNoAccess(chief, id);
  fails(await decide(reader, group));
  fails(await decide(chief, group));
  fails(await decide(legal, group, "approve", undefined, { nextRecipientCount: 1 }));
  const race = await Promise.all([decide(legal, group), decide(second, await detail(second, id))]);
  assert.equal(race.filter((r) => r.success).length, 1);
  const [winner, loser] = race[0].success ? [legal, second] : [second, legal];
  await checkNoAccess(loser, id);
  await checkRecipients(id, chief, otherChief);
  await notice(chief, id);
  await checkInbox(chief, id, 1);
  const chiefTurn = await detail(chief, id);
  assert.equal(chiefTurn.status, "KE_TOAN_TRUONG");
  assert.equal(chiefTurn.nextRecipientCount, 2);
  assert.equal(chiefTurn.canAssign, false);
  assert.equal((await detail(winner, id)).pending, false);
  await checkNoAccess(accounting, id);
  fails(await decide(accounting, chiefTurn));
  fails(await decide(winner, chiefTurn));
  fails(await assign(chief, chiefTurn, otherChief));
  const anchor = { page: 1, quote: "Điều 3", rects: [{ x: 0.1, y: 0.2, width: 0.2, height: 0.1 }] };
  const parentId = ok(await comment(otherChief, await detail(otherChief, id), { anchor })).id;
  const request = { requestId: randomUUID() };
  const retry = () => decide(chief, chiefTurn, "approve", "Đã kiểm tra", request);
  (await Promise.all([retry(), retry()])).forEach(ok);
  fails(await decide(chief, chiefTurn, "return", "Đã kiểm tra", request));
  assert.equal(await auditCount(id, chief), 1);
  await checkRecipients(id, accounting, otherAccounting);
  assert.equal((await detail(otherChief, id)).pending, false);
  await notice(accounting, id);
  await checkInbox(accounting, id, 1);
  const final = await detail(accounting, id);
  assert.equal(final.status, "TRUONG_PHONG_KE_TOAN");
  assert.equal(final.levelOneVersion, null);
  assert.deepEqual(final.comments[0].anchor, anchor);
  fails(await decide(otherChief, final));
  fails(await comment(otherChief, final));
  ok(await comment(accounting, final, { parentId, body: "Đã kiểm tra" }));
  ok(await decide(accounting, final));
  await checkNoAccess(otherAccounting, id);
  await checkRecipients(id, head);
  await notice(head, id, /đã duyệt thẩm định.*thương thảo/i);
  await checkInbox(head, id, 0);
  const result = await detail(head, id);
  assert.deepEqual([result.status, result.levelOneVersion, result.pending], ["THUONG_THAO", 1, true]);
  assert.equal(result.canReview, false);
  fails(await decide(head, result));
  fails(await send(head, result));
  const decisions = await db.luot_xu_ly_hop_dong.findMany({
    where: { hop_dong_id: id, quyet_dinh: "DONG_Y" },
    orderBy: { id: "asc" },
  });
  assert.deepEqual(decisions.map((t) => t.tai_khoan_thuc_hien_id), [winner.id, chief.id, accounting.id]);
  assert.deepEqual(decisions.map((t) => t.nhan_su_thuc_hien_id), [winner.employee, chief.employee, accounting.employee]);
  assert.ok(decisions.every((t) => t.dot_xu_ly === 1 && t.phien_ban_id === result.versions[0].id));
});

test("Trả bổ sung ở từng cấp thẩm định, luôn trình lại từ đầu, chỉ chốt bản và đợt cuối", async () => {
  const { author, lead, head, legal, second, chief, accounting } = await appraisalSetup();
  const h = await ready(author);
  const id = h.id;
  ok(await send(author, h));
  const steps = [legal, chief, accounting];
  const previous = [];
  for (let i = 0; i <= steps.length; i++) {
    const first = await detail(lead, id);
    const version = i < 2 ? 1 : 2;
    assert.deepEqual(
      [first.status, first.round, first.version, first.versions.length, first.levelOneVersion],
      ["CHO_TRUONG_BO_PHAN", i + 1, version, version, null],
    );
    ok(await decide(lead, first));
    ok(await decide(head, await detail(head, id)));
    for (const [j, actor] of steps.entries()) {
      const turn = await detail(actor, id);
      assert.equal(turn.canReview, true);
      assert.equal(turn.canComment, true);
      if (previous[j]) fails(await decide(actor, previous[j]));
      previous[j] = turn;
      if (i !== j) {
        if (actor === accounting) {
          // Mô phỏng dữ liệu thiếu quyết định KTT đợt 4. Đợt 3 cùng V2 đã có KTT duyệt.
          const approval = await db.luot_xu_ly_hop_dong.findFirstOrThrow({
            where: { hop_dong_id: id, dot_xu_ly: 4, vai_tro: "KE_TOAN_TRUONG", quyet_dinh: "DONG_Y" },
          });
          const move = (dot_xu_ly, phien_ban_id, han_xu_ly_id = null) => db.luot_xu_ly_hop_dong.update({
            where: { id: approval.id }, data: { dot_xu_ly, phien_ban_id, han_xu_ly_id },
          });
          // FK chặn đổi đợt sai khi còn gắn hạn. Mô phỏng dữ liệu cũ chưa có hạn để thử cả guard của action.
          await assert.rejects(move(1, approval.phien_ban_id, approval.han_xu_ly_id), { code: "P2003" });
          await move(1, approval.phien_ban_id);
          fails(await decide(accounting, turn));
          await move(4, turn.versions.find((v) => v.version === 1).id);
          fails(await decide(accounting, turn));
          await checkRecipients(id, accounting);
          await move(4, approval.phien_ban_id, approval.han_xu_ly_id);
        }
        ok(await decide(actor, turn));
        continue;
      }
      fails(await decide(actor, turn, "return", " "));
      ok(await comment(actor, turn));
      ok(await decide(actor, turn, "return", "Đề nghị bổ sung"));
      await checkRecipients(id, author);
      assert.equal(await detail(second, id), null);
      const returned = await detail(author, id);
      assert.deepEqual([returned.status, returned.canEdit, returned.levelOneVersion], ["BO_SUNG", true, null]);
      assert.ok(returned.history.some((t) =>
        t.round === i + 1 && t.outcomeCode === "TRA_BO_SUNG" && t.reason === "Đề nghị bổ sung",
      ));
      // Lần đầu và cuối chỉ giải trình. Lần giữa thay nội dung để tạo V2.
      const next = i === 1 ? await upload(author, returned, "PDF 2") : returned;
      ok(await send(author, next, { note: "Đã bổ sung" }));
      await checkRecipients(id, lead);
      break;
    }
  }
  const final = await detail(author, id);
  assert.deepEqual([final.status, final.round, final.version, final.levelOneVersion], ["THUONG_THAO", 4, 2, 2]);
  const row = await db.hop_dong.findUniqueOrThrow({ where: { id } });
  assert.equal(row.phien_ban_chot_muc_1_id, final.versions.find((v) => v.version === 2).id);
  const turn = await db.luot_xu_ly_hop_dong.findFirstOrThrow({ where: { hop_dong_id: id, buoc: "THUONG_THAO" } });
  assert.deepEqual(
    [turn.dot_xu_ly, turn.phien_ban_id, turn.vai_tro, turn.tai_khoan_nhan_id, turn.nhan_su_nhan_id],
    [4, row.phien_ban_chot_muc_1_id, "NGUOI_LAP", author.id, author.employee],
  );
  await checkRecipients(id, author);
});

test("Kết luận và giao Pháp chế đồng thời chỉ mở một lượt, ai đã ghi ý kiến vẫn được xem", async () => {
  const { head, legal, second, assistant, chief } = await appraisalSetup();
  const id = await toLegal(head);
  const a = await detail(legal, id);
  const b = await detail(second, id);
  ok(await comment(legal, a));
  ok(await comment(second, b));
  const race = await Promise.all([assign(legal, a, assistant), decide(second, b)]);
  assert.equal(race.filter((r) => r.success).length, 1);
  for (const actor of [legal, second]) {
    const view = await detail(actor, id);
    assert.deepEqual([view.pending, view.canReview, view.comments.length], [false, false, 2]);
    fails(await comment(actor, view));
  }
  if (race[0].success) {
    await checkRecipients(id, assistant);
    ok(await decide(assistant, await detail(assistant, id)));
  } else await checkNoAccess(assistant, id);
  await checkRecipients(id, chief);
});

test("Không mất lượt hoặc chuông khi quyền bị thu hồi, thiếu người duyệt hoặc người lập không thể nhận lại", async () => {
  const { head, legal, second, assistant, chief, accounting } = await appraisalSetup();
  const id = await toLegal(head);
  const group = await detail(legal, id);
  await setRole(assistant, false);
  fails(await assign(legal, group, assistant));
  await setRole(second, false);
  fails(await decide(second, group));
  fails(await comment(second, group));
  assert.equal(await loadContractDetail(await readAccountSession(second.id), id), null);
  await setRole(second, true);
  for (const [actor, next] of [[legal, chief], [chief, accounting], [accounting, head]]) {
    const turn = await detail(actor, id);
    const audit = await auditCount(id, actor);
    await setRole(next, false);
    fails(await decide(actor, turn));
    if (next === head) fails(await decide(actor, turn, "return", "Bổ sung"));
    else {
      const noReceiver = await detail(actor, id);
      assert.equal(noReceiver.nextRecipientCount, 0);
      fails(await decide(actor, noReceiver));
    }
    const afterError = await detail(actor, id);
    assert.equal(await auditCount(id, actor), audit);
    assert.deepEqual([afterError.revision, afterError.canReview, afterError.levelOneVersion], [turn.revision, true, null]);
    if (actor === legal) await checkRecipients(id, legal, second);
    else await checkRecipients(id, actor);
    await setRole(next, true);
    ok(await decide(actor, turn));
  }
  await checkRecipients(id, head);
});

test("Một người kiêm hai quyền Kế toán vẫn phải duyệt hai lượt riêng, gửi lại yêu cầu cũ không duyệt hộ", async () => {
  const { head, legal, team, account } = await setup();
  const dual = await account("Hằng", team, ["CHIEF_APPROVE", "ACCOUNTING_APPROVE"]);
  const id = await toLegal(head);
  ok(await decide(legal, await detail(legal, id)));
  const turn = await detail(dual, id);
  assert.equal(turn.status, "KE_TOAN_TRUONG");
  assert.equal(turn.canAssign, false);
  assert.equal(turn.nextRecipientCount, 1);
  await notice(dual, id);
  const request = { requestId: randomUUID() };
  const approveChief = () => decide(dual, turn, "approve", undefined, request);
  ok(await approveChief());
  ok(await approveChief());
  fails(await decide(dual, turn));
  await checkRecipients(id, dual);
  await notice(dual, id);
  const next = await detail(dual, id);
  assert.equal(next.status, "TRUONG_PHONG_KE_TOAN");
  assert.deepEqual([next.canReview, next.canAssign, next.levelOneVersion], [true, false, null]);
  assert.equal(await auditCount(id, dual), 1);
  ok(await decide(dual, next));
  await checkRecipients(id, head);
  const final = await detail(head, id);
  const approved = final.history.filter((t) => t.actor === dual.session.fullName && t.outcomeCode === "DONG_Y");
  assert.deepEqual(approved.map((t) => t.stepCode).reverse(), ["KE_TOAN_TRUONG", "TRUONG_PHONG_KE_TOAN"]);
  assert.equal(final.levelOneVersion, 1);
});

async function toNegotiation(ctx, owner = ctx.author, reviewer = ctx.legal) {
  const h = await ready(owner);
  ok(await send(owner, h));
  if (owner === ctx.author) {
    for (const actor of [ctx.lead, ctx.head]) ok(await decide(actor, await detail(actor, h.id)));
  }
  if (reviewer !== ctx.legal) ok(await assign(ctx.legal, await detail(ctx.legal, h.id), reviewer));
  for (const actor of [reviewer, ctx.chief, ctx.accounting]) ok(await decide(actor, await detail(actor, h.id)));
  const result = await detail(owner, h.id);
  assert.deepEqual([result.status, result.levelOneVersion, result.version], ["THUONG_THAO", 1, 1]);
  return result;
}
const negotiate = (actor, h, scope, extra = {}) =>
  actor.as(() => negotiateContract({
    id: h.id, revision: h.revision, requestId: randomUUID(),
    ...(scope ? { decision: "reassess", scope } : { decision: "final" }),
    ...extra,
  }));
const vote = (actor, h, role, extra = {}) => {
  const turn = h.phase4.turns.find((t) => t.role === role && t.mine);
  assert.ok(turn, `Thiếu lượt ${role} trên ${h.status} V${h.version} đợt ${h.round}`);
  return actor.as(() => decideContractTurn({
    id: h.id, revision: h.revision, requestId: randomUUID(), turnId: turn.id, decision: "approve", ...extra,
  }));
};
const finalActors = (ctx) => [
  [ctx.head, "TRUONG_PHONG"], [ctx.legal, "PHAP_CHE"],
  [ctx.chief, "KE_TOAN_TRUONG"], [ctx.accounting, "TRUONG_PHONG_KE_TOAN"],
];
async function checkHandoff(actor, id) {
  await checkRecipients(id, actor);
  await notice(actor, id);
  const h = await detail(actor, id);
  assert.deepEqual([h.status, h.levelOneVersion, h.pending], ["CHO_KY_NHAY", 1, true]);
  assert.equal(h.phase4.turns.filter((t) => ["approved", "auto"].includes(t.state)).length, 4);
  assert.equal(await db.luot_xu_ly_hop_dong.count({
    where: { hop_dong_id: id, buoc: "CHO_KY_NHAY" },
  }), 1);
  fails(await negotiate(actor, h));
  fails(await importPdf(actor, h, "PDF sau duyet"));
}

test("Sửa lại chỉnh sửa trong lượt thẩm định giữ nguyên ghi chú, phản hồi và chỉ áp dụng câu cuối khi chốt", async () => {
  const { head, legal, second, chief, accounting } = await appraisalSetup();
  const id = await draft(head);
  const file = await Packer.toBuffer(new Document({ sections: [{ children: [
    new Paragraph("Chi nhánh Đông Hải Phòng."), new Paragraph("Hạn 30 ngày."),
  ] }] }));
  const first = await uploadWordFile(head, await detail(head, id), file);
  ok(await send(head, first));
  const pc = await detail(legal, id);
  const address = await wordAnchor(pc, "Đông Hải Phòng");
  fails(await suggest(legal, pc, { ...address, rects: [{ x: 0, y: 0, width: 0.01, height: 0.01 }] }, "Nam Hải Phòng"));
  const key = ok(await suggest(legal, pc, address, "Nam Hải Phòng", "Sửa địa chỉ")).id;
  const other = await detail(second, id);
  assert.ok(!other.comments[0].suggestion.canEdit);
  const reply = ok(await comment(second, other, { parentId: key, body: "Kiểm tra lại tên chi nhánh" })).id;
  const before = await detail(legal, id);
  const note = before.comments[0];
  assert.equal(note.suggestion.canEdit, true);
  assert.ok(note.updatedAt);
  fails(await revise(second, other, note, "Nơi khác"));
  fails(await revise(legal, before, { ...note, anchor: quote("30 ngày") }, "45 ngày"));
  fails(await revise(legal, before, { ...before.comments[1], anchor: note.anchor }, "Thay phản hồi"));
  const audit = await auditCount(id, legal);
  assert.equal(ok(await revise(legal, before, note, "Nam Hải Dương", "Đúng tên chi nhánh")).id, key);
  const after = await detail(legal, id);
  assert.equal(await auditCount(id, legal), audit + 1);
  assert.deepEqual([after.version, after.round, after.fileCount], [before.version, before.round, before.fileCount]);
  assert.deepEqual(after.comments.map(c => c.id), [key, reply]);
  const [updated, response] = after.comments;
  assert.deepEqual(updated.anchor, note.anchor);
  assert.equal(updated.createdAt, note.createdAt);
  assert.notEqual(updated.updatedAt, note.updatedAt);
  assert.equal(updated.suggestion.replacement, "Nam Hải Dương");
  assert.equal(updated.body, "Đúng tên chi nhánh");
  assert.equal(response.parentId, key);
  assert.equal(response.body, "Kiểm tra lại tên chi nhánh");
  await checkRecipients(id, legal, second);
  for (const actor of [legal, chief, accounting]) ok(await decide(actor, await detail(actor, id)));
  const ready = await detail(head, id);
  assert.equal(ready.mandatoryChanges, 0);
  fails(await revise(head, ready, updated, "Người lập tự sửa"));
  fails(await negotiate(head, ready, null, { decision: "seal" }));
  const done = await detail(head, id);
  assert.equal(versionLabel(done.version), "V1");
  assert.equal(done.comments[0].suggestion.status, "accepted");
  assert.match(await wordXml(first.workingFile.id), /Đông Hải Phòng/);
  const xml = await wordXml(done.workingFile.id);
  assert.equal(xml.match(/Nam Hải Dương/g)?.length, 1);
  assert.doesNotMatch(xml, /Đông Hải Phòng|Nam Hải Phòng/);
});

test("Sửa lại chỉnh sửa trên PDF từ hai tab chỉ lưu một lần, người kiêm hai cấp không sửa được lượt đã duyệt", async () => {
  const { head, legal, account, team } = await setup();
  const dual = await account("Hằng", team, ["CHIEF_APPROVE", "ACCOUNTING_APPROVE"]);
  const id = await toLegal(head);
  ok(await decide(legal, await detail(legal, id)));
  const key = ok(await suggest(dual, await detail(dual, id), quote("PDF 1"), "PDF 2")).id;
  const before = await detail(dual, id);
  const note = before.comments[0];
  const changes = ["PDF 3", "PDF 4"];
  const results = await Promise.all(changes.map(value => revise(dual, before, note, value)));
  assert.equal(results.filter(r => r.success).length, 1);
  const winner = results.findIndex(r => r.success);
  assert.equal(results[winner].id, key);
  const current = await detail(dual, id);
  assert.equal(current.comments.length, 1);
  assert.equal(current.comments[0].suggestion.replacement, changes[winner]);
  fails(await revise(dual, current, note, "PDF 5"));
  ok(await decide(dual, current));
  const next = await detail(dual, id);
  assert.equal(next.status, "TRUONG_PHONG_KE_TOAN");
  assert.equal(next.canReview, true);
  assert.ok(!next.comments[0].suggestion.canEdit);
  fails(await revise(dual, next, next.comments[0], "PDF 6"));
  assert.equal((await detail(dual, id)).comments[0].suggestion.replacement, changes[winner]);
});

test("Chặn ghi chỉnh sửa chồng nhau ngay khi thẩm định, hồ sơ cũ xung đột không xuất dở dang", async () => {
  const { head, legal, chief, accounting } = await appraisalSetup();
  const id = await toLegal(head);
  const pc = await detail(legal, id);
  const key = ok(await suggest(legal, pc, quote("PDF 1"), "PDF 2")).id;
  const conflict = await suggest(legal, pc, quote("PDF 1"), "PDF 3");
  fails(conflict);
  assert.match(conflict.error, /chồng/);
  fails(await suggest(legal, pc, quote("Không có đoạn này"), "Thay sai vị trí"));
  assert.equal((await detail(legal, id)).comments.length, 1);
  // Mô phỏng một đề xuất chồng nhau đã có từ trước khi kiểm tra lúc ghi.
  const existing = await db.y_kien_hop_dong.findUniqueOrThrow({ where: { id: key } });
  const other = (await db.y_kien_hop_dong.create({
    data: { ...existing, id: undefined, noi_dung: "PDF 3" },
  })).id;
  for (const actor of [legal, chief]) ok(await decide(actor, await detail(actor, id)));
  const initial = await detail(accounting, id);
  const result = await decide(accounting, initial);
  fails(result);
  assert.match(result.error, /chồng/);
  const same = await detail(accounting,id);
  assert.deepEqual([same.status,same.revision,same.fileCount,same.version,same.workingFile.id],
    [initial.status,initial.revision,initial.fileCount,1,initial.workingFile.id]);
  assert.equal(same.canReview,true);
  assert.deepEqual(same.comments.map(c=>c.id),[key,other]);
  assert.ok(same.comments.every(c => c.suggestion.status === "open"));
});

test("Thương thảo không đổi chỉ cho đồng duyệt, tải lại đúng tệp không mở đợt thẩm định", async () => {
  const ctx = await appraisalSetup();
  const { author } = ctx;
  const initial = await toNegotiation(ctx, author);
  const identical = await upload(author, initial, "PDF 1");
  assert.deepEqual([identical.phase4.stage, identical.phase4.required], ["ready", false]);
  for (const scope of ["PHAP_CHE", "KE_TOAN", "CA_HAI"]) {
    const result = await negotiate(author, identical, scope);
    fails(result);
    assert.match(result.error, /chuyển duyệt đồng thời/);
  }
  const same = await detail(author, initial.id);
  assert.deepEqual([same.status, same.revision, same.round, same.versions.length],
    ["THUONG_THAO", identical.revision, initial.round, 1]);
  await checkRecipients(initial.id, author);
  ok(await negotiate(author, same));
  const final = await detail(author, initial.id);
  assert.deepEqual([final.status, final.version, final.phase4.turns.length],
    ["DUYET_DONG_THOI", initial.version, 4]);
});

test("QR thương thảo theo đúng hồ sơ, phiên bản và tệp khi giữ nguyên, thay bản và đồng duyệt", async () => {
  const ctx = await appraisalSetup();
  const { author, assistant, legal } = ctx;
  const first = await toNegotiation(ctx);
  const original = first.versions[0];
  const url = v => `http://app.test/contracts/${first.id}?versionId=${v.id}&fileId=${v.pdfId}`;
  const read = async id => Buffer.from(await (await previewPdf(author, first, id)).arrayBuffer());
  const bytes = await read(original.pdfId);
  assert.equal(await readVersionQr(bytes), url(original));
  assert.equal((await previewPdf(assistant, first)).status, 404);
  const params = Promise.resolve({ contractId: String(first.id), fileId: String(original.pdfId) });
  const exported = await author.as(() => download(new Request("http://app.test/file"), { params }));
  assert.match(exported.headers.get("content-disposition"), /^attachment/);
  assert.deepEqual(Buffer.from(await exported.arrayBuffer()), bytes);
  ok(await importPdfBytes(author, first, bytes, "negotiated"));
  const same = await detail(author, first.id);
  assert.equal(same.phase4.stage, "ready");
  assert.equal(same.versions.length, 1);
  // Cùng QR nhưng PDF đã bị sửa vẫn phải thẩm định lại.
  const edited = await PDFDocument.load(bytes, { updateMetadata: false });
  edited.getPage(0).drawText("New term", { x: 150, y: 250 });
  const changedBytes = Buffer.from(await edited.save());
  const offset = changedBytes.lastIndexOf("startxref");
  const withOrigin = Buffer.concat([changedBytes.subarray(0, offset),
    Buffer.from("%PC01-QR:http://app.test\n"), changedBytes.subarray(offset)]);
  assert.equal(await readVersionQr(withOrigin), url(original));
  ok(await importPdfBytes(author, same, withOrigin, "negotiated"));
  const changed = await detail(author, first.id);
  assert.equal(changed.phase4.stage, "external");
  fails(await negotiate(author, changed));
  ok(await negotiate(author, changed, "PHAP_CHE"));
  ok(await vote(legal, await detail(legal, first.id), "PHAP_CHE"));
  const next = await detail(author, first.id);
  assert.equal(next.versions.length, 2);
  const version = next.versions[0];
  assert.notEqual(url(original), url(version));
  assert.equal(await readVersionQr(await read(version.pdfId)), url(version));
  ok(await negotiate(author, next));
  assert.deepEqual(await read(original.pdfId), bytes);
  assert.equal(await readVersionQr(await read(version.pdfId)), url(version));
  assert.equal((await detail(author, first.id)).versions.length, 2);
});

test("PDF tự chốt một lần khi duyệt cuối, gửi lặp không tạo thêm bản, thay tệp phải thẩm định lại", async () => {
  const { head, legal, chief, accounting } = await appraisalSetup();
  const id = await toLegal(head);
  const pc = await detail(legal, id);
  const key = ok(await suggest(legal, pc, quote("PDF 1"), "PDF 2")).id;
  for (const actor of [legal, chief]) ok(await decide(actor, await detail(actor, id)));
  const initial = await detail(accounting, id);
  const requestId=randomUUID();
  const approve=()=>decide(accounting,initial,"approve",undefined,{requestId});
  const results=await Promise.all([approve(),approve()]);
  results.forEach(ok);
  assert.deepEqual(results[0],results[1]);
  const seal = h => negotiate(head, h, null, { decision: "seal" });
  const sealed = await detail(head, id);
  assert.deepEqual([sealed.phase4.stage, sealed.round, versionLabel(sealed.version), sealed.versions.length],
    ["ready", initial.round, "V1", 2]);
  assert.equal(contractVersionName(sealed), "Bản hoàn thành thẩm định");
  assert.equal(sealed.versions[1].sourceId, initial.workingFile.id);
  assert.notEqual(sealed.versions[0].sourceId, initial.workingFile.id);
  assert.equal(sealed.versions[0].pdfId, sealed.workingFile.id);
  assert.equal(sealed.fileCount, initial.fileCount+1);
  assert.ok(sealed.comments.every(c => c.version === initial.version && !c.suggestion.canUndo));
  fails(await negotiate(head, sealed, "CA_HAI"));
  fails(await seal(sealed));
  fails(await resolve(head, sealed, key, "undo"));
  fails(await importPdf(head, sealed, "PDF 3"));
  const changed = await upload(head, sealed, "PDF 3");
  const latest = await upload(head, changed, "PDF 4");
  assert.deepEqual([latest.phase4.stage, latest.versions.length], ["external", 2]);
  fails(await seal(latest));
  fails(await negotiate(head, latest));
  ok(await negotiate(head, latest, "PHAP_CHE"));
  const v2 = await detail(legal, id);
  assert.deepEqual(v2.versions.map(v => contractVersionName(v2, v.version)),
    ["Bản sau thương thảo", "Bản hoàn thành thẩm định", "Bản soạn thảo"]);
  assert.deepEqual([v2.status, versionLabel(v2.version), v2.levelOneVersion], ["THAM_DINH_LAI", "V2", 2]);
  ok(await vote(legal, v2, "PHAP_CHE"));
  const reviewed = await detail(head, id);
  fails(await negotiate(head, reviewed, "PHAP_CHE"));
  ok(await negotiate(head, reviewed));
  assert.equal((await detail(head, id)).status, "DUYET_DONG_THOI");
});

test("Đồng duyệt chỉ đọc, từ chối trả về thương thảo và giữ chỉnh sửa cũ cho lần thẩm định lại", async () => {
  const ctx = await appraisalSetup();
  const { author, legal } = ctx;
  const h = await toNegotiation(ctx);
  ok(await negotiate(author, h));
  const turn = await detail(legal, h.id);
  assert.equal(turn.status, "DUYET_DONG_THOI");
  const voteId = turn.phase4.turns.find(t => t.mine).id;
  for (const [actor] of finalActors(ctx)) {
    const view = await detail(actor, h.id);
    assert.equal(view.canReview, true);
    assert.equal(view.canComment, false);
    assert.equal(view.attachmentTurnId, undefined);
    fails(await comment(actor, view));
    fails(await comment(actor, view, {anchor: region}));
    fails(await suggest(actor, view, quote("PDF 1"), "PDF 2"));
  }
  const { uploadContractAttachment } = require("../../src/actions/contract-attachments.ts");
  const form = new FormData();
  form.set("file", new File([await (await PDFDocument.create()).save()], "test.pdf", {type:"application/pdf"}));
  fails(await legal.as(() => uploadContractAttachment({id:h.id, turnId:voteId, requestId:randomUUID()}, form)));
  // Mô phỏng hồ sơ từng ghi chỉnh sửa trước khi đồng duyệt chuyển sang chỉ đọc.
  const {id:key} = await db.y_kien_hop_dong.create({data:{
    company_id:legal.session.companyId, hop_dong_id:h.id, phien_ban_id:turn.versions[0].id,
    tep_id:turn.versions[0].pdfId, luot_xu_ly_id:voteId, nhan_su_tao_id:legal.employee, tai_khoan_tao_id:legal.id,
    noi_dung:"PDF 2", vi_tri:{...quote("PDF 1"),suggestion:{reason:""}}, trang_thai:"MO",
  }});
  const note = (await detail(legal,h.id)).comments.find(c => c.id === key);
  assert.equal(note.canDelete, false);
  assert.equal(note.suggestion.canEdit, false);
  fails(await revise(legal, turn, note, "PDF 3"));
  fails(await comment(legal, turn, {parentId:key}));
  const { changeContractCommentVisibility } = require("../../src/actions/contract-review.ts");
  fails(await legal.as(() => changeContractCommentVisibility({id:h.id, revision:turn.revision,
    version:turn.version, action:"delete", commentId:key, updatedAt:note.updatedAt})));
  ok(await vote(legal, turn, "PHAP_CHE", { decision:"return", note:"Cần sửa điều khoản" }));
  const returned = await detail(author, h.id);
  assert.equal(returned.history.find(item => item.id === voteId).outcome, "Từ chối");
  // Hồ sơ từ 4.2 đã ghi đồng ý nhưng chưa có tệp sửa.
  const old = await db.y_kien_hop_dong.findUniqueOrThrow({ where: { id:key } });
  await db.y_kien_hop_dong.update({ where: { id:key }, data: {
    vi_tri: { ...old.vi_tri, suggestion:{ ...old.vi_tri.suggestion, resolution:{ status:"agreed", round:returned.round } } },
    trang_thai:"DA_XU_LY", tai_khoan_xac_nhan_id:author.id, xac_nhan_luc:new Date(),
  } });
  const legacy = await detail(author, h.id);
  assert.equal(legacy.phase4.stage, "decide");
  fails(await negotiate(author, legacy, "PHAP_CHE"));
  fails(await resolve(author, legacy, key, "accept"));
  const changed = await detail(author, h.id);
  ok(await negotiate(author, changed, null, { decision:"seal" }));
  const sealed = await detail(author, h.id);
  assert.deepEqual([sealed.phase4.stage, sealed.phase4.required, versionLabel(sealed.version)], ["ready", true, "V1"]);
  fails(await negotiate(author, sealed));
  ok(await negotiate(author, sealed, "PHAP_CHE"));
  const recheck = await detail(legal, h.id);
  assert.equal(recheck.versions.length, 2);
  ok(await vote(legal, recheck, "PHAP_CHE"));
  ok(await negotiate(author, await detail(author, h.id)));
  const final = await detail(author, h.id);
  assert.equal(final.phase4.turns.length, 4);
  assert.equal(final.version, sealed.version);
});

test("Thương thảo giữ bản chốt, thẩm định lại tuần tự rồi riêng từng bên, đúng người trực tiếp kết luận", async () => {
  const ctx = await appraisalSetup();
  const { author, head, lead, assistant, chief, accounting, legal, reader } = ctx;
  const initial = await toNegotiation(ctx, author, assistant);
  const { id } = initial;
  const fileId = initial.workingFile.id;
  const lease = await startContractOfficeLease(id, fileId);
  try {
    await assert.rejects(db.$transaction(tx => contractOfficeFile(tx, author.session, {contractId:id, fileId, lease})), /đã khóa/);
    const copy = await PDFDocument.create();
    copy.addPage().drawText("Late office save");
    await assert.rejects(writeContractFile(author.session, {contractId:id, name:"test.pdf", bytes:Buffer.from(await copy.save()),
      office:{fileId,mime:"application/pdf"}, requestId:lease}), /đã khóa/);
  } finally { await releaseContractOfficeLease(id, fileId, lease); }
  const edit = (actor) => actor.as(() => saveContractDraft({
    ...fields, id, revision: initial.revision, requestId: randomUUID(), partner: "Đối tác mới",
  }));
  assert.equal(initial.canEdit, false);
  assert.equal(initial.canNegotiate, true);
  fails(await edit(reader));
  fails(await importPdf(reader, initial, "PDF 2"));
  fails(await negotiate(reader, initial));
  fails(await negotiate(head, initial));
  fails(await negotiate(author, initial, null, { decision: "reassess" }));
  fails(await edit(author));
  const edited = await detail(author, id);
  assert.equal(edited.partner, "");
  assert.equal(edited.phase4.changed, false);
  const changed = await upload(author, edited, "PDF 2");
  assert.equal(changed.phase4.changed, true);
  assert.equal(changed.versions.length, 1);
  fails(await negotiate(author, initial));
  fails(await negotiate(author, changed));
  fails(await send(author, changed));
  await checkRecipients(id, author);
  const request = { requestId: randomUUID() };
  const manager = await ctx.account("Quản lý hạn", ctx.dept, ["MANAGE_DEADLINES"]);
  const { settings } = ok(await manager.as(() => saveDeadlineSettings({
    version: null, days: { ...defaultDeadlineDays, LAI_PHAP_CHE: 3, LAI_KE_TOAN_TRUONG: 4 },
  })));
  const retry = () => negotiate(author, changed, "CA_HAI", request);
  (await Promise.all([retry(), retry()])).forEach(ok);
  await checkRecipients(id, assistant);
  const pc = await detail(assistant, id);
  const reassessment = { hop_dong_id: id, dot_xu_ly: pc.round, buoc: "THAM_DINH_LAI" };
  const limits = () => db.han_xu_ly_hop_dong.findMany({ where: reassessment, orderBy: { id: "asc" } });
  const first = await limits();
  assert.deepEqual(first.map(l => [l.nhanh, l.so_ngay, l.cau_hinh_han_id]), [["PHAP_CHE", 3, settings.version]]);
  assert.deepEqual(pc.deadlines.map(l => l.branch), ["PHAP_CHE"]);
  const notYet = await detail(chief, id);
  assert.deepEqual([notYet.pending, notYet.canReview, notYet.canComment], [false, false, false]);
  fails(await comment(chief, notYet));
  fails(await vote(chief, pc, "PHAP_CHE"));
  // Hạn của cấp kế tiếp lấy cấu hình tại thời điểm bàn giao thực tế.
  const updated = ok(await manager.as(() => saveDeadlineSettings({
    version: settings.version, days: { ...defaultDeadlineDays, LAI_KE_TOAN_TRUONG: 6, LAI_TRUONG_PHONG_KE_TOAN: 5 },
  })));
  assert.deepEqual(await limits(), first);
  assert.deepEqual([pc.status, pc.phase4.scope, pc.version], ["THAM_DINH_LAI", "CA_HAI", 2]);
  assert.equal(pc.versions.length, 2);
  assert.equal(pc.versions.find((v) => v.version === 1).id, initial.versions[0].id);
  assert.equal(pc.versions[0].snapshot.partner, "");
  assert.equal(pc.versions[1].snapshot.partner, "");
  const locked = await detail(author, id);
  fails(await importPdf(author, locked, "PDF 3"));
  fails(await vote(legal, pc, "PHAP_CHE"));
  fails(await vote(reader, pc, "PHAP_CHE"));
  fails(await decide(assistant, pc));
  const suggestion = ok(await comment(assistant, pc, { anchor: region, body: "Thêm kỳ thanh toán" })).id;
  const confirmation = { requestId: randomUUID() };
  const approveLegal = () => vote(assistant, pc, "PHAP_CHE", confirmation);
  (await Promise.all([approveLegal(), approveLegal()])).forEach(ok);
  await checkRecipients(id, chief);
  const chiefView = await detail(chief, id);
  assert.deepEqual(chiefView.deadlines.map(l => l.branch), ["KE_TOAN_TRUONG"]);
  assert.equal((await detail(accounting, id)).pending, false);
  fails(await vote(assistant, pc, "PHAP_CHE"));
  ok(await vote(chief, chiefView, "KE_TOAN_TRUONG"));
  await checkRecipients(id, accounting);
  const tpkt = await detail(accounting, id);
  assert.equal(tpkt.status, "THAM_DINH_LAI");
  assert.deepEqual(tpkt.deadlines.map(l => l.branch), ["TRUONG_PHONG_KE_TOAN"]);
  const stages = await limits();
  assert.deepEqual(stages.map(l => [l.nhanh, l.so_ngay, l.cau_hinh_han_id, !!l.ket_thuc_luc]), [
    ["PHAP_CHE", 3, settings.version, true],
    ["KE_TOAN_TRUONG", 6, updated.settings.version, true],
    ["TRUONG_PHONG_KE_TOAN", 5, updated.settings.version, false],
  ]);
  const decisions = await db.luot_xu_ly_hop_dong.findMany({
    where: { ...reassessment, quyet_dinh: "DONG_Y" }, orderBy: { id: "asc" },
  });
  assert.deepEqual(decisions.map(t => t.vai_tro), ["PHAP_CHE", "KE_TOAN_TRUONG"]);
  assert.ok(stages[1].bat_dau_luc >= decisions[0].ket_thuc_luc);
  assert.ok(stages[2].bat_dau_luc >= decisions[1].ket_thuc_luc);
  ok(await vote(accounting, tpkt, "TRUONG_PHONG_KE_TOAN"));
  assert.ok((await limits()).every(l => l.ket_thuc_luc));
  await checkRecipients(id, author);
  const result = await detail(author, id);
  assert.deepEqual([result.status, result.phase4.changed, result.levelOneVersion], ["THUONG_THAO", false, 1]);
  fails(await resolve(author, result, suggestion, "keep"));
  for (const [scope, version, roles] of [
    ["KE_TOAN", 3, [[chief, "KE_TOAN_TRUONG"], [accounting, "TRUONG_PHONG_KE_TOAN"]]],
    ["PHAP_CHE", 4, [[assistant, "PHAP_CHE"]]],
  ]) {
    const source = await upload(author, await detail(author, id), "PDF " + version);
    ok(await negotiate(author, source, scope));
    for (const [actor, role] of roles) {
      await checkRecipients(id, actor);
      const h = await detail(actor, id);
      assert.deepEqual([h.version, h.versions.length, h.levelOneVersion, h.phase4.scope], [version, version, 1, scope]);
      ok(await vote(actor, h, role));
    }
    await checkRecipients(id, author);
  }
  ok(await negotiate(author, await detail(author, id)));
  await checkRecipients(id, head, assistant, chief, accounting);
  const final = await detail(assistant, id);
  assert.deepEqual([final.version, final.status], [4, "DUYET_DONG_THOI"]);
  assert.equal((await detail(lead, id)).pending, false);
  assert.equal((await detail(legal, id)).pending, false);
  fails(await vote(lead, await detail(head, id), "TRUONG_PHONG"));
  fails(await vote(legal, final, "PHAP_CHE"));
});

test("Trưởng phòng tự ghi nhận, hai vai trò Kế toán của cùng người vẫn cần hai phiếu và chỉ bàn giao một lần", async () => {
  const ctx = await setup();
  const { head, legal } = ctx;
  const dual = await ctx.account("Hằng", ctx.team, ["CHIEF_APPROVE", "ACCOUNTING_APPROVE"]);
  const h = await toNegotiation({ ...ctx, chief: dual, accounting: dual }, head);
  const { id } = h;
  ok(await negotiate(head, h));
  await checkRecipients(id, legal, dual, dual);
  await notice(dual, id);
  await checkInbox(dual, id, 1);
  const turns = await detail(dual, id);
  assert.equal(turns.phase4.turns.length, 4);
  assert.equal(turns.deadlines.length, 1);
  assert.equal(turns.deadlines[0].branch, "CHUNG");
  assert.deepEqual(turns.phase4.turns.filter((t) => t.state === "auto").map((t) => t.role), ["TRUONG_PHONG"]);
  assert.equal(turns.phase4.turns.filter((t) => t.mine).length, 2);
  const audit = await auditCount(id, dual);
  const request = { requestId: randomUUID() };
  const approve = () => vote(dual, turns, "KE_TOAN_TRUONG", request);
  ok(await approve());
  ok(await approve());
  fails(await vote(dual, turns, "KE_TOAN_TRUONG"));
  fails(await vote(dual, turns, "TRUONG_PHONG_KE_TOAN", request));
  assert.equal(await auditCount(id, dual), audit + 1);
  await checkRecipients(id, legal, dual);
  await checkInbox(dual, id, 1);
  const remaining = await detail(dual, id);
  assert.deepEqual(remaining.phase4.turns.filter((t) => t.mine).map((t) => t.role), ["TRUONG_PHONG_KE_TOAN"]);
  const pc = await detail(legal, id);
  (await Promise.all([vote(dual, remaining, "TRUONG_PHONG_KE_TOAN"), vote(legal, pc, "PHAP_CHE")])).forEach(ok);
  await checkHandoff(head, id);
  assert.equal(await auditCount(id, dual), audit + 2);
});

test("Yêu cầu sửa khi đã đồng ý 3/4 giữ lịch sử, bắt buộc thẩm định lại và bỏ phiếu mới trên cùng phiên bản", async () => {
  const ctx = await appraisalSetup();
  const { author, legal, accounting } = ctx;
  const h = await toNegotiation(ctx);
  const { id } = h;
  ok(await negotiate(author, h));
  const actors = finalActors(ctx);
  const first = await Promise.all(actors.map(([actor]) => detail(actor, id)));
  for (const [i, [actor, role]] of actors.slice(0, 3).entries()) ok(await vote(actor, first[i], role));
  await checkRecipients(id, accounting);
  const last = await detail(accounting, id);
  assert.equal(last.phase4.turns.filter((t) => t.state === "approved").length, 3);
  fails(await vote(accounting, last, "TRUONG_PHONG_KE_TOAN", { decision: "return", note: " " }));
  const note = "Kiểm tra lại điều khoản phạt";
  ok(await vote(accounting, last, "TRUONG_PHONG_KE_TOAN", { decision: "return", note }));
  await checkRecipients(id, author);
  const back = await detail(author, id);
  assert.deepEqual([back.status, back.phase4.required], ["THUONG_THAO", true]);
  const previous = back.history.filter((t) => t.stepCode === "DUYET_DONG_THOI");
  assert.equal(previous.filter((t) => t.outcomeCode === "DONG_Y").length, 3);
  assert.ok(previous.some((t) => t.reason === note));
  fails(await negotiate(author, back));
  const identical = await upload(author, back);
  assert.equal(identical.phase4.changed, false);
  assert.equal(identical.phase4.required, true);
  ok(await negotiate(author, identical, "PHAP_CHE"));
  await checkRecipients(id, legal);
  ok(await vote(legal, await detail(legal, id), "PHAP_CHE"));
  const again = await detail(author, id);
  assert.deepEqual([again.phase4.required, again.version, again.versions.length], [false, 1, 1]);
  ok(await negotiate(author, again));
  await checkRecipients(id, ...actors.map(([actor]) => actor));
  const fresh = await Promise.all(actors.map(([actor]) => detail(actor, id)));
  assert.equal(fresh[0].phase4.turns.filter((t) => t.state === "pending").length, 4);
  assert.ok(fresh[0].round > first[0].round);
  fails(await vote(accounting, last, "TRUONG_PHONG_KE_TOAN", { revision: fresh[3].revision }));
  (await Promise.all(actors.map(([actor, role], i) => vote(actor, fresh[i], role)))).forEach(ok);
  await checkHandoff(author, id);
  const done = await detail(author, id);
  assert.deepEqual([done.version, done.versions.length], [1, 1]);
  assert.equal(done.history.filter((t) => t.stepCode === "DUYET_DONG_THOI").length, 8);
});

test("Yêu cầu sửa dừng các lượt còn mở khi đồng duyệt hoặc thẩm định lại, không thể thao tác từ màn hình cũ", async () => {
  const ctx = await appraisalSetup();
  const { head, legal, assistant, chief, accounting } = ctx;
  const h = await toNegotiation(ctx, head);
  const { id } = h;
  ok(await negotiate(head, h));
  for (const [step, closed, actor, role] of [
    ["DUYET_DONG_THOI", 2, chief, "KE_TOAN_TRUONG"],
    ["THAM_DINH_LAI", 0, legal, "PHAP_CHE"],
  ]) {
    const waiting = await detail(actor, id);
    assert.equal(waiting.status, step);
    const pc = await detail(legal, id);
    ok(await vote(legal, pc, "PHAP_CHE", { decision: "return", note: "Đề nghị làm rõ căn cứ" }));
    await checkRecipients(id, head);
    const back = await detail(head, id);
    assert.deepEqual([back.status, back.phase4.required], ["THUONG_THAO", true]);
    assert.equal(await db.luot_xu_ly_hop_dong.count({
      where: { hop_dong_id: id, buoc: step, dot_xu_ly: waiting.round, trang_thai: "DA_HUY" },
    }), closed);
    if (step === "THAM_DINH_LAI") {
      // Pháp chế yêu cầu sửa ngay, cả hai cấp Kế toán chưa từng nhận việc trong đợt này.
      const round = { hop_dong_id: id, buoc: step, dot_xu_ly: waiting.round };
      assert.equal(await db.luot_xu_ly_hop_dong.count({ where: { ...round, vai_tro: { not: "PHAP_CHE" } } }), 0);
      assert.equal(await db.han_xu_ly_hop_dong.count({ where: { ...round, nhanh: { not: "PHAP_CHE" } } }), 0);
    }
    fails(await vote(actor, waiting, role));
    fails(await comment(actor, waiting));
    fails(await negotiate(head, back));
    ok(await negotiate(head, back, "CA_HAI"));
    await checkRecipients(id, legal);
    fails(await vote(actor, waiting, role));
  }
  const pc = await detail(legal, id);
  assert.equal(pc.canAssign, true);
  const openLimits = () => db.han_xu_ly_hop_dong.findMany({ where: { hop_dong_id: id, ket_thuc_luc: null } });
  const originalLimit = await openLimits();
  assert.deepEqual(originalLimit.map(l => l.nhanh), ["PHAP_CHE"]);
  ok(await assign(legal, pc, assistant));
  await checkRecipients(id, assistant);
  const initial = await detail(assistant, id);
  assert.deepEqual(await openLimits(), originalLimit);
  fails(await vote(legal, pc, "PHAP_CHE"));
  ok(await assign(legal, await detail(legal, id)));
  await checkRecipients(id, legal);
  assert.deepEqual(await openLimits(), originalLimit);
  ok(await assign(legal, await detail(legal, id), assistant));
  await checkRecipients(id, assistant);
  fails(await vote(assistant, initial, "PHAP_CHE"));
  assert.deepEqual(await openLimits(), originalLimit);
  const delegated = await detail(assistant, id);
  assert.equal(delegated.phase4.scope, "CA_HAI");
  ok(await vote(assistant, delegated, "PHAP_CHE"));
  await checkRecipients(id, chief);
  assert.deepEqual((await openLimits()).map(l => l.nhanh), ["KE_TOAN_TRUONG"]);
  ok(await vote(chief, await detail(chief, id), "KE_TOAN_TRUONG"));
  await checkRecipients(id, accounting);
  ok(await vote(accounting, await detail(accounting, id), "TRUONG_PHONG_KE_TOAN"));
  const final = await detail(head, id);
  assert.equal(final.versions.length, 1);
  ok(await negotiate(head, final));
  await checkRecipients(id, chief, assistant, accounting);
  const again = await detail(head, id);
  assert.equal(again.phase4.turns.filter((t) => t.state === "auto").length, 1);
});

test("Thẩm định lại tuần tự giữ lượt khi thiếu Kế toán trưởng, trả sửa không mở cấp sau", async () => {
  const ctx = await appraisalSetup();
  const { head, legal, chief, accounting } = ctx;
  const h = await toNegotiation(ctx, head);
  const { id } = h;
  ok(await negotiate(head, await upload(head, h, "PDF 2"), "CA_HAI"));
  await checkRecipients(id, legal);
  const pc = await detail(legal, id);
  await setRole(chief, false);
  fails(await vote(legal, pc, "PHAP_CHE"));
  await checkRecipients(id, legal);
  const retry = await detail(legal, id);
  assert.equal(retry.revision, pc.revision);
  assert.deepEqual(retry.deadlines, pc.deadlines);
  await setRole(chief, true);
  ok(await vote(legal, retry, "PHAP_CHE"));
  await checkRecipients(id, chief);
  const ktt = await detail(chief, id);
  ok(await vote(chief, ktt, "KE_TOAN_TRUONG", { decision: "return", note: "Kiểm tra lại giá trị" }));
  await checkRecipients(id, head);
  const back = await detail(head, id);
  assert.equal(back.phase4.required, true);
  const round = { hop_dong_id: id, buoc: "THAM_DINH_LAI", dot_xu_ly: ktt.round };
  const decisions = await db.luot_xu_ly_hop_dong.findMany({ where: round, orderBy: { id: "asc" } });
  assert.deepEqual(decisions.map(t => [t.vai_tro, t.quyet_dinh]), [
    ["PHAP_CHE", "DONG_Y"], ["KE_TOAN_TRUONG", "YEU_CAU_SUA"],
  ]);
  assert.equal(await db.han_xu_ly_hop_dong.count({ where: { ...round, ket_thuc_luc: null } }), 0);
  fails(await negotiate(head, back));
  ok(await negotiate(head, back, "CA_HAI"));
  await checkRecipients(id, legal);
  const next = await detail(legal, id);
  assert.equal(next.version, pc.version);
  assert.ok(next.round > pc.round);
  ok(await vote(legal, next, "PHAP_CHE"));
  await checkRecipients(id, chief);
  fails(await vote(chief, ktt, "KE_TOAN_TRUONG"));
  ok(await vote(chief, await detail(chief, id), "KE_TOAN_TRUONG"));
  await checkRecipients(id, accounting);
  ok(await vote(accounting, await detail(accounting, id), "TRUONG_PHONG_KE_TOAN"));
  await checkRecipients(id, head);
});

test("Thu hồi quyền buộc chọn lại người kết luận, thiếu người nhận không tạo bản hay mất phiếu cuối", async () => {
  const ctx = await appraisalSetup();
  const { head, legal, second, assistant, chief, accounting } = ctx;
  const h = await toNegotiation(ctx, head);
  const { id } = h;
  await setRole(legal, false);
  assert.ok((await detail(head, id)).phase4.finalIssue);
  fails(await negotiate(head, h));
  const changed = await upload(head, h, "PDF 2");
  await setRole(second, false);
  fails(await negotiate(head, changed, "CA_HAI"));
  await checkRecipients(id, head);
  const unchanged = await detail(head, id);
  assert.deepEqual([unchanged.revision, unchanged.versions.length], [changed.revision, 1]);
  await setRole(second, true);
  ok(await negotiate(head, changed, "PHAP_CHE"));
  await checkRecipients(id, second);
  await checkNoAccess(assistant, id);
  ok(await vote(second, await detail(second, id), "PHAP_CHE"));
  await setRole(legal, true);
  ok(await negotiate(head, await detail(head, id)));
  await checkRecipients(id, second, chief, accounting);
  const pc = await detail(second, id);
  fails(await vote(legal, pc, "PHAP_CHE"));
  await setRole(second, false);
  fails(await vote(second, pc, "PHAP_CHE"));
  fails(await comment(second, pc));
  await checkRecipients(id, second, chief, accounting);
  await setRole(second, true);
  ok(await vote(second, pc, "PHAP_CHE"));
  ok(await vote(chief, await detail(chief, id), "KE_TOAN_TRUONG"));
  const last = await detail(accounting, id);
  await setRole(head, false);
  fails(await vote(accounting, last, "TRUONG_PHONG_KE_TOAN"));
  await checkRecipients(id, accounting);
  const retry = await detail(accounting, id);
  assert.equal(retry.revision, last.revision);
  assert.equal(retry.phase4.turns.filter((t) => t.mine).length, 1);
  await setRole(head, true);
  ok(await vote(accounting, retry, "TRUONG_PHONG_KE_TOAN"));
  await checkHandoff(head, id);
});

test("Thương thảo Word nhận đầy đủ chỉnh sửa của nhiều cấp vào cùng PDF, giữ bản trình và ghi chú", async () => {
  const { head, legal, chief, accounting, reader } = await appraisalSetup();
  const id = await draft(head);
  const file = await Packer.toBuffer(new Document({ sections: [{ children: [
    new Paragraph("Địa chỉ 12 Nguyễn Trãi."), new Paragraph("Báo trước 30 ngày."),
  ] }] }));
  const first = await uploadWordFile(head, await detail(head, id), file);
  ok(await send(head, first));
  const pc = await detail(legal, id);
  const address = ok(await suggest(legal, pc, await wordAnchor(pc, "12 Nguyễn Trãi"), "18 Lê Lợi")).id;
  ok(await comment(legal,pc));
  ok(await decide(legal,pc));
  const ktt = await detail(chief,id);
  const deadline = ok(await suggest(chief, ktt, await wordAnchor(ktt, "30 ngày"), "45 ngày")).id;
  ok(await decide(chief,ktt));
  ok(await decide(accounting, await detail(accounting,id)));
  const original=await detail(head,id);
  assert.equal(original.mandatoryChanges,0);
  fails(await resolve(head,original,address,"keep"));
  fails(await resolveGroup(head,original,[deadline],"accept"));
  fails(await negotiate(reader,original,null,{decision:"seal"}));
  fails(await negotiate(head,original,null,{decision:"seal",positions:[]}));
  fails(await negotiate(head,original,null,{decision:"seal"}));
  const done=await detail(head,id);
  assert.equal(done.mandatoryChanges,0);
  assert.equal(done.versions.length,2);
  assert.equal(done.round,original.round);
  assert.equal(done.workingFile.pdfStatus,"ready");
  const pair=await getContractFilePair(db,id,head.session.companyId,done.workingFile.id);
  assert.equal(pair.pdf.id,done.versions[0].pdfId);
  assert.notEqual(pair.pdf.id,pair.source.id);
  const rendered = Buffer.from(await (await previewPdf(head,done)).arrayBuffer());
  assert.equal(await readVersionQr(rendered),
    `http://app.test/contracts/${id}?versionId=${done.versions[0].id}&fileId=${pair.pdf.id}`);
  assert.deepEqual(Buffer.from(await (await previewPdf(head,done,pair.source.id)).arrayBuffer()), rendered);
  assert.notDeepEqual(rendered, await readContractBytes(pair.pdf));
  assert.match(await wordXml(first.workingFile.id),/12 Nguyễn Trãi/);
  const updated=await wordXml(pair.source.id);
  assert.match(updated,/18 Lê Lợi/);
  assert.match(updated,/45 ngày/);
  assert.equal(done.comments.filter(c=>c.suggestion?.status==="accepted").length,2);
  assert.equal(done.comments.filter(c=>!c.suggestion).length,1);
  assert.ok(done.comments.every(c=>c.version===pc.version));
  ok(await importPdfBytes(head, done, rendered, "negotiated"));
  const unchanged = await detail(head, id);
  assert.equal(unchanged.phase4.stage, "ready");
  assert.equal(unchanged.versions.length, 2);
  ok(await negotiate(head, unchanged));
});

require("./contracts-khdt.cjs")({
  db, setup, appraisalSetup, ok, fails, ready, send, decide, detail, checkRecipients, checkNoAccess, checkInbox,
  setRole, negotiate, upload, saveDraft, loadContractRegister,
});

require("./contracts-legal-word.cjs")({
  db, appraisalSetup, ok, fails, draft, detail, send, decide, assign, suggest, uploadWordFile, wordAnchor, wordXml,
  negotiate, vote, checkRecipients, previewPdf, download, setRole, toLegal,
});

require("./contracts-negotiation-draft.cjs")({
  db, appraisalSetup, ok, fails, draft, detail, send, decide, suggest, uploadWordFile, wordAnchor, wordXml,
  toNegotiation, quote, negotiate, vote, checkRecipients, previewPdf, upload, importPdf,
});

require("./contracts-negotiation-office.cjs")({
  db, appraisalSetup, ok, fails, draft, detail, send, decide, uploadWordFile, negotiate, previewPdf, importPdf,
});

require("./contracts-sign.cjs")({
  db, appraisalSetup, ok, fails, detail, toNegotiation, negotiate, vote, finalActors, upload, setRole,
  draft, send, decide, uploadWordFile,
  checkHandoff, checkRecipients, checkNoAccess, checkInbox, notice, auditCount, previewPdf, download, readVersionQr,
});

require("./contracts-attachments.cjs")({
  db, setup, appraisalSetup, ok, fails, ready, detail, send, decide, toNegotiation, negotiate, vote, finalActors,
  checkRecipients, previewPdf, download, setRole,
});

require("./contracts-delete-comment.cjs")({
  db, setup, ok, fails, ready, send, detail, comment, suggest, revise, decide, region, quote,
  draft, uploadWordFile, wordAnchor, wordXml, toLegal,
});

require("./contracts-lifecycle.cjs")({
  db, setup, appraisalSetup, ok, fails, ready, send, detail, comment, decide,
  toLegal, toNegotiation, negotiate, vote, finalActors, setRole, checkNoAccess, getDashboardInbox, suggest, quote,
  getAccountNotifications, loadContractRegister, saveDraft, auditCount, previewPdf,
});

require("./contracts-reminders.cjs")({
  db, setup, appraisalSetup, ok, ready, send, detail, decide, assign, toLegal, toNegotiation,
  negotiate, vote, getNotificationPulse, markNotificationRead,
});
