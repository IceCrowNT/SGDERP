"use server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  adminCard,
  type AdminConfirmation,
} from "@/lib/ai-admin-extension-confirmation";
import { actionModules, adminInput } from "@/lib/ai-admin-extension";
import { getAccounts, saveAccount } from "./account";
import { getRoles, saveRole, assignAccountRoles } from "./role";
import { ROLE_MODULES } from "@/lib/role-catalog";
import { RoleSchema } from "@/lib/validations/role";

export async function confirmAdminExtension(input: AdminConfirmation) {
  try {
    const session = await getSession();
    if (!session) return { success: false, message: "Vui lòng đăng nhập lại." };
    const { meta, data } = await db.$transaction((tx) =>
      adminCard(tx, session, input),
    );
    if (meta.extensionResult)
      return { success: true, message: meta.extensionResult.message };
    if (data.action === "access") {
      const p = adminInput.account.parse({
        accountId: data.accountId,
        active: data.active,
      });
      const r = await getAccounts(),
        a = r.success && r.data.find((a) => a.id === p.accountId);
      if (!a)
        return {
          success: false,
          message: "Không tìm thấy tài khoản trong phạm vi quản trị.",
        };
      const result = await saveAccount(
        {
          id: a.id,
          username: a.ten_dang_nhap,
          displayName: a.ten_hien_thi,
          employeeId: a.employee_id,
          password: "",
          roleIds: a.danh_sach_vai_tro.map((v) => v.role_id),
          isActive: p.active,
        },
        input,
      );
      return { success: result.success, message: result.message };
    }
    if (data.action === "assign") {
      const p = adminInput.roles.parse({
        accountId: data.accountId,
        roleIds: data.roleIds,
      });
      return assignAccountRoles({ ...p, version: data.version }, input);
    }
    if (data.action === "grant" || data.action === "roleAction") {
      const p =
        data.action === "roleAction"
          ? adminInput.operation.parse({
              roleId: data.roleId,
              module: data.module,
              permission: data.permission,
              enabled: data.enabled,
            })
          : adminInput.grant.parse({
              roleId: data.roleId,
              module: data.module,
              level: data.level,
            });
      const r = await getRoles(),
        role = r.success && r.roles.find((role) => role.id === p.roleId);
      if (!role || role.version !== data.version)
        return {
          success: false,
          message: "Vai trò đã thay đổi, hãy lập lại đề xuất.",
        };
      const permissions = Object.fromEntries(
        ROLE_MODULES.map((module) => [
          module.code,
          "level" in p && module.code === p.module
            ? p.level
            : (role.permissions[module.code] ?? "NONE"),
        ]),
      );
      const actions: Record<string, string[]> = {};
      if ("permission" in p) {
        const field = actionModules[p.module].field;
        const next = new Set<string>(role[field]);
        if (p.enabled) next.add(p.permission);
        else next.delete(p.permission);
        actions[field] = [...next];
      }
      const result = await saveRole(
        RoleSchema.parse({
          id: role.id,
          code: role.code,
          name: role.name,
          description: role.description,
          version: role.version,
          permissions,
          ...actions,
        }),
        input,
      );
      return { success: result.success, message: result.message };
    }
    return { success: false, message: "Dùng biểu mẫu cấu hình để xác nhận." };
  } catch {
    return {
      success: false,
      message:
        "Chưa xác nhận được đề xuất. Kiểm tra quyền và mở lại hội thoại.",
    };
  }
}
