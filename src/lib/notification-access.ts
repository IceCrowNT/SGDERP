import type { Prisma } from "@prisma/client";
import { contractScopes } from "./contract-access";
import { hasPermission, type SessionUser } from "./auth";
import { pendingPaymentReview, readablePaymentRequest } from "./payment-request-access";
import { annualNoticeScope } from "./annual-plan-access";
import { canAnnualPlan } from "./role-catalog";
import { canWorkflow, workflowActor, workflowRecordScope } from "./workflow-access";
import { canTask } from "./support-task-permissions";
import { actionableTasks, taskActor, taskScope, type TaskActor } from "./support-task-access";
type NoticeWhere = Prisma.thong_bao_cong_viecWhereInput;
type TaskWhere = Prisma.cong_viec_ho_troWhereInput;

function pendingNotificationTasks(actor: TaskActor): TaskWhere {
  const personal = actionableTasks(actor);
  if (!actor.managed.length) return personal;
  return {
    OR: [
      personal,
      {
        phong_ho_tro_id: { in: actor.managed },
        OR: [
          { trang_thai: "CHO_NHAN", nguoi_duoc_yeu_cau_id: null },
          { trang_thai: "TU_CHOI" },
        ],
      },
    ],
  };
}

export async function notificationAccess(tx: Prisma.TransactionClient, session: SessionUser, lock = false) {
  const task = session.isActiveEmployee && canTask(session.taskActions)
    ? await taskActor(tx, session, "VIEW", lock)
    : null;
  const workflow = canWorkflow(session.workflowActions) ? await workflowActor(tx, session, "VIEW") : null;
  const annual = canAnnualPlan(session.annualPlanActions) ? await annualNoticeScope(tx, session) : null;
  // Quyền tiếp nhận cho xem phiếu đã gửi. Cùng điều kiện cho cả số đếm và nội dung chuông.
  const payment: NoticeWhere = {de_nghi_ke_toan:readablePaymentRequest(session)};

  // Một tài khoản có thể nhận lại thông báo ở đợt mới. Chỉ lượt hiện hành cho đúng người mới hiện trên chuông.
  const { pendingIds } = await contractScopes(tx, session);
  const contract: NoticeWhere = { hop_dong_id: { in: [...pendingIds] } };
  const owner: NoticeWhere = {
    company_id: session.companyId,
    tai_khoan_nhan_id: session.userId,
    OR: [
      contract,
      ...(payment ? [payment] : []),
      ...(task ? [{ cong_viec_id: { not: null } }] : []),
      ...(workflow ? [{ ho_so_quy_trinh_id: { not: null } }] : []),
      ...(annual ? [{ muc_ke_hoach: annual.visible }, { ke_hoach_nam: annual.planVisible }] : []),
    ],
  };
  const taskVisible = task ? taskScope(task) : null;
  const workflowVisible = workflow ? workflowRecordScope({
    ...session, employeeId: workflow.account.employee_id, workflowActions: workflow.actions,
  }) : null;

  // Use the current step and current rights when the user opens the bell.
  const steps: Prisma.buoc_xu_ly_quy_trinhWhereInput[] = [];
  if (workflow) {
    if (canWorkflow(workflow.actions, "MANAGE")) steps.push({ trang_thai: "BLOCKED" });
    if (workflow.account.nhan_su?.tinh_trang_lam_viec === "ACTIVE") {
      const assigned = { trang_thai: "PENDING" as const, nguoi_duoc_giao_id: workflow.account.employee_id };
      if (canWorkflow(workflow.actions, "APPROVE")) steps.push({ ...assigned, buoc_mau: { loai_buoc: "APPROVAL" } });
      if (canWorkflow(workflow.actions, "EXECUTE")) steps.push({ ...assigned, buoc_mau: { loai_buoc: "TASK" } });
    }
  }
  const pendingStep: Prisma.buoc_xu_ly_quy_trinhWhereInput = { OR: steps };
  const workflowFields = {
    id: true, tieu_de: true, trang_thai: true,
    danh_sach_buoc: {
      where: pendingStep,
      select: { trang_thai: true, buoc_mau: { select: { loai_buoc: true } } },
    },
  } as const;
  const visible: NoticeWhere = { OR: [
    contract,
    ...(payment ? [payment] : []),
    ...(annual ? [{ muc_ke_hoach: annual.visible }, { ke_hoach_nam: annual.planVisible }] : []),
    ...(taskVisible ? [{ cong_viec: taskVisible }] : []),
    ...(workflowVisible ? [{ ho_so: workflowVisible }] : []),
  ] };
  const actionable: NoticeWhere = { OR: [
    contract,
    {de_nghi_ke_toan:{OR:[pendingPaymentReview(session),{tai_khoan_lap_id:session.userId,trang_thai:"BO_SUNG"},
      ...(hasPermission(session,"ACCOUNTING_REQUEST")?[{trang_thai:"CHO_KIEM_TRA"}]:[])]}},
    ...(annual ? [{ muc_ke_hoach: annual.actionable }, { ke_hoach_nam: annual.planActionable }] : []),
    ...(task && taskVisible ? [{ cong_viec: { AND: [taskVisible, pendingNotificationTasks(task)] } }] : []),
    ...(workflowVisible ? [{ ho_so: { AND: [workflowVisible, {
      trang_thai: "IN_PROGRESS" as const, danh_sach_buoc: { some: pendingStep },
    }] } }] : []),
  ] };
  return { owner, pendingIds, task, taskVisible, workflowVisible, workflowFields, annual, payment, visible, actionable };
}

