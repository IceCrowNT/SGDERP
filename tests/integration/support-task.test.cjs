/* eslint-disable @typescript-eslint/no-require-imports -- Exercise real Prisma and auth; stub only request cookies/cache. */
const assert = require("node:assert/strict"),
  { test, after } = require("node:test"),
  { randomUUID } = require("node:crypto"),
  { AsyncLocalStorage } = require("node:async_hooks"),
  Module = require("node:module"),
  fs = require("node:fs");
assert.match(
  new URL(process.env.DATABASE_URL).pathname,
  /^\/sdg_tasks_test_\d+$/,
);
const request = new AsyncLocalStorage(),
  load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers")
    return {
      cookies: async () => ({
        get: () =>
          request.getStore() ? { value: request.getStore() } : undefined,
      }),
    };
  if (name === "next/cache") return { revalidatePath() {} };
  return load.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts"),
  { createSessionToken } = require("../../src/lib/session-token.ts"),
  A = require("../../src/actions/support-task.ts"),
  HR = require("../../src/actions/employee-manager.ts"),
  { GET } = require("../../src/app/media/task-files/[id]/route.ts");
const bell = require("../../src/actions/notification.ts");
const as = async (a, fn) =>
  request.run(
    a
      ? await createSessionToken({
          userId: a.id,
          companyId: a.company_id,
          sessionVersion: a.phien_ban_dang_nhap,
        })
      : undefined,
    fn,
  );
const ok = (r) => {
    assert.equal(r.success, true, r.message);
    return r;
  },
  bad = (r) => assert.equal(r.success, false);
after(() => db.$disconnect());
test("Support tasks: real persistence, rights, concurrency, files and acceptance", async (t) => {
  const company = await db.cong_ty.create({
      data: { ten_cong_ty: "Task implementation test" },
    }),
    companyId = company.id;
  const requestDept = await db.phong_ban.create({
      data: {
        company_id: companyId,
        ma_phong_ban: "REQUEST",
        ten_phong_ban: "Phòng yêu cầu",
      },
    }),
    supportDept = await db.phong_ban.create({
      data: {
        company_id: companyId,
        ma_phong_ban: "SUPPORT",
        ten_phong_ban: "Phòng hỗ trợ",
      },
    });
  const grants = await db.quyen.findMany({
    where: {
      OR: [{ phan_he: "SUPPORT_TASK" }, { phan_he: "HR", hanh_dong: "MANAGE" }],
    },
  });
  const full = await db.vai_tro.create({
    data: {
      company_id: companyId,
      ma_vai_tro: "TASK_TEST",
      ten_vai_tro: "Task test",
      danh_sach_quyen: { create: grants.map((g) => ({ permission_id: g.id })) },
    },
  });
  const none = await db.vai_tro.create({
    data: {
      company_id: companyId,
      ma_vai_tro: "TASK_NONE",
      ten_vai_tro: "None",
    },
  });
  const people = {},
    accounts = {};
  for (const name of [
    "requestManager",
    "supportManager",
    "requester",
    "worker",
    "worker2",
    "outsider",
    "noRights",
  ]) {
    const person = await db.nhan_su.create({
      data: {
        company_id: companyId,
        department_id: [
          "requestManager",
          "requester",
          "outsider",
          "noRights",
        ].includes(name)
          ? requestDept.id
          : supportDept.id,
        ho_ten: name,
        tinh_trang_lam_viec: "ACTIVE",
      },
    });
    people[name] = person;
    accounts[name] = await db.tai_khoan.create({
      data: {
        company_id: companyId,
        employee_id: person.id,
        ten_dang_nhap: `task-${companyId}-${name}`,
        ten_hien_thi: name,
        mat_khau_bam: "disabled",
        danh_sach_vai_tro: {
          create: { role_id: name === "noRights" ? none.id : full.id },
        },
      },
    });
  }
  for (const name of ["requester", "worker", "worker2"])
    await db.nhan_su.update({
      where: { id: people[name].id },
      data: {
        quan_ly_truc_tiep_id:
          people[name === "requester" ? "requestManager" : "supportManager"].id,
      },
    });
  await db.phong_ban.update({
    where: { id: requestDept.id },
    data: { nguoi_phu_trach_id: people.requestManager.id },
  });
  await db.phong_ban.update({
    where: { id: supportDept.id },
    data: { nguoi_phu_trach_id: people.supportManager.id },
  });
  const fields = {
    title: "Sửa máy tính",
    description: "Máy không lên nguồn",
    category: "IT",
    nature: "SUA_CHUA",
    priority: "BINH_THUONG",
    targetType: "CA_NHAN",
    targetId: people.worker.id,
    acceptance: "NGUOI_YEU_CAU",
    startAt: null,
    deadline: null,
  };
  const create = async (extra = {}) =>
    ok(
      await as(accounts.requester, () =>
        A.createSupportTask({ ...fields, requestId: randomUUID(), ...extra }),
      ),
    );
  const mutation = async (who, id, action, extra = {}) => {
    const row = await db.cong_viec_ho_tro.findUniqueOrThrow({ where: { id } });
    return as(accounts[who], () =>
      A.mutateSupportTask({
        id,
        version: row.version,
        operationId: randomUUID(),
        action,
        ...extra,
      }),
    );
  };
  await t.test("self-assigned draft can be sent, completed and separately accepted by the requester", async () => {
    const { executeAiSupportTaskTool } = require("../../src/actions/ai-support-task.ts");
    const values = { ...fields, targetId: people.requester.id };
    const draftId = randomUUID();
    const prepared = await as(accounts.requester, () =>
      executeAiSupportTaskTool("prepare_support_ticket", values, draftId));
    assert.equal(prepared.draft.requestId, draftId);
    assert.equal(prepared.draft.acceptanceChoices, undefined);
    const pulse = cursor => as(accounts.requester, () => bell.getNotificationPulse(cursor, accounts.requester.id));
    const before = ok(await pulse(null));
    const payload = { ...prepared.draft.values, requestId: draftId };
    const { id } = await create(payload);
    assert.equal((await create(payload)).id, id);
    const arrival = ok(await pulse(before.cursor));
    assert.equal(arrival.newCount, 1);
    assert.equal(arrival.latest.cong_viec_id, id);
    assert.equal(arrival.unread, before.unread + 1);
    ok(await mutation("requester", id, "NHAN"));
    ok(await mutation("requester", id, "BAO_XONG"));
    const waiting = await db.cong_viec_ho_tro.findUniqueOrThrow({ where: { id } });
    assert.equal(waiting.trang_thai, "CHO_NGHIEM_THU");
    const review = ok(await pulse(arrival.cursor));
    assert.equal(review.newCount, 1);
    assert.equal(review.latest.actionLabel, "Chờ bạn nghiệm thu");
    ok(await mutation("requester", id, "YEU_CAU_BO_SUNG", { reason: "Thêm bằng chứng" }));
    const supplement = ok(await pulse(review.cursor));
    assert.equal(supplement.newCount, 1);
    assert.equal(supplement.latest.actionLabel, "Chờ bạn bổ sung");
    ok(await mutation("requester", id, "BAO_XONG"));
    const nextReview = ok(await pulse(supplement.cursor));
    assert.equal(nextReview.newCount, 1);
    bad(await mutation("worker", id, "NGHIEM_THU"));
    ok(await mutation("requester", id, "NGHIEM_THU"));
    const closed = await db.cong_viec_ho_tro.findUniqueOrThrow({ where: { id } });
    assert.equal(closed.trang_thai, "HOAN_THANH");
    assert(closed.nghiem_thu_luc >= closed.bao_xong_luc);
    assert.equal(ok(await pulse(nextReview.cursor)).newCount, 0);
    assert.deepEqual((await db.lich_su_cong_viec.findMany({ where: { cong_viec_id: id }, orderBy: { id: "asc" } })).map(row => row.hanh_dong), ["TAO", "NHAN", "BAO_XONG", "YEU_CAU_BO_SUNG", "BAO_XONG", "NGHIEM_THU"]);
    const invalid = { ...fields, targetId: people.requestManager.id, acceptance: "QUAN_LY" };
    const choice = await as(accounts.requester, () => executeAiSupportTaskTool("prepare_support_ticket", invalid, randomUUID()));
    assert.deepEqual(choice.draft.acceptanceChoices, ["NGUOI_YEU_CAU", "KHONG_CAN"]);
    bad(await as(accounts.requester, () => A.createSupportTask({ ...invalid, requestId: randomUUID() })));
  });
  await t.test("Người lập được phân công lại có thể báo xong và nghiệm thu theo lượt", async () => {
    const { id } = await create({ targetType: "PHONG_BAN", targetId: requestDept.id });
    ok(await mutation("requestManager", id, "CHUYEN_DICH", {
      targetType: "CA_NHAN", targetId: people.requester.id, reason: "Giao người lập xử lý",
    }));
    ok(await mutation("requester", id, "NHAN"));
    bad(await mutation("requester", id, "NGHIEM_THU"));
    ok(await mutation("requester", id, "BAO_XONG"));
    ok(await mutation("requester", id, "NGHIEM_THU"));
  });
  let task, firstFile;
  await t.test(
    "strict validation, identity, missing manager and retry",
    async () => {
      bad(await A.createSupportTask({ ...fields, requestId: randomUUID() }));
      bad(
        await as(accounts.noRights, () =>
          A.createSupportTask({ ...fields, requestId: randomUUID() }),
        ),
      );
      bad(
        await as(accounts.requester, () =>
          A.createSupportTask({
            ...fields,
            requestId: randomUUID(),
            companyId: companyId + 1,
          }),
        ),
      );
      ok(
        await as(accounts.requestManager, () =>
          A.createSupportTask({ ...fields, requestId: randomUUID() }),
        ),
      );
      const testStartedAt = Date.now();
      const yesterday = new Date(testStartedAt - 86_400_000).toISOString();
      const twoDaysAgo = new Date(testStartedAt - 2 * 86_400_000).toISOString();
      bad(
        await createRaw({
          startAt: twoDaysAgo,
          deadline: yesterday,
        }),
      );
      const payload = { ...fields, requestId: randomUUID(), startAt: yesterday };
      task = ok(
        await as(accounts.requester, () => A.createSupportTask(payload)),
      );
      assert.equal(
        ok(await as(accounts.requester, () => A.createSupportTask({ ...payload, startAt: null }))).id,
        task.id,
      );
      bad(
        await as(accounts.requester, () =>
          A.createSupportTask({ ...payload, title: "Changed" }),
        ),
      );
      const row = await db.cong_viec_ho_tro.findUniqueOrThrow({
        where: { id: task.id },
      });
      assert.equal(row.han_hoan_thanh, null);
      assert.equal(+row.bat_dau_luc, +row.created_at);
      assert(+row.bat_dau_luc >= testStartedAt && +row.bat_dau_luc <= Date.now());
      assert.equal(row.nguoi_yeu_cau_id, people.requester.id);
      assert.equal(
        await db.lich_su_cong_viec.count({ where: { cong_viec_id: task.id } }),
        1,
      );
      assert.equal(
        await db.thong_bao_cong_viec.count({
          where: { cong_viec_id: task.id },
        }),
        3,
      );
    },
  );
  async function createRaw(extra) {
    return as(accounts.requester, () =>
      A.createSupportTask({ ...fields, requestId: randomUUID(), ...extra }),
    );
  }
  await t.test(
    "scoped reads and only the assigned employee may accept",
    async () => {
      for (const name of ["outsider", "worker2", "noRights"]) {
        bad(await as(accounts[name], () => A.getSupportTask(task.id)));
        bad(await mutation(name, task.id, "NHAN"));
      }
      const receive = {
        id: task.id,
        version: 1,
        operationId: randomUUID(),
        action: "NHAN",
      };
      const responses = await Promise.all(
        [1, 2].map(() =>
          as(accounts.worker, () => A.mutateSupportTask(receive)),
        ),
      );
      responses.forEach(ok);
      assert.equal(
        await db.lich_su_cong_viec.count({
          where: { cong_viec_id: task.id, hanh_dong: "NHAN" },
        }),
        1,
      );
      bad(
        await as(accounts.worker, () =>
          A.mutateSupportTask({ ...receive, reason: "different" }),
        ),
      );
    },
  );
  async function upload(who, id, version, file, uploadId = randomUUID()) {
    const f = new FormData();
    f.set("id", String(id));
    f.set("version", String(version));
    f.set("uploadId", uploadId);
    f.set("file", file);
    return as(accounts[who], () => A.uploadTaskFile(f));
  }
  await t.test(
    "real image evidence, idempotent upload, private downloads and invalid files",
    async () => {
      const bytes = await require("sharp")({
        create: { width: 10, height: 10, channels: 3, background: "#336699" },
      })
        .png()
        .toBuffer();
      const file = new File([bytes], "proof.png", { type: "image/png" }),
        uploadId = randomUUID();
      firstFile = ok(await upload("worker", task.id, 2, file, uploadId));
      const retry = ok(await upload("worker", task.id, 2, file, uploadId));
      assert.equal(retry.fileId, firstFile.fileId);
      bad(await upload("worker", task.id, 3, new File(["bad"], "bad.png")));
      const own = await as(accounts.worker, () =>
        GET(
          new Request(`http://localhost/media/task-files/${firstFile.fileId}`),
          { params: Promise.resolve({ id: String(firstFile.fileId) }) },
        ),
      );
      assert.equal(own.status, 200);
      assert.deepEqual(Buffer.from(await own.arrayBuffer()), bytes);
      assert.match(own.headers.get("cache-control"), /no-store/);
      assert.equal(
        (
          await as(accounts.outsider, () =>
            GET(new Request("http://localhost"), {
              params: Promise.resolve({ id: String(firstFile.fileId) }),
            }),
          )
        ).status,
        404,
      );
      bad(await upload("outsider", task.id, 3, file));
    },
  );
  await t.test(
    "finish -> return -> finish -> accept preserves rounds and completion timestamp",
    async () => {
      ok(
        await mutation("worker", task.id, "BAO_XONG", {
          evidenceIds: [firstFile.fileId],
        }),
      );
      let row = await db.cong_viec_ho_tro.findUniqueOrThrow({
        where: { id: task.id },
      });
      assert.equal(row.trang_thai, "CHO_NGHIEM_THU");
      assert.equal(row.nghiem_thu_luc, null);
      const oldTime = +row.bao_xong_luc;
      bad(await mutation("worker", task.id, "NGHIEM_THU"));
      bad(await mutation("requestManager", task.id, "NGHIEM_THU"));
      bad(await mutation("requester", task.id, "YEU_CAU_BO_SUNG"));
      ok(
        await mutation("requester", task.id, "YEU_CAU_BO_SUNG", {
          reason: "Kiểm tra thêm",
        }),
      );
      row = await db.cong_viec_ho_tro.findUniqueOrThrow({
        where: { id: task.id },
      });
      assert.equal(row.bao_xong_luc, null);
      assert.equal(row.so_lan_bao_xong, 1);
      const supplementNotices = await db.thong_bao_cong_viec.findMany({
        where: { cong_viec_id: row.id, version_su_kien: row.version },
      });
      assert.deepEqual(supplementNotices.filter(n => n.loai === "CAN_BO_SUNG").map(n => n.tai_khoan_nhan_id), [accounts.worker.id]);
      assert(supplementNotices.some(n => n.tai_khoan_nhan_id === accounts.requestManager.id && n.loai === "CAP_NHAT"));
      bad(
        await mutation("worker", task.id, "BAO_XONG", {
          evidenceIds: [firstFile.fileId],
        }),
      );
      bad(
        await mutation("worker", task.id, "BAO_XONG", {
          addAcceptance: "KHONG_CAN",
        }),
      );
      ok(await mutation("worker", task.id, "BAO_XONG"));
      row = await db.cong_viec_ho_tro.findUniqueOrThrow({
        where: { id: task.id },
      });
      const done = +row.bao_xong_luc;
      assert(done >= oldTime);
      assert.equal(row.so_lan_bao_xong, 2);
      ok(await mutation("requester", task.id, "NGHIEM_THU"));
      row = await db.cong_viec_ho_tro.findUniqueOrThrow({
        where: { id: task.id },
      });
      assert.equal(row.trang_thai, "HOAN_THANH");
      assert.equal(+row.bao_xong_luc, done);
      assert(+row.nghiem_thu_luc >= done);
      bad(
        await mutation("supportManager", task.id, "HUY", {
          reason: "too late",
        }),
      );
      const file = await db.tep_cong_viec.findUniqueOrThrow({
        where: { id: firstFile.fileId },
      });
      assert.equal(
        (
          await db.lich_su_cong_viec.findUniqueOrThrow({
            where: { id: file.su_kien_bao_xong_id },
          })
        ).lan_bao_xong,
        1,
      );
    },
  );
  await t.test(
    "department notifications, no self-claim, manager assignment race and lost scope",
    async () => {
      const baselines = {};
      for (const name of ["worker", "worker2"])
        baselines[name] = ok(await as(accounts[name], () => bell.getNotificationPulse()));
      const r = await create({
        targetType: "PHONG_BAN",
        targetId: supportDept.id,
      });
      const notices = await db.thong_bao_cong_viec.findMany({
        where: { cong_viec_id: r.id },
      });
      for (const name of ["worker", "worker2", "supportManager"])
        assert(notices.some((n) => n.tai_khoan_nhan_id === accounts[name].id));
      ok(await as(accounts.worker2, () => A.getSupportTask(r.id)));
      bad(await mutation("worker", r.id, "NHAN"));
      bad(
        await mutation("worker", r.id, "CHUYEN_DICH", {
          targetType: "CA_NHAN",
          targetId: people.worker.id,
          reason: "claim",
        }),
      );
      ok(
        await mutation("worker2", r.id, "TU_CHOI_CA_NHAN", {
          reason: "Đang bận",
        }),
      );
      assert.equal(
        (await db.cong_viec_ho_tro.findUnique({ where: { id: r.id } }))
          .trang_thai,
        "CHO_NHAN",
      );
      const row = await db.cong_viec_ho_tro.findUnique({ where: { id: r.id } });
      const race = await Promise.all(
        ["worker", "worker2"].map((name) =>
          as(accounts.supportManager, () =>
            A.mutateSupportTask({
              id: r.id,
              version: row.version,
              operationId: randomUUID(),
              action: "CHUYEN_DICH",
              targetType: "CA_NHAN",
              targetId: people[name].id,
              reason: "Phân công",
            }),
          ),
        ),
      );
      assert.equal(race.filter((x) => x.success).length, 1);
      const assigned = await db.cong_viec_ho_tro.findUniqueOrThrow({
          where: { id: r.id },
        }),
        winner =
          assigned.nguoi_duoc_yeu_cau_id === people.worker.id
            ? "worker"
            : "worker2",
        loser = winner === "worker" ? "worker2" : "worker";
      bad(await as(accounts[loser], () => A.getSupportTask(r.id)));
      const feed = ok(
        await as(accounts[loser], () => bell.getAccountNotifications()),
      );
      assert.equal(feed.rows.find((n) => n.cong_viec_id === r.id).title, null);
      const pulse = ok(await as(accounts[loser], () =>
        bell.getNotificationPulse(baselines[loser].cursor, accounts[loser].id),
      ));
      assert.equal(pulse.latest, null);
      assert.equal(pulse.newCount, 0);
      assert.equal(pulse.unread, feed.unread);
      ok(await mutation(winner, r.id, "NHAN"));
    },
  );
  await t.test(
    "no acceptance and optional additional acceptance; stale edits",
    async () => {
      const r = await create({ acceptance: "KHONG_CAN" });
      ok(await mutation("worker", r.id, "NHAN"));
      ok(await mutation("worker", r.id, "BAO_XONG"));
      const row = await db.cong_viec_ho_tro.findUniqueOrThrow({
        where: { id: r.id },
      });
      assert.equal(row.trang_thai, "HOAN_THANH");
      assert.equal(row.nghiem_thu_luc, null);
      const r2 = await create({ acceptance: "KHONG_CAN" });
      ok(await mutation("worker", r2.id, "NHAN"));
      ok(
        await mutation("worker", r2.id, "BAO_XONG", {
          addAcceptance: "NGUOI_YEU_CAU",
        }),
      );
      assert.equal(
        (await db.cong_viec_ho_tro.findUnique({ where: { id: r2.id } }))
          .trang_thai,
        "CHO_NGHIEM_THU",
      );
      const r3 = await create();
      const beforeEdit = await db.cong_viec_ho_tro.findUniqueOrThrow({ where: { id: r3.id } });
      const attemptedStart = new Date(beforeEdit.bat_dau_luc.getTime() - 86_400_000).toISOString();
      bad(await mutation("requester", r3.id, "SUA", { startAt: attemptedStart }));
      bad(await mutation("requester", r3.id, "SUA", { deadline: attemptedStart }));
      ok(
        await mutation("requester", r3.id, "SUA", {
          title: "Mới",
          deadline: new Date(beforeEdit.bat_dau_luc.getTime() + 86_400_000).toISOString(),
        }),
      );
      const afterEdit = await db.cong_viec_ho_tro.findUniqueOrThrow({ where: { id: r3.id } });
      assert.equal(+afterEdit.bat_dau_luc, +beforeEdit.bat_dau_luc);
      bad(
        await as(accounts.requester, () =>
          A.mutateSupportTask({
            id: r3.id,
            version: 1,
            operationId: randomUUID(),
            action: "SUA",
            title: "Cũ",
          }),
        ),
      );
    },
  );
  await t.test(
    "foreign tenant, database constraints, immutable evidence and atomic rollback",
    async () => {
      const foreign = await db.cong_ty.create({
        data: { ten_cong_ty: "Other company" },
      });
      const outsider = await db.nhan_su.create({
        data: {
          company_id: foreign.id,
          ho_ten: "Foreign",
          tinh_trang_lam_viec: "ACTIVE",
        },
      });
      bad(await createRaw({ targetId: outsider.id }));
      await assert.rejects(() =>
        db.lich_su_cong_viec.updateMany({
          where: { cong_viec_id: task.id },
          data: { ly_do: "rewrite" },
        }),
      );
      await assert.rejects(() =>
        db.tep_cong_viec.update({
          where: { id: firstFile.fileId },
          data: { su_kien_bao_xong_id: null },
        }),
      );
      const r = await create();
      await assert.rejects(() =>
        db.cong_viec_ho_tro.update({
          where: { id: r.id },
          data: { version: { increment: 1 }, tieu_de: "No event" },
        }),
      );
      await assert.rejects(() =>
        db.cong_viec_ho_tro.update({
          where: { id: r.id },
          data: {
            version: { increment: 1 },
            nguoi_duoc_yeu_cau_id: outsider.id,
          },
        }),
      );
      await db.$executeRawUnsafe(
        `CREATE FUNCTION test_task_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.phan_he='SUPPORT_TASK' THEN RAISE EXCEPTION 'test audit fail'; END IF; RETURN NEW; END $$`,
      );
      await db.$executeRawUnsafe(
        `CREATE TRIGGER test_task_audit_fail BEFORE INSERT ON he_thong.nhat_ky_hoat_dong FOR EACH ROW EXECUTE FUNCTION test_task_audit_fail()`,
      );
      try {
        bad(await mutation("worker", r.id, "NHAN"));
        assert.equal(
          (await db.cong_viec_ho_tro.findUnique({ where: { id: r.id } }))
            .version,
          1,
        );
        assert.equal(
          await db.lich_su_cong_viec.count({ where: { cong_viec_id: r.id } }),
          1,
        );
      } finally {
        await db.$executeRawUnsafe(
          "DROP TRIGGER test_task_audit_fail ON he_thong.nhat_ky_hoat_dong",
        );
        await db.$executeRawUnsafe("DROP FUNCTION test_task_audit_fail()");
      }
    },
  );
  await t.test(
    "line manager changes audited, cycles prevented even concurrently",
    async () => {
      const first = ok(
          await as(accounts.requestManager, () =>
            HR.getDirectManagerOptions(people.requestManager.id),
          ),
        ),
        second = ok(
          await as(accounts.supportManager, () =>
            HR.getDirectManagerOptions(people.supportManager.id),
          ),
        );
      const results = await Promise.all([
        as(accounts.requestManager, () =>
          HR.saveDirectManager({
            id: people.requestManager.id,
            managerId: people.supportManager.id,
            version: first.person.updated_at.toISOString(),
          }),
        ),
        as(accounts.supportManager, () =>
          HR.saveDirectManager({
            id: people.supportManager.id,
            managerId: people.requestManager.id,
            version: second.person.updated_at.toISOString(),
          }),
        ),
      ]);
      assert.equal(results.filter((r) => r.success).length, 1);
      await assert.rejects(() =>
        db.nhan_su.update({
          where: { id: people.worker.id },
          data: { quan_ly_truc_tiep_id: people.worker.id },
        }),
      );
    },
  );
  await t.test(
    "notification pulse is silent on entry, groups fresh unread notices, and advances once",
    async () => {
      const worker = accounts.worker;
      const poll = (cursor = null) => as(worker, () => bell.getNotificationPulse(cursor, worker.id));
      const initial = ok(await poll());
      assert.equal(initial.latest, null);
      assert.equal(initial.newCount, 0);
      const first = await create({ title: "First alert" });
      const second = await create({ title: "Second alert" });
      const update = ok(await poll(initial.cursor));
      assert.equal(update.newCount, 2);
      assert.equal(update.unread, initial.unread + 2);
      assert.deepEqual(update.latest, {
        id: update.cursor, source: "task", targetId: second.id, cong_viec_id: second.id,
        title: "Second alert", actionLabel: "Chờ bạn nhận việc", summary: "Tạo phiếu giao việc",
      });
      const again = ok(await poll(update.cursor));
      assert.equal(again.latest, null);
      assert.equal(again.newCount, 0);
      bad(await poll(-1));
      bad(await as(null, () => bell.getNotificationPulse(0)));
      bad(await as(worker, () => bell.getNotificationPulse(0, accounts.worker2.id)));
      bad(await as(worker, () => bell.getAccountNotifications(1, accounts.worker2.id)));
      bad(await as(worker, () => bell.markNotificationRead(update.latest.id, accounts.worker2.id)));
      ok(await as(worker, () => bell.markNotificationRead(update.latest.id, worker.id)));
      const unreadSinceStart = ok(await poll(initial.cursor));
      assert.equal(unreadSinceStart.newCount, 1);
      assert.equal(unreadSinceStart.latest.cong_viec_id, first.id);
      const afterRead = ok(await poll(update.cursor));
      assert.equal(afterRead.cursor, update.cursor);
      assert.equal(afterRead.unread, initial.unread + 1);
      assert.equal(afterRead.latest, null);
    },
  );
  await t.test("the inbox groups a ticket before paging, filters by current responsibility, and marks only visible-era events read", async () => {
    const worker = accounts.worker;
    const feed = (actionable = false, page = 1, throughId) =>
      as(worker, () => bell.getAccountNotifications(page, worker.id, actionable, throughId)).then(ok);
    const task = await create({ title: "Ticket with two updates" });
    const first = (await feed()).rows.find(row => row.cong_viec_id === task.id);
    ok(await mutation("requester", task.id, "SUA", { title: "Updated ticket title" }));
    const inbox = await feed();
    const rows = inbox.rows.filter(row => row.cong_viec_id === task.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].title, "Updated ticket title");
    assert.equal(rows[0].unreadCount, 2);
    assert.equal(rows[0].actionLabel, "Chờ bạn nhận việc");

    ok(await as(worker, () => bell.markNotificationRead(first.id, worker.id, "task")));
    assert.equal((await feed(true)).rows.find(row => row.cong_viec_id === task.id).unreadCount, 1);
    ok(await mutation("worker", task.id, "NHAN"));
    assert.equal((await feed(true)).rows.find(row => row.cong_viec_id === task.id).actionLabel, "Bạn đang thực hiện");
    ok(await mutation("worker", task.id, "BAO_XONG"));
    assert(!(await feed(true)).rows.some(row => row.cong_viec_id === task.id));
    assert.equal((await feed()).rows.find(row => row.cong_viec_id === task.id).actionLabel, null);

    const beforeNew = await feed();
    const later = await create({ title: "New since opening inbox" });
    ok(await as(worker, () => bell.markNotificationRead(beforeNew.throughId, worker.id, "inbox")));
    const latest = await feed();
    assert.equal(latest.unread, 1);
    assert.equal(latest.rows.find(row => row.cong_viec_id === later.id).unreadCount, 1);
    assert(!(await feed(false, 1, beforeNew.throughId)).rows.some(row => row.cong_viec_id === later.id));
  });
  await t.test("lọc theo hạn trước khi phân trang, tách việc đã đọc và quyền xử lý", async (t) => {
    const owner = accounts.worker;
    const feed = filter => as(owner, () => bell.getAccountNotifications(1, owner.id, filter)).then(ok);
    const due = Date.now() + 300000;
    const task = await create({ title: "Hạn trên chuông", deadline: new Date(due).toISOString() });
    const clock = t.mock.method(Date, "now", () => due);
    const next = await feed("new");
    assert.equal(next.rows[0].targetId, task.id);
    assert.ok(next.rows[0].dueLabel);
    assert.equal((await feed("upcoming")).total, 0);
    ok(await as(owner, () => bell.markNotificationRead(next.rows[0].id, owner.id, "task")));
    clock.mock.restore();
    for (let i = 0; i < 20; i++) await create({ title: "Việc mới " + i });
    assert(!(await feed("all")).rows.some(row => row.targetId === task.id));
    const later = t.mock.method(Date, "now", () => due + 1);
    const overdue = await feed("overdue");
    assert.equal(overdue.rows[0].targetId, task.id);
    assert.equal(overdue.rows[0].unreadCount, 0);
    const parts = await Promise.all(["new", "upcoming", "overdue"].map(feed));
    assert.equal(parts.reduce((sum, result) => sum + result.total, 0), (await feed(true)).total);
    later.mock.restore();
    bad(await as(owner, () => bell.getAccountNotifications(1, owner.id, "invalid")));
    ok(await mutation("worker", task.id, "NHAN"));
    ok(await mutation("worker", task.id, "BAO_XONG"));
    t.mock.method(Date, "now", () => due + 1);
    assert(!(await feed("overdue")).rows.some(row => row.targetId === task.id));
  });
  await t.test("a later update cannot move a ticket across pages of the same inbox snapshot", async () => {
    const owner = accounts.worker2;
    const feed = (page, cursor) => as(owner, () => bell.getAccountNotifications(page, owner.id, false, cursor)).then(ok);
    const oldest = await create({ targetId: people.worker2.id });
    for (let i = 0; i < 20; i++) await create({ targetId: people.worker2.id });
    const first = await feed(1);
    assert.equal(first.rows.length, 20);
    assert(!first.rows.some(row => row.cong_viec_id === oldest.id));
    ok(await mutation("requester", oldest.id, "SUA", { title: "Latest event while paging" }));
    const second = await feed(2, first.throughId);
    assert.equal(second.rows[0].cong_viec_id, oldest.id);
    const ids = [...first.rows, ...second.rows].map(row => row.cong_viec_id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal((await feed(1)).rows[0].cong_viec_id, oldest.id);
  });
  await t.test(
    "notification read scoped to account, permission revocation effective",
    async () => {
      const n = await db.thong_bao_cong_viec.findFirstOrThrow({
        where: {
          cong_viec_id: task.id,
          tai_khoan_nhan_id: accounts.requester.id,
        },
      });
      ok(await as(accounts.worker, () => bell.markNotificationRead(n.id)));
      assert.equal(
        (await db.thong_bao_cong_viec.findUnique({ where: { id: n.id } }))
          .da_doc_luc,
        null,
      );
      ok(await as(accounts.requester, () => bell.markNotificationRead(n.id)));
      assert(
        (await db.thong_bao_cong_viec.findUnique({ where: { id: n.id } }))
          .da_doc_luc,
      );
      await db.tai_khoan_vai_tro.deleteMany({
        where: { account_id: accounts.worker.id },
      });
      try {
        bad(await as(accounts.worker, () => A.getSupportTask(task.id)));
        const pulse = ok(await as(accounts.worker, () => bell.getNotificationPulse(0)));
        assert.equal(pulse.unread, 0);
        assert.equal(pulse.latest, null);
        const download = await as(accounts.worker, () =>
          GET(new Request("http://localhost"), {
            params: Promise.resolve({ id: String(firstFile.fileId) }),
          }),
        );
        assert.equal(download.status, 404);
      } finally {
        await db.tai_khoan_vai_tro.create({
          data: { account_id: accounts.worker.id, role_id: full.id },
        });
      }
    },
  );
  await t.test("the shared bell reads each workflow separately and checks module rights before marking the inbox", async () => {
    const recipient = accounts.worker2;
    const poll = () => as(recipient, () => bell.getNotificationPulse(null, recipient.id)).then(ok);
    const feed = () => as(recipient, () => bell.getAccountNotifications(1, recipient.id)).then(ok);
    const view = await db.quyen.findFirstOrThrow({
      where: { phan_he: "WORKFLOW", hanh_dong: "VIEW", pham_vi: "ALL" },
    });
    const role = await db.vai_tro.create({ data: {
      company_id: companyId, ma_vai_tro: "TEST_BELL_WF", ten_vai_tro: "Workflow inbox",
      danh_sach_quyen: { create: { permission_id: view.id } },
    } });
    await db.tai_khoan_vai_tro.create({ data: { account_id: recipient.id, role_id: role.id } });
    const template = await db.mau_quy_trinh.create({ data: {
      company_id: companyId, ma: "TEST_BELL", ten: "Workflow inbox", tai_khoan_tao_id: recipient.id,
    } });
    const task = await create({ title: "Task in shared inbox", targetId: people.worker2.id });
    const recordIds = [];
    for (const title of ["Workflow A", "Workflow B"]) {
      const record = await db.ho_so_quy_trinh.create({ data: {
        company_id: companyId, mau_quy_trinh_id: template.id, tieu_de: title, noi_dung: title,
        nguoi_gui_id: people.worker2.id, phong_nguoi_gui_id: supportDept.id, tai_khoan_tao_id: recipient.id,
        trang_thai: "COMPLETED",
      } });
      const event = await db.lich_su_quy_trinh.create({ data: {
        company_id: companyId, ho_so_quy_trinh_id: record.id,
        ten_nguoi_thao_tac_luc_do: "ERP", hanh_dong: "FINISHED",
      } });
      await db.thong_bao_cong_viec.create({ data: {
        company_id: companyId, ho_so_quy_trinh_id: record.id, lich_su_quy_trinh_id: event.id,
        tai_khoan_nhan_id: recipient.id, loai: "KET_QUA_QUY_TRINH",
      } });
      recordIds.push(record.id);
    }
    const inbox = await feed();
    assert.deepEqual(inbox.rows.slice(0, 3).map(row => [row.source, row.targetId]), [
      ["workflow", recordIds[1]], ["workflow", recordIds[0]], ["task", task.id],
    ]);
    ok(await as(recipient, () => bell.markNotificationRead(inbox.rows[0].id, recipient.id, "task")));
    assert.deepEqual((await feed()).rows.slice(0, 3).map(row => row.unreadCount), [0, 1, 1]);
    await db.tai_khoan_vai_tro.deleteMany({ where: { account_id: recipient.id, role_id: role.id } });
    assert(!(await feed()).rows.some(row => row.source === "workflow"));
    assert.equal((await poll()).unread, inbox.unread - 2);
    ok(await as(recipient, () => bell.markNotificationRead(inbox.rows[1].id, recipient.id, "inbox")));
    assert.equal((await poll()).unread, inbox.unread - 2);
  });
  await t.test("required result photo belongs to this worker, ticket and completion round", async () => {
    bad(await createRaw({ requirePhoto: true, acceptance: "KHONG_CAN" }));
    const { id } = await create({ requirePhoto: true });
    const image = new File([await require("sharp")({
      create: { width: 4, height: 4, channels: 3, background: "#334455" },
    }).jpeg().toBuffer()], "result.jpg", { type: "image/jpeg" });
    const attach = async (who, file) => {
      const row = await db.cong_viec_ho_tro.findUniqueOrThrow({ where: { id } });
      return ok(await upload(who, id, row.version, file)).fileId;
    };
    const submit = (...evidenceIds) => mutation("worker", id, "BAO_XONG", { evidenceIds });
    const description = await attach("requester", image);
    ok(await mutation("worker", id, "NHAN"));
    bad(await submit());
    bad(await submit(description));
    const pdf = await require("pdf-lib").PDFDocument.create();
    pdf.addPage();
    const document = await attach("worker", new File([await pdf.save()], "report.pdf", { type: "application/pdf" }));
    bad(await submit(document));
    const first = await attach("worker", image);
    ok(await submit(document, first));
    ok(await mutation("requester", id, "YEU_CAU_BO_SUNG", { reason: "Chụp thêm chi tiết" }));
    bad(await submit(first));
    bad(await submit());
    const second = await attach("worker", image);
    ok(await submit(second));
    const detail = ok(await as(accounts.requester, () => A.getSupportTask(id)));
    assert.deepEqual(detail.files.filter(f => [first, second].includes(f.id))
      .map(f => f.su_kien_bao_xong.lan_bao_xong).sort(), [1, 2]);
    ok(await mutation("requester", id, "NGHIEM_THU"));
  });
  // Test-only identities for browser verification; never grant roles to operating accounts.
  fs.writeFileSync(
    process.env.TASK_TEST_FIXTURES || "outputs/task-implementation-20261120/browser-fixtures.json",
    JSON.stringify({
      accounts,
      people,
      companyId,
      requestDept,
      supportDept,
      taskId: task.id,
    }),
    { mode: 0o600 },
  );
});
