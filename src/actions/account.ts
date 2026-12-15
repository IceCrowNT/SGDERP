"use server";
import { confirmAdminCard, type AdminConfirmation } from "@/lib/ai-admin-extension-confirmation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { allocateUsername, defaultRole } from "@/lib/account-defaults";
import * as bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AccountSchema, type AccountInput } from "@/lib/validations/user";
import { assertAssignableRoles, ensureAdministrator } from "@/lib/rbac-server";
import { canManageAccounts } from "@/lib/account-access";

const accountStatusReceipt = "Đã cập nhật trạng thái đăng nhập.";

export async function getAccounts() {
  const session = await getSession();
  if (!canManageAccounts(session))
    return {
      success: false as const,
      message: "Không có quyền quản lý tài khoản.",
    };
  const data = await db.tai_khoan.findMany({
    where: { company_id: session!.companyId },
    select: {
      id: true,
      ten_dang_nhap: true,
      ten_hien_thi: true,
      cho_phep_dang_nhap: true,
      employee_id: true,
      nhan_su: {
        select: { ho_ten: true, ma_nhan_su: true, tinh_trang_lam_viec: true },
      },
      danh_sach_vai_tro: {
        select: {
          role_id: true,
          vai_tro: { select: { ten_vai_tro: true } },
        },
      },
    },
    orderBy: { ten_dang_nhap: "asc" },
  });
  return { success: true as const, data };
}
export async function saveAccount(input: AccountInput, chat?: AdminConfirmation) {
  const session = await getSession();
  if (!session || !canManageAccounts(session))
    return { success: false, message: "Không có quyền quản lý tài khoản." };
  const parsed = AccountSchema.safeParse(input);
  if (!parsed.success)
    return {
      success: false,
      message: parsed.error.issues[0].message,
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  const v = parsed.data;
  if (!v.id && !v.employeeId)
    return {
      success: false,
      message:
        "Chọn nhân sự sở hữu tài khoản. Tài khoản hệ thống hiện có được giữ riêng.",
      fieldErrors: { employeeId: ["Chọn nhân sự sở hữu tài khoản"] },
    };
  const initialPassword =
    v.password || (!v.id ? randomBytes(15).toString("base64url") : undefined);
  const password = initialPassword
    ? await bcrypt.hash(initialPassword, 10)
    : undefined;
  let credentials: { username: string; password: string } | undefined;
  try {
    await db.$transaction(async (tx) => {
      // Serialize account changes per company, including last-administrator checks.
      await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id = ${session.companyId} FOR UPDATE`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(260126, ${session.companyId}::int)`;
      const previous = v.id
        ? await tx.tai_khoan.findFirst({
            where: { id: v.id, company_id: session.companyId },
            select: {
              id: true,
              updated_at: true,
              ten_hien_thi: true,
              ten_dang_nhap: true,
              employee_id: true,
              cho_phep_dang_nhap: true,
              danh_sach_vai_tro: true,
            },
          })
        : null;
      if (chat !== undefined) {
        if (
          !previous ||
          v.password ||
          previous.ten_dang_nhap !== v.username ||
          previous.employee_id !== v.employeeId ||
          previous.ten_hien_thi !== v.displayName ||
          previous.danh_sach_vai_tro.length !== v.roleIds.length ||
          previous.danh_sach_vai_tro.some((r) => !v.roleIds.includes(r.role_id))
        )
          throw Error("Đề xuất chỉ áp dụng cho trạng thái đăng nhập.");
        await confirmAdminCard(
          tx,
          session,
          chat,
          {
            action: "access",
            accountId: previous.id,
            active: v.isActive,
            version: previous.updated_at.toISOString(),
          },
          accountStatusReceipt,
        );
      }
      if (v.id && !previous) throw Error("Không tìm thấy tài khoản.");
      if (v.id === session.userId && !v.isActive)
        throw Error("Không thể tự khóa tài khoản đang sử dụng.");
      const renamed = previous !== null && previous.ten_dang_nhap !== v.username;
      if (previous && previous.ten_dang_nhap !== (v.originalUsername ?? v.username))
        throw Error("Tên đăng nhập vừa thay đổi. Hãy tải lại trang trước khi sửa tiếp.");
      if (previous?.employee_id && !v.employeeId)
        throw Error("Tài khoản cá nhân phải có người sở hữu.");
      if (v.employeeId) {
        const person = await tx.nhan_su.findFirst({
          where: {
            id: v.employeeId,
            company_id: session.companyId,
          },
        });
        if (!person) throw Error("Nhân sự không thuộc công ty.");
        if (v.isActive && person.tinh_trang_lam_viec === "LEFT")
          throw Error("Không thể mở tài khoản của nhân sự đã nghỉ việc.");
      }
      const ids = [...new Set(v.roleIds)];
      if (!v.id && !ids.length)
        ids.push(await defaultRole(tx, session.companyId));
      await assertAssignableRoles(
        tx,
        session,
        ids,
        previous?.danh_sach_vai_tro.map((r) => r.role_id) ?? [],
      );
      const person = v.employeeId
        ? await tx.nhan_su.findFirstOrThrow({
            where: {
              id: v.employeeId,
              company_id: session.companyId,
            },
          })
        : null;
      const generatedUsername = !v.id
        ? await allocateUsername(tx, person!.ho_ten, person!.id)
        : "";
      const data = {
        ten_hien_thi: v.displayName,
        employee_id: v.employeeId,
        cho_phep_dang_nhap: v.isActive,
        ...(password
          ? { mat_khau_bam: password, bat_buoc_doi_mat_khau: true }
          : {}),
      };
      const account = previous
        ? await tx.tai_khoan.update({
            where: { id: previous.id },
            data: {
              ...data,
              ...(renamed ? { ten_dang_nhap: v.username } : {}),
              ...(password || previous.employee_id !== v.employeeId || previous.cho_phep_dang_nhap !== v.isActive
                ? { phien_ban_dang_nhap: { increment: 1 } }
                : {}),
            },
          })
        : await tx.tai_khoan.create({
            data: {
              ...data,
              ten_dang_nhap: v.username || generatedUsername,
              mat_khau_bam: password!,
              company_id: session.companyId,
            },
          });
      if (initialPassword)
        credentials = {
          username: account.ten_dang_nhap,
          password: initialPassword,
        };
      const previousRoles = previous?.danh_sach_vai_tro ?? [];
      const rolesChanged = previousRoles.length !== ids.length ||
        previousRoles.some(r => !ids.includes(r.role_id));
      if (chat === undefined && rolesChanged) {
        await tx.tai_khoan_vai_tro.deleteMany({
          where: { account_id: account.id },
        });
        if (ids.length)
          await tx.tai_khoan_vai_tro.createMany({
            data: ids.map((roleId, i) => ({
              account_id: account.id,
              role_id: roleId,
              la_vai_tro_chinh: i === 0,
            })),
          });
      }
      await ensureAdministrator(tx, session.companyId);
      await tx.nhat_ky_hoat_dong.create({
        data: {
          account_id: session.userId,
          ten_dang_nhap: session.username,
          ho_ten: session.fullName,
          company_id: session.companyId,
          hanh_dong: previous ? "UPDATE" : "CREATE",
          phan_he: "AUTH",
          doi_tuong_id: String(account.id),
          ten_doi_tuong: account.ten_dang_nhap,
          mo_ta: `${previous ? "Cập nhật" : "Tạo"} tài khoản; không thay đổi hồ sơ nhân sự.`,
          ...(renamed && previous ? { du_lieu_cu: { ten_dang_nhap: previous.ten_dang_nhap } } : {}),
          du_lieu_moi: {
            ...(renamed ? { ten_dang_nhap: account.ten_dang_nhap } : {}),
            employee_id: v.employeeId,
            cho_phep_dang_nhap: v.isActive,
            roleIds: ids,
            passwordChanged: Boolean(password),
          },
        },
      });
    });
    revalidatePath("/", "layout");
    revalidatePath("/accounts");
    revalidatePath("/employees");
    return {
      success: true,
      credentials,
      message: chat ? accountStatusReceipt : "Đã lưu tài khoản.",
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const message = "Tên đăng nhập đã tồn tại.";
      return { success: false, message, fieldErrors: { username: [message] } };
    }
    return {
      success: false,
      message:
        error instanceof Prisma.PrismaClientKnownRequestError
          ? "Không thể lưu tài khoản. Vui lòng thử lại."
          : error instanceof Error && error.constructor === Error
            ? error.message
            : "Không thể lưu tài khoản.",
    };
  }
}
