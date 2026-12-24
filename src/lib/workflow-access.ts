import type { Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import {
  canWorkflow,
  workflowActions,
  type WorkflowAction,
} from "@/lib/role-catalog";
export { canWorkflow } from "@/lib/role-catalog";
export async function lockWorkflowChanges(tx: Prisma.TransactionClient, session: SessionUser) {
  // Khóa theo cùng thứ tự với thao tác cập nhật nhân sự, quyền và các bước của hồ sơ.
  await tx.$queryRaw`SELECT id FROM chung.cong_ty WHERE id=${session.companyId} FOR UPDATE`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(260126, ${session.companyId}::int)`;
}
export function canDesignWorkflowTemplates(permissions: SessionUser["permissions"], actions?: WorkflowAction[]) {
  return permissions.ACCOUNTS === "MANAGE" && permissions.ROLES === "MANAGE" && canWorkflow(actions, "MANAGE");
}

export async function workflowActor(
  tx: Prisma.TransactionClient,
  session: SessionUser,
  action: WorkflowAction,
) {
  const account = await tx.tai_khoan.findFirst({
    where: { id: session.userId, company_id: session.companyId },
    include: {
      nhan_su: true,
      danh_sach_vai_tro: {
        include: {
          vai_tro: {
            include: { danh_sach_quyen: { include: { quyen: true } } },
          },
        },
      },
    },
  });
  const actions = workflowActions(
    account?.danh_sach_vai_tro
      .filter((r) => r.vai_tro.company_id === session.companyId)
      .flatMap((r) => r.vai_tro.danh_sach_quyen.map((p) => p.quyen)) ?? [],
  );
  if (
    !account?.cho_phep_dang_nhap ||
    account.bat_buoc_doi_mat_khau ||
    account.phien_ban_dang_nhap !== session.sessionVersion ||
    account.nhan_su?.tinh_trang_lam_viec === "LEFT" ||
    !canWorkflow(actions, action)
  )
    throw Error(
      "Không có quyền thao tác quy trình hoặc phiên đã hết hiệu lực.",
    );
  return { account, actions };
}
export function workflowParticipantScope(personId: number): Prisma.ho_so_quy_trinhWhereInput {
  return {
    OR: [
      { nguoi_gui_id: personId },
      {
        danh_sach_buoc: {
          some: { nguoi_duoc_giao_id: personId },
        },
      },
      {
        // Returning to a node can replace its current assignee. The person who acted retains read access.
        danh_sach_lich_su: {
          some: {
            nhan_su_thao_tac_id: personId,
            buoc_xu_ly_quy_trinh_id: { not: null },
            hanh_dong: "EDGE_FOLLOWED",
          },
        },
      },
    ],
  };
}
export function workflowRecordScope(session: SessionUser): Prisma.ho_so_quy_trinhWhereInput {
  return {
    company_id: session.companyId,
    ...(canWorkflow(session.workflowActions, "MANAGE") ? {} : workflowParticipantScope(session.employeeId ?? -1)),
  };
}
// MANAGE includes VIEW for workflow records. APPROVE and EXECUTE remain explicit grants
// on the same account, even when that account has more than one role.
export function workflowAccountWhere(companyId: number, action: WorkflowAction): Prisma.tai_khoanWhereInput {
  const grants = [action === "MANAGE" ? ["MANAGE"] : ["VIEW", "MANAGE"]];
  if (action !== "VIEW" && action !== "MANAGE") grants.push([action]);
  return {
    company_id: companyId,
    cho_phep_dang_nhap: true,
    AND: grants.map(actions => ({
      danh_sach_vai_tro: {
        some: { vai_tro: {
          company_id: companyId,
          danh_sach_quyen: {
            some: { quyen: { phan_he: "WORKFLOW", pham_vi: "ALL", hanh_dong: { in: actions } } },
          },
        } },
      },
    })),
  };
}
// Eligibility needs VIEW + the step action on one active account, never their union across accounts.
export async function assigneeIssue(
  tx: Prisma.TransactionClient,
  companyId: number,
  employeeId: number | null,
  kind: "APPROVAL" | "TASK",
  expectedDepartmentId?: number | null,
): Promise<string | null> {
  if (!employeeId) return "Chưa chọn người xử lý/người phụ trách phòng.";
  const person = await tx.nhan_su.findFirst({
    where: { id: employeeId, company_id: companyId },
    select: {
      tinh_trang_lam_viec: true, department_id: true,
      danh_sach_tai_khoan: {
        where: workflowAccountWhere(companyId, kind === "APPROVAL" ? "APPROVE" : "EXECUTE"),
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!person || person.tinh_trang_lam_viec !== "ACTIVE")
    return "Người xử lý không còn ở trạng thái đang làm việc.";
  // null là lựa chọn nhân sự chưa gắn phòng. undefined dành cho mẫu phân công sẵn.
  if (expectedDepartmentId !== undefined && person.department_id !== expectedDepartmentId)
    return "Nhân sự không thuộc phòng đã chọn.";
  return person.danh_sach_tai_khoan.length
    ? null
    : "Người xử lý chưa có tài khoản đang mở đủ quyền xem và xử lý bước này.";
}
