import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { hasPermission, type SessionUser } from "./auth";
import { leavePeriod, leaveTotals, projectedAllowance, validLeaveYear, type AnnualLeaveData, type AnnualLeaveRow } from "./annual-leave";

export function leaveEmployees(tx: Prisma.TransactionClient, companyId: number, year: number, id?: number) {
  return tx.nhan_su.findMany({
    where: { id, company_id: companyId, tinh_trang_lam_viec: "ACTIVE" },
    orderBy: [{ department_id: "asc" }, { ma_nhan_su: "asc" }],
    select: {
      id: true, ho_ten: true, ma_nhan_su: true, chuc_vu: true, ngay_vao_lam: true, updated_at: true,
      department_id: true, phong_ban: { select: { ten_phong_ban: true } },
      danh_sach_phep_nam: {
        where: { company_id: companyId, nam: year },
        select: { theo_thang: true, updated_at: true },
      },
    },
  });
}

export function annualLeaveRow(person: Awaited<ReturnType<typeof leaveEmployees>>[number], year: number): AnnualLeaveRow {
  const entry = person.danh_sach_phep_nam[0];
  const values = entry?.theo_thang as Prisma.JsonObject | undefined;
  const months = Array.from({ length: 12 }, (_, i) => {
    const value = values?.[String(i + 1)];
    return typeof value === "number" ? value : null;
  });
  const startDate = person.ngay_vao_lam?.toISOString().slice(0, 10) ?? null;
  const allowance = projectedAllowance(startDate, year);
  return {
    id: person.id, code: person.ma_nhan_su, name: person.ho_ten,
    departmentId: person.department_id, department: person.phong_ban?.ten_phong_ban ?? "Chưa có phòng ban",
    position: person.chuc_vu ?? "", startDate, allowance, months,
    version: [year, person.updated_at.toISOString(), entry?.updated_at.toISOString()].join("/"),
    ...leaveTotals(allowance, months),
  };
}

export async function getAnnualLeave(session: SessionUser, year: number): Promise<AnnualLeaveData> {
  const period = leavePeriod();
  if (!hasPermission(session, "HR_LEAVE", "MANAGE") || !validLeaveYear(year, period.currentYear))
    throw new Error("Không thể truy cập sổ phép.");
  const [people, departments] = await db.$transaction([
    leaveEmployees(db, session.companyId, year),
    db.phong_ban.findMany({
      where: { company_id: session.companyId },
      select: { id: true, ten_phong_ban: true, parent_id: true },
      orderBy: { ten_phong_ban: "asc" },
    }),
  ], { isolationLevel: "RepeatableRead" });
  return {
    year, ...period,
    rows: people.map(person => annualLeaveRow(person, year)),
    departments: departments.map(d => ({ id: d.id, name: d.ten_phong_ban, parentId: d.parent_id })),
  };
}
