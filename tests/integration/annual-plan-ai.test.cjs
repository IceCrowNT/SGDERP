/* eslint-disable @typescript-eslint/no-require-imports -- Server Actions on isolated PostgreSQL with simulated AI responses. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test, after } = require("node:test");
const Module = require("node:module");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_annual_plan_test_\d+$/);
const originalFetch = global.fetch;
const originalLoad = Module._load;
let token;
Module._load = function (name, ...args) {
  if (name === "next/headers") return { cookies: async () => ({ get: () => token ? { value: token } : undefined }) };
  if (name === "@/lib/ai-secret-store") return { readAiSecret: async () => "fixture-key" };
  return originalLoad.call(this, name, ...args);
};
const { db } = require("../../src/lib/db.ts");
const { suggestAnnualPlanItems } = require("../../src/actions/annual-plan-ai.ts");
const { annualNamedSuggestion, annualPlanSuggestions } = require("../../src/lib/annual-plan-ai.ts");
const { createSessionToken } = require("../../src/lib/session-token.ts");
after(async () => { global.fetch = originalFetch; Module._load = originalLoad; await db.$disconnect(); });

test("Gợi ý chỉ đọc đúng nháp, kiểm tra quyền trước/sau khi gọi và ghi usage", async () => {
  const company = await db.cong_ty.create({ data: { ten_cong_ty: "Thử gợi ý " + randomUUID() } });
  const department = await db.phong_ban.create({ data: { company_id: company.id, ma_phong_ban: "QLDA", ten_phong_ban: "Ban QLDA" } });
  const permissions = await db.quyen.findMany({ where: { phan_he: "ANNUAL_PLAN", hanh_dong: { in: ["VIEW", "MANAGE"] } } });
  const role = await db.vai_tro.create({ data: {
    company_id: company.id, ma_vai_tro: "HEAD", ten_vai_tro: "Trưởng phòng",
    danh_sach_quyen: { create: permissions.map(row => ({ permission_id: row.id })) },
  } });
  const person = await db.nhan_su.create({ data: {
    company_id: company.id, department_id: department.id, ho_ten: "Nhân sự thử", tinh_trang_lam_viec: "ACTIVE",
  } });
  const createManagerAccount = name => db.tai_khoan.create({ data: {
    company_id: company.id, employee_id: person.id, ten_dang_nhap: randomUUID(), ten_hien_thi: name,
    mat_khau_bam: "disabled", danh_sach_vai_tro: { create: { role_id: role.id } },
  } });
  const user = await createManagerAccount("Trưởng phòng thử gợi ý mục tiêu");
  const plan = await db.ke_hoach_nam.create({ data: {
    company_id: company.id, department_id: department.id, nam: 2027, tieu_de: "Bản nháp",
  } });
  const rows = { company_id: company.id, ke_hoach_id: plan.id };
  const branch = await db.muc_ke_hoach.create({ data: { ...rows, tieu_de: "Xây Dựng", loai: "CONG_VIEC" } });
  const existingTask = await db.muc_ke_hoach.create({ data: {
    ...rows, tieu_de: "Xây 2 trạm xử lý nước thải", loai: "CONG_VIEC", parent_id: branch.id, ket_qua_can_dat: "2 trạm",
    thoi_gian_nguon: "Tháng 3", noi_dung: "Thông tin riêng", nguoi_thuc_hien_id: person.id,
  } });
  await db.muc_ke_hoach.createMany({ data: [
    { ...rows, tieu_de: "Xây dựng 3 nhà máy", loai: "CONG_VIEC", parent_id: branch.id },
    { ...rows, tieu_de: "Xây nhà ăn nhân viên", loai: "CONG_VIEC", parent_id: branch.id },
    { ...rows, tieu_de: "Nhóm đã gỡ", loai: "NHOM", deleted_at: new Date() },
  ] });
  const otherPlan = await db.ke_hoach_nam.create({ data: {
    company_id: company.id, department_id: department.id, nam: 2028, tieu_de: "Bản nháp khác",
  } });
  await db.muc_ke_hoach.create({ data: { ...rows, ke_hoach_id: otherPlan.id, tieu_de: "Nhóm của kế hoạch khác", loai: "NHOM" } });
  const readItems = () => db.muc_ke_hoach.findMany({ where: rows, orderBy: { id: "asc" } });
  const originalItems = await readItems();
  await db.ket_noi_ai.create({ data: {
    company_id: company.id, ten_ket_noi: "Thử", la_mac_dinh: true, model_mac_dinh: "fixture-model",
    tham_chieu_bi_mat: randomUUID(), hau_to_khoa: "test",
  } });
  const goal = "xây dựng 5 trạm điện";
  const child = { title: "Khảo sát vị trí", target: "Có hồ sơ khảo sát các vị trí dự kiến", weight: 3 };
  const installation = { title: "Thi công và nghiệm thu", target: "5 trạm điện được nghiệm thu", weight: 7 };
  const candidate = { parentId: branch.id, title: "Xây dựng 5 trạm điện", target: "Hoàn thành 5 trạm điện", reason: "Theo mục tiêu xây dựng của phòng.", children: [child, installation] };
  const simpleTask = { ...candidate, title: "Bàn giao hồ sơ", children: [] };
  const manualTitle = "Tập huấn thủ tục mới";
  const manualTarget = "Nhân viên hoàn thành buổi tập huấn";
  let namedChildren = [child];
  const duplicate = { ...candidate, title: existingTask.tieu_de };
  const invalidGroup = { ...candidate, parentId: existingTask.id };
  let planSuggestions = [
    { ...candidate, children: [child, installation, { ...child, title: child.title.toUpperCase() }, { ...child, title: candidate.title }] },
    simpleTask, candidate, duplicate, invalidGroup,
  ];
  let calls = 0, midCall = async () => {};
  global.fetch = async (url, init) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(init.body);
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    const context = JSON.parse(body.input);
    assert.equal(context.nam, 2027);
    let output;
    if (body.text.format.name === "annual_plan_children") {
      assert.deepEqual(Object.keys(context).sort(), ["dau_viec_dang_soan", "nam", "phong"]);
      assert.equal(context.dau_viec_dang_soan.title, manualTitle);
      assert.deepEqual(body.text.format.schema.properties.children.items.required, ["title", "target", "weight"]);
      output = { target: "Đầu ra AI đề xuất", children: namedChildren };
    } else {
      assert.equal(body.text.format.name, "annual_plan_suggestions");
      assert.equal(context.muc_tieu, goal);
      assert.deepEqual(new Set(context.muc_hien_co.map(row => row.tieu_de)), new Set([
        branch.tieu_de, existingTask.tieu_de, "Xây dựng 3 nhà máy", "Xây nhà ăn nhân viên",
      ]));
      for (const row of context.muc_hien_co)
        assert.deepEqual(Object.keys(row).sort(), ["id", "parent_id", "loai", "tieu_de", "ket_qua_can_dat", "thoi_gian_nguon", "han_hoan_thanh"].sort());
      const fields = body.text.format.schema.properties.suggestions.items.properties;
      assert.equal(fields.children.items.properties.weight.type, "integer");
      assert.deepEqual(new Set(fields.parentId.enum), new Set([branch.id, null]));
      assert.match(body.instructions, /(?:1\s*[–-]\s*5|(?:một|1) đầu việc)/iu);
      assert.match(body.instructions, /số lượng/iu);
      assert.match(body.instructions, /đối tượng/iu);
      output = { suggestions: planSuggestions };
    }
    calls++;
    await midCall();
    return Response.json({ status: "completed", usage: { input_tokens: 120, output_tokens: 64 }, output: [{ type: "message", content: [{
      type: "output_text", text: JSON.stringify(output),
    }] }] });
  };
  const requestId = randomUUID();
  const ask = (id = randomUUID()) => suggestAnnualPlanItems({ goal, requestId: id, planId: plan.id });
  assert.equal((await ask()).success, false);
  token = await createSessionToken({ userId: user.id, companyId: company.id, sessionVersion: user.phien_ban_dang_nhap });
  assert.equal((await ask()).success, false);
  await db.phong_ban.update({ where: { id: department.id }, data: { nguoi_phu_trach_id: person.id } });
  await db.tai_khoan.update({ where: { id: user.id }, data: { han_muc_ai_thang: 0 } });
  assert.match((await ask()).message, /Hạn mức AI/);
  assert.equal(calls, 0);
  await db.tai_khoan.update({ where: { id: user.id }, data: { han_muc_ai_thang: null } });
  assert.deepEqual(await ask(requestId), { success: true, data: { planVersion: plan.version, suggestions: [candidate, simpleTask] } });
  assert.equal((await ask(requestId)).success, false);
  assert.equal(calls, 1);
  const ledger = await db.nhat_ky_goi_ai.findFirstOrThrow({ where: { company_id: company.id, ma_yeu_cau: requestId } });
  assert.equal(ledger.ma_tac_vu, "DRAFT"); assert.equal(ledger.token_dau_ra, 64);
  planSuggestions = [candidate];
  assert.deepEqual(await ask(), { success: true, data: { planVersion: plan.version, suggestions: [candidate] } });
  for (const [suggestions, emptyReason] of [[[], "no_suggestions"], [[duplicate], "duplicates"]]) {
    planSuggestions = suggestions;
    assert.deepEqual(await ask(), { success: true, data: { planVersion: plan.version, suggestions: [], emptyReason } });
  }
  for (const suggestions of [[invalidGroup], [duplicate, invalidGroup]]) {
    planSuggestions = suggestions;
    const invalid = await ask();
    assert.equal(invalid.success, false);
    assert.match(invalid.message, /nhóm/iu);
  }
  planSuggestions = [candidate];
  assert.deepEqual(await readItems(), originalItems);
  // Lượt gợi ý cho việc đang soạn dùng tài khoản thử riêng để có cửa sổ hạn mức độc lập.
  const editor = await createManagerAccount("Trưởng phòng thử gợi ý việc con");
  token = await createSessionToken({ userId: editor.id, companyId: company.id, sessionVersion: editor.phien_ban_dang_nhap });
  const callsBeforeNamed = calls;
  const askChildren = target => suggestAnnualPlanItems({ itemDraft: { title: manualTitle, target }, planId: plan.id, requestId: randomUUID() });
  const named = await askChildren(manualTarget);
  assert.equal(named.success, true, named.message);
  assert.equal(named.data.suggestions.length, 1);
  assert.equal(named.data.suggestions[0].title, manualTitle);
  assert.equal(named.data.suggestions[0].target, manualTarget);
  assert.deepEqual(named.data.suggestions[0].children, [child]);
  namedChildren = [];
  const noChildren = await askChildren();
  assert.deepEqual(noChildren.data.suggestions[0].children, []);
  assert.equal(noChildren.data.suggestions[0].target, "Đầu ra AI đề xuất");
  namedChildren = [{ ...child, weight: 0 }];
  assert.match((await askChildren(manualTarget)).message, /việc con hợp lệ/);
  const both = await suggestAnnualPlanItems({ itemDraft: { title: manualTitle }, goal, planId: plan.id });
  assert.equal(both.success, false);
  assert.equal(calls, callsBeforeNamed + 3);
  midCall = () => db.ke_hoach_nam.update({ where: { id: plan.id }, data: {
    trang_thai: "CHO_DUYET", nguoi_trinh_id: user.id, trinh_luc: new Date(), version: { increment: 1 },
  } });
  assert.match((await ask()).message, /đã thay đổi/);
  assert.equal((await ask()).success, false);
  assert.equal((await askChildren(manualTarget)).success, false);
  assert.equal(calls, callsBeforeNamed + 4);
  assert.deepEqual(await readItems(), originalItems);
});

test("Việc gọn có thể không có con; đầu ra AI chỉ chứa một cấp và trọng số nguyên tương đối", () => {
  const child = { title: "Việc nhỏ", target: "Đầu ra", weight: 1 };
  const target = "Đầu ra của cha";
  for (const children of [
    Array(6).fill(child), [{ ...child, weight: 101 }], [{ ...child, weight: 0.5 }],
    [{ ...child, amount: 100 }], [{ ...child, children: [child] }], [{ ...child, title: " " }],
    [{ ...child, target: "a".repeat(1001) }],
  ]) {
    assert.equal(annualNamedSuggestion.safeParse({ target, children }).success, false);
    assert.equal(annualPlanSuggestions.safeParse({ suggestions: [{ title: "Cha", parentId: null, target, reason: "Gợi ý", children }] }).success, false);
  }
});
