"use server";

import { readAnnualLinkedWorkflows, type AnnualWorkflowPage } from "@/lib/annual-linked-workflows";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { todayVietnam } from "@/lib/shared/date";
import { documentReadScope } from "@/lib/document-library";
import {
  readAnnualHistory,
  annualAccessMap,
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
import { annualWorkflowTemplateScope, applyAnnualChange } from "@/lib/annual-plan-mutations";
import { annualActualPeriods, type AnnualProgressChange } from "@/lib/annual-plan-actual";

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
  nguoi_duyet_id: true,
  nguoi_trinh: { select: { ten_hien_thi: true } },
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

function summary(a: AnnualActor, plan: PlanBase, items: CountRow[], access = annualAccessMap(
  a, plan.department_id, items, canReadReviewedPlan(a, plan),
)): AnnualPlanSummary {
  const canManage = a.managed.has(plan.department_id);
  const children = new Map<number | null, CountRow[]>();
  for (const item of items) {
    if (item.deleted_at || !access.has(item.id)) continue;
    const parentId = item.parent_id !== null && access.has(item.parent_id) ? item.parent_id : null;
    const siblings = children.get(parentId) ?? [];
    siblings.push(item);
    children.set(parentId, siblings);
  }
  // Mỗi nhánh tính một đầu việc chính. Việc con chỉ đóng góp dấu hiệu triển khai;
  // kể cả khi mọi việc con đã xong, việc cha vẫn cần được xác nhận hoàn thành.
  const mainStatuses = new Map<number, CountRow["trang_thai"]>();
  const queue: { item: CountRow; mainId: number | null }[] =
    (children.get(null) ?? []).map(item => ({ item, mainId: null }));
  let latestMs = 0;
  for (const entry of queue) {
    const { item } = entry;
    let { mainId } = entry;
    const scope = access.get(item.id);
    if (item.loai === "CONG_VIEC" && (scope === "full" || scope === "progress")) {
      if (scope === "full") latestMs = Math.max(latestMs, item.cap_nhat_ket_qua_luc?.getTime() ?? 0);
      if (mainId === null) {
        mainId = item.id;
        mainStatuses.set(mainId, item.trang_thai);
      } else if (item.trang_thai !== null) {
        const status = mainStatuses.get(mainId);
        if (status !== "HOAN_THANH" && status !== "DANG_THUC_HIEN") {
          mainStatuses.set(mainId, item.trang_thai === "CHUA_THUC_HIEN" ? "CHUA_THUC_HIEN" : "DANG_THUC_HIEN");
        }
      }
    }
    for (const child of children.get(item.id) ?? []) queue.push({ item: child, mainId });
  }
  const progress = { active: 0, notStarted: 0, unreported: 0 };
  let done = 0;
  for (const status of mainStatuses.values()) {
    if (status === "HOAN_THANH") done++;
    else if (status === "DANG_THUC_HIEN") progress.active++;
    else if (status === "CHUA_THUC_HIEN") progress.notStarted++;
    else progress.unreported++;
  }
  return {
    id: plan.id,
    year: plan.nam,
    status: plan.trang_thai,
    canApprove: a.approve && plan.trang_thai === "CHO_DUYET",
    title: plan.tieu_de,
    departmentId: plan.department_id,
    department: plan.phong_ban.ten_phong_ban,
    total: mainStatuses.size,
    done,
    progress,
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

const templateSelect = { id: true, ma: true, ten: true } as const;
const itemInclude = {
  nguoi_thuc_hien: { select: { ho_ten: true } },
  mau_quy_trinh: { select: templateSelect },
} as const;
function templateChoice(template: { id: number; ma: string; ten: string }) {
  return { id: template.id, code: template.ma, name: template.ten };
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

async function progressChangesByItem(tx: AnnualTx, companyId: number, itemIds: number[]) {
  const byItem = new Map<number, AnnualProgressChange[]>();
  if (!itemIds.length) return byItem;
  // Chỉ lấy mốc đổi trạng thái. Nội dung kết quả, người ghi và các hạng mục ngoài quyền xem không cần cho lịch.
  const changes = await tx.$queryRaw<(AnnualProgressChange & { itemId: number })[]>`
    SELECT substring(doi_tuong_id FROM 6)::int AS "itemId", created_at AS at,
           du_lieu_cu #>> '{fields,status}' AS previous, du_lieu_moi #>> '{fields,status}' AS status
    FROM he_thong.nhat_ky_hoat_dong
    WHERE company_id = ${companyId} AND phan_he = 'ANNUAL_PLAN' AND hanh_dong = 'progress'
      AND doi_tuong_id IN (${Prisma.join(itemIds.map((itemId) => "item:" + itemId))})
      AND (du_lieu_cu #> '{fields,status}') IS NOT NULL
      AND (du_lieu_moi #>> '{fields,status}') IN ('DANG_THUC_HIEN', 'CHUA_THUC_HIEN', 'HOAN_THANH')
      AND (du_lieu_cu #>> '{fields,status}') IS DISTINCT FROM (du_lieu_moi #>> '{fields,status}')
    ORDER BY id ASC
  `;
  for (const change of changes) {
    const existing = byItem.get(change.itemId);
    if (existing) existing.push(change);
    else byItem.set(change.itemId, [change]);
  }
  return byItem;
}

export async function getAnnualPlan(planId: number): Promise<AnnualResult<AnnualPlanDetail>> {
  if (!id.safeParse(planId).success) return { success: false, message: "Kế hoạch không hợp lệ." };
  return read(async (tx, a) => {
    const p = await tx.ke_hoach_nam.findFirst({
      where: { ...visiblePlanScope(a), id: planId },
      select: {
        ...summarySelect,
        version: true,
        nguon: true,
        tai_lieu_nguon_id: true,
        ly_do_tra_lai: true,
        nguoi_duyet: { select: { ten_hien_thi: true } },
      },
    });
    if (!p) throw new AnnualError("Không tìm thấy kế hoạch trong phạm vi được xem.");
    const managed = a.managed.has(p.department_id);
    const templates = managed && p.trang_thai === "NHAP"
      ? await tx.mau_quy_trinh.findMany({
          where: annualWorkflowTemplateScope(a.session.companyId, p.department_id),
          select: templateSelect,
          orderBy: [{ ten: "asc" }, { ma: "asc" }],
        })
      : [];
    const items = await tx.muc_ke_hoach.findMany({
      where: { company_id: a.session.companyId, ke_hoach_id: p.id, ...(managed ? {} : { deleted_at: null }) },
      include: itemInclude,
      orderBy: [{ thu_tu: "asc" }, { id: "asc" }],
    });
    const review = canReadReviewedPlan(a, p);
    const access = annualAccessMap(a, p.department_id, items, review);
    const actualIds = new Set(
      items.filter((item) =>
        p.trang_thai === "CO_HIEU_LUC" && item.loai === "CONG_VIEC" && !item.deleted_at && access.get(item.id) === "full"
      ).map((item) => item.id),
    );
    const changes = await progressChangesByItem(tx, a.session.companyId, [...actualIds]);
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
        actual: actualIds.has(i.id) ? annualActualPeriods(changes.get(i.id) ?? [], i.trang_thai, i.hoan_thanh_luc) : [],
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
        // Chỉ hiện lưu ý đối chiếu cho người được xem nguồn của chính mục này.
        sourceNote: settings && i.nguon && typeof i.nguon === "object" && !Array.isArray(i.nguon)
          && typeof i.nguon.note === "string" ? i.nguon.note : null,
        workflowTemplate: full && i.mau_quy_trinh ? templateChoice(i.mau_quy_trinh) : null,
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
    const info = summary(a, p, items, access);
    return {
      ...info,
      sourceLabel: managed || a.all || review ? sourceLabel(p.nguon) : null,
      canSubmit: managed && p.trang_thai === "NHAP",
      canReview: info.canApprove,
      returnReason: p.ly_do_tra_lai,
      submitter: p.nguoi_trinh?.ten_hien_thi ?? null,
      reviewer: p.nguoi_duyet?.ten_hien_thi ?? null,
      version: p.version,
      personId: a.personId,
      people: managed ? people.map((v) => ({ id: v.id, name: v.ho_ten })) : [],
      workflowTemplates: templates.map(templateChoice),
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
  return annualWorkList(mode, q.data, "page");
}

// Lịch cá nhân cần cả các hạn ở trang sau. Những góc nhìn khác chỉ cần tổng số.
export async function getAnnualDeskWork(includeRows: boolean, completed = false): Promise<AnnualResult<AnnualWorkList>> {
  const parsed = z.object({ includeRows: z.boolean(), completed: z.boolean() }).safeParse({ includeRows, completed });
  if (!parsed.success) return { success: false, message: "Bộ lọc không hợp lệ." };
  return annualWorkList("mine", { state: parsed.data.completed ? "done" : "open" }, parsed.data.includeRows ? "all" : "count");
}

function annualWorkList(
  mode: "mine" | "department",
  filters: AnnualWorkFilters,
  output: "page" | "all" | "count",
): Promise<AnnualResult<AnnualWorkList>> {
  return read(async (tx, a) => {
    // Trên Bàn làm việc chỉ hiện những mục người dùng được cập nhật kết quả.
    if (output !== "page" && !a.canUpdate) throw new AnnualError("Bạn chưa có quyền cập nhật kế hoạch.");
    const { year, search, state = "open", page: requested = 1 } = filters;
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
    // Chỉ giới hạn 30 ngày trên Bàn làm việc. Danh sách của phân hệ vẫn xem được cả năm.
    const recent = { hoan_thanh_luc: { gte: new Date(Date.now() - 30 * 86_400_000) } };
    if (output !== "page" && state === "done") Object.assign(where, recent);
    const total = await tx.muc_ke_hoach.count({ where });
    const deskCounts = output === "page" ? {} : state === "done" ? {
      completedTotal: total,
      openTotal: await tx.muc_ke_hoach.count({ where: { ...personalAnnualScope(a),
        OR: [{ trang_thai: null }, { trang_thai: { not: "HOAN_THANH" } }] } }),
    } : {
      openTotal: total,
      completedTotal: await tx.muc_ke_hoach.count({ where: { ...personalAnnualScope(a), trang_thai: "HOAN_THANH", ...recent } }),
    };
    const pageSize = output === "page" ? 25 : Math.max(1, total),
      page = Math.min(requested, Math.max(1, Math.ceil(total / pageSize)));
    if (output === "count") return { page, pageSize, total, ...deskCounts, rows: [] };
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
        hoan_thanh_luc: true,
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
      ...deskCounts,
      rows: rows.map((i) => ({
        ...(output !== "page" && { completedAt: i.hoan_thanh_luc?.getTime() ?? null }),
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
  return read(async (tx, a) => (await readAnnualHistory(tx, a, planId, itemId)).rows);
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

export async function getAnnualLinkedWorkflows(planId: number, itemId: number, before?: number): Promise<AnnualResult<AnnualWorkflowPage>> {
  if (!id.safeParse(planId).success || !id.safeParse(itemId).success || !id.optional().safeParse(before).success)
    return { success: false, message: "Hạng mục hoặc trang hồ sơ không hợp lệ." };
  return read((tx, actor) => readAnnualLinkedWorkflows(tx, actor, planId, itemId, before));
}
