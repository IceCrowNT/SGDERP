import type { AnnualHistory } from "./annual-plan";
import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { currentAccountActor } from "./rbac-server";

export class AnnualError extends Error {}
export type AnnualTx = Prisma.TransactionClient;
type Dept = { id: number; parent_id: number | null; ten_phong_ban: string; nguoi_phu_trach_id: number | null };
export function departmentAncestors(departments: Dept[], id: number | null) {
  const parents = new Map(departments.map((d) => [d.id, d.parent_id]));
  const result = new Set<number>();
  while (id !== null && parents.has(id) && !result.has(id)) {
    result.add(id);
    id = parents.get(id) ?? null;
  }
  return result;
}

export async function readAnnualActor(tx: AnnualTx, session: SessionUser, write = false) {
  if (write) {
    // Same ordering as HR, role and account mutations.
    await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id = ${session.companyId} FOR UPDATE`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(260126, ${session.companyId}::int)`;
  }
  const account = await currentAccountActor(tx, session);
  const actions = new Set(
    account.grants.filter((g) => g.phan_he === "ANNUAL_PLAN" && g.pham_vi === "ALL").map((g) => g.hanh_dong),
  );
  if (!actions.has("VIEW")) return null;
  const departments = await tx.phong_ban.findMany({
    where: { company_id: session.companyId },
    select: { id: true, parent_id: true, ten_phong_ban: true, nguoi_phu_trach_id: true },
    orderBy: { ten_phong_ban: "asc" },
  });
  const personId = account.isActiveEmployee ? account.employeeId : null;
  const approve = personId !== null && actions.has("APPROVE");
  // Account ownership can change while a plan awaits a decision. Match the submitter at the time of submission.
  const submitted = approve
    ? await tx.$queryRaw<{ id: number }[]>`
    SELECT p.id FROM cong_viec.ke_hoach_nam p
    WHERE p.company_id = ${session.companyId} AND p.trang_thai = 'CHO_DUYET' AND EXISTS (
      SELECT 1 FROM he_thong.nhat_ky_hoat_dong l WHERE l.company_id = p.company_id AND l.phan_he = 'ANNUAL_PLAN'
        AND l.hanh_dong = 'submitPlan' AND l.doi_tuong_id = 'plan:' || p.id
        AND l.du_lieu_moi->'fields'->>'version' = p.version::text
        AND l.du_lieu_moi->'fields'->>'submitterEmployeeId' = ${String(personId)}
    )`
    : [];
  const managed = new Set(
    departments
      .filter((d) => personId !== null && actions.has("MANAGE") && d.nguoi_phu_trach_id === personId)
      .map((d) => d.id),
  );
  return {
    session,
    account,
    departments,
    personId,
    managed,
    canUpdate: personId !== null && actions.has("UPDATE"),
    approve,
    submitted: new Set(submitted.map((p) => p.id)),
    all: actions.has("VIEW_ALL"),
    homeBranches: departmentAncestors(departments, personId === null ? null : account.departmentId),
  };
}

export type AnnualActor = NonNullable<Awaited<ReturnType<typeof readAnnualActor>>>;

export function grantAccountWhere(
  companyId: number,
  action: "UPDATE" | "MANAGE" | "APPROVE",
): Prisma.tai_khoanWhereInput {
  return {
    company_id: companyId,
    cho_phep_dang_nhap: true,
    nhan_su: { tinh_trang_lam_viec: "ACTIVE" },
    AND: ["VIEW", action].map((a) => ({
      danh_sach_vai_tro: {
        some: {
          vai_tro: {
            company_id: companyId,
            danh_sach_quyen: {
              some: {
                quyen: { phan_he: "ANNUAL_PLAN", hanh_dong: a, pham_vi: "ALL" },
              },
            },
          },
        },
      },
    })),
  };
}

export function eligiblePersonWhere(a: AnnualActor, departmentId: number): Prisma.nhan_suWhereInput {
  const ids = new Set([departmentId]);
  for (const id of ids) for (const d of a.departments) if (d.parent_id === id) ids.add(d.id);
  return {
    company_id: a.session.companyId,
    tinh_trang_lam_viec: "ACTIVE",
    department_id: { in: [...ids] },
    danh_sach_tai_khoan: { some: grantAccountWhere(a.session.companyId, "UPDATE") },
  };
}

export function pendingAssignmentScope(a: AnnualActor): Prisma.muc_ke_hoachWhereInput {
  return {
    OR: [
      { ke_hoach: { department_id: { in: [...a.managed] } }, nguoi_thuc_hien_id: null },
      ...[...a.managed].map((id) => ({
        ke_hoach: { department_id: id },
        nguoi_thuc_hien: { isNot: eligiblePersonWhere(a, id) },
      })),
    ],
  };
}
export function personalAnnualScope(a: AnnualActor): Prisma.muc_ke_hoachWhereInput {
  return {
    company_id: a.session.companyId,
    deleted_at: null,
    loai: "CONG_VIEC",
    nguoi_thuc_hien_id: a.personId ?? -1,
    ke_hoach: { trang_thai: "CO_HIEU_LUC", department_id: { in: [...a.homeBranches] } },
  };
}
export function canReadReviewedPlan(a: AnnualActor, plan: { trang_thai: string; nguoi_duyet_id: number | null }) {
  return (
    a.approve &&
    (plan.trang_thai === "CHO_DUYET" ||
      (plan.trang_thai === "CO_HIEU_LUC" && plan.nguoi_duyet_id === a.session.userId))
  );
}
export function visiblePlanScope(a: AnnualActor): Prisma.ke_hoach_namWhereInput {
  return {
    company_id: a.session.companyId,
    OR: [
      { department_id: { in: [...a.managed] } },
      ...(a.approve
        ? [
            { trang_thai: "CHO_DUYET" as const },
            { trang_thai: "CO_HIEU_LUC" as const, nguoi_duyet_id: a.session.userId },
          ]
        : []),
      ...(a.all ? [{ trang_thai: "CO_HIEU_LUC" as const }] : []),
      { danh_sach_muc: { some: personalAnnualScope(a) } },
    ],
  };
}

export async function annualNoticeScope(tx: AnnualTx, session: SessionUser) {
  const a = await readAnnualActor(tx, session);
  if (!a) return null;
  const base = {
    company_id: session.companyId,
    deleted_at: null,
    ke_hoach: { trang_thai: "CO_HIEU_LUC" as const },
  };
  const personal = personalAnnualScope(a);
  const managed = { ke_hoach: { department_id: { in: [...a.managed] } } };
  const visible: Prisma.muc_ke_hoachWhereInput = { ...base, ...(a.all ? {} : { OR: [personal, managed] }) };
  const actionable: Prisma.muc_ke_hoachWhereInput = {
    ...base,
    loai: "CONG_VIEC",
    AND: [
      { OR: [{ trang_thai: null }, { trang_thai: { not: "HOAN_THANH" } }] },
      { OR: [...(a.canUpdate ? [personal] : []), pendingAssignmentScope(a)] },
    ],
  };
  const planVisible = visiblePlanScope(a);
  const planActionable: Prisma.ke_hoach_namWhereInput = {
    company_id: session.companyId,
    OR: [
      ...(a.approve
        ? [
            {
              trang_thai: "CHO_DUYET" as const,
              id: { notIn: [...a.submitted] },
              nguoi_trinh: { isNot: { employee_id: a.personId } },
            },
          ]
        : []),
      { trang_thai: "NHAP", department_id: { in: [...a.managed] }, ly_do_tra_lai: { not: null } },
    ],
  };
  return { visible, actionable, planVisible, planActionable };
}

export function annualAccessMap(
  a: AnnualActor,
  departmentId: number,
  items: { id: number; parent_id: number | null; nguoi_thuc_hien_id: number | null }[],
  review: boolean,
) {
  const access = new Map<number, "full" | "progress" | "ancestor">();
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

export async function readAnnualHistory(tx: AnnualTx, a: AnnualActor, planId: number, itemId: number, page?: number) {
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
  const where = { company_id: a.session.companyId, phan_he: "ANNUAL_PLAN", doi_tuong_id: "item:" + itemId };
  const records = await tx.nhat_ky_hoat_dong.findMany({
    ...(page && { skip: (page - 1) * 15, take: 16 }),
    where,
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
  const rows: AnnualHistory[] = (page ? records.slice(0, 15) : records).map((r) => {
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
  return { rows, wholePlan: seesDepartment, nextPage: page && records.length > 15 ? page + 1 : null };
}
