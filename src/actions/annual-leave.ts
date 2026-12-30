"use server";

import { revalidatePath } from "next/cache";
import { getSession, hasPermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { lockHr } from "@/lib/hr-mutations";
import { updateAnnualLeaveSchema, type AnnualLeaveRow, type AnnualLeaveUpdate } from "@/lib/annual-leave";
import { annualLeaveRow, leaveEmployees } from "@/lib/annual-leave-server";

type Result = { ok: true; row: AnnualLeaveRow } | { ok: false; error: string };

export async function updateAnnualLeave(input: AnnualLeaveUpdate): Promise<Result> {
  const session = await getSession();
  if (!session || !hasPermission(session, "HR_LEAVE", "MANAGE"))
    return { ok: false, error: "Bạn cần quyền Quản lý nghỉ phép." };
  const parsed = updateAnnualLeaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Kiểm tra lại ngày và số ngày nghỉ." };
  const { employeeId, year, month, field, value, version } = parsed.data;
  const companyId = session.companyId;
  try {
    const result = await db.$transaction<Result>(async tx => {
      await lockHr(tx, session, "HR_LEAVE");
      const [employee] = await leaveEmployees(tx, companyId, year, employeeId);
      if (!employee) return { ok: false, error: "Không tìm thấy nhân sự đang làm việc." };
      const row = annualLeaveRow(employee, year);
      if (row.version !== version)
        return { ok: false, error: "Dữ liệu đã thay đổi. Vui lòng tải lại trang trước khi sửa." };

      const old = month ? row.months[month - 1] : row.startDate;
      const next = field === "startDate" || value === null ? value : Number(value.replace(",", "."));
      if (old === next) return { ok: true, row };

      if (field === "startDate") {
        await tx.nhan_su.update({
          where: { id: employeeId, company_id: companyId },
          data: { ngay_vao_lam: value ? new Date(value) : null },
        });
      } else {
        const key = { company_id: companyId, employee_id: employeeId, nam: year };
        const days = typeof next === "number" ? next : null;
        const months: Record<string, number> = {};
        row.months.forEach((n, i) => {
          const amount = month === i + 1 ? days : n;
          if (amount !== null) months[i + 1] = amount;
        });
        await tx.phep_nam_nhan_su.upsert({
          where: { company_id_nam_employee_id: key }, create: { ...key, theo_thang: months }, update: { theo_thang: months },
        });
      }
      const column = month ? "phep_thang_" + month : "ngay_vao_lam";
      const label = month ? "ngày nghỉ tháng " + month + "/" + year : "ngày vào làm";
      const context = field === "startDate" ? {} : { nam: year };
      await tx.nhat_ky_hoat_dong.create({ data: {
        account_id: session.userId, company_id: companyId, ten_dang_nhap: session.username, ho_ten: session.fullName,
        phan_he: "HR", hanh_dong: "UPDATE", doi_tuong_id: String(employeeId), ten_doi_tuong: row.name,
        mo_ta: "Cập nhật " + label + " từ Quản lý nghỉ phép",
        du_lieu_cu: { ...context, [column]: old }, du_lieu_moi: { ...context, [column]: next },
      } });
      const [updated] = await leaveEmployees(tx, companyId, year, employeeId);
      return { ok: true, row: annualLeaveRow(updated, year) };
    });
    if (result.ok) {
      revalidatePath("/hr/leave");
      if (field === "startDate") revalidatePath("/employees");
    }
    return result;
  } catch {
    return { ok: false, error: "Không thể lưu thay đổi. Vui lòng tải lại trang và kiểm tra quyền." };
  }
}
