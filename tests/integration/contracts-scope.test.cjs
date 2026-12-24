/* eslint-disable @typescript-eslint/no-require-imports -- Dùng Prisma và các truy vấn của ERP trên bản sao thử nghiệm. */
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { randomUUID } = require("node:crypto");

assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/pc01_test_\d+$/);
const { CONTRACT_ACTIONS } = require("../../src/lib/role-catalog.ts");
const { db } = require("../../src/lib/db.ts");
const { readAccountSession } = require("../../src/lib/account-session.ts");
const { hasContractRecords } = require("../../src/lib/contract-access.ts");
const { notifyContractDifferences } = require("../../src/lib/contract-notices.ts");
const { notificationAccess } = require("../../src/lib/notification-access.ts");
const { loadContractRegister, loadContractDetail } = require("../../src/lib/contract-queries.ts");
after(() => db.$disconnect());

// Mỗi ca có công ty riêng để các phép đếm không phụ thuộc dữ liệu đã có.
async function company() {
  const { id } = await db.cong_ty.create({ data: { ten_cong_ty: "PC01 · kiểm tra phạm vi" } });
  const dept = await db.phong_ban.create({ data: {
    company_id: id, ma_phong_ban: "QA", ten_phong_ban: "Phòng thử nghiệm",
  } });
  const permissions = await db.quyen.findMany({ where: { phan_he: "CONTRACT", pham_vi: "ALL" } });
  assert.deepEqual(new Set(permissions.map(p => p.hanh_dong)), new Set(CONTRACT_ACTIONS));
  async function account(name, actions = [], employeeId) {
    const employee = employeeId ?? (await db.nhan_su.create({ data: {
      company_id: id, ho_ten: name, department_id: dept.id, tinh_trang_lam_viec: "ACTIVE",
    } })).id;
    const links = actions.map(action => ({ permission_id: permissions.find(p => p.hanh_dong === action).id }));
    const role = await db.vai_tro.create({ data: {
      company_id: id, ma_vai_tro: randomUUID(), ten_vai_tro: name,
      ...(links.length && { danh_sach_quyen: { create: links } }),
    } });
    const user = await db.tai_khoan.create({ data: {
      company_id: id, employee_id: employee, ten_dang_nhap: randomUUID(), ten_hien_thi: name,
      mat_khau_bam: "test-only", danh_sach_vai_tro: { create: { role_id: role.id } },
    } });
    const session = () => readAccountSession(user.id);
    return {
      user: user.id, employee, session,
      register: async (params = {}) => loadContractRegister(await session(), params),
      detail: async contract => loadContractDetail(await session(), contract.id),
      revoke: action => db.vai_tro_quyen.deleteMany({ where: {
        role_id: role.id, permission_id: permissions.find(p => p.hanh_dong === action).id,
      } }),
    };
  }
  const author = await account("Nam", ["CREATE"]);
  async function contract(data = {}) {
    return db.hop_dong.create({ data: {
      company_id: id, department_id: dept.id, tai_khoan_lap_id: author.user, nhan_su_lap_id: author.employee,
      ten: "Bảo trì mạng", ma_yeu_cau: randomUUID(), ...data,
    } });
  }
  return { id, dept, account, author, contract };
}

async function submit(h, number = 1, step = "THAM_DINH_PHAP_CHE") {
  const scope = { company_id: h.company_id, hop_dong_id: h.id };
  const file = await db.tep_hop_dong.create({ data: {
    ...scope, loai_tep: "NGUON", ten_tep_goc: "Hop-dong.pdf", loai_mime: "application/pdf",
    khoa_luu_tru: randomUUID(), kich_thuoc: 2026, sha256: "a".repeat(64),
    tai_khoan_tao_id: h.tai_khoan_lap_id, ma_yeu_cau: randomUUID(),
  } });
  const version = await db.phien_ban_hop_dong.create({ data: {
    ...scope, so_phien_ban: number, tep_nguon_id: file.id, tep_pdf_id: file.id, thong_tin_chot: { ten: h.ten },
    tai_khoan_chot_id: h.tai_khoan_lap_id, nhan_su_chot_id: h.nhan_su_lap_id,
  } });
  await db.hop_dong.update({ where: { id: h.id }, data: {
    so_phien_ban_hien_tai: number, dot_xu_ly: number, trang_thai: step,
  } });
  const ref = { ...scope, phien_ban_id: version.id };
  return {
    file, ref,
    task: (person, data = {}) => db.luot_xu_ly_hop_dong.create({ data: {
      ...ref, dot_xu_ly: number, buoc: step, vai_tro: "PHAP_CHE", trang_thai: "CHO_NHOM",
      tai_khoan_nhan_id: person.user, nhan_su_nhan_id: person.employee, ...data,
    } }),
    comment: (person, data = {}) => db.y_kien_hop_dong.create({ data: {
      ...ref, tep_id: file.id, tai_khoan_tao_id: person.user, nhan_su_tao_id: person.employee,
      noi_dung: "Kiểm tra thời hạn ở Điều 3", ...data,
    } }),
  };
}

function decided(person, delegated = false) {
  return {
    trang_thai: delegated ? "DA_CHUYEN_GIAO" : "DA_XU_LY", quyet_dinh: delegated ? "GIAO_VIEC" : "DONG_Y",
    tai_khoan_thuc_hien_id: person.user, nhan_su_thuc_hien_id: person.employee,
    ket_thuc_luc: new Date(), ma_yeu_cau: randomUUID(),
  };
}
const legal = ["LEGAL_REVIEW", "LEGAL_ASSIGN"];

test("PC01 · Báo cáo chỉ gửi một lần cho mỗi tài khoản đồng duyệt đúng bản, đợt và vai trò", async () => {
  const c = await company();
  const h = await c.contract();
  const lawyer = await c.account("Pháp chế kiêm Văn thư", ["ARCHIVE"]);
  const accountant = await c.account("Kiêm hai cấp Kế toán");
  const previous = await c.account("Người duyệt trước");
  const first = await submit(h, 1, "DUYET_DONG_THOI");
  const current = await submit(h, 2, "CHO_BAN_QUET");
  const version = current.ref.phien_ban_id;
  const vote = (person, role, extra = {}) => current.task(person, {
    ...decided(person), buoc: "DUYET_DONG_THOI", vai_tro: role, ...extra,
  });
  await first.task(previous, { ...decided(previous), dot_xu_ly: 2 });
  await vote(previous, "PHAP_CHE", { dot_xu_ly: 1 });
  await vote(c.author, "TRUONG_PHONG");
  await vote(lawyer, "PHAP_CHE");
  await vote(accountant, "KE_TOAN_TRUONG");
  await vote(accountant, "TRUONG_PHONG_KE_TOAN");
  await current.task(lawyer, { vai_tro: "VAN_THU" });
  const base = { company_id: c.id, hop_dong_id: h.id, loai: "HOP_DONG", tai_khoan_nhan_id: lawyer.user };
  await db.thong_bao_cong_viec.create({ data: base });
  await assert.rejects(db.thong_bao_cong_viec.create({ data: base }), { code: "P2002" });
  const report = async () => db.tep_hop_dong.create({ data: {
    company_id: c.id, hop_dong_id: h.id, phien_ban_da_duyet_id: version,
    loai_tep: "BAO_CAO_DOI_CHIEU", ten_tep_goc: "bao-cao.json", loai_mime: "application/json",
    khoa_luu_tru: randomUUID(), kich_thuoc: 500, sha256: "b".repeat(64),
    tai_khoan_tao_id: lawyer.user, ma_yeu_cau: randomUUID(),
  } });
  const a = await report(), b = await report();
  const send = (id, v = version, round = 2) => db.$transaction(tx => notifyContractDifferences(tx, h.id, v, round, id));
  await assert.rejects(send(a.id, version, 1));
  await assert.rejects(send(a.id, first.ref.phien_ban_id));
  await assert.rejects(send(current.file.id));
  const other = await c.contract();
  await assert.rejects(db.thong_bao_cong_viec.create({
    data: { ...base, hop_dong_id: other.id, bao_cao_doi_chieu_id: a.id },
  }), { code: "P2003" });
  await Promise.all([send(a.id), send(a.id), send(b.id)]);
  const count = async (person, actionable = false) => {
    const scope = await notificationAccess(db, await person.session());
    return db.thong_bao_cong_viec.count({ where: { AND: [scope.owner, actionable ? scope.actionable : scope.visible] } });
  };
  assert.equal(await count(lawyer), 3);
  assert.equal(await count(lawyer, true), 1);
  assert.equal(await count(accountant), 2);
  assert.equal(await count(accountant, true), 0);
  assert.equal(await db.thong_bao_cong_viec.count({ where: { hop_dong_id: h.id } }), 5);
  await db.hop_dong.update({ where: { id: h.id }, data: { trang_thai: "DA_HUY" } });
  assert.equal(await count(lawyer), 2);
  await db.tai_khoan.update({ where: { id: accountant.user }, data: { employee_id: c.author.employee } });
  assert.equal(await count(accountant), 0);
});

test("HĐ-15 · Các hồ sơ phụ lục cùng trỏ về một hợp đồng gốc đã duyệt lưu", async () => {
  const a = await company();
  const b = await company();
  async function archive(h) {
    const { file } = await submit(h, 1, "CHO_BAN_QUET");
    return db.hop_dong.update({
      where: { id: h.id },
      data: { trang_thai: "HOAN_THANH", tep_luu_tru_id: file.id, hoan_thanh_luc: new Date() },
    });
  }

  const original = await a.contract();
  assert.equal(original.parent_id, null);
  const invalidParent = /hợp đồng gốc đã hoàn thành trong cùng công ty/;
  await assert.rejects(a.contract({ parent_id: original.id }), invalidParent);
  const root = await archive(original);
  await assert.rejects(b.contract({ parent_id: root.id }), invalidParent);
  await assert.rejects(a.contract({ id: -1, parent_id: -1 }), invalidParent);

  const [one, two] = await Promise.all(["PL-01", "PL-02"].map(so_hop_dong =>
    a.contract({ parent_id: root.id, so_hop_dong })));
  assert.notEqual(one.ma, two.ma);
  await archive(one);
  await assert.rejects(a.contract({ parent_id: one.id }), invalidParent);
  const other = await archive(await a.contract());
  for (const [id, parent_id] of [[one.id, other.id], [two.id, null], [root.id, one.id]]) {
    await assert.rejects(db.hop_dong.update({ where: { id }, data: { parent_id } }), /Không thể đổi hợp đồng gốc/);
  }

  const { danh_sach_phu_luc, ...unchanged } = await db.hop_dong.findUniqueOrThrow({
    where: { id: root.id },
    include: { danh_sach_phu_luc: {
      orderBy: { so_hop_dong: "asc" },
      select: { id: true, hop_dong_goc: { select: { id: true } } },
    } },
  });
  assert.deepEqual(unchanged, root);
  assert.deepEqual(danh_sach_phu_luc, [one, two].map(h => ({ id: h.id, hop_dong_goc: { id: root.id } })));
});

test("PC01 · Cùng công ty, đúng tài khoản và đúng hồ sơ cho cả năm bảng", async () => {
  const a = await company();
  const b = await company();
  const an = await a.account("An", legal);
  const h = await a.contract();
  assert.equal(h.ma, "HD-" + h.id);
  await assert.rejects(a.contract({ department_id: b.dept.id }), { code: "P2003" });
  await assert.rejects(a.contract({ nhan_su_lap_id: an.employee }), /Tài khoản và nhân sự không khớp/);
  const v1 = await submit(h);
  const other = await submit(await a.contract());
  await assert.rejects(v1.task(an, { nhan_su_nhan_id: a.author.employee }), /Tài khoản và nhân sự không khớp/);
  await assert.rejects(v1.task(an, { phien_ban_id: other.ref.phien_ban_id }), { code: "P2003" });
  await assert.rejects(db.hop_dong.update({
    where: { id: h.id }, data: { tep_lam_viec_id: other.file.id },
  }), { code: "P2003" });
  const task = await v1.task(an, { trang_thai: "CHO_XU_LY" });
  const parent = await v1.comment(an, { luot_xu_ly_id: task.id, vi_tri: { trang: 2 } });
  const v2 = await submit(h, 2);
  await assert.rejects(v2.comment(an, { luot_xu_ly_id: task.id }), { code: "P2003" });
  await assert.rejects(v2.comment(an, { tep_id: v1.file.id }), /Tệp đánh dấu chưa thuộc phiên bản/);
  const reply = { parent_id: parent.id, trang_thai: "PHAN_HOI", noi_dung: "Đã điều chỉnh thời hạn." };
  await assert.rejects(other.comment(a.author, reply), /Phải có ý kiến trước khi trả lời/);
  await v2.comment(a.author, reply);
  const detail = await an.detail(h);
  assert.equal(detail.commentCount, 2);
  assert.equal(detail.fileCount, 2);
  assert.deepEqual(detail.versions.map(v => v.version), [2, 1]);
  assert.equal(detail.pending, false);
  assert.deepEqual(detail.assignees, []);
});

test("PC01 · Nhận chung cần đủ hai quyền, chỉ người kết luận giữ quyền đọc sau khi đóng nhóm", async () => {
  const c = await company();
  const h = await c.contract();
  const v = await submit(h);
  const a = await c.account("A", legal);
  const b = await c.account("B", legal);
  const reviewer = await c.account("C", ["LEGAL_REVIEW"]);
  const first = await v.task(a);
  const second = await v.task(b);
  await v.task(reviewer);
  await assert.rejects(v.task(a), { code: "P2002" });
  assert.deepEqual((await a.register()).counts, { all: 1, mine: 0, pending: 1 });
  assert.equal((await b.detail(h)).pending, true);
  assert.equal(await reviewer.detail(h), null);
  assert.equal(await hasContractRecords(await a.session()), false);
  assert.deepEqual((await a.detail(h)).history, []);
  await a.revoke("LEGAL_REVIEW");
  assert.equal(await a.detail(h), null);
  assert.equal((await a.register()).total, 0);
  await db.$transaction([
    db.luot_xu_ly_hop_dong.update({ where: { id: second.id }, data: decided(b) }),
    db.luot_xu_ly_hop_dong.updateMany({
      where: { hop_dong_id: h.id, trang_thai: "CHO_NHOM" },
      data: { trang_thai: "DONG_NHOM", ket_thuc_luc: new Date(), ly_do: "B đã kết luận" },
    }),
  ]);
  await assert.rejects(db.luot_xu_ly_hop_dong.update({ where: { id: first.id }, data: decided(a) }), { code: "P2002" });
  assert.deepEqual((await b.detail(h)).history.map(l => l.id), [second.id]);
  assert.deepEqual((await b.register()).counts, { all: 1, mine: 0, pending: 0 });
  assert.equal(await hasContractRecords(await b.session()), true);
});

test("PC01 · Người giao và người nhận đích danh giữ lịch sử, người chỉ xem qua nhóm hết quyền đọc", async () => {
  const c = await company();
  const h = await c.contract();
  const v = await submit(h);
  const assigner = await c.account("Hương", legal);
  const other = await c.account("Người cùng nhận", legal);
  const an = await c.account("An", ["LEGAL_REVIEW"]);
  const candidate = await v.task(other);
  assert.equal((await other.detail(h)).pending, true);
  assert.equal(await an.detail(h), null);
  await v.task(assigner, decided(assigner, true));
  await db.luot_xu_ly_hop_dong.update({ where: { id: candidate.id }, data: {
    trang_thai: "DONG_NHOM", ket_thuc_luc: new Date(), ly_do: "Đã giao An",
  } });
  const assigned = await v.task(an, { trang_thai: "CHO_XU_LY", tai_khoan_giao_id: assigner.user });
  await assert.rejects(v.task(other, { trang_thai: "CHO_XU_LY" }), { code: "P2002" });
  assert.equal(await other.detail(h), null);
  assert.deepEqual((await other.register()).counts, { all: 0, mine: 0, pending: 0 });
  assert.equal((await assigner.detail(h)).pending, false);
  assert.deepEqual((await an.detail(h)).assignees, ["An"]);
  assert.equal((await an.register({ view: "pending" })).total, 1);
  await an.revoke("LEGAL_REVIEW");
  assert.deepEqual((await an.register()).counts, { all: 1, mine: 0, pending: 0 });
  await db.luot_xu_ly_hop_dong.update({ where: { id: assigned.id }, data: {
    trang_thai: "DA_HUY", ket_thuc_luc: new Date(), ly_do: "Hủy hồ sơ",
  } });
  await db.hop_dong.update({ where: { id: h.id }, data: { trang_thai: "DA_HUY" } });
  for (const who of [assigner, an]) {
    const detail = await who.detail(h);
    assert.equal(detail.status, "DA_HUY");
    assert.equal(detail.pending, false);
    assert.equal(detail.history.length, 2);
  }
});

test("PC01 · Chỉ tính đúng bước, đợt, phiên bản và quyền còn hiệu lực của từng cấp", async () => {
  const c = await company();
  const h = await c.contract();
  const chief = await c.account("Kế toán trưởng", ["CHIEF_APPROVE"]);
  const manager = await c.account("Trưởng phòng Kế toán", ["ACCOUNTING_APPROVE"]);
  const v1 = await submit(h);
  const v2 = await submit(h, 2, "DUYET_DONG_THOI");
  const work = { trang_thai: "CHO_XU_LY", vai_tro: "KE_TOAN_TRUONG" };
  await v2.task(chief, { ...work, dot_xu_ly: 1 });
  await v2.task(chief, { ...work, phien_ban_id: v1.ref.phien_ban_id });
  await v2.task(chief, { ...work, buoc: "KE_TOAN_TRUONG" });
  await v2.task(manager, { ...work, vai_tro: "TRUONG_PHONG_KE_TOAN" });
  assert.deepEqual((await chief.register()).counts, { all: 1, mine: 0, pending: 0 });
  assert.deepEqual((await chief.detail(h)).assignees, ["Trưởng phòng Kế toán"]);
  assert.equal((await manager.detail(h)).pending, true);
  await v2.task(chief, work);
  assert.equal((await chief.detail(h)).pending, true);
  await chief.revoke("CHIEF_APPROVE");
  assert.equal((await chief.detail(h)).pending, false);
  assert.equal((await manager.detail(h)).pending, true);
});

test("PC01 · Tham gia từ V2 vẫn đọc V1, V3 và bản lưu, ứng viên của đợt cũ không còn quyền tạm", async () => {
  const c = await company();
  const an = await c.account("An", ["LEGAL_REVIEW"]);
  const candidate = await c.account("Người nhận chung", legal);
  const archive = await c.account("Văn thư", ["ARCHIVE"]);
  const h = await c.contract();
  const v1 = await submit(h);
  await v1.task(candidate);
  assert.equal((await candidate.detail(h)).pending, true);
  assert.equal(await an.detail(h), null);
  // Giả lập lượt nhóm bị sót khi trình lại cùng văn bản, vẫn ở bước Pháp chế.
  await db.hop_dong.update({ where: { id: h.id }, data: { dot_xu_ly: 2 } });
  assert.equal(await candidate.detail(h), null);
  const v2 = await submit(h, 2, "THAM_DINH_LAI");
  await v2.task(an, decided(an));
  assert.deepEqual((await an.detail(h)).versions.map(v => v.version), [2, 1]);
  const v3 = await submit(h, 3, "CHO_LUU_TRU");
  // Văn thư nhận theo nhóm. Lượt cá nhân chỉ hợp lệ sau khi giữ để kiểm tra lại.
  const turn = await v3.task(archive, { trang_thai: "CHO_XU_LY", vai_tro: "VAN_THU" });
  assert.equal((await archive.detail(h)).pending, false);
  await db.luot_xu_ly_hop_dong.update({ where: { id: turn.id }, data: { trang_thai: "CHO_NHOM" } });
  assert.equal((await archive.detail(h)).pending, true);
  assert.equal((await an.detail(h)).pending, false);
  const file = await db.tep_hop_dong.create({ data: {
    company_id: c.id, hop_dong_id: h.id, phien_ban_da_duyet_id: v3.ref.phien_ban_id,
    loai_tep: "BAN_KY", ten_tep_goc: "Van-thu.pdf", loai_mime: "application/pdf",
    khoa_luu_tru: randomUUID(), kich_thuoc: 4000, sha256: "b".repeat(64),
    tai_khoan_tao_id: archive.user, ma_yeu_cau: randomUUID(),
  } });
  await db.hop_dong.update({ where: { id: h.id }, data: {
    trang_thai: "HOAN_THANH", hoan_thanh_luc: new Date(), tep_luu_tru_id: file.id,
  } });
  await an.revoke("LEGAL_REVIEW");
  const detail = await an.detail(h);
  assert.equal(detail.status, "HOAN_THANH");
  assert.deepEqual(detail.versions.map(v => v.version), [3, 2, 1]);
  assert.equal(detail.fileCount, 4);
  assert.equal((await archive.register({ view: "pending" })).total, 0);
  assert.equal((await candidate.register()).total, 0);
});

test("PC01 · Đọc toàn bộ chỉ trong công ty, gỡ quyền và đổi chủ không kế thừa lịch sử", async () => {
  const c = await company();
  const foreign = await company();
  const reader = await c.account("Người đọc", ["READ_ALL"]);
  const sibling = await c.account("Tài khoản thứ hai", [], c.author.employee);
  const h = await c.contract({ ten_doi_tac: "An Minh", so_hop_dong: "HĐ-026" });
  const other = await foreign.contract({ ten_doi_tac: "An Minh" });
  assert.equal(await reader.detail(other), null);
  const register = await reader.register({ partner: "an minh", q: "HĐ-026" });
  assert.deepEqual(register.counts, { all: 1, mine: 0, pending: 0 });
  assert.equal((await reader.register()).total, 1);
  assert.equal(register.canCreate, false);
  assert.equal((await reader.detail(h)).canEdit, false);
  assert.equal((await c.author.register({ view: "mine" })).rows[0].id, h.id);
  assert.equal(await sibling.detail(h), null);
  await reader.revoke("READ_ALL");
  assert.equal(await reader.detail(h), null);
  assert.equal(await reader.register(), null);
  const v = await submit(h);
  await v.task(reader, decided(reader));
  assert.equal((await reader.detail(h)).id, h.id);
  await db.tai_khoan.update({ where: { id: reader.user }, data: { employee_id: c.author.employee } });
  assert.equal(await reader.detail(h), null);
  await db.tai_khoan.update({ where: { id: c.author.user }, data: { employee_id: reader.employee } });
  assert.equal(await c.author.detail(h), null);
  assert.deepEqual((await c.author.register()).counts, { all: 0, mine: 0, pending: 0 });
});
