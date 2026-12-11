/* eslint-disable @typescript-eslint/no-require-imports -- exercise native mutations in an isolated database */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { PDFDocument } = require("pdf-lib");
const Module = require("node:module");

test("chat library confirmation, replay, access revocation and admin receipts", async () => {
  assert.match(
    new URL(process.env.DATABASE_URL).pathname,
    /^\/sdg_test_library_\d+$/,
  );
  const dir = await mkdtemp(join(tmpdir(), "sdg-ai-extension-"));
  process.env.DOCUMENT_STORAGE_DIR = join(dir, "library");
  process.env.AI_ATTACHMENT_STORAGE_DIR = join(dir, "chat");
  process.env.AI_SECRET_STORAGE_DIR = join(dir, "vault");
  process.env.SESSION_SECRET ??= randomUUID();
  const original = Module._load;
  let token;
  Module._load = function (name, ...args) {
    if (name === "next/headers")
      return { cookies: async () => ({ get: () => ({ value: token }) }) };
    if (name === "next/cache") return { revalidatePath() {} };
    return original.call(this, name, ...args);
  };
  const { db } = require("../../src/lib/db.ts");
  try {
    const { getSession } = require("../../src/lib/auth.ts");
    const { createSessionToken } = require("../../src/lib/session-token.ts");
    const {
      writeAttachment,
    } = require("../../src/lib/ai-attachment-storage.ts");
    const library = require("../../src/lib/ai-library-extension-server.ts"),
      admin = require("../../src/lib/ai-admin-extension-server.ts");
    const {
      confirmLibraryExtension,
      loadLibraryExtension,
    } = require("../../src/actions/ai-library-extension.ts");
    const {
      confirmAdminExtension,
    } = require("../../src/actions/ai-admin-extension.ts");
    const { saveAiJob } = require("../../src/actions/ai-governance.ts");
    const company = await db.cong_ty.create({
      data: { ten_cong_ty: "QA " + randomUUID() },
    });
    const grants = await Promise.all(
      [
        ["DOCUMENTS", "MANAGE"],
        ["ROLES", "MANAGE"],
        ["AUDIT", "VIEW"],
        ["ACCOUNTS", "MANAGE"],
        ["AI", "MANAGE_CONNECTIONS"],
      ].map(async ([phan_he, hanh_dong]) =>
        db.quyen.upsert({
          where: { phan_he_hanh_dong: { phan_he, hanh_dong } },
          update: {},
          create: { phan_he, hanh_dong, ten_quyen: phan_he + " " + hanh_dong },
        }),
      ),
    );
    const role = await db.vai_tro.create({
      data: {
        company_id: company.id,
        ma_vai_tro: "TEST",
        ten_vai_tro: "Test",
        danh_sach_quyen: {
          create: grants.map((p) => ({ permission_id: p.id })),
        },
      },
    });
    const makeUser = (admin) =>
      db.tai_khoan.create({
        data: {
          company_id: company.id,
          ten_dang_nhap: randomUUID(),
          ten_hien_thi: "Tài khoản test",
          mat_khau_bam: "unusable",
          ...(admin
            ? { danh_sach_vai_tro: { create: { role_id: role.id } } }
            : {}),
        },
      });
    const actor = await makeUser(true),
      other = await makeUser(false);
    async function as(u) {
      token = await createSessionToken({
        userId: u.id,
        companyId: company.id,
        sessionVersion: u.phien_ban_dang_nhap,
      });
      return getSession();
    }
    const session = await as(actor);
    const thread = await db.hoi_thoai_ai.create({
      data: { company_id: company.id, account_id: actor.id },
    });
    const msg = (id, meta) =>
      db.tin_nhan_ai.create({
        data: {
          company_id: company.id,
          hoi_thoai_id: thread.id,
          ma_yeu_cau: id,
          vai_tro: "TRO_LY",
          noi_dung: "QA",
          du_lieu_kem_theo: meta,
          trang_thai: "HOAN_TAT",
        },
      });
    const originalMessage = await msg(randomUUID(), {
        version: 1,
        ngu_canh: [],
      }),
      key = randomUUID();
    const bytes = Buffer.from(await (await PDFDocument.create()).save());
    await writeAttachment(key, bytes, { kind: "pdf" });
    const file = await db.tep_dinh_kem_ai.create({
      data: {
        company_id: company.id,
        account_id: actor.id,
        hoi_thoai_id: thread.id,
        tin_nhan_id: originalMessage.id,
        ma_tai_len: randomUUID(),
        ten_tep: "Chung tu.pdf",
        loai_tep: "pdf",
        dung_luong: bytes.length,
        khoa_luu_tru: key,
        tom_tat: { generated: true, note: "Kết quả" },
      },
    });
    const direct = {
      conversationId: thread.id,
      requestId: randomUUID(),
      fileId: file.id,
    };
    const fields = { name: file.ten_tep, area: "chung", folder: null };
    const saved = await Promise.all([
      confirmLibraryExtension(direct, fields),
      confirmLibraryExtension({ ...direct, requestId: randomUUID() }, fields),
    ]);
    for (const s of saved) assert.equal(s.success, true, s.message);
    assert.equal(saved[0].id, saved[1].id);
    const savedAgain = await loadLibraryExtension({
      ...direct,
      requestId: randomUUID(),
    });
    assert.equal(savedAgain.success, true);
    assert.deepEqual(
      savedAgain.savedCopies.map((doc) => doc.id),
      [saved[0].id],
    );
    assert.equal(
      await db.tai_lieu.count({ where: { company_id: company.id } }),
      1,
    );
    assert.equal(
      await db.nhat_ky_hoat_dong.count({
        where: {
          company_id: company.id,
          phan_he: "DOCUMENTS",
          hanh_dong: "CREATE",
        },
      }),
      1,
    );
    async function propose(module, name, input) {
      const requestId = randomUUID(),
        ctx = {
          session,
          job: "GENERAL",
          requestId,
          conversationId: thread.id,
          attachmentIds: [file.id],
        };
      const proposal = await module.execute(name, input, ctx);
      assert.ok(proposal.card);
      await msg(requestId, {
        version: 1,
        ngu_canh: [proposal.trace],
        extensionCard: proposal.card,
      });
      return { conversationId: thread.id, requestId };
    }
    const folder = await propose(library, "prepare_library_operation", {
      action: "folder",
      name: "Bao cao",
    });
    const created = await Promise.all([
      confirmLibraryExtension(folder, { ...fields, name: "Bao cao" }),
      confirmLibraryExtension(folder, { ...fields, name: "Bao cao" }),
    ]);
    for (const c of created) assert.equal(c.success, true, c.message);
    assert.equal(
      await db.thu_muc_tai_lieu.count({
        where: { company_id: company.id, ten: "Bao cao" },
      }),
      1,
    );
    const directory = await db.thu_muc_tai_lieu.findFirstOrThrow({
      where: { company_id: company.id, ten: "Bao cao" },
    });
    const copy = await propose(library, "prepare_library_operation", {
      action: "copy",
      documentId: saved[0].id,
    });
    const copyResult = await confirmLibraryExtension(copy, {
      ...fields,
      name: "Ban sao.pdf",
    });
    assert.equal(copyResult.success, true, copyResult.message);
    const rename = await propose(library, "prepare_library_operation", {
      action: "rename",
      documentId: copyResult.id,
    });
    const renamed = await confirmLibraryExtension(rename, {
      ...fields,
      name: "Ban sua.pdf",
    });
    assert.equal(renamed.success, true, renamed.message);
    const move = await propose(library, "prepare_library_operation", {
      action: "move",
      documentId: copyResult.id,
    });
    const moved = await confirmLibraryExtension(move, {
      ...fields,
      folder: directory.id,
    });
    assert.equal(moved.success, true, moved.message);
    const copyRow = await db.tai_lieu.findUniqueOrThrow({
      where: { id: copyResult.id },
    });
    assert.equal(copyRow.thu_muc_id, directory.id);
    assert.equal(copyRow.ten, "Ban sua.pdf");
    const remove = await propose(library, "prepare_library_operation", {
      action: "remove",
      documentId: saved[0].id,
    });
    assert.equal((await confirmLibraryExtension(remove, fields)).success, true);
    const restore = await propose(library, "prepare_library_operation", {
      action: "restore",
      documentId: saved[0].id,
    });
    assert.equal(
      (await confirmLibraryExtension(restore, fields)).success,
      true,
    );
    const access = await propose(admin, "prepare_account_access", {
      accountId: other.id,
      active: false,
    });
    const { saveAccount } = require("../../src/actions/account.ts");
    const altered = await saveAccount(
      {
        id: other.id,
        username: other.ten_dang_nhap,
        displayName: "Malicious change",
        employeeId: null,
        isActive: false,
        roleIds: [],
        password: "",
      },
      access,
    );
    assert.equal(altered.success, false);
    const accessResult = await confirmAdminExtension(access);
    assert.equal(accessResult.success, true, accessResult.message);
    assert.equal((await confirmAdminExtension(access)).success, true);
    const updated = await db.tai_khoan.findUnique({ where: { id: other.id } });
    assert.equal(updated.cho_phep_dang_nhap, false);
    const roleForEdit = await db.vai_tro.create({
      data: {
        company_id: company.id,
        ma_vai_tro: "CLERK",
        ten_vai_tro: "Test clerk",
      },
    });
    await db.quyen.upsert({
      where: { phan_he_hanh_dong: { phan_he: "HR", hanh_dong: "VIEW" } },
      update: {},
      create: { phan_he: "HR", hanh_dong: "VIEW", ten_quyen: "HR VIEW" },
    });
    const grant = await propose(admin, "prepare_role_permission", {
      roleId: roleForEdit.id,
      module: "HR",
      level: "VIEW",
    });
    const granted = await confirmAdminExtension(grant);
    assert.equal(granted.success, true, granted.message);
    const op = await propose(admin, "prepare_role_action", {
      roleId: roleForEdit.id,
      module: "AI",
      permission: "MANAGE_CONNECTIONS",
      enabled: true,
    });
    const actionResult = await confirmAdminExtension(op);
    assert.equal(actionResult.success, true, actionResult.message);
    const assign = await propose(admin, "prepare_role_assignment", {
      accountId: other.id,
      roleIds: [roleForEdit.id],
    });
    const assigned = await confirmAdminExtension(assign);
    assert.equal(assigned.success, true, assigned.message);
    assert.equal(
      await db.tai_khoan_vai_tro.count({
        where: { account_id: other.id, role_id: roleForEdit.id },
      }),
      1,
    );
    const job = await propose(admin, "prepare_ai_job_configuration", {
      job: "GENERAL",
    });
    const wrong = await saveAiJob(
      {
        job: "DRAFT",
        connectionId: null,
        model: null,
        prices: null,
        version: null,
      },
      job,
    );
    assert.equal(wrong.success, false);
    const correct = await saveAiJob(
      {
        job: "GENERAL",
        connectionId: null,
        model: null,
        prices: null,
        version: null,
      },
      job,
    );
    assert.equal(correct.success, true, correct.message);
    const traceContext = {
      session,
      job: "GENERAL",
      requestId: randomUUID(),
      conversationId: thread.id,
      attachmentIds: [],
    };
    const logs = await admin.execute(
      "search_audit_events",
      { module: "DOCUMENTS" },
      traceContext,
    );
    assert.ok(logs.output.rows.length > 0);
    assert.ok(
      logs.output.rows.every(
        (row) =>
          row.module === "DOCUMENTS" && !Object.hasOwn(row, "du_lieu_moi"),
      ),
    );
    const bell = await admin.execute("list_my_notifications", {}, traceContext);
    assert.deepEqual(bell.output.rows, []);
    const hidden = await makeUser(false);
    const hiddenSession = await as(hidden);
    await assert.rejects(() =>
      admin.execute(
        "search_audit_events",
        {},
        { ...traceContext, session: hiddenSession },
      ),
    );
    await assert.rejects(() =>
      admin.execute(
        "inspect_ai_configuration",
        {},
        { ...traceContext, session: hiddenSession },
      ),
    );
    assert.equal((await loadLibraryExtension(direct)).success, false);
    assert.equal((await confirmAdminExtension(access)).success, false);
    await as(actor);
    await db.vai_tro_quyen.deleteMany({
      where: { role_id: role.id, permission_id: grants[0].id },
    });
    assert.equal(
      (await confirmLibraryExtension(direct, fields)).success,
      false,
    );
  } finally {
    Module._load = original;
    await db.$disconnect();
    await rm(dir, { recursive: true, force: true });
  }
});
