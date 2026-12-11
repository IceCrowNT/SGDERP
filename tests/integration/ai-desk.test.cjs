/* eslint-disable @typescript-eslint/no-require-imports -- Chạy Server Action với cookie thử và PostgreSQL riêng. */
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { randomUUID } = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");
const Module = require("node:module");
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_annual_plan_test_\d+$/);
const cookies = new AsyncLocalStorage(),
  load = Module._load;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => ({ value: cookies.getStore() }) }) };
  if (name === "@/lib/ai-secret-store") return { readAiSecret: async () => "fake-annual-key" };
  if (name === "next/cache") return { revalidatePath() {} };
  return load.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { getSession, createSessionToken } = require("../../src/lib/auth.ts");
const { execute, assertAccess } = require("../../src/lib/ai-desk-server.ts");
const { deskDeadline } = require("../../src/lib/ai-desk-inbox.ts");
const { confirmAiDeskProposal } = require("../../src/actions/ai-desk.ts");
after(() => db.$disconnect());

test("Hạn hôm nay và tuần sử dụng ngày dân sự Việt Nam cho cả timestamp và DATE", () => {
  const now = new Date("2026-05-31T17:00:00Z");
  assert.deepEqual(deskDeadline("this_week", true, now), { gte: now, lt: new Date("2026-06-07T17:00:00Z") });
  assert.deepEqual(deskDeadline("overdue", false, now), { lt: new Date("2026-06-01T00:00:00Z") });
  assert.deepEqual(deskDeadline("today", false, now), {
    gte: new Date("2026-06-01T00:00:00Z"),
    lt: new Date("2026-06-02T00:00:00Z"),
  });
});
test("Hộp việc theo quyền và đề xuất kế hoạch xác nhận độc lập, chống ghi lặp và sai phiên bản", async () => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Hộp việc thử " + randomUUID() } });
  const department = await db.phong_ban.create({
    data: { company_id: company.id, ma_phong_ban: "HCNS", ten_phong_ban: "Hành chính" },
  });
  async function user(name, actions) {
    const perms = await db.quyen.findMany({
      where: { phan_he: "ANNUAL_PLAN", pham_vi: "ALL", hanh_dong: { in: actions } },
    });
    assert.equal(perms.length, actions.length);
    const person = await db.nhan_su.create({
      data: { company_id: company.id, department_id: department.id, ho_ten: name, tinh_trang_lam_viec: "ACTIVE" },
    });
    const role = await db.vai_tro.create({
      data: {
        company_id: company.id,
        ma_vai_tro: randomUUID(),
        ten_vai_tro: name,
        danh_sach_quyen: { create: perms.map((p) => ({ permission_id: p.id })) },
      },
    });
    const account = await db.tai_khoan.create({
      data: {
        company_id: company.id,
        employee_id: person.id,
        ten_dang_nhap: randomUUID(),
        ten_hien_thi: name,
        mat_khau_bam: "test",
        danh_sach_vai_tro: { create: { role_id: role.id } },
      },
    });
    const token = await createSessionToken({
      userId: account.id,
      companyId: company.id,
      sessionVersion: account.phien_ban_dang_nhap,
    });
    const chat = await db.hoi_thoai_ai.create({ data: { company_id: company.id, account_id: account.id } });
    return { person, role, chat, as: (fn) => cookies.run(token, fn) };
  }
  const head = await user("Trưởng phòng thử", ["VIEW", "MANAGE", "APPROVE", "UPDATE"]);
  const peer = await user("Nhân viên thử", ["VIEW", "UPDATE"]);
  const director = await user("Giám đốc thử", ["VIEW", "APPROVE"]);
  await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: head.person.id } });
  const ctx = async (u) => ({
    session: await getSession(),
    conversationId: u.chat.id,
    requestId: randomUUID(),
    job: "GENERAL",
    attachmentIds: [],
  });
  async function draft(u, cmd, name = "prepare_annual_plan_action") {
    return u.as(async () => {
      const context = await ctx(u),
        r = await execute(name, cmd, context);
      await db.tin_nhan_ai.create({
        data: {
          company_id: company.id,
          hoi_thoai_id: u.chat.id,
          ma_yeu_cau: context.requestId,
          vai_tro: "TRO_LY",
          trang_thai: "HOAN_TAT",
          noi_dung: "Xem đề xuất",
          du_lieu_kem_theo: { version: 1, ngu_canh: [r.trace], extensionCard: r.card },
        },
      });
      return { conversationId: u.chat.id, requestId: context.requestId };
    });
  }
  const create = await draft(head, {
    kind: "createPlan",
    year: 2027,
    departmentId: department.id,
    title: "Kế hoạch kiểm thử",
  });
  assert.equal(await db.ke_hoach_nam.count({ where: { company_id: company.id } }), 0);
  assert.equal((await peer.as(() => confirmAiDeskProposal(create))).success, false);
  const [a, b] = await Promise.all([
    head.as(() => confirmAiDeskProposal(create)),
    head.as(() => confirmAiDeskProposal(create)),
  ]);
  assert.equal(a.success, true, a.message);
  assert.deepEqual(a, b);
  const planId = a.id;
  const createItem = await draft(head, {
    kind: "createItem",
    planId,
    planVersion: 1,
    parentId: null,
    itemKind: "CONG_VIEC",
    title: "Khoanh vùng hợp lệ",
    assigneeId: peer.person.id,
    due: "2027-04-07",
  });
  const stale = await draft(head, { kind: "editPlan", planId, planVersion: 1, title: "Tên phiên bản cũ" });
  const item = await head.as(() => confirmAiDeskProposal(createItem));
  assert.equal(item.success, true, item.message);
  assert.ok(item.itemId);
  assert.equal((await head.as(() => confirmAiDeskProposal(stale))).success, false);
  const read = (u, name, args) => u.as(async () => execute(name, args, await ctx(u)));
  await assert.rejects(() => read(peer, "get_annual_plan", { planId }));
  const submit = await draft(head, { kind: "submitPlan", planId, planVersion: 2 });
  assert.equal((await head.as(() => confirmAiDeskProposal(submit))).success, true);
  await assert.rejects(() => draft(peer, { kind: "approvePlan", planId, planVersion: 3 }));
  const authorApproval = await draft(head, { kind: "approvePlan", planId, planVersion: 3 });
  const approve = await draft(director, { kind: "approvePlan", planId, planVersion: 3 });
  assert.equal((await director.as(() => confirmAiDeskProposal(approve))).success, true);
  assert.equal((await head.as(() => confirmAiDeskProposal(authorApproval))).success, false);
  const inbox = await read(peer, "list_my_work", {});
  assert.equal(inbox.output.groups.length, 4);
  assert.deepEqual(
    inbox.output.groups.map((g) => g.total),
    [0, 0, 1, 0],
  );
  assert.equal(inbox.output.groups[2].rows[0].href, "/plans/" + planId + "?item=" + item.itemId);
  assert.equal(inbox.card.data.groups[2].rows[0].title, "Khoanh vùng hợp lệ");
  assert.equal(inbox.output.groups[2].rows[0].title, undefined);
  await peer.as(async () => assertAccess(db, await getSession(), inbox.trace));
  const sop = await db.sop_ke_toan.create({
    data: {
      company_id: company.id,
      ma: "TT",
      ten: "Thanh toán",
      trang_thai: "DA_PHAT_HANH",
      loai_nghiep_vu: "THANH_TOAN",
      chung_tu_can_nop: [],
      luu_y: "",
    },
  });
  const today = deskDeadline("today", false).gte;
  const privateMemo = "Nội dung tài chính nội bộ";
  await db.de_nghi_ke_toan.createMany({
    data: Array.from({ length: 10 }, (_, i) => ({
      company_id: company.id,
      department_id: department.id,
      sop_id: sop.id,
      tai_khoan_lap_id: peer.chat.account_id,
      ten_nguoi_lap: "Người thử nghiệm",
      ten_cong_ty: "Công ty thử",
      ngay_de_nghi: today,
      han_thanh_toan: i === 9 ? new Date(+today - 86400000) : today,
      trang_thai: "BO_SUNG",
      lan_trinh: 1,
      gui_luc: new Date(),
      so_tien_de_nghi: 110000,
      noi_dung: privateMemo,
      ma_yeu_cau: randomUUID(),
    })),
  });
  const paged = await read(peer, "list_my_work", { source: "payment", period: "today" });
  assert.equal(paged.output.groups[0].total, 9);
  assert.equal(paged.output.groups[0].rows.length, 8);
  assert.equal(paged.output.groups[0].nextPage, 2);
  assert.equal(JSON.stringify(paged.output).includes(privateMemo), false);
  assert.ok(paged.card.data.groups[0].rows[0].title.includes(privateMemo));
  const last = await read(peer, "list_my_work", { source: "payment", period: "today", page: 2 });
  assert.equal(last.output.groups[0].rows.length, 1);
  const late = await read(peer, "list_my_work", { source: "payment", period: "overdue" });
  assert.equal(late.output.groups[0].total, 1);
  assert.equal((await read(head, "list_my_work", { source: "payment" })).output.groups[0].total, 0);
  await head.as(async () => {
    const session = await getSession();
    await assert.rejects(() => assertAccess(db, session, paged.trace));
    await assert.rejects(() =>
      assertAccess(db, session, { ...paged.trace, extensionRefs: [{ kind: "unknown", id: 1 }] }),
    );
  });
  const needed = [
    ["SUPPORT_TASK", "VIEW"],
    ["SUPPORT_TASK", "CREATE"],
    ["SUPPORT_TASK", "EXECUTE"],
    ["WORKFLOW", "VIEW"],
    ["WORKFLOW", "EXECUTE"],
  ];
  for (const [phan_he, hanh_dong] of needed) {
    const permission = await db.quyen.upsert({
      where: { phan_he_hanh_dong: { phan_he, hanh_dong } },
      create: { phan_he, hanh_dong, pham_vi: "ALL", ten_quyen: "Quyền kiểm thử" },
      update: {},
    });
    await db.vai_tro_quyen.create({ data: { role_id: peer.role.id, permission_id: permission.id } });
    if (phan_he === "SUPPORT_TASK" && hanh_dong === "VIEW")
      await db.vai_tro_quyen.create({ data: { role_id: head.role.id, permission_id: permission.id } });
  }
  const { createSupportTask } = require("../../src/actions/support-task.ts");
  const ticket = await peer.as(() =>
    createSupportTask({
      title: "Việc cần nhận",
      description: "Thử",
      category: "IT",
      nature: "HO_TRO",
      priority: "BINH_THUONG",
      targetType: "CA_NHAN",
      targetId: peer.person.id,
      acceptance: "KHONG_CAN",
      startAt: null,
      deadline: null,
      requestId: randomUUID(),
    }),
  );
  assert.equal(ticket.success, true, ticket.message);
  const tmpl = await db.mau_quy_trinh.create({
    data: { company_id: company.id, ma: "QA_KIEM", ten: "Mẫu kiểm thử", tai_khoan_tao_id: head.chat.account_id },
  });
  const step = await db.buoc_mau_quy_trinh.create({
    data: {
      company_id: company.id,
      mau_quy_trinh_id: tmpl.id,
      thu_tu: 1,
      ten: "Xác minh",
      loai_buoc: "TASK",
      cach_chon_nguoi: "SPECIFIC_EMPLOYEE",
      nguoi_chi_dinh_id: peer.person.id,
    },
  });
  const flow = await db.ho_so_quy_trinh.create({
    data: {
      company_id: company.id,
      mau_quy_trinh_id: tmpl.id,
      tai_khoan_tao_id: head.chat.account_id,
      nguoi_gui_id: head.person.id,
      phong_nguoi_gui_id: department.id,
      tieu_de: "Thử luồng",
      noi_dung: "Mẫu",
      trang_thai: "IN_PROGRESS",
    },
  });
  await db.buoc_xu_ly_quy_trinh.create({
    data: {
      company_id: company.id,
      ho_so_quy_trinh_id: flow.id,
      mau_quy_trinh_id: tmpl.id,
      buoc_mau_quy_trinh_id: step.id,
      nguoi_duoc_giao_id: peer.person.id,
      thoi_diem_bat_dau: new Date(),
      trang_thai: "PENDING",
    },
  });
  const combined = await read(peer, "list_my_work", {});
  assert.deepEqual(
    combined.output.groups.map((g) => g.total),
    [1, 1, 1, 10],
  );
  assert.equal(combined.output.groups[0].rows[0].href, "/tasks/" + ticket.id);
  assert.equal(combined.output.groups[1].rows[0].href, "/workflows/" + flow.id);
  assert.equal(
    (await read(peer, "list_my_work", { source: "workflow", period: "today" })).output.groups[0].notice,
    "Bước quy trình chưa có trường hạn xử lý.",
  );
  const progress = await draft(peer, {
    kind: "progress",
    planId,
    itemId: item.itemId,
    version: 1,
    status: "DANG_THUC_HIEN",
    outcome: "Đang thiết kế",
  });
  const updated = await peer.as(() => confirmAiDeskProposal(progress));
  assert.equal(updated.success, true, updated.message);
  const history = await read(peer, "get_annual_item_history", { planId, itemId: item.itemId });
  assert.ok(history.card.data.rows.some((row) => row.action === "progress"));
  assert.equal(history.output.rows[0].actor, undefined);
  await db.muc_ke_hoach.update({ where: { id: item.itemId }, data: { nguoi_thuc_hien_id: null } });
  await peer.as(async () => {
    const session = await getSession();
    await assert.rejects(() => assertAccess(db, session, inbox.trace));
  });
  const next = await draft(head, {
    kind: "createPlan",
    year: 2028,
    departmentId: department.id,
    title: "Nháp để chọn gợi ý",
  });
  const { id: nextPlan } = await head.as(() => confirmAiDeskProposal(next));
  await db.ket_noi_ai.create({
    data: {
      company_id: company.id,
      ten_ket_noi: "Dữ liệu thử",
      la_mac_dinh: true,
      model_mac_dinh: "simulated-model",
      tham_chieu_bi_mat: randomUUID(),
      hau_to_khoa: "test",
    },
  });
  const originalFetch = global.fetch;
  let choice;
  try {
    global.fetch = async (url) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      const suggestions = ["Số hóa biểu mẫu", "Kiểm kê"].map((title) => ({
        parentId: null,
        title,
        target: "Hoàn tất",
        reason: "Mục tiêu năm",
        children: [],
      }));
      return Response.json({
        status: "completed",
        usage: { input_tokens: 10, output_tokens: 20 },
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ suggestions }) }] }],
      });
    };
    choice = await draft(head, { planId: nextPlan, goal: "Mục tiêu của phòng" }, "prepare_annual_suggestions");
  } finally {
    global.fetch = originalFetch;
  }
  const checked = {
    index: 1,
    item: { parentId: null, title: "Kiểm kê đã sửa", target: "Danh sách đã kiểm", points: 3, children: [] },
  };
  const bad = await head.as(() => confirmAiDeskProposal({ ...choice, review: [{ ...checked, index: 7 }] }));
  assert.equal(bad.success, false);
  const accepted = await head.as(() => confirmAiDeskProposal({ ...choice, review: [checked] }));
  assert.equal(accepted.success, true, accepted.message);
  const selected = await db.muc_ke_hoach.findMany({ where: { ke_hoach_id: nextPlan } });
  assert.deepEqual(
    selected.map((r) => r.tieu_de),
    ["Kiểm kê đã sửa"],
  );
});
