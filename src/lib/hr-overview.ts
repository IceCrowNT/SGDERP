import { db } from "./db";

/** Active distribution uses each person once, in the root branch of their assigned department. */
export async function getHrOverviewData(company_id: number) {
  const { departments, groups } = await db.$transaction(async tx => {
    const departments = await tx.phong_ban.findMany({ where: { company_id }, select: { id: true, parent_id: true, ten_phong_ban: true }, orderBy: { ten_phong_ban: "asc" } });
    const groups = await tx.nhan_su.groupBy({ by: ["department_id", "tinh_trang_lam_viec"], where: { company_id }, _count: { _all: true } });
    return { departments, groups };
  }, { isolationLevel: "RepeatableRead" });
  const totals = { ALL: 0, ACTIVE: 0, LEFT: 0, UNKNOWN: 0 };
  const byId = new Map(departments.map(d => [d.id, d]));
  const branches = new Map<number, { id: number; name: string; count: number }>();
  for (const d of departments) if (!d.parent_id || !byId.has(d.parent_id)) branches.set(d.id, { id: d.id, name: d.ten_phong_ban, count: 0 });
  let unassigned = 0;
  for (const group of groups) {
    const count = group._count._all;
    totals.ALL += count;
    totals[group.tinh_trang_lam_viec] += count;
    if (group.tinh_trang_lam_viec !== "ACTIVE") continue;
    let department = group.department_id === null ? undefined : byId.get(group.department_id);
    const seen = new Set<number>();
    while (department?.parent_id && byId.has(department.parent_id) && !seen.has(department.id)) {
      seen.add(department.id);
      department = byId.get(department.parent_id);
    }
    const branch = department && branches.get(department.id);
    if (branch) branch.count += count;
    else unassigned += count;
  }
  const rows = [...branches.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "vi"));
  return { totals, departmentCount: departments.length, rows, unassigned };
}
