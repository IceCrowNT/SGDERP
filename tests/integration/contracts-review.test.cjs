/* eslint-disable @typescript-eslint/no-require-imports -- Chạy Server Actions thật trong DB thử PC01. */
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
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
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: request.getStore() }) }) };
  if (name === "next/cache") return { revalidatePath() {} };
  return load.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
const { readAccountSession } = require("../../src/lib/account-session.ts");
const { loadContractDetail, loadContractRegister } = require("../../src/lib/contract-queries.ts");
const { getDashboardInbox } = require("../../src/lib/dashboard-inbox.ts");
const {
  getNotificationPulse,
  getAccountNotifications,
  markNotificationRead,
} = require("../../src/actions/notification.ts");
const { saveContractDraft } = require("../../src/actions/contract.ts");
const { importContractFile } = require("../../src/actions/contract-files.ts");
const { resolveContractSuggestion } = require("../../src/actions/contract-suggestion.ts");
const { readContractBytes, startContractOfficeLease, releaseContractOfficeLease } = require("../../src/lib/contract-files.ts");
const { GET: download } = require("../../src/app/api/contracts/[contractId]/files/[fileId]/route.ts");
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
const previewPdf = (actor, h) => actor.as(() =>
  download(new Request("http://app.test/file?preview=1"), {
    params: Promise.resolve({ contractId: String(h.id), fileId: String(h.versions[0].pdfId) }),
  }),
);
const draft = async (actor) =>
  ok(await actor.as(() => saveContractDraft({ ...fields, requestId: randomUUID() }))).id;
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
async function importPdf(actor, h, text) {
  // Không đóng dấu thời gian để hai PDF cùng nội dung có cùng SHA-256.
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage().drawText(text);
  const body = new FormData();
  body.set("contractId", String(h.id));
  body.set("revision", String(h.revision));
  body.set("requestId", randomUUID());
  body.set("file", new File([await doc.save()], "Hop dong.pdf", { type: "application/pdf" }));
  return actor.as(() => importContractFile(body));
}
async function upload(actor, h, text = "PDF 1") {
  ok(await importPdf(actor, h, text));
  return detail(actor, h.id);
}
async function ready(actor) {
  return upload(actor, await detail(actor, await draft(actor)));
}
const suggest = (actor, h, anchor, replacement, reason = "") => actor.as(() => commentContract({
  id: h.id, revision: h.revision, version: h.version, anchor, suggestion: { replacement, reason },
}));
const resolve = (actor, h, commentId, decision) => actor.as(() => resolveContractSuggestion({
  id: h.id, revision: h.revision, version: h.version, commentId, decision,
}));
const region = { page: 1, rects: [{ x: 0.12, y: 0.3, width: 0.68, height: 0.03 }] };
const quote = (text) => ({ ...region, quote: text });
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
  const target = ok(await suggest(lead, h, region, "Sửa điều kiện bàn giao", "Thiếu thời hạn")).id;
  const regular = ok(await comment(lead, h, { anchor: region })).id;
  const text = ok(await suggest(lead, h, quote("PDF 1"), "PDF 2")).id;
  fails(await resolve(author, h, target, "keep"));
  ok(await decide(lead, h, "return", "Xem lại thời hạn"));
  const returned = await detail(author, id);
  assert.equal(returned.canApplyWord, false);
  assert.equal(returned.comments[0].body, "Thiếu thời hạn");
  assert.equal(returned.comments[0].suggestion.role, "Trưởng bộ phận");
  fails(await suggest(author, returned, region, "Tự đề xuất"));
  fails(await resolve(lead, returned, target, "keep"));
  fails(await resolve(reader, returned, target, "keep"));
  fails(await resolve(author, returned, target, "accept"));
  fails(await resolve(author, returned, text, "accept"));
  fails(await resolve(author, returned, regular, "keep"));
  fails(await resolve(author, { ...returned, version: 2 }, target, "keep"));
  ok(await comment(author, returned, { parentId:target, body:"Xin giữ nguyên" }));
  const race = await Promise.all([resolve(author, returned, target, "keep"), resolve(author, returned, target, "keep")]);
  assert.equal(race.filter(r => r.success).length, 1);
  const kept = await detail(author, id);
  assert.equal(kept.comments[0].suggestion.status, "kept");
  assert.equal(kept.comments[0].suggestion.canUndo, true);
  assert.equal(kept.workingFile.id, returned.workingFile.id);
  ok(await resolve(author, kept, target, "undo"));
  const reopened = await detail(author, id);
  assert.equal(reopened.comments[0].suggestion.status, "open");
  ok(await resolve(author, reopened, target, "keep"));
  ok(await send(author, await detail(author, id)));
  const again = await detail(lead, id);
  assert.deepEqual([again.version, again.round], [1, 2]);
  ok(await decide(lead, again, "return", "Yêu cầu mới"));
  const next = await detail(author, id);
  assert.equal(next.comments[0].suggestion.canUndo, false);
  fails(await resolve(author, next, target, "undo"));
});

test("Nhận nhiều đề xuất trên Word, hoàn tác đúng tệp, giữ bản trình và không ghi đè nháp sửa riêng", async () => {
  const { author, lead } = await setup();
  const id = await draft(author);
  const file = await Packer.toBuffer(new Document({ sections: [{ children: [
    new Paragraph("Báo trước ít nhất 30 ngày."), new Paragraph("Thanh toán theo tháng."),
    new Paragraph("Điều khoản khác."), new Paragraph("Điều khoản khác."),
  ] }] }));
  const uploadWord = h => uploadWordFile(author, h, file);
  const h = await uploadWord(await detail(author, id));
  ok(await send(author, h));
  const v1 = await detail(lead, id);
  const original = v1.versions[0].sourceId;
  const deadline = ok(await suggest(lead, v1, quote("ít nhất 30 ngày"), "ít nhất 45 ngày")).id;
  const payment = ok(await suggest(lead, v1, quote("theo tháng"), "theo quý")).id;
  const overlap = ok(await suggest(lead, v1, quote("30 ngày"), "60 ngày")).id;
  const repeated = ok(await suggest(lead, v1, quote("Điều khoản khác"), "Điều khoản mới")).id;
  const area = ok(await suggest(lead, v1, region, "Thêm ngày")).id;
  ok(await decide(lead, v1, "return", "Sửa hai điều"));
  const returned = await detail(author, id);
  assert.equal(returned.canApplyWord, true);
  fails(await resolve(author, returned, repeated, "accept"));
  fails(await resolve(author, returned, area, "accept"));
  const lease = await startContractOfficeLease(id, original);
  fails(await resolve(author, returned, deadline, "accept"));
  await releaseContractOfficeLease(id, original, lease);
  ok(await resolve(author, returned, deadline, "accept"));
  const first = await detail(author, id);
  assert.notEqual(first.workingFile.id, original);
  assert.equal(first.versions.length, 1);
  assert.match(await wordXml(first.workingFile.id), /45 ngày/);
  assert.match(await wordXml(original), /30 ngày/);
  fails(await resolve(author, returned, payment, "accept"));
  fails(await resolve(author, first, overlap, "accept"));
  ok(await resolve(author, first, payment, "accept"));
  const second = await detail(author, id);
  const changed = await wordXml(second.workingFile.id);
  assert.match(changed, /45 ngày/);
  assert.match(changed, /theo quý/);
  assert.equal(second.comments[0].suggestion.canUndo, false);
  fails(await resolve(author, second, deadline, "undo"));
  ok(await resolve(author, second, payment, "undo"));
  const restored = await detail(author, id);
  assert.equal(restored.workingFile.id, first.workingFile.id);
  assert.equal(restored.comments[0].suggestion.canUndo, true);
  ok(await resolve(author, restored, deadline, "undo"));
  const reset = await detail(author, id);
  assert.equal(reset.workingFile.id, original);
  ok(await resolve(author, reset, payment, "accept"));
  const manual = await uploadWord(await detail(author, id));
  assert.equal(manual.canApplyWord, false);
  fails(await resolve(author, manual, deadline, "accept"));
  fails(await resolve(author, manual, payment, "undo"));
  const revised = await upload(author, manual, "PDF 2");
  ok(await send(author, revised));
  const v2 = await detail(lead, id);
  assert.deepEqual([v2.version, v2.versions.length], [2, 2]);
  assert.match(await wordXml(original), /30 ngày/);
  ok(await decide(lead, v2, "return", "Kiểm tra bản mới"));
  fails(await resolve(author, await detail(author, id), deadline, "keep"));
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

test("Hai cấp, chuông, ý kiến theo bản, giải trình V1 và trình V2 từ đầu", async () => {
  const { author, lead, head, reader, legal, second, assistant } = await setup();
  const id = await draft(author);
  const empty = await detail(author, id);
  assert.match(empty.submitBlockedReason, /PDF/);
  assert.equal(empty.otherReaderCount, 1);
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
  assert.equal(v1.otherReaderCount, 0);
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
  await notice(head, id, /chốt mức 1.*thương thảo/i);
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
          const move = (dot_xu_ly, phien_ban_id) => db.luot_xu_ly_hop_dong.update({
            where: { id: approval.id }, data: { dot_xu_ly, phien_ban_id },
          });
          await move(1, approval.phien_ban_id);
          fails(await decide(accounting, turn));
          await move(4, turn.versions.find((v) => v.version === 1).id);
          fails(await decide(accounting, turn));
          await checkRecipients(id, accounting);
          await move(4, approval.phien_ban_id);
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

test("Thương thảo giữ bản chốt, thẩm định lại song song rồi riêng từng bên, đúng người trực tiếp kết luận", async () => {
  const ctx = await appraisalSetup();
  const { author, head, lead, assistant, chief, accounting, legal, reader } = ctx;
  const initial = await toNegotiation(ctx, author, assistant);
  const { id } = initial;
  const edit = (actor) => actor.as(() => saveContractDraft({
    ...fields, id, revision: initial.revision, requestId: randomUUID(), partner: "Đối tác mới",
  }));
  assert.equal(initial.canEdit, true);
  fails(await edit(reader));
  fails(await importPdf(reader, initial, "PDF 2"));
  fails(await negotiate(reader, initial));
  fails(await negotiate(head, initial));
  fails(await negotiate(author, initial, null, { decision: "reassess" }));
  ok(await edit(author));
  const edited = await detail(author, id);
  assert.equal(edited.partner, "Đối tác mới");
  assert.equal(edited.phase4.changed, false);
  const changed = await upload(author, edited, "PDF 2");
  assert.equal(changed.phase4.changed, true);
  assert.equal(changed.versions.length, 1);
  fails(await negotiate(author, initial));
  fails(await negotiate(author, changed));
  fails(await send(author, changed));
  await checkRecipients(id, author);
  const request = { requestId: randomUUID() };
  const retry = () => negotiate(author, changed, "CA_HAI", request);
  (await Promise.all([retry(), retry()])).forEach(ok);
  await checkRecipients(id, assistant, chief);
  const pc = await detail(assistant, id);
  assert.deepEqual([pc.status, pc.phase4.scope, pc.version], ["THAM_DINH_LAI", "CA_HAI", 2]);
  assert.equal(pc.versions.length, 2);
  assert.equal(pc.versions.find((v) => v.version === 1).id, initial.versions[0].id);
  assert.equal(pc.versions[0].snapshot.partner, "Đối tác mới");
  assert.equal(pc.versions[1].snapshot.partner, "");
  const locked = await detail(author, id);
  fails(await importPdf(author, locked, "PDF 3"));
  fails(await vote(legal, pc, "PHAP_CHE"));
  fails(await vote(reader, pc, "PHAP_CHE"));
  fails(await decide(assistant, pc));
  const suggestion = ok(await suggest(assistant, pc, region, "Thêm kỳ thanh toán")).id;
  ok(await vote(chief, await detail(chief, id), "KE_TOAN_TRUONG"));
  await checkRecipients(id, assistant, accounting);
  assert.equal((await detail(accounting, id)).status, "THAM_DINH_LAI");
  const tpkt = await detail(accounting, id);
  (await Promise.all([vote(assistant, pc, "PHAP_CHE"), vote(accounting, tpkt, "TRUONG_PHONG_KE_TOAN")])).forEach(ok);
  await checkRecipients(id, author);
  const result = await detail(author, id);
  assert.deepEqual([result.status, result.phase4.changed, result.levelOneVersion], ["THUONG_THAO", false, 1]);
  ok(await resolve(author, result, suggestion, "keep"));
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
  for (const [step, closed] of [["DUYET_DONG_THOI", 2], ["THAM_DINH_LAI", 1]]) {
    const waiting = await detail(chief, id);
    assert.equal(waiting.status, step);
    const pc = await detail(legal, id);
    ok(await vote(legal, pc, "PHAP_CHE", { decision: "return", note: "Đề nghị làm rõ căn cứ" }));
    await checkRecipients(id, head);
    const back = await detail(head, id);
    assert.deepEqual([back.status, back.phase4.required], ["THUONG_THAO", true]);
    assert.equal(await db.luot_xu_ly_hop_dong.count({
      where: { hop_dong_id: id, buoc: step, dot_xu_ly: waiting.round, trang_thai: "DA_HUY" },
    }), closed);
    fails(await vote(chief, waiting, "KE_TOAN_TRUONG"));
    fails(await comment(chief, waiting));
    fails(await negotiate(head, back));
    ok(await negotiate(head, back, "CA_HAI"));
    await checkRecipients(id, chief, legal);
    fails(await vote(chief, waiting, "KE_TOAN_TRUONG"));
  }
  const pc = await detail(legal, id);
  assert.equal(pc.canAssign, true);
  ok(await assign(legal, pc, assistant));
  await checkRecipients(id, assistant, chief);
  fails(await vote(legal, pc, "PHAP_CHE"));
  const delegated = await detail(assistant, id);
  assert.equal(delegated.phase4.scope, "CA_HAI");
  ok(await vote(assistant, delegated, "PHAP_CHE"));
  await checkRecipients(id, chief);
  ok(await vote(chief, await detail(chief, id), "KE_TOAN_TRUONG"));
  ok(await vote(accounting, await detail(accounting, id), "TRUONG_PHONG_KE_TOAN"));
  const final = await detail(head, id);
  assert.equal(final.versions.length, 1);
  ok(await negotiate(head, final));
  await checkRecipients(id, chief, assistant, accounting);
  const again = await detail(head, id);
  assert.equal(again.phase4.turns.filter((t) => t.state === "auto").length, 1);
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

test("Thương thảo Word chọn đúng địa chỉ trùng và đủ số CCCD, nhận hoặc hoàn tác cả nhóm trong một lần lưu", async () => {
  const { head, legal, chief, accounting, reader } = await appraisalSetup();
  const id = await draft(head);
  const file = await Packer.toBuffer(new Document({ sections: [{ children: [
    new Paragraph("Bên A tại 12 Nguyễn Trãi."), new Paragraph("Bên B tại 12 Nguyễn Trãi."),
    new Paragraph("CCCD số 012345678901."), new Paragraph("Báo trước 30 ngày."),
  ] }] }));
  const h = await uploadWordFile(head, await detail(head, id), file);
  ok(await send(head, h));
  const pc = await detail(legal, id);
  const address = ok(await suggest(legal, pc, quote("12 Nguyễn Trãi"), "18 Lê Lợi")).id;
  const pcNote = ok(await comment(legal, pc)).id;
  ok(await decide(legal, pc));
  const ktt = await detail(chief, id);
  const identity = ok(await suggest(chief, ktt, quote("12345678901"), "12345678902")).id;
  ok(await decide(chief, ktt));
  const tpk = await detail(accounting, id);
  assert.deepEqual([pc.commentRoleCode, ktt.commentRoleCode, tpk.commentRoleCode],
    ["PHAP_CHE", "KE_TOAN_TRUONG", "TRUONG_PHONG_KE_TOAN"]);
  const deadline = ok(await suggest(accounting, tpk, quote("30 ngày"), "45 ngày")).id;
  const overlap = ok(await suggest(accounting, tpk, quote("Báo trước 30 ngày"), "Báo trước 60 ngày")).id;
  const accountingNote = ok(await comment(accounting, tpk)).id;
  ok(await decide(accounting, tpk));
  const original = await detail(head, id);
  const source = original.workingFile.id;
  const xml = await wordXml(source);
  assert.equal(original.status, "THUONG_THAO");
  const item = (data, commentId) => data.comments.find(c => c.id === commentId);
  for (const [commentId, code, name] of [
    [pcNote, "PHAP_CHE", "Pháp chế"], [address, "PHAP_CHE", "Pháp chế"],
    [identity, "KE_TOAN_TRUONG", "Kế toán trưởng"], [accountingNote, "TRUONG_PHONG_KE_TOAN", "Trưởng phòng Kế toán"],
  ]) {
    const c = item(original, commentId);
    assert.deepEqual([c.roleCode, c.role], [code, name]);
  }
  const group = [address, identity];
  const accept = (actor, data, commentIds, positions = []) => actor.as(() => resolveContractSuggestion({
    id, revision: data.revision, version: data.version, decision: "accept", commentIds, positions,
  }));
  const audit = await auditCount(id, head);
  for (const actor of [reader, legal]) {
    const denied = await accept(actor, original, group);
    fails(denied);
    assert.equal(denied.choice, undefined);
  }
  fails(await accept(head, original, [deadline, pcNote]));
  fails(await accept(head, original, [deadline, overlap]));
  const positions = [];
  while (positions.length < group.length) {
    const result = await accept(head, original, group, positions);
    fails(result);
    assert.ok(result.choice, result.error);
    const { commentId, choices } = result.choice;
    assert.ok(group.includes(commentId) && !positions.some(p => p.commentId === commentId));
    if (commentId === address) {
      assert.equal(choices.length, 2);
      assert.equal(choices[1].occurrence, 2);
      assert.match(choices[1].before, /Bên B tại/);
      assert.equal(choices[1].original, "12 Nguyễn Trãi");
      positions.push({ commentId, offset: choices[1].offset });
    } else {
      assert.equal(choices.length, 1);
      assert.deepEqual([choices[0].original, choices[0].replacement], ["012345678901", "012345678902"]);
      positions.push({ commentId, offset: choices[0].offset });
    }
  }
  const tampered = positions.map(p => p.commentId === address ? { ...p, offset: p.offset + 1 } : p);
  fails(await accept(head, original, group, tampered));
  const untouched = await detail(head, id);
  assert.deepEqual([untouched.revision, untouched.fileCount, untouched.workingFile.id],
    [original.revision, original.fileCount, source]);
  assert.equal(await auditCount(id, head), audit);
  for (const key of [...group, deadline, overlap]) assert.equal(item(untouched, key).suggestion.status, "open");

  ok(await accept(head, original, group, positions));
  const batch = await detail(head, id);
  assert.deepEqual([batch.revision, batch.fileCount, batch.versions.length], [original.revision + 1, original.fileCount + 2, 1]);
  assert.equal(await auditCount(id, head), audit + 1);
  const files = await db.tep_hop_dong.findMany({
    where: { hop_dong_id: id, id: { gte: batch.workingFile.id } }, orderBy: { id: "asc" }, select: { loai_tep: true },
  });
  assert.deepEqual(files.map(f => f.loai_tep), ["LAM_VIEC", "PDF_TRINH"]);
  for (const key of group) {
    const proposal = item(batch, key).suggestion;
    assert.deepEqual([proposal.status, proposal.batchSize, proposal.canUndo], ["accepted", 2, true]);
  }
  const checkChanges = async data => {
    const content = await wordXml(data.workingFile.id);
    assert.match(content, /Bên A tại 12 Nguyễn Trãi\./);
    assert.match(content, /Bên B tại 18 Lê Lợi\./);
    assert.match(content, /CCCD số 012345678902\./);
    return content;
  };
  assert.match(await checkChanges(batch), /Báo trước 30 ngày/);
  fails(await accept(head, original, group, positions));
  ok(await resolve(head, batch, deadline, "accept"));
  const next = await detail(head, id);
  assert.match(await checkChanges(next), /Báo trước 45 ngày/);
  assert.equal(item(next, address).suggestion.canUndo, false);
  fails(await resolve(head, next, identity, "undo"));
  ok(await resolve(head, next, deadline, "undo"));
  const restored = await detail(head, id);
  assert.equal(restored.workingFile.id, batch.workingFile.id);
  ok(await resolve(head, restored, identity, "undo"));
  const reset = await detail(head, id);
  assert.equal(reset.workingFile.id, source);
  for (const key of [...group, deadline]) assert.equal(item(reset, key).suggestion.status, "open");
  fails(await resolve(head, reset, address, "undo"));

  ok(await accept(head, reset, group, positions));
  ok(await negotiate(head, await detail(head, id), "PHAP_CHE"));
  fails(await resolve(head, await detail(head, id), address, "undo"));
  ok(await vote(legal, await detail(legal, id), "PHAP_CHE"));
  const v2 = await detail(head, id);
  assert.deepEqual([v2.status, v2.version, v2.levelOneVersion], ["THUONG_THAO", 2, 1]);
  assert.equal(item(v2, identity).suggestion.canUndo, false);
  fails(await accept(head, v2, [deadline]));
  fails(await resolve(head, v2, deadline, "keep"));
  assert.equal(await wordXml(v2.versions[1].sourceId), xml);
  await checkChanges(v2);
});
