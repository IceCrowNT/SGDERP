"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { lockHr, writeHrDepartment, deleteHrDepartment } from "@/lib/hr-mutations";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import {
  CreateDepartmentSchema, UpdateDepartmentSchema,
  type CreateDepartmentInput, type UpdateDepartmentInput,
} from "@/lib/validations/department";

function failure(error: unknown) {
  const message = error instanceof Prisma.PrismaClientKnownRequestError
    ? error.code === "P2002" ? "Mã phòng ban đã được sử dụng."
      : error.code === "P2003" ? "Phòng ban còn dữ liệu liên kết, không thể xóa."
      : "Không thể lưu phòng ban. Vui lòng thử lại."
    : error instanceof Error ? error.message : "Không thể xử lý phòng ban.";
  return { success: false as const, message };
}
function refreshDepartments() {
  for (const path of ["/hr", "/departments", "/employees", "/accounts", "/office-3d", "/"])
    revalidatePath(path);
  revalidatePath("/tasks", "layout");
}

export async function getDepartments() {
  try {
    const session = await getSession();
    if (!session) return { success: false as const, message: "Phiên đăng nhập đã hết hạn." };
    if (!["VIEW", "MANAGE"].includes(session.permissions.HR ?? ""))
      return { success: false as const, message: "Bạn không có quyền truy cập danh mục phòng ban." };
    const company = await db.cong_ty.findUnique({ where: { id: session.companyId }, select: { ten_cong_ty: true } });
    const data = await db.phong_ban.findMany({
      where: { company_id: session.companyId },
      select: {
        id: true, ma_phong_ban: true, ten_phong_ban: true, mo_ta: true, parent_id: true,
        nguoi_phu_trach_id: true,
        nguoi_phu_trach: { select: { id: true, ho_ten: true, ma_nhan_su: true, tinh_trang_lam_viec: true } },
        danh_sach_nhan_su: {
          where: { company_id: session.companyId },
          select: { id: true, ho_ten: true, ma_nhan_su: true, chuc_vu: true },
          orderBy: { ho_ten: "asc" },
        },
        _count: { select: { danh_sach_nhan_su: true, phong_ban_con: true } },
      },
      orderBy: { ma_phong_ban: "asc" },
    });
    return { success: true as const, data, companyName: company?.ten_cong_ty ?? "Công ty", canManage: session.permissions.HR === "MANAGE" };
  } catch (error) { return failure(error); }
}

async function saveDepartment(input: unknown, updating: boolean) {
  const session = await getSession();
  if (!session) return { success: false as const, message: "Phiên đăng nhập đã hết hạn." };
  if (session.permissions.HR !== "MANAGE")
    return { success: false as const, message: "Bạn không có quyền quản lý phòng ban." };
  const parsed = (updating ? UpdateDepartmentSchema : CreateDepartmentSchema).safeParse(input);
  if (!parsed.success) return { success: false as const, message: parsed.error.issues[0].message, fieldErrors: parsed.error.flatten().fieldErrors };
  const values = parsed.data;
  try {
    const saved = await db.$transaction(async tx => {
      await lockHr(tx, session);
      return writeHrDepartment(tx, session, values);
    });
    refreshDepartments();
    return { success: true as const, id: saved, message: "Đã lưu phòng ban." };
  } catch (error) { return failure(error); }
}
export async function createDepartment(input: CreateDepartmentInput) { return saveDepartment(input, false); }
export async function updateDepartment(input: UpdateDepartmentInput) { return saveDepartment(input, true); }

export async function deleteDepartment(id: number) {
  const session = await getSession();
  if (!session) return { success: false as const, message: "Phiên đăng nhập đã hết hạn." };
  if (session.permissions.HR !== "MANAGE") return { success: false as const, message: "Bạn không có quyền quản lý phòng ban." };
  if (!z.number().int().positive().safeParse(id).success) return { success: false as const, message: "Phòng ban không hợp lệ." };
  try {
    await db.$transaction(async tx => {
      await lockHr(tx, session);
      await deleteHrDepartment(tx, session, id);
    });
    refreshDepartments();
    return { success: true as const, message: "Đã xóa phòng ban." };
  } catch (error) { return failure(error); }
}
