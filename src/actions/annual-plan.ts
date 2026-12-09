"use server";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { todayVietnam } from "@/lib/asset-depreciation";
import { documentReadScope } from "@/lib/document-library";
import {
  AnnualError,
  type AnnualTx,
  type AnnualActor,
  readAnnualActor,
  eligiblePersonWhere,
  visiblePlanScope,
  personalAnnualScope,
  pendingAssignmentScope,
  departmentAncestors,
  grantAccountWhere,
  canReadReviewedPlan,
} from "@/lib/annual-plan-access";
import {
  annualCommand,
  annualWorkFilters,
  type AnnualResult,
  type AnnualPlanIndex,
  type AnnualPlanDetail,
  type AnnualPlanSummary,
  type AnnualItem,
  type AnnualWorkList,
  type AnnualWorkFilters,
  type AnnualHistory,
  type AnnualMutationData,
} from "@/lib/annual-plan";
import { applyAnnualChange } from "@/lib/annual-plan-mutations";

function fail(error: unknown): { success: false; message: string } {
  if (error instanceof AnnualError) return { success: false, message: error.message };
  if (error instanceof Error && error.message.startsWith("Quyền truy cập đã thay đổi"))
    return { success: false, message: error.message };
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
    return { success: false, message: "Dữ liệu đã tồn tại. Hãy tải lại kế hoạch." };
  console.error("[annual-plan]", error instanceof Error ? error.name : "unknown");
  return { success: false, message: "Chưa xử lý được kế hoạch. Vui lòng thử lại." };
}
async function read<T>(fn: (tx: AnnualTx, a: AnnualActor) => Promise<T>): Promise<AnnualResult<T>> {
  const s = await getSession();
  if (!s) return { success: false, message: "Vui lòng đăng nhập lại." };
  try {
    const data = await db.$transaction(
      async (tx) => {
        const a = await readAnnualActor(tx, s);
        if (!a) throw new AnnualError("Bạn chưa có quyền xem kế hoạch.");
        return fn(tx, a);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { success: true, data };
  } catch (e) {
    return fail(e);
  }
}
const id = z.number().int().positive();
const summarySelect = {
  id: true,
  tieu_de: true,
  nam: true,
  trang_thai: true,
  nguoi_trinh_id: true,
  nguoi_duyet_id: true,
  nguoi_trinh: { select: { employee_id: true, ten_hien_thi: true } },
  department_id: true,
  phong_ban: { select: { ten_phong_ban: true } },
} as const;
const countFields = {
  id: true,
  parent_id: true,
  loai: true,
  trang_thai: true,
  cap_nhat_ket_qua_luc: true,
  nguoi_thuc_hien_id: true,
  deleted_at: true,
} as const;
type CountRow = Prisma.muc_ke_hoachGetPayload<{ select: typeof countFields }>;
type PlanBase = Prisma.ke_hoach_namGetPayload<{ select: typeof summarySelect }>;

function canReadFullPlan(a: AnnualActor, plan: PlanBase) {
  return a.managed.has(plan.department_id) || (a.all && plan.trang_thai === "CO_HIEU_LUC") || canReadReviewedPlan(a, plan);
}

function summary(a: AnnualActor, plan: PlanBase, items: CountRow[]): AnnualPlanSummary {
  const canManage = a.managed.has(plan.department_id);
  const all = canReadFullPlan(a, plan);
  const live = items.filter((i) => i.deleted_at === null && i.loai === "CONG_VIEC");
  const workIds = new Set(live.map((i) => i.id));
  const viewable = all
    ? live
    : live.filter((i) => i.nguoi_thuc_hien_id === a.personId && a.homeBranches.has(plan.department_id));
  const visibleIds = all ? workIds : new Set(viewable.map((i) => i.id));
  const byId = new Map(items.map((i) => [i.id, i.parent_id]));
  const counted = viewable.filter((i) => {
    let parent = i.parent_id;
    const seen = new Set<number>();
    while (parent !== null && !seen.has(parent)) {
      if (visibleIds.has(parent)) return false;
      seen.add(parent);
      parent = byId.get(parent) ?? null;
    }
    return true;
  });
  const latestMs = viewable.reduce((max, i) => Math.max(max, i.cap_nhat_ket_qua_luc?.getTime() ?? 0), 0);
  return {
    id: plan.id,
    year: plan.nam,
    status: plan.trang_thai,
    canApprove:
      plan.trang_thai === "CHO_DUYET" &&
      a.approve &&
      !a.submitted.has(plan.id) &&
      plan.nguoi_trinh_id !== a.session.userId &&
      plan.nguoi_trinh?.employee_id !== a.personId,
    title: plan.tieu_de,
    departmentId: plan.department_id,
    department: plan.phong_ban.ten_phong_ban,
    total: counted.length,
    done: counted.filter((i) => i.trang_thai === "HOAN_THANH").length,
    latestUpdate: latestMs ? new Date(latestMs).toISOString() : null,
    canManage,
  };
}

export async function getAnnualPlans(year: number): Promise<AnnualResult<AnnualPlanIndex>> {
  if (!z.number().int().min(1900).max(2200).safeParse(year).success)
    return { success: false, message: "Năm không hợp lệ." };
  return read(async (tx, a) => {
    const plans = await tx.ke_hoach_nam.findMany({
      where: { ...visiblePlanScope(a), nam: year },
      orderBy: { phong_ban: { ten_phong_ban: "asc" } },
      select: { ...summarySelect, danh_sach_muc: { where: { deleted_at: null }, select: countFields } },
    });
    let attentionItems: AnnualPlanIndex["attentionItems"] = null;
    if (a.all || a.approve || a.managed.size > 0) {
      // Một trưởng phòng cũng có thể được giao việc ở phòng khác. Chỉ đọc vướng mắc của từng mục họ được xem đầy đủ.
      const fullPlanIds = plans
        .filter(plan => plan.trang_thai === "CO_HIEU_LUC" && canReadFullPlan(a, plan))
        .map(plan => plan.id);
      const today = todayVietnam();
      const items = await tx.muc_ke_hoach.findMany({
        where: {
          company_id: a.session.companyId,
          deleted_at: null,
          loai: "CONG_VIEC",
          ke_hoach: { nam: year, trang_thai: "CO_HIEU_LUC" },
          AND: [
            { OR: [{ ke_hoach_id: { in: fullPlanIds } }, personalAnnualScope(a)] },
            { OR: [{ trang_thai: null }, { trang_thai: { not: "HOAN_THANH" } }] },
            { OR: [{ han_hoan_thanh: { lt: new Date(today + "T00:00:00Z") } }, { vuong_mac: { not: "" } }] },
          ],
        },
        orderBy: [{ han_hoan_thanh: { sort: "asc", nulls: "last" } }, { id: "asc" }],
        select: {
          id: true, ke_hoach_id: true, tieu_de: true, han_hoan_thanh: true, vuong_mac: true,
          nguoi_thuc_hien: { select: { ho_ten: true } },
        },
      });
      attentionItems = items.flatMap(item => {
        const due = item.han_hoan_thanh?.toISOString().slice(0, 10) ?? null;
        const overdue = due !== null && due < today;
        const blocker = item.vuong_mac?.trim() || null;
        if (!overdue && !blocker) return [];
        return [{
          id: item.id,
          planId: item.ke_hoach_id,
          title: item.tieu_de,
          assignee: item.nguoi_thuc_hien?.ho_ten ?? null,
          due,
          overdue,
          blocker: blocker && blocker.length > 240 ? blocker.slice(0, 240) + "…" : blocker,
        }];
      });
    }
    return {
      plans: plans.map((p) => summary(a, p, p.danh_sach_muc)),
      canReview: a.approve,
      canViewAllEffective: a.all,
      attentionItems,
      departments: a.departments
        .filter((d) => a.managed.has(d.id))
        .map((d) => ({ id: d.id, name: d.ten_phong_ban })),
    };
  });
}

const itemInclude = { nguoi_thuc_hien: { select: { ho_ten: true } } } as const;
type DbItem = Prisma.muc_ke_hoachGetPayload<{ include: typeof itemInclude }>;
function accessMap(a: AnnualActor, departmentId: number, items: DbItem[], review: boolean) {
  const access = new Map<number, AnnualItem["access"]>();
  if (a.all || review || a.managed.has(departmentId)) {
    for (const i of items) access.set(i.id, "full");
    return access;
  }
  if (!a.homeBranches.has(departmentId) || a.personId === null) return access;
  const byId = new Map(items.map((i) => [i.id, i]));
  const children = new Map<number, number[]>();
  const assigned = items.filter((i) => i.nguoi_thuc_hien_id === a.personId);
  for (const i of items)
    if (i.parent_id !== null) {
      const list = children.get(i.parent_id) ?? [];
      list.push(i.id);
      children.set(i.parent_id, list);
    }
  const branch = new Set(assigned.map((i) => i.id));
  for (const current of branch) for (const child of children.get(current) ?? []) branch.add(child);
  for (const current of branch) access.set(current, "progress");
  for (const i of assigned) {
    access.set(i.id, "full");
    let next = i.parent_id;
    while (next !== null && !access.has(next)) {
      access.set(next, "ancestor");
      next = byId.get(next)?.parent_id ?? null;
    }
  }
  return access;
}

function sourceLabel(value: Prisma.JsonValue) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return (
    ["file", "sheet", "range", "cell", "row", "page"]
      .map((k) => value[k])
      .filter((x) => typeof x === "string" || typeof x === "number")
      .join(" · ") || null
  );
}
export async function getAnnualPlan(planId: number): Promise<AnnualResult<AnnualPlanDetail>> {
  if (!id.safeParse(planId).success) return { success: false, message: "Kế hoạch không hợp lệ." };
  return read(async (tx, a) => {
    const p = await tx.ke_hoach_nam.findFirst({
      where: { ...visiblePlanScope(a), id: planId },
      select: {
        ...summarySelect,
        version: true,
        tai_lieu_nguon_id: true,
        ly_do_tra_lai: true,
        nguoi_duyet: { select: { ten_hien_thi: true } },
      },
    });
    if (!p) throw new AnnualError("Không tìm thấy kế hoạch trong phạm vi được xem.");
    const managed = a.managed.has(p.department_id);
    const items = await tx.muc_ke_hoach.findMany({
      where: { company_id: a.session.companyId, ke_hoach_id: p.id, ...(managed ? {} : { deleted_at: null }) },
      include: itemInclude,
      orderBy: [{ thu_tu: "asc" }, { id: "asc" }],
    });
    const review = canReadReviewedPlan(a, p);
    const access = accessMap(a, p.department_id, items, review);
    const people =
      managed || a.all || review
        ? await tx.nhan_su.findMany({
            where: eligiblePersonWhere(a, p.department_id),
            select: { id: true, ho_ten: true },
            orderBy: [{ ho_ten: "asc" }, { id: "asc" }],
          })
        : [];
    const eligible = new Set(people.map((v) => v.id));
    const counts = new Map<number, { done: number; count: number }>();
    for (const i of items)
      if (i.parent_id !== null && !i.deleted_at && access.has(i.id) && i.loai === "CONG_VIEC") {
        const c = counts.get(i.parent_id) ?? { done: 0, count: 0 };
        c.count++;
        if (i.trang_thai === "HOAN_THANH") c.done++;
        counts.set(i.parent_id, c);
      }
    const rows: AnnualItem[] = [];
    for (const i of items) {
      const scope = access.get(i.id);
      if (!scope) continue;
      const full = scope === "full";
      const settings = full && (managed || a.all || review);
      const canUpdate =
        p.trang_thai === "CO_HIEU_LUC" &&
        !i.deleted_at &&
        i.loai === "CONG_VIEC" &&
        full &&
        (managed || (a.canUpdate && i.nguoi_thuc_hien_id === a.personId && a.homeBranches.has(p.department_id)));
      rows.push({
        planItem: !i.la_viec_trien_khai,
        id: i.id,
        parentId: i.parent_id,
        title: i.tieu_de,
        kind: i.loai,
        order: i.thu_tu,
        version: full ? i.version : 0,
        description: full ? i.noi_dung : null,
        target: full ? i.ket_qua_can_dat : null,
        solution: full ? i.giai_phap : null,
        conditions: full ? i.dieu_kien : null,
        schedule: full ? i.thoi_gian_nguon : null,
        due: full ? (i.han_hoan_thanh?.toISOString().slice(0, 10) ?? null) : null,
        assigneeId: full ? i.nguoi_thuc_hien_id : null,
        assignee: full ? (i.nguoi_thuc_hien?.ho_ten ?? null) : null,
        status: scope !== "ancestor" ? i.trang_thai : null,
        outcome: full ? i.ket_qua_thuc_te : null,
        blocker: full ? i.vuong_mac : null,
        updated: full ? (i.cap_nhat_ket_qua_luc?.toISOString() ?? null) : null,
        sourcePoints: settings ? (i.diem_nguon?.toNumber() ?? null) : null,
        points: full ? (i.diem_phan_bo?.toNumber() ?? null) : null,
        source: settings ? sourceLabel(i.nguon) : null,
        needsReassignment: settings && i.nguoi_thuc_hien_id !== null && !eligible.has(i.nguoi_thuc_hien_id),
        childCount: scope === "ancestor" ? 0 : (counts.get(i.id)?.count ?? 0),
        doneChildren: scope === "ancestor" ? 0 : (counts.get(i.id)?.done ?? 0),
        archived: !!i.deleted_at,
        access: scope,
        canUpdate,
        canSplit:
          !i.deleted_at &&
          i.trang_thai !== "HOAN_THANH" &&
          (p.trang_thai === "NHAP"
            ? managed
            : p.trang_thai === "CO_HIEU_LUC" && i.loai === "CONG_VIEC" && (managed || canUpdate)),
      });
    }
    const doc =
      p.tai_lieu_nguon_id !== null && (managed || a.all || review)
        ? await tx.tai_lieu.findFirst({
            where: {
              ...documentReadScope({
                ...a.session,
                permissions: a.account.permissions,
                departmentId: a.account.departmentId,
              }),
              id: p.tai_lieu_nguon_id,
            },
            select: { id: true },
          })
        : null;
    const info = summary(a, p, items);
    return {
      ...info,
      canSubmit: managed && p.trang_thai === "NHAP",
      canReview: info.canApprove,
      returnReason: p.ly_do_tra_lai,
      submitter: p.nguoi_trinh?.ten_hien_thi ?? null,
      reviewer: p.nguoi_duyet?.ten_hien_thi ?? null,
      version: p.version,
      personId: a.personId,
      people: managed ? people.map((v) => ({ id: v.id, name: v.ho_ten })) : [],
      items: rows,
      documentId: doc?.id ?? null,
    };
  });
}

export async function getAnnualWorkList(
  mode: "mine" | "department",
  filters: AnnualWorkFilters = {},
): Promise<AnnualResult<AnnualWorkList>> {
  const q = annualWorkFilters.safeParse(filters);
  if (!q.success || (mode !== "mine" && mode !== "department"))
    return { success: false, message: "Bộ lọc không hợp lệ." };
  return read(async (tx, a) => {
    const { year, search, state = "open", page: requested = 1 } = q.data;
    const constraints: Prisma.muc_ke_hoachWhereInput[] = [
      mode === "mine" ? personalAnnualScope(a) : { ke_hoach: { department_id: { in: [...a.managed] } } },
    ];
    if (year) constraints.push({ ke_hoach: { nam: year } });
    if (search)
      constraints.push({
        OR: [
          { tieu_de: { contains: search, mode: "insensitive" } },
          { ke_hoach: { tieu_de: { contains: search, mode: "insensitive" } } },
        ],
      });
    if (state === "done") constraints.push({ trang_thai: "HOAN_THANH" });
    if (state === "open") {
      constraints.push({ OR: [{ trang_thai: null }, { trang_thai: { not: "HOAN_THANH" } }] });
      if (mode === "department") constraints.push(pendingAssignmentScope(a));
    }
    const where: Prisma.muc_ke_hoachWhereInput = {
      company_id: a.session.companyId,
      ke_hoach: { trang_thai: "CO_HIEU_LUC" },
      loai: "CONG_VIEC",
      deleted_at: null,
      AND: constraints,
    };
    const total = await tx.muc_ke_hoach.count({ where });
    const pageSize = 25,
      page = Math.min(requested, Math.max(1, Math.ceil(total / pageSize)));
    const rows = await tx.muc_ke_hoach.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: [{ han_hoan_thanh: { sort: "asc", nulls: "last" } }, { id: "desc" }],
      select: {
        id: true,
        tieu_de: true,
        trang_thai: true,
        han_hoan_thanh: true,
        muc_cha: { select: { tieu_de: true } },
        ke_hoach: { select: summarySelect },
        nguoi_thuc_hien: {
          select: {
            ho_ten: true,
            department_id: true,
            tinh_trang_lam_viec: true,
            danh_sach_tai_khoan: {
              where: grantAccountWhere(a.session.companyId, "UPDATE"),
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
    return {
      page,
      pageSize,
      total,
      rows: rows.map((i) => ({
        id: i.id,
        title: i.tieu_de,
        status: i.trang_thai,
        planId: i.ke_hoach.id,
        plan: i.ke_hoach.tieu_de,
        department: i.ke_hoach.phong_ban.ten_phong_ban,
        parent: i.muc_cha?.tieu_de ?? null,
        assignee: i.nguoi_thuc_hien?.ho_ten ?? null,
        due: i.han_hoan_thanh?.toISOString().slice(0, 10) ?? null,
        needsReassignment:
          !!i.nguoi_thuc_hien &&
          (i.nguoi_thuc_hien.tinh_trang_lam_viec !== "ACTIVE" ||
            !i.nguoi_thuc_hien.danh_sach_tai_khoan.length ||
            !departmentAncestors(a.departments, i.nguoi_thuc_hien.department_id).has(i.ke_hoach.department_id)),
      })),
    };
  });
}

export async function getAnnualItemHistory(
  planId: number,
  itemId: number,
): Promise<AnnualResult<AnnualHistory[]>> {
  if (!id.safeParse(planId).success || !id.safeParse(itemId).success)
    return { success: false, message: "Mục không hợp lệ." };
  return read(async (tx, a) => {
    const i = await tx.muc_ke_hoach.findFirst({
      where: { id: itemId, ke_hoach_id: planId, company_id: a.session.companyId },
      select: {
        deleted_at: true,
        nguoi_thuc_hien_id: true,
        ke_hoach: { select: { department_id: true, trang_thai: true, nguoi_duyet_id: true } },
      },
    });
    if (!i) throw new AnnualError("Không có quyền xem lịch sử mục.");
    const manages = a.managed.has(i.ke_hoach.department_id);
    const reviews = canReadReviewedPlan(a, i.ke_hoach);
    const seesDepartment = manages || reviews || (a.all && i.ke_hoach.trang_thai === "CO_HIEU_LUC");
    const seesOwn =
      i.ke_hoach.trang_thai === "CO_HIEU_LUC" &&
      a.personId !== null &&
      a.personId === i.nguoi_thuc_hien_id &&
      a.homeBranches.has(i.ke_hoach.department_id);
    if ((!seesDepartment && !seesOwn) || (i.deleted_at && !manages))
      throw new AnnualError("Không có quyền xem lịch sử mục.");
    const records = await tx.nhat_ky_hoat_dong.findMany({
      where: { company_id: a.session.companyId, phan_he: "ANNUAL_PLAN", doi_tuong_id: "item:" + itemId },
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      select: {
        id: true,
        created_at: true,
        hanh_dong: true,
        ho_ten: true,
        mo_ta: true,
        du_lieu_cu: true,
        du_lieu_moi: true,
      },
    });
    const extract = (value: Prisma.JsonValue) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return null;
      return typeof value.summary === "string" ? value.summary : null;
    };
    return records.map((r) => {
      const latest = r.du_lieu_moi;
      const fields = latest && typeof latest === "object" && !Array.isArray(latest) ? latest.fields : null;
      const hasChildAllocations =
        fields && typeof fields === "object" && !Array.isArray(fields) && "allocations" in fields;
      const showValues = seesDepartment || !hasChildAllocations;
      return {
        id: r.id,
        at: r.created_at.toISOString(),
        actor: r.ho_ten,
        action: r.hanh_dong,
        message: r.mo_ta,
        before: showValues ? extract(r.du_lieu_cu) : null,
        after: showValues ? extract(r.du_lieu_moi) : null,
      };
    });
  });
}

export async function mutateAnnualPlan(input: unknown): Promise<AnnualResult<AnnualMutationData>> {
  const q = annualCommand.safeParse(input);
  if (!q.success)
    return {
      success: false,
      message: "Kiểm tra lại các trường đã nhập.",
      fieldErrors: q.error.flatten().fieldErrors,
    };
  const session = await getSession();
  if (!session) return { success: false, message: "Vui lòng đăng nhập lại." };
  try {
    const data = await db.$transaction(
      async (tx) => {
        const a = await readAnnualActor(tx, session, true);
        if (!a) throw new AnnualError("Bạn chưa có quyền sử dụng kế hoạch.");
        return applyAnnualChange(tx, a, q.data);
      },
      { timeout: 20000 },
    );
    for (const path of [
      "/plans",
      "/plans/" + data.planId,
      "/tasks",
      "/tasks/department",
      "/tasks/overview",
      "/dashboard",
      "/",
    ])
      revalidatePath(path);
    return { success: true, data };
  } catch (e) {
    return fail(e);
  }
}
