"use server";
import { revalidatePath } from "next/cache";
import { lockHr, writeHrEmployee, writeHrWorkLocation, employeeInitialSecret } from "@/lib/hr-mutations";
import { canManageAccounts } from "@/lib/account-access";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getSession, hasPermission } from "@/lib/auth";
import { locationPath } from "@/lib/location-tree";
import { isAvailableWorkLocation, WorkLocationError } from "@/lib/work-location";
import { AssignEmployeeLocationSchema } from "@/lib/validations/location";
import {
  CreateEmployeeSchema,
  UpdateEmployeeSchema,
  type CreateEmployeeInput,
  type UpdateEmployeeInput,
} from "@/lib/validations/user";

export interface GetEmployeesFilter {
  search?: string;
  departmentId?: number;
  status?: "ALL" | "ACTIVE" | "LEFT" | "UNKNOWN";
}
const employeeInclude = {
  vi_tri_lam_viec: { select: { id: true, ten_vi_tri: true } },
  phong_ban: { select: { id: true, ten_phong_ban: true } },
  _count: { select: { danh_sach_tai_khoan: true } },
  danh_sach_phong_phu_trach: {
    select: { id: true, ten_phong_ban: true },
  },
} as const;
export async function getEmployees(filter?: GetEmployeesFilter) {
  const session = await getSession();
  if (!session || !hasPermission(session, "HR"))
    return { success: false as const, message: "Không có quyền xem nhân sự." };
  const where: Prisma.nhan_suWhereInput = {
    company_id: session.companyId,
  };
  if (filter?.status && filter.status !== "ALL")
    where.tinh_trang_lam_viec = filter.status;
  if (filter?.departmentId) {
    const departments = await db.phong_ban.findMany({
      where: { company_id: session.companyId },
      select: { id: true, parent_id: true },
    });
    const ids = new Set([filter.departmentId]);
    for (const id of ids)
      for (const d of departments) if (d.parent_id === id) ids.add(d.id);
    where.department_id = { in: [...ids] };
  }
  if (filter?.search?.trim()) {
    const contains = filter.search.trim();
    where.OR = [
      "ho_ten",
      "ma_nhan_su",
      "so_dien_thoai",
      "thu_dien_tu",
      "chuc_vu",
    ].map((key) => ({ [key]: { contains, mode: "insensitive" } }));
  }
  const data = await db.nhan_su.findMany({
    where,
    include: employeeInclude,
    orderBy: { ma_nhan_su: "asc" },
  });
  const locations = await db.vi_tri.findMany({
    where: { company_id: session.companyId },
    select: { id: true, parent_id: true, ten_vi_tri: true },
  });
  return {
    success: true as const,
    data: data.map((person) => ({
      ...person,
      workLocationPath: person.vi_tri_lam_viec_id
        ? locationPath(person.vi_tri_lam_viec_id, locations)
        : null,
    })),
    canManage: hasPermission(session, "HR", "MANAGE"),
  };
}
export async function getEmployeeById(id: number) {
  const session = await getSession();
  if (!session || !hasPermission(session, "HR") || !Number.isInteger(id))
    return { success: false as const, message: "Không có quyền xem hồ sơ." };
  const data = await db.nhan_su.findFirst({
    where: { id: id, company_id: session.companyId },
    include: employeeInclude,
  });
  return data
    ? { success: true as const, data }
    : { success: false as const, message: "Không tìm thấy nhân sự." };
}
// Load one dossier and only the catalogs needed by the shared HR editor.
export async function getEmployeeForEdit(id: number) {
  const session = await getSession();
  if (!session || !hasPermission(session, "HR", "MANAGE") || !Number.isSafeInteger(id) || id <= 0)
    return { success: false as const, message: "Không có quyền sửa nhân sự." };
  const employee = await db.nhan_su.findFirst({ where: { id, company_id: session.companyId }, include: employeeInclude });
  if (!employee) return { success: false as const, message: "Không tìm thấy nhân sự." };
  const [departments, locations] = await Promise.all([
    db.phong_ban.findMany({ where: { company_id: session.companyId }, select: { id: true, ten_phong_ban: true, parent_id: true }, orderBy: { ten_phong_ban: "asc" } }),
    db.vi_tri.findMany({ where: { company_id: session.companyId }, select: { id: true, parent_id: true, ten_vi_tri: true, loai_vi_tri: true, dang_su_dung: true } }),
  ]);
  return { success: true as const,
    employee: { ...employee, workLocationPath: employee.vi_tri_lam_viec_id ? locationPath(employee.vi_tri_lam_viec_id, locations) : null },
    departments: departments.map(d => {
      const names = [d.ten_phong_ban], seen = new Set([d.id]);
      let parent = d.parent_id;
      while (parent && !seen.has(parent)) {
        seen.add(parent); const row = departments.find(p => p.id === parent); if (!row) break;
        names.unshift(row.ten_phong_ban); parent = row.parent_id;
      }
      return { id: d.id, name: names.join(" → "), shortName: d.ten_phong_ban, parentId: d.parent_id };
    }),
    workLocations: locations.filter(l => isAvailableWorkLocation(l.id, locations)).map(l => ({ id: l.id, label: locationPath(l.id, locations) })),
  };
}
async function saveEmployee(input: unknown, updating: boolean) {
  const session = await getSession();
  if (!session || !hasPermission(session, "HR", "MANAGE"))
    return { success: false, message: "Không có quyền sửa nhân sự." };
  const parsed = (
    updating ? UpdateEmployeeSchema : CreateEmployeeSchema
  ).safeParse(input);
  if (!parsed.success)
    return {
      success: false,
      message: parsed.error.issues[0].message,
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  const v = parsed.data;
  const addingAccount = Boolean(
    v.createAccount ||
    v.accountUsername ||
    v.accountPassword ||
    v.accountRoleIds?.length,
  );
  if (addingAccount && !canManageAccounts(session))
    return { success: false, message: "Không có quyền quản lý tài khoản." };
  const secret = addingAccount ? await employeeInitialSecret(v.accountPassword) : undefined;
  try {
    const { credentials } = await db.$transaction(async tx => {
      await lockHr(tx, session);
      return writeHrEmployee(tx, session, v, secret);
    });
    for (const path of [
      "/employees",
      "/profile",
      "/hr", "/departments",
      "/office-3d",
      "/office-3d/hcns",
      "/locations",
      "/accounts",
      "/",
    ])
      revalidatePath(path);
    revalidatePath("/tasks", "layout");
    return {
      success: true,
      credentials,
      message:
        v.employmentStatus === "LEFT"
          ? "Đã lưu hồ sơ và khóa các tài khoản liên kết. Làm việc trở lại không tự mở tài khoản."
          : addingAccount
            ? "Đã lưu hồ sơ và cấp tài khoản."
            : "Đã lưu hồ sơ nhân sự.",
    };
  } catch (error) {
    if (error instanceof WorkLocationError)
      return { success: false, message: error.message, code: error.code };
    return {
      success: false,
      message:
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.code === "P2002"
            ? "Tên đăng nhập hoặc mã nhân sự đã tồn tại. Vui lòng kiểm tra lại."
            : "Không thể lưu hồ sơ. Kiểm tra lại dữ liệu liên kết."
          : error instanceof Error && error.constructor === Error
            ? error.message
            : "Không thể lưu hồ sơ.",
    };
  }
}
export async function createEmployee(input: CreateEmployeeInput) {
  return saveEmployee(input, false);
}
export async function updateEmployee(input: UpdateEmployeeInput) {
  return saveEmployee(input, true);
}

// Location screen changes only the workplace, never other fields on the HR profile.
export async function assignEmployeeLocation(input: unknown) {
  const session = await getSession();
  if (!session || !hasPermission(session, "HR", "MANAGE"))
    return { success: false as const, message: "Không có quyền sửa nhân sự." };
  const parsed = AssignEmployeeLocationSchema.safeParse(input);
  if (!parsed.success)
    return { success: false as const, message: "Chọn nhân sự và vị trí hợp lệ.", fieldErrors: parsed.error.flatten().fieldErrors };
  const v = parsed.data;
  try {
    await db.$transaction(async tx => {
      await lockHr(tx, session);
      await writeHrWorkLocation(tx, session, v);
    });
    for (const path of ["/employees", "/locations", "/office-3d", "/office-3d/hcns"])
      revalidatePath(path);
    return { success: true as const, message: v.locationId === null ? "Đã bỏ gán vị trí làm việc." : "Đã cập nhật vị trí làm việc." };
  } catch (error) {
    if (error instanceof WorkLocationError)
      return { success: false as const, message: error.message, code: error.code };
    return { success: false as const, message: "Không thể cập nhật. Hãy tải lại dữ liệu và kiểm tra quyền truy cập." };
  }
}
