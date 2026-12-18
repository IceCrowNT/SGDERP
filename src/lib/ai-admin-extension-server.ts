import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { db } from "./db";
import { actionModules, adminInput, canUse } from "./ai-admin-extension";
import { currentAccountActor } from "./rbac-server";
import {
  aiActions,
  annualPlanActions,
  contractActions,
  workflowActions,
  permissionLevels,
  ROLE_MODULES,
  LEVEL_LABELS,
} from "./role-catalog";
import { taskActions } from "./support-task";
import { notificationAccess } from "./notification-access";
import { getTaskNotifications } from "@/actions/support-task";
import { getAuditLogs } from "./audit";
import { getAiGovernance } from "@/actions/ai-governance";
import { AI_JOB_LABELS } from "./validations/ai-governance";
import {
  annualNotificationHref,
  taskNotificationHref,
  workflowDetailHref,
} from "./task-navigation";
import type {
  ExtensionContext,
  ExtensionCard,
  ExtensionResponse,
} from "./ai-extension";
import type { ChatTrace } from "./ai-chat";

const denied = "Bạn chưa có quyền thực hiện thao tác quản trị này.";
export async function execute(
  name: string,
  input: unknown,
  ctx: ExtensionContext,
): Promise<ExtensionResponse> {
  const { session: s } = ctx;
  if (!canUse(s, ctx.job, name)) throw Error(denied);
  const trace: ChatTrace = { tool: name, filters: {}, references: [] };
  const card = (
    title: string,
    data: ExtensionCard["data"],
    output: unknown = { awaitingConfirmation: true },
  ): ExtensionResponse => ({
    trace,
    card: { domain: "admin", title, data },
    output,
  });
  const scope = { company_id: s.companyId };
  if (name === "list_my_notifications") {
    const p = adminInput.notice.parse(input),
      notices = await getTaskNotifications(p.page, s.userId, p.actionable);
    if (!notices.success) throw Error(notices.message);
    const back = `/?desk=ai&aiChat=${ctx.conversationId}`;
    const rows = notices.rows
      .filter((n) => n.title)
      .map((n) => ({
        id: n.id,
        title: n.title!,
        summary: n.summary,
        unread: n.unreadCount,
        href:
          "planHref" in n
            ? annualNotificationHref(n.planHref, back)
            : n.source === "paymentRequest"
              ? `/accounting/requests/${n.targetId}`
              : n.source === "workflow"
                ? workflowDetailHref(n.targetId, back)
                : taskNotificationHref(n.targetId, back),
      }));
    trace.extensionRefs = rows.map((n) => ({ kind: "notification", id: n.id }));
    return rows.length
      ? card(
          "Thông báo của tôi",
          { action: "notifications", rows },
          { rows, page: p.page },
        )
      : { trace, output: { rows: [], page: p.page } };
  }
  if (name === "search_audit_events") {
    const p = adminInput.audit.parse(input),
      data = await getAuditLogs({ ...p, limit: 20 });
    const rows = data.logs.map((r) => ({
      id: r.id,
      at: r.created_at.toISOString(),
      actor: r.ho_ten,
      module: r.phan_he,
      action: r.hanh_dong,
      object: r.doi_tuong_id,
    }));
    trace.extensionRefs = rows.map((r) => ({ kind: "audit", id: r.id }));
    return {
      trace,
      output: { rows, total: data.pagination.total, page: p.page },
    };
  }
  if (name === "search_admin_roles" || name === "search_admin_accounts") {
    const p = adminInput.search.parse(input),
      filter = { contains: p.search, mode: "insensitive" as const },
      pagination = {
        take: 20,
        skip: (p.page - 1) * 20,
        orderBy: { id: "asc" as const },
      };
    const accounts = await db.tai_khoan.findMany({
      where: {
        ...scope,
        OR: [{ ten_hien_thi: filter }, { ten_dang_nhap: filter }],
      },
      select: {
        id: true,
        ten_hien_thi: true,
        ten_dang_nhap: true,
        cho_phep_dang_nhap: true,
      },
      ...pagination,
    });
    const roles =
      name === "search_admin_roles"
        ? await db.vai_tro.findMany({
            where: {
              ...scope,
              OR: [{ ten_vai_tro: filter }, { ma_vai_tro: filter }],
            },
            select: { id: true, ten_vai_tro: true, ma_vai_tro: true },
            ...pagination,
          })
        : [];
    trace.extensionRefs = [
      ...accounts.map((r) => ({ kind: "account", id: r.id })),
      ...roles.map((r) => ({ kind: "role", id: r.id })),
    ];
    return { trace, output: { accounts, roles, page: p.page } };
  }
  if (name === "inspect_ai_configuration") {
    const g = await getAiGovernance();
    if (!g.success) throw Error(g.message);
    const connections = g.connections.map((r) => ({
      id: r.id,
      name: r.name,
      model: r.model,
      enabled: r.enabled,
      isDefault: r.isDefault,
    }));
    trace.extensionRefs = connections.map((r) => ({
      kind: "connection",
      id: r.id,
    }));
    return {
      trace,
      output: {
        connections,
        jobs: g.jobs.map((r) => ({
          job: r.job,
          connectionId: r.connectionId,
          model: r.model,
        })),
      },
    };
  }
  if (name === "prepare_account_access" || name === "prepare_role_assignment") {
    const p =
      name === "prepare_account_access"
        ? adminInput.account.parse(input)
        : adminInput.roles.parse(input);
    const account = await db.tai_khoan.findFirstOrThrow({
      where: { ...scope, id: p.accountId },
      select: {
        id: true,
        ten_hien_thi: true,
        ten_dang_nhap: true,
        cho_phep_dang_nhap: true,
        updated_at: true,
        danh_sach_vai_tro: {
          select: { role_id: true, vai_tro: { select: { ten_vai_tro: true } } },
        },
      },
    });
    const target = `${account.ten_hien_thi} (${account.ten_dang_nhap})`;
    const base = {
      accountId: p.accountId,
      target,
      version: account.updated_at.toISOString(),
    };
    trace.extensionRefs = [{ kind: "account", id: account.id }];
    if ("active" in p) {
      if (!p.active && account.id === s.userId)
        throw Error("Không thể tự khóa tài khoản đang dùng.");
      return card(p.active ? "Mở quyền đăng nhập" : "Khóa đăng nhập", {
        ...base,
        action: "access",
        active: p.active,
        before: account.cho_phep_dang_nhap ? "Được đăng nhập" : "Đã khóa",
        after: p.active ? "Được đăng nhập" : "Đã khóa",
      });
    }
    const ids = Array.from(new Set(p.roleIds));
    const roles = await db.vai_tro.findMany({
      where: { ...scope, id: { in: ids } },
      select: { id: true, ten_vai_tro: true },
    });
    if (roles.length !== ids.length)
      throw Error("Có vai trò không thuộc công ty hiện tại.");
    trace.extensionRefs.push(...roles.map((r) => ({ kind: "role", id: r.id })));
    return card("Cập nhật vai trò tài khoản", {
      ...base,
      action: "assign",
      roleIds: ids,
      before:
        account.danh_sach_vai_tro
          .map((r) => r.vai_tro.ten_vai_tro)
          .join(", ") || "Chưa gán",
      after: roles.map((r) => r.ten_vai_tro).join(", ") || "Gỡ toàn bộ vai trò",
    });
  }
  if (name === "prepare_role_permission") {
    const p = adminInput.grant.parse(input),
      roleModule = ROLE_MODULES.find((m) => m.code === p.module);
    if (
      !roleModule ||
      !(roleModule.levels as readonly string[]).includes(p.level)
    )
      throw Error("Mức quyền không hỗ trợ ở phân hệ này.");
    const role = await db.vai_tro.findFirstOrThrow({
      where: { ...scope, id: p.roleId },
      include: {
        danh_sach_quyen: { include: { quyen: true } },
        _count: { select: { danh_sach_tai_khoan: true } },
      },
    });
    const level =
      permissionLevels(role.danh_sach_quyen.map((r) => r.quyen))[
        roleModule.code
      ] ?? "NONE";
    trace.extensionRefs = [{ kind: "role", id: role.id }];
    if (level === p.level) return { trace, output: { unchanged: true, role: role.ten_vai_tro, level } };
    return card("Cập nhật quyền vai trò", {
      ...p,
      action: "grant",
      target: role.ten_vai_tro + " · " + roleModule.label,
      version: role.updated_at.toISOString(),
      before: LEVEL_LABELS[level],
      after: LEVEL_LABELS[p.level],
      count: role._count.danh_sach_tai_khoan,
    });
  }
  if (name === "prepare_role_action") {
    const p = adminInput.operation.parse(input);
    const spec = actionModules[p.module];
    const role = await db.vai_tro.findFirstOrThrow({
      where: { ...scope, id: p.roleId },
      include: {
        danh_sach_quyen: { include: { quyen: true } },
        _count: { select: { danh_sach_tai_khoan: true } },
      },
    });
    const current = role.danh_sach_quyen.some(
      ({ quyen }) =>
        quyen.phan_he === p.module &&
        quyen.hanh_dong === p.permission &&
        quyen.pham_vi === "ALL",
    );
    trace.extensionRefs = [{ kind: "role", id: role.id }];
    if (current === p.enabled)
      return {
        trace,
        output: {
          unchanged: true,
          role: role.ten_vai_tro,
          permission: p.permission,
          enabled: p.enabled,
        },
      };
    return card("Cập nhật quyền vai trò", {
      ...p,
      action: "roleAction",
      target:
        role.ten_vai_tro +
        " · " +
        spec.label +
        " · " +
        (spec.actions as Record<string, string>)[p.permission],
      version: role.updated_at.toISOString(),
      before: current ? "Được phép" : "Chưa cấp",
      after: p.enabled ? "Được phép" : "Gỡ quyền",
      count: role._count.danh_sach_tai_khoan,
    });
  }
  if (name === "prepare_ai_connection") {
    const p = adminInput.connection.parse(input);
    const row = p.connectionId
      ? await db.ket_noi_ai.findFirstOrThrow({
          where: { ...scope, id: p.connectionId },
          select: { id: true, ten_ket_noi: true },
        })
      : null;
    trace.extensionRefs = row ? [{ kind: "connection", id: row.id }] : [];
    return card(row ? "Chỉnh kết nối OpenAI" : "Thêm kết nối OpenAI", {
      action: "connection",
      connectionId: row?.id ?? null,
      target: row?.ten_ket_noi ?? "Kết nối mới",
    });
  }
  const p = adminInput.job.parse(input);
  if (p.connectionId) {
    const connection = await db.ket_noi_ai.findFirst({
      where: { ...scope, id: p.connectionId, dang_su_dung: true },
      select: { id: true },
    });
    if (!connection) throw Error("Chọn kết nối đang hoạt động trong công ty.");
    trace.extensionRefs = [{ kind: "connection", id: connection.id }];
  }
  return card("Cấu hình tác vụ AI", {
    action: "job",
    ...p,
    target: AI_JOB_LABELS[p.job],
  });
}
export async function assertAccess(
  tx: Prisma.TransactionClient,
  session: SessionUser,
  trace: ChatTrace,
) {
  const actor = await currentAccountActor(tx, session),
    fresh = {
      ...session,
      ...actor,
      taskActions: taskActions(actor.grants),
      annualPlanActions: annualPlanActions(actor.grants),
      contractActions: contractActions(actor.grants),
      aiActions: aiActions(actor.grants),
      workflowActions: workflowActions(actor.grants),
    };
  if (!canUse(fresh, "GENERAL", trace.tool)) throw Error(denied);
  const refs = trace.extensionRefs ?? [];
  for (const kind of new Set(refs.map((r) => r.kind))) {
    const ids = Array.from(
        new Set(refs.filter((r) => r.kind === kind).map((r) => r.id)),
      ),
      where = { company_id: session.companyId, id: { in: ids } };
    let count = 0;
    if (kind === "notification") {
      const access = await notificationAccess(tx, fresh);
      count = await tx.thong_bao_cong_viec.count({
        where: { AND: [where, access.owner, access.visible] },
      });
    } else if (kind === "audit")
      count = await tx.nhat_ky_hoat_dong.count({ where });
    else if (kind === "role") count = await tx.vai_tro.count({ where });
    else if (kind === "connection")
      count = await tx.ket_noi_ai.count({ where });
    else if (kind === "account") count = await tx.tai_khoan.count({ where });
    if (count !== ids.length)
      throw Error("Quyền xem nguồn quản trị trong cuộc chat đã thay đổi.");
  }
}
