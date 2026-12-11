import { createHash } from "node:crypto";
import { Prisma, type ke_hoach_nam, type muc_ke_hoach, type LoaiThongBaoCongViec } from "@prisma/client";
import {
  type AnnualActor,
  type AnnualTx,
  AnnualError,
  eligiblePersonWhere,
  grantAccountWhere,
  visiblePlanScope,
} from "./annual-plan-access";
import { annualSuggestionKey, type AnnualMutationData, type AnnualPlanCommand } from "./annual-plan";
import { annualSuggestionParentIds } from "./annual-plan-ai";
import { annualScheduleIssue, parseAnnualScheduleMonths } from "./annual-plan-schedule";

function requireChange(ok: unknown, message: string): asserts ok {
  if (!ok) throw new AnnualError(message);
}
function versionCheck(actual: number, expected: number) {
  requireChange(actual === expected, "Kế hoạch hoặc công việc đã thay đổi. Hãy tải lại trước khi lưu.");
}
const labels = {
  createPlan: "Tạo kế hoạch",
  editPlan: "Sửa kế hoạch",
  submitPlan: "Trình duyệt kế hoạch",
  approvePlan: "Duyệt kế hoạch",
  returnPlan: "Trả lại kế hoạch",
  createItem: "Thêm mục",
  createSuggestedItems: "Thêm hạng mục từ gợi ý AI",
  editItem: "Sửa mục",
  assign: "Phân công",
  progress: "Cập nhật kết quả",
  archive: "Lưu trữ mục",
  restore: "Khôi phục mục",
  allocate: "Phân bổ điểm",
} as const;
const statusLabels = {
  NHAP: "Nháp",
  CHO_DUYET: "Chờ duyệt",
  CO_HIEU_LUC: "Có hiệu lực",
  CHUA_THUC_HIEN: "Chưa thực hiện",
  DANG_THUC_HIEN: "Đang thực hiện",
  HOAN_THANH: "Hoàn thành",
};
const nullable = (v: string | null | undefined) => v?.trim() || null;
type Notice = { type: LoaiThongBaoCongViec; accounts: number[] };
type Context = { tx: AnnualTx; a: AnnualActor; c: AnnualPlanCommand; hash: string };
type ChangeSnapshot = { summary: string; fields?: Prisma.InputJsonValue };
function auditRow(
  ctx: Context,
  planId: number,
  itemId: number | null,
  title: string,
  before: ChangeSnapshot | null,
  after: ChangeSnapshot,
  operationId: string,
  noticeType?: LoaiThongBaoCongViec,
): Prisma.nhat_ky_hoat_dongCreateManyInput {
  const { a, c, hash } = ctx;
  return {
    company_id: a.session.companyId,
    account_id: a.session.userId,
    ten_dang_nhap: a.session.username,
    ho_ten: a.session.fullName,
    phan_he: "ANNUAL_PLAN",
    hanh_dong: c.kind,
    doi_tuong_id: itemId === null ? "plan:" + planId : "item:" + itemId,
    ten_doi_tuong: title,
    mo_ta: labels[c.kind],
    du_lieu_cu: before ?? Prisma.JsonNull,
    du_lieu_moi: {
      ...after,
      operationId,
      requestHash: hash,
      planId,
      itemId,
      ...(noticeType ? { loaiThongBao: noticeType } : {}),
    },
  };
}
async function record(
  ctx: Context,
  planId: number,
  item: { id: number } | null,
  title: string,
  before: ChangeSnapshot | null,
  after: ChangeSnapshot,
  notice?: Notice,
  operationId = ctx.c.requestId,
) {
  const { tx, a } = ctx;
  const itemId = item?.id ?? null;
  const log = await tx.nhat_ky_hoat_dong.create({
    data: auditRow(ctx, planId, itemId, title, before, after, operationId, notice?.type),
    select: { id: true },
  });
  if (notice?.accounts.length)
    await tx.thong_bao_cong_viec.createMany({
      data: [...new Set(notice.accounts)].map((account) => ({
        company_id: a.session.companyId,
        tai_khoan_nhan_id: account,
        loai: notice.type,
        muc_ke_hoach_id: itemId,
        ke_hoach_nam_id: itemId === null ? planId : null,
        lich_su_ke_hoach_id: log.id,
      })),
    });
  return { planId, itemId };
}

type CommandWithMeta = Extract<AnnualPlanCommand, { kind: "createItem" | "editItem" }>;
export function annualWorkflowTemplateScope(companyId: number, departmentId: number) {
  return { company_id: companyId, phong_chu_quan_id: departmentId, trang_thai: "PUBLISHED" } as const;
}
function meta(c: CommandWithMeta) {
  return {
    tieu_de: c.title,
    ...(c.workflowTemplateId === undefined ? {} : { mau_quy_trinh_id: c.workflowTemplateId }),
    ...(c.description === undefined ? {} : { noi_dung: nullable(c.description) }),
    ...(c.target === undefined ? {} : { ket_qua_can_dat: nullable(c.target) }),
    ...(c.solution === undefined ? {} : { giai_phap: nullable(c.solution) }),
    ...(c.conditions === undefined ? {} : { dieu_kien: nullable(c.conditions) }),
    ...(c.schedule === undefined ? {} : { thoi_gian_nguon: nullable(c.schedule) }),
    ...(c.due === undefined ? {} : { han_hoan_thanh: c.due ? new Date(c.due + "T00:00:00Z") : null }),
  };
}
function snapshot(i: muc_ke_hoach): ChangeSnapshot {
  const fields = {
    title: i.tieu_de,
    parentId: i.parent_id,
    workflowTemplateId: i.mau_quy_trinh_id,
    assigneeId: i.nguoi_thuc_hien_id,
    kind: i.loai,
    status: i.trang_thai,
    target: i.ket_qua_can_dat,
    description: i.noi_dung,
    solution: i.giai_phap,
    conditions: i.dieu_kien,
    schedule: i.thoi_gian_nguon,
    due: i.han_hoan_thanh?.toISOString().slice(0, 10) ?? null,
    outcome: i.ket_qua_thuc_te,
    blocker: i.vuong_mac,
    points: i.diem_phan_bo?.toString() ?? null,
    archived: !!i.deleted_at,
    version: i.version,
  };
  const summary = [
    i.tieu_de,
    i.nguoi_thuc_hien_id === null ? "Chưa giao" : "Nhân sự #" + i.nguoi_thuc_hien_id,
    fields.due ? "Hạn " + fields.due : null,
    fields.points !== null ? fields.points + " điểm" : null,
    i.deleted_at ? "Đã lưu trữ" : null,
    i.trang_thai ? statusLabels[i.trang_thai] : null,
    i.ket_qua_thuc_te,
    i.vuong_mac,
  ]
    .filter(Boolean)
    .join(" · ");
  return { fields, summary };
}
async function eligible(tx: AnnualTx, a: AnnualActor, departmentId: number, assigneeId: number | null) {
  if (assigneeId !== null)
    requireChange(
      await tx.nhan_su.count({ where: { ...eligiblePersonWhere(a, departmentId), id: assigneeId } }),
      "Người nhận chưa đủ quyền, đã ngừng làm việc hoặc ngoài phạm vi phòng.",
    );
}
async function accounts(
  tx: AnnualTx,
  a: AnnualActor,
  action: "UPDATE" | "APPROVE" | "MANAGE",
  employeeId?: number | null,
) {
  if (employeeId === null) return [];
  const rows = await tx.tai_khoan.findMany({
    where: {
      ...grantAccountWhere(a.session.companyId, action),
      ...(employeeId === undefined ? {} : { employee_id: employeeId }),
    },
    select: { id: true, employee_id: true },
  });
  return rows;
}
async function assignedNotice(
  tx: AnnualTx,
  a: AnnualActor,
  plan: ke_hoach_nam,
  assigneeId: number | null,
): Promise<Notice> {
  const head = a.departments.find((d) => d.id === plan.department_id)?.nguoi_phu_trach_id ?? null;
  return assigneeId === null
    ? { type: "KE_HOACH_CHO_PHAN_CONG", accounts: (await accounts(tx, a, "MANAGE", head)).map((r) => r.id) }
    : { type: "KE_HOACH_GIAO_VIEC", accounts: (await accounts(tx, a, "UPDATE", assigneeId)).map((r) => r.id) };
}
const branchSelect = {
  id: true,
  parent_id: true,
  loai: true,
  deleted_at: true,
  trang_thai: true,
  diem_phan_bo: true,
  la_viec_trien_khai: true,
  nguoi_thuc_hien_id: true,
  thoi_gian_nguon: true,
} as const;
type BranchRow = Prisma.muc_ke_hoachGetPayload<{ select: typeof branchSelect }>;
function checkParent(parentId: number | null, tree: Map<number, BranchRow>, itemId?: number) {
  let current = parentId;
  const visited = new Set<number>();
  while (current !== null) {
    const node = tree.get(current);
    requireChange(
      node && !node.deleted_at && !visited.has(current) && current !== itemId,
      "Mục cha không hợp lệ, đã lưu trữ hoặc tạo vòng lặp.",
    );
    requireChange(node.trang_thai !== "HOAN_THANH", "Cần mở lại việc cha trước khi thay đổi nhánh này.");
    visited.add(current);
    current = node.parent_id;
  }
  return parentId === null ? null : tree.get(parentId)!;
}

function cents(value: Prisma.Decimal | number | null) {
  return value === null ? null : Math.round(Number(value) * 100);
}
function sumAllocated(rows: BranchRow[]) {
  return rows.some((r) => r.diem_phan_bo !== null)
    ? rows.reduce((s, r) => s + (cents(r.diem_phan_bo) ?? 0), 0)
    : null;
}
async function allocate(
  ctx: Context,
  plan: ke_hoach_nam,
  parent: muc_ke_hoach,
  tree: BranchRow[],
  c: Extract<AnnualPlanCommand, { kind: "allocate" }>,
) {
  const budget = cents(parent.diem_phan_bo),
    children = tree.filter((i) => !i.deleted_at && i.parent_id === parent.id).sort((a, b) => a.id - b.id);
  requireChange(
    budget !== null && children.length > 0,
    "Cần xác nhận quỹ của mục cha và thêm việc con trước khi chia điểm.",
  );
  requireChange(parent.trang_thai !== "HOAN_THANH", "Việc đã hoàn thành đang khóa điểm.");
  const fixed = children.filter(
    (i) => i.trang_thai === "HOAN_THANH" || (plan.trang_thai === "CO_HIEU_LUC" && !i.la_viec_trien_khai),
  );
  const fixedIds = new Set(fixed.map((i) => i.id));
  const flexible = children.filter((i) => !fixedIds.has(i.id));
  const fixedTotal = sumAllocated(fixed) ?? 0;
  const available = budget - fixedTotal;
  requireChange(available >= 0, "Phần điểm đã khóa vượt quỹ cha.");
  const values = new Map<number, number | null>();
  if (c.mode === "manual") {
    requireChange(
      c.allocations && c.allocations.length === children.length,
      "Hãy nhập điểm cho từng dòng đang hiển thị.",
    );
    for (const v of c.allocations) {
      requireChange(!values.has(v.itemId), "Mục phân bổ bị trùng.");
      values.set(v.itemId, cents(v.points));
    }
    requireChange(
      children.every((i) => values.has(i.id)),
      "Danh sách việc con đã thay đổi.",
    );
  } else {
    for (const i of fixed) values.set(i.id, cents(i.diem_phan_bo));
    flexible.forEach((i, idx) =>
      values.set(
        i.id,
        c.mode === "parent"
          ? null
          : Math.floor(available / flexible.length) + (idx < available % flexible.length ? 1 : 0),
      ),
    );
  }
  requireChange(
    fixed.every((i) => values.get(i.id) === cents(i.diem_phan_bo)),
    "Giữ nguyên điểm của việc đã duyệt hoặc đã hoàn thành.",
  );
  const distributed = [...values.values()].some((x) => x !== null);
  requireChange(
    !distributed || [...values.values()].reduce<number>((s, n) => s + (n ?? 0), 0) === budget,
    "Tổng điểm các việc con phải bằng quỹ cha.",
  );
  const changed = children.filter((i) => values.get(i.id) !== cents(i.diem_phan_bo));
  if (fixed.some((i) => i.trang_thai === "HOAN_THANH") && changed.length)
    requireChange(nullable(c.reason), "Ghi lý do điều chỉnh sau khi đã có việc hoàn thành.");
  for (const i of changed) {
    const below = sumAllocated(tree.filter((j) => !j.deleted_at && j.parent_id === i.id));
    const value = values.get(i.id) ?? null;
    requireChange(
      below === null || below === value,
      "Điểm của một việc con đang được phân bổ xuống cấp dưới. Hãy điều chỉnh nhánh đó trước.",
    );
  }
  for (const child of changed) {
    const previous = child.diem_phan_bo?.toNumber() ?? null;
    const cents = values.get(child.id) ?? null;
    const next = cents === null ? null : cents / 100;
    const row = await ctx.tx.muc_ke_hoach.update({
      where: { id: child.id },
      data: { diem_phan_bo: next, version: { increment: 1 } },
    });
    await record(
      ctx,
      plan.id,
      row,
      row.tieu_de,
      { fields: { points: previous }, summary: previous === null ? "Chưa phân bổ" : previous + " điểm" },
      {
        fields: { points: next, reason: nullable(c.reason) },
        summary: next === null ? "Giữ điểm tại cha" : next + " điểm",
      },
      undefined,
      c.requestId + ":" + row.id,
    );
  }
  const pointRows = (after: boolean) =>
    children
      .map((i) => ({ itemId: i.id, points: after ? (values.get(i.id) ?? null) : cents(i.diem_phan_bo) }))
      .map((v) => ({ ...v, points: v.points === null ? null : v.points / 100 }));
  const pointText = (v: ReturnType<typeof pointRows>) =>
    v.map((r) => "Mục " + r.itemId + " = " + (r.points ?? "chưa chia")).join(", ");
  await ctx.tx.muc_ke_hoach.update({ where: { id: parent.id }, data: { version: { increment: 1 } } });
  return record(
    ctx,
    plan.id,
    parent,
    parent.tieu_de,
    { fields: pointRows(false), summary: pointText(pointRows(false)) },
    {
      fields: { allocations: pointRows(true), reason: nullable(c.reason) },
      summary: [pointText(pointRows(true)), nullable(c.reason)].filter(Boolean).join(" · "),
    },
  );
}

async function transition(
  ctx: Context,
  plan: ke_hoach_nam,
  c: Extract<AnnualPlanCommand, { kind: "submitPlan" | "returnPlan" | "approvePlan" }>,
) {
  const { tx, a } = ctx;
  versionCheck(plan.version, c.planVersion);
  const manager = a.managed.has(plan.department_id);
  const old = {
    summary: statusLabels[plan.trang_thai],
    fields: { status: plan.trang_thai, version: plan.version },
  };
  if (c.kind === "submitPlan") {
    requireChange(manager && plan.trang_thai === "NHAP", "Chỉ người quản lý phòng có thể trình bản nháp.");
    requireChange(
      await tx.muc_ke_hoach.count({ where: { ke_hoach_id: plan.id, deleted_at: null, loai: "CONG_VIEC" } }),
      "Hãy thêm ít nhất một công việc trước khi trình duyệt.",
    );
    const recipients = (await accounts(tx, a, "APPROVE"))
      .filter((r) => r.employee_id !== a.personId)
      .map((r) => r.id);
    requireChange(
      recipients.length,
      "Chưa có người duyệt độc lập đang hoạt động. Vui lòng kiểm tra quyền duyệt kế hoạch.",
    );
    await tx.ke_hoach_nam.update({
      where: { id: plan.id },
      data: {
        trang_thai: "CHO_DUYET",
        nguoi_trinh_id: a.session.userId,
        trinh_luc: new Date(),
        nguoi_duyet_id: null,
        duyet_luc: null,
        ly_do_tra_lai: null,
        version: { increment: 1 },
      },
    });
    return record(
      ctx,
      plan.id,
      null,
      plan.tieu_de,
      old,
      {
        summary: "Chờ duyệt",
        fields: { status: "CHO_DUYET", version: plan.version + 1, submitterEmployeeId: a.personId },
      },
      { type: "KE_HOACH_TRINH_DUYET", accounts: recipients },
    );
  }
  requireChange(a.approve && plan.trang_thai === "CHO_DUYET", "Bạn chưa được phép xử lý bản kế hoạch này.");
  const submitter = plan.nguoi_trinh_id
    ? await tx.tai_khoan.findUnique({ where: { id: plan.nguoi_trinh_id }, select: { employee_id: true } })
    : null;
  requireChange(
    !a.submitted.has(plan.id) &&
      plan.nguoi_trinh_id !== a.session.userId &&
      submitter &&
      submitter.employee_id !== a.personId,
    "Người trình không được tự duyệt hoặc tự trả lại kế hoạch.",
  );
  const head = a.departments.find((d) => d.id === plan.department_id)?.nguoi_phu_trach_id ?? null;
  const recipients = (await accounts(tx, a, "MANAGE", head)).map((r) => r.id);
  const status = c.kind === "returnPlan" ? "NHAP" : "CO_HIEU_LUC";
  const reason = c.kind === "returnPlan" ? c.reason : null;
  let assigned: Pick<muc_ke_hoach, "id" | "tieu_de" | "nguoi_thuc_hien_id">[] = [];
  const receiverAccounts = new Map<number, number[]>();
  if (c.kind === "approvePlan") {
    assigned = await tx.muc_ke_hoach.findMany({
      where: {
        ke_hoach_id: plan.id,
        company_id: a.session.companyId,
        deleted_at: null,
        nguoi_thuc_hien_id: { not: null },
      },
      select: { id: true, tieu_de: true, nguoi_thuc_hien_id: true },
    });
    const people = [
      ...new Set(assigned.flatMap((i) => (i.nguoi_thuc_hien_id === null ? [] : [i.nguoi_thuc_hien_id]))),
    ];
    if (people.length) {
      const eligiblePeople = await tx.nhan_su.findMany({
        where: { ...eligiblePersonWhere(a, plan.department_id), id: { in: people } },
        select: {
          id: true,
          danh_sach_tai_khoan: { where: grantAccountWhere(a.session.companyId, "UPDATE"), select: { id: true } },
        },
      });
      requireChange(
        eligiblePeople.length === people.length,
        "Có người dự kiến nhận việc không còn hợp lệ. Hãy trả kế hoạch để phòng điều chỉnh.",
      );
      for (const person of eligiblePeople)
        receiverAccounts.set(
          person.id,
          person.danh_sach_tai_khoan.map((r) => r.id),
        );
    }
  }
  await tx.ke_hoach_nam.update({
    where: { id: plan.id },
    data: {
      trang_thai: status,
      nguoi_duyet_id: a.session.userId,
      duyet_luc: new Date(),
      ly_do_tra_lai: reason,
      version: { increment: 1 },
    },
  });
  const result = await record(
    ctx,
    plan.id,
    null,
    plan.tieu_de,
    old,
    { summary: reason ?? statusLabels[status], fields: { status, reason } },
    { type: c.kind === "returnPlan" ? "KE_HOACH_TRA_LAI" : "KE_HOACH_DA_DUYET", accounts: recipients },
  );
  if (assigned.length) {
    const noticeType = "KE_HOACH_GIAO_VIEC";
    const events = await tx.nhat_ky_hoat_dong.createManyAndReturn({
      data: assigned.map((item) =>
        auditRow(
          ctx,
          plan.id,
          item.id,
          item.tieu_de,
          null,
          { summary: "Kế hoạch có hiệu lực, giao việc theo phân công đã duyệt." },
          c.requestId + ":" + item.id,
          noticeType,
        ),
      ),
      select: { id: true, doi_tuong_id: true },
    });
    const eventIds = new Map(events.map((event) => [event.doi_tuong_id, event.id]));
    await tx.thong_bao_cong_viec.createMany({
      data: assigned.flatMap((item) =>
        (receiverAccounts.get(item.nguoi_thuc_hien_id!) ?? []).map((accountId) => ({
          company_id: a.session.companyId,
          tai_khoan_nhan_id: accountId,
          loai: noticeType,
          muc_ke_hoach_id: item.id,
          lich_su_ke_hoach_id: eventIds.get("item:" + item.id)!,
        })),
      ),
    });
  }
  return result;
}

type SuggestedBranch = Pick<Extract<AnnualPlanCommand, { kind: "createItem" }>, "parentId" | "title" | "points" | "children">;

function checkSuggestedPointsAndChildren(items: SuggestedBranch[], tree: Map<number, BranchRow>) {
  const newPointsByParent = new Map<number, number>();
  for (const item of items) {
    const children = item.children ?? [];
    const budget = cents(item.points ?? null);
    const titles = new Set<string>();
    let childTotal = 0;
    for (const child of children) {
      const key = annualSuggestionKey(null, child.title);
      requireChange(!titles.has(key), `Trùng việc con “${child.title}” trong “${item.title}”.`);
      titles.add(key);
      const childPoints = cents(child.points ?? null);
      requireChange((budget === null) === (childPoints === null),
        "Khi chia điểm, cần xác nhận quỹ của đầu việc và điểm cho từng việc con đã chọn.");
      childTotal += childPoints ?? 0;
    }
    requireChange(!children.length || budget === null || childTotal === budget,
      `Tổng điểm việc con phải bằng quỹ của “${item.title}”.`);
    if (budget !== null && item.parentId !== null && tree.get(item.parentId)?.diem_phan_bo != null)
      newPointsByParent.set(item.parentId, (newPointsByParent.get(item.parentId) ?? 0) + budget);
  }
  // Một nhóm có thể đã chia quỹ cho các việc khác. Chỉ phân bổ phần còn lại, không sửa điểm của các việc đó.
  for (const [parentId, newPoints] of newPointsByParent) {
    const siblings = [...tree.values()].filter(row => row.parent_id === parentId && !row.deleted_at);
    const remaining = cents(tree.get(parentId)!.diem_phan_bo)! - (sumAllocated(siblings) ?? 0);
    requireChange(newPoints === remaining,
      `Quỹ của mục cha còn ${remaining / 100} điểm. Hãy dùng đúng phần còn lại hoặc để trống quỹ của mục mới và phân bổ sau.`);
  }
}

type SuggestedRow = { parentId: number | null; title: string; target: string; points?: number | null };

async function insertSuggestedRows(ctx: Context, planId: number, items: SuggestedRow[]) {
  if (!items.length) return [];
  const created = await ctx.tx.muc_ke_hoach.createManyAndReturn({
    data: items.map(item => ({
      company_id: ctx.a.session.companyId,
      ke_hoach_id: planId,
      loai: "CONG_VIEC",
      parent_id: item.parentId,
      tieu_de: item.title,
      ket_qua_can_dat: item.target,
      diem_phan_bo: item.points ?? null,
    })),
  });
  await ctx.tx.nhat_ky_hoat_dong.createMany({
    data: created.map(item =>
      auditRow(ctx, planId, item.id, item.tieu_de, null, snapshot(item), `${ctx.c.requestId}:${item.id}`),
    ),
  });
  return created;
}

async function createSuggestedItems(
  ctx: Context,
  plan: ke_hoach_nam,
  c: Extract<AnnualPlanCommand, { kind: "createSuggestedItems" }>,
) {
  requireChange(
    ctx.a.managed.has(plan.department_id) && plan.trang_thai === "NHAP",
    "Chỉ người quản lý phòng được thêm gợi ý vào kế hoạch nháp.",
  );
  versionCheck(plan.version, c.planVersion);
  const rows = await ctx.tx.muc_ke_hoach.findMany({
    where: { company_id: ctx.a.session.companyId, ke_hoach_id: plan.id, deleted_at: null },
    select: { ...branchSelect, tieu_de: true },
  });
  const tree = new Map(rows.map(row => [row.id, row]));
  const titles = new Set(rows.map(row => annualSuggestionKey(row.parent_id, row.tieu_de)));
  const parentsInDraft = annualSuggestionParentIds(rows);
  for (const item of c.items) {
    const parent = checkParent(item.parentId, tree);
    requireChange(!parent || parentsInDraft.has(parent.id), "Chọn một nhóm, một công việc đang có mục con hoặc cấp đầu của kế hoạch.");
    const key = annualSuggestionKey(item.parentId, item.title);
    requireChange(!titles.has(key), `Đã có mục “${item.title}” trong cùng nhóm. Hãy đổi tên hoặc bỏ chọn dòng trùng.`);
    titles.add(key);
  }
  checkSuggestedPointsAndChildren(c.items, tree);
  const created = await insertSuggestedRows(ctx, plan.id, c.items);
  // PostgreSQL có thể trả các dòng theo thứ tự khác với dữ liệu gửi vào.
  const parents = new Map(created.map(row => [annualSuggestionKey(row.parent_id, row.tieu_de), row.id]));
  const children = c.items.flatMap(item => (item.children ?? []).map(child => ({
    ...child, parentId: parents.get(annualSuggestionKey(item.parentId, item.title))!,
  })));
  await insertSuggestedRows(ctx, plan.id, children);
  const detail = children.length ? ` và ${children.length} việc con` : "";
  return record(ctx, plan.id, null, plan.tieu_de, null, { summary: `Đã thêm ${created.length} hạng mục${detail} từ gợi ý AI.` });
}

async function updateItem(
  ctx: Context,
  plan: ke_hoach_nam,
  c: Exclude<AnnualPlanCommand, { kind: "createPlan" | "editPlan" | "submitPlan" | "returnPlan" | "approvePlan" | "createSuggestedItems" }>,
) {
  const { tx, a } = ctx;
  const managed = a.managed.has(plan.department_id);
  const effective = plan.trang_thai === "CO_HIEU_LUC";
  requireChange(plan.trang_thai !== "CHO_DUYET", "Kế hoạch đang chờ duyệt.");
  const item =
    c.kind === "createItem"
      ? null
      : await tx.muc_ke_hoach.findFirst({
          where: { id: c.itemId, ke_hoach_id: plan.id, company_id: a.session.companyId },
        });
  if (c.kind !== "createItem")
    requireChange(
      item && (c.kind === "restore" ? !!item.deleted_at : !item.deleted_at),
      "Không tìm thấy mục có thể xử lý.",
    );
  const own = (personId: number | null) =>
    effective &&
    a.canUpdate &&
    personId !== null &&
    personId === a.personId &&
    a.homeBranches.has(plan.department_id);
  if (!managed) {
    if (c.kind === "createItem")
      requireChange(
        effective && c.parentId !== null && c.itemKind === "CONG_VIEC" && a.canUpdate,
        "Chỉ được tạo việc con của việc mình đang phụ trách.",
      );
    else
      requireChange(
        c.kind === "progress" && own(item?.nguoi_thuc_hien_id ?? null),
        "Không có quyền thay đổi công việc.",
      );
  }
  if ("planVersion" in c) versionCheck(plan.version, c.planVersion);
  else if (item) versionCheck(item.version, c.version);
  if ((c.kind === "createItem" || c.kind === "editItem") && c.workflowTemplateId !== undefined) {
    requireChange(managed && plan.trang_thai === "NHAP", "Chỉ người quản lý phòng được gắn hoặc bỏ mẫu quy trình trong bản nháp.");
    if (c.workflowTemplateId !== null && c.workflowTemplateId !== item?.mau_quy_trinh_id) {
      const template = await tx.mau_quy_trinh.findFirst({
        where: { ...annualWorkflowTemplateScope(a.session.companyId, plan.department_id), id: c.workflowTemplateId },
        select: { id: true },
      });
      requireChange(template, "Hãy chọn mẫu đã phát hành do phòng lập kế hoạch chủ quản.");
    }
  }
  const treeRows = await tx.muc_ke_hoach.findMany({
    where: { ke_hoach_id: plan.id, company_id: a.session.companyId },
    select: branchSelect,
  });
  const tree = new Map(treeRows.map((i) => [i.id, i]));
  const activeChildren = (id: number) => treeRows.filter((r) => r.parent_id === id && !r.deleted_at);
  function checkSchedule(parentId: number | null, schedule: string | null, itemId?: number) {
    const schedules = new Map(treeRows.map(row => [row.id, {
      id: row.id, parentId: row.parent_id, schedule: row.thoi_gian_nguon, archived: !!row.deleted_at,
    }]));
    const issue = annualScheduleIssue(schedules, parentId, schedule, itemId);
    if (issue) throw new AnnualError(issue);
  }
  if (c.kind === "createItem") {
    const parent = checkParent(c.parentId, tree);
    if (c.points !== undefined || c.children !== undefined) {
      requireChange(managed && plan.trang_thai === "NHAP" && c.itemKind === "CONG_VIEC",
        "Chỉ người quản lý phòng được tạo đầu việc kèm điểm và việc con trong bản nháp.");
      checkSuggestedPointsAndChildren([c], tree);
    }
    if (effective)
      requireChange(
        c.itemKind === "CONG_VIEC" && parent?.loai === "CONG_VIEC",
        "Kế hoạch có hiệu lực chỉ cho thêm phần việc thực hiện dưới một công việc.",
      );
    requireChange(
      c.itemKind !== "NHOM" || !parent || parent.loai === "NHOM",
      "Nhóm chỉ được đặt ở đầu kế hoạch hoặc dưới nhóm.",
    );
    if (!managed)
      requireChange(
        parent && own(parent.nguoi_thuc_hien_id) && (c.assigneeId == null || c.assigneeId === a.personId),
        "Chỉ có thể tự nhận việc con hoặc để phòng phân công.",
      );
    const assignee = c.assigneeId === undefined ? (!managed ? a.personId : null) : c.assigneeId;
    if (c.schedule) checkSchedule(c.parentId, c.schedule);
    requireChange(c.itemKind === "CONG_VIEC" || assignee === null, "Dòng nhóm không có người thực hiện.");
    await eligible(tx, a, plan.department_id, assignee);
    const created = await tx.muc_ke_hoach.create({
      data: {
        ...meta(c),
        company_id: a.session.companyId,
        ke_hoach_id: plan.id,
        parent_id: c.parentId,
        ma_yeu_cau: c.requestId,
        loai: c.itemKind,
        la_viec_trien_khai: effective,
        nguoi_thuc_hien_id: assignee,
        diem_phan_bo: c.points ?? null,
      },
    });
    if (c.children?.length)
      await insertSuggestedRows(ctx, plan.id, c.children.map(child => ({ ...child, parentId: created.id })));
    return record(
      ctx,
      plan.id,
      created,
      created.tieu_de,
      null,
      snapshot(created),
      effective ? await assignedNotice(tx, a, plan, assignee) : undefined,
    );
  }
  requireChange(item, "Không tìm thấy mục.");
  if (c.kind === "allocate") {
    checkParent(item.parent_id, tree);
    return allocate(ctx, plan, item, treeRows, c);
  }
  let patch: Prisma.muc_ke_hoachUncheckedUpdateInput;
  let notice: Notice | undefined;
  let reason: string | null = null;
  if (c.kind === "assign") {
    requireChange(item.loai === "CONG_VIEC" && item.trang_thai !== "HOAN_THANH", "Chỉ phân công việc đang mở.");
    requireChange(c.assigneeId !== item.nguoi_thuc_hien_id, "Phân công hiện tại đã khớp người vừa chọn.");
    await eligible(tx, a, plan.department_id, c.assigneeId);
    patch = { nguoi_thuc_hien_id: c.assigneeId };
    if (effective) notice = await assignedNotice(tx, a, plan, c.assigneeId);
  } else if (c.kind === "progress") {
    requireChange(
      effective && item.loai === "CONG_VIEC",
      "Chỉ cập nhật thực hiện cho công việc trong kế hoạch có hiệu lực.",
    );
    checkParent(item.parent_id, tree);
    reason = nullable(c.reason);
    const reopening = item.trang_thai === "HOAN_THANH" && c.status !== "HOAN_THANH";
    if (reopening) requireChange(managed && reason, "Trưởng phòng cần ghi lý do mở lại việc.");
    const outcome = c.outcome === undefined ? item.ket_qua_thuc_te : nullable(c.outcome);
    const blocker = c.blocker === undefined ? item.vuong_mac : nullable(c.blocker);
    if (c.status === "HOAN_THANH") {
      requireChange(outcome, "Hãy nhập kết quả thực tế khi hoàn thành.");
      requireChange(
        activeChildren(item.id).every((i) => i.trang_thai === "HOAN_THANH"),
        "Còn việc con chưa hoàn thành.",
      );
    }
    const now = new Date();
    patch = {
      trang_thai: c.status,
      ket_qua_thuc_te: outcome,
      vuong_mac: blocker,
      cap_nhat_ket_qua_luc: now,
      tai_khoan_cap_nhat_id: a.session.userId,
      hoan_thanh_luc: c.status === "HOAN_THANH" ? (item.hoan_thanh_luc ?? now) : null,
    };
    if (c.status === "HOAN_THANH" && item.trang_thai !== "HOAN_THANH") {
      const head = a.departments.find((d) => d.id === plan.department_id)?.nguoi_phu_trach_id ?? null;
      notice = { type: "KE_HOACH_HOAN_THANH", accounts: (await accounts(tx, a, "MANAGE", head)).map((r) => r.id) };
    }
    if (reopening)
      notice = {
        type: "KE_HOACH_MO_LAI",
        accounts: (await accounts(tx, a, "UPDATE", item.nguoi_thuc_hien_id)).map((r) => r.id),
      };
  } else {
    requireChange(!effective || item.la_viec_trien_khai, "Nội dung gốc của kế hoạch đã duyệt được khóa.");
    const parent = tree.get(item.parent_id ?? -1);
    checkParent(item.parent_id, tree);
    if (c.kind === "editItem") {
      const nextId = c.parentId === undefined ? item.parent_id : c.parentId;
      const next = checkParent(nextId, tree, item.id);
      // Sửa tên hoặc nội dung của kế hoạch nhập từ Excel phải giữ nguyên lịch gốc, kể cả lịch dạng chữ.
      const scheduleChanged = c.schedule !== undefined && nullable(c.schedule) !== nullable(item.thoi_gian_nguon);
      if (scheduleChanged || nextId !== item.parent_id)
        checkSchedule(nextId, scheduleChanged ? nullable(c.schedule) : item.thoi_gian_nguon, item.id);
      requireChange(!effective || next?.loai === "CONG_VIEC", "Việc triển khai cần nằm dưới một việc đã giao.");
      requireChange(item.loai !== "NHOM" || !next || next.loai === "NHOM", "Nhóm không được đặt dưới việc.");
      // Nhánh 0 điểm giữ nguyên quỹ của cả cha cũ và cha mới khi chuyển.
      if (nextId !== item.parent_id && item.diem_phan_bo?.greaterThan(0))
        requireChange(
          parent?.diem_phan_bo == null && next?.diem_phan_bo == null,
          parent?.diem_phan_bo != null
            ? "Mục đang nhận điểm từ mục cha hiện tại. Hãy mở Phân bổ điểm ở mục cha đó và thu hồi phần điểm của mục này trước khi chuyển."
            : "Mục có quỹ điểm riêng. Hãy thu hồi điểm đã chia cho các việc con (nếu có), sau đó xóa quỹ điểm của mục và lưu trước khi chuyển vào mục cha có quỹ.",
        );
      if (c.points !== undefined && cents(c.points) !== cents(item.diem_phan_bo)) {
        requireChange(
          item.trang_thai !== "HOAN_THANH" && next?.diem_phan_bo == null,
          "Hãy điều chỉnh điểm từ quỹ cha hoặc mở lại việc.",
        );
        const sum = sumAllocated(activeChildren(item.id));
        requireChange(
          sum === null || sum === cents(c.points),
          "Cần thu hồi hoặc điều chỉnh điểm con trước khi thay quỹ.",
        );
      }
      patch = { ...meta({ ...c, schedule: scheduleChanged ? c.schedule : undefined }), parent_id: nextId, ...(c.points !== undefined ? { diem_phan_bo: c.points } : {}) };
    } else {
      requireChange(
        parent?.diem_phan_bo == null || item.diem_phan_bo === null,
        "Cần xử lý điểm đã phân bổ trước khi lưu trữ hoặc khôi phục.",
      );
      // Khi khôi phục lịch cũ dạng chữ, giữ nguyên ghi chú. Chỉ đối chiếu những tháng đã xác định.
      if (c.kind === "restore" && parseAnnualScheduleMonths(item.thoi_gian_nguon))
        checkSchedule(item.parent_id, item.thoi_gian_nguon, item.id);
      if (c.kind === "archive")
        requireChange(activeChildren(item.id).length === 0, "Mục còn việc con đang sử dụng.");
      else if (effective && item.loai === "CONG_VIEC" && item.trang_thai !== "HOAN_THANH") {
        // Keep the historical assignee. A transferred employee's restored work goes back to the manager's queue.
        const assignee = item.nguoi_thuc_hien_id;
        const valid =
          assignee !== null &&
          (await tx.nhan_su.count({ where: { ...eligiblePersonWhere(a, plan.department_id), id: assignee } }));
        notice = await assignedNotice(tx, a, plan, valid ? assignee : null);
      }
      patch = { deleted_at: c.kind === "archive" ? new Date() : null };
    }
  }
  const updated = await tx.muc_ke_hoach.update({
    where: { id: item.id },
    data: { ...patch, version: { increment: 1 } },
  });
  const after = snapshot(updated);
  if (reason) after.summary += " · " + reason;
  return record(ctx, plan.id, updated, updated.tieu_de, snapshot(item), after, notice);
}

export async function applyAnnualChange(
  tx: AnnualTx,
  a: AnnualActor,
  c: AnnualPlanCommand,
): Promise<AnnualMutationData> {
  const hash = createHash("sha256").update(JSON.stringify(c)).digest("hex");
  const ctx = { tx, a, c, hash };
  const existing = await tx.nhat_ky_hoat_dong.findFirst({
    where: {
      company_id: a.session.companyId,
      phan_he: "ANNUAL_PLAN",
      du_lieu_moi: { path: ["operationId"], equals: c.requestId },
    },
    select: { account_id: true, du_lieu_moi: true, hanh_dong: true },
  });
  if (existing) {
    const receipt = existing.du_lieu_moi;
    requireChange(
      receipt &&
        typeof receipt === "object" &&
        !Array.isArray(receipt) &&
        receipt.requestHash === hash &&
        existing.hanh_dong === c.kind &&
        existing.account_id === a.session.userId &&
        typeof receipt.planId === "number" &&
        (receipt.itemId === null || typeof receipt.itemId === "number"),
      "Mã yêu cầu đã được dùng cho thao tác khác.",
    );
    // Khi đã đổi người quản lý, tài khoản cũ không được dùng lại phiếu lưu cây gợi ý của phòng.
    const managedDraftChange = c.kind === "createSuggestedItems" ||
      (c.kind === "createItem" && (c.points !== undefined || c.children !== undefined)) ||
      ((c.kind === "createItem" || c.kind === "editItem") && c.workflowTemplateId !== undefined);
    const canRead = await tx.ke_hoach_nam.count({
      where: {
        ...visiblePlanScope(a),
        id: receipt.planId,
        ...(managedDraftChange ? { department_id: { in: [...a.managed] } } : {}),
      },
    });
    const isPriorReviewer = (c.kind === "returnPlan" || c.kind === "approvePlan") && a.approve;
    requireChange(canRead || isPriorReviewer, "Quyền truy cập kế hoạch đã thay đổi.");
    return { planId: receipt.planId, itemId: receipt.itemId };
  }
  if (c.kind === "createPlan") {
    requireChange(
      a.managed.has(c.departmentId),
      "Chỉ người phụ trách có quyền quản lý được lập kế hoạch cho phòng.",
    );
    const plan = await tx.ke_hoach_nam.create({
      data: {
        company_id: a.session.companyId,
        department_id: c.departmentId,
        nam: c.year,
        tieu_de: c.title,
        ma_yeu_cau: c.requestId,
      },
    });
    return record(ctx, plan.id, null, plan.tieu_de, null, {
      summary: plan.tieu_de,
      fields: { departmentId: plan.department_id, year: plan.nam },
    });
  }
  await tx.$queryRaw`SELECT id FROM cong_viec.ke_hoach_nam WHERE id=${c.planId} AND company_id=${a.session.companyId} FOR UPDATE`;
  const plan = await tx.ke_hoach_nam.findFirst({ where: { id: c.planId, ...visiblePlanScope(a) } });
  requireChange(plan, "Không tìm thấy kế hoạch trong phạm vi được xử lý.");
  if (c.kind === "submitPlan" || c.kind === "approvePlan" || c.kind === "returnPlan")
    return transition(ctx, plan, c);
  if (c.kind === "editPlan") {
    requireChange(
      a.managed.has(plan.department_id) && plan.trang_thai === "NHAP",
      "Chỉ người quản lý được sửa tên kế hoạch nháp.",
    );
    versionCheck(plan.version, c.planVersion);
    await tx.ke_hoach_nam.update({
      where: { id: plan.id },
      data: { tieu_de: c.title, version: { increment: 1 } },
    });
    return record(ctx, plan.id, null, c.title, { summary: plan.tieu_de }, { summary: c.title });
  }
  const result = c.kind === "createSuggestedItems"
    ? await createSuggestedItems(ctx, plan, c)
    : await updateItem(ctx, plan, c);
  await tx.ke_hoach_nam.update({ where: { id: plan.id }, data: { version: { increment: 1 } } });
  return result;
}
