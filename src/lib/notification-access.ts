import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { todayVietnam } from "./shared/date";
import { contractScopes } from "./contract-access";
import { differenceNoticeScope } from "./contract-notices";
import { hasPermission, type SessionUser } from "./auth";
import { pendingPaymentReview, readablePaymentRequest } from "./payment-request-access";
import { annualNoticeScope } from "./annual-plan-access";
import { canAnnualPlan } from "./role-catalog";
import { canWorkflow, workflowActor, workflowRecordScope } from "./workflow-access";
import { canTask } from "./support-task-permissions";
import { actionableTasks, taskActor, taskScope, type TaskActor } from "./support-task-access";
type NoticeWhere = Prisma.thong_bao_cong_viecWhereInput;
type TaskWhere = Prisma.cong_viec_ho_troWhereInput;

// Giữ bộ lọc boolean cho các nơi cần lấy toàn bộ việc đang chờ, kể cả chat.
export const notificationFilter = z.union([z.enum(["all", "new", "upcoming", "overdue"]), z.boolean()]);
type InboxFilter = z.infer<typeof notificationFilter>;
type Access = Awaited<ReturnType<typeof notificationAccess>>;

export function contractNoticeStatus(access: Pick<Access, "deadlines" | "reminders">, id: number, now: number) {
  const due = access.deadlines.get(id);
  if (due === undefined) return "new";
  if (now > due) return "overdue";
  const reminder = access.reminders.get(id);
  return reminder !== undefined && now >= reminder ? "upcoming" : "new";
}

const activeTicket = { trang_thai: { in: ["CHO_NHAN", "DANG_THUC_HIEN", "CAN_BO_SUNG"] } } satisfies TaskWhere;

// Phân loại trên tập đã kiểm quyền, trước khi gộp, đếm và phân trang.
export function filterInbox(inbox: NoticeWhere, access: Access, filter: InboxFilter, now: number): NoticeWhere {
  if (filter === false || filter === "all") return inbox;
  if (filter === true) return { AND: [inbox, access.actionable] };
  const ids = [...access.pendingIds].filter(id => contractNoticeStatus(access, id, now) === filter);
  const sources: NoticeWhere[] = [{ hop_dong_id: { in: ids }, bao_cao_doi_chieu_id: null }];
  // Chỉ Hợp đồng có mốc nhắc sớm. Hạn thanh toán không phải hạn duyệt ĐNTT.
  if (filter === "new") sources.push({ hop_dong_id: null, cong_viec_id: null, muc_ke_hoach_id: null });
  if (access.task && filter !== "upcoming") {
    const due = new Date(now);
    // Hạn hoàn thành phiếu không áp dụng cho bước nghiệm thu hoặc phân công lại sau từ chối.
    sources.push({ cong_viec: filter === "overdue"
      ? { ...activeTicket, han_hoan_thanh: { lt: due } }
      : { OR: [{ han_hoan_thanh: null }, { han_hoan_thanh: { gte: due } }, { NOT: activeTicket }] } });
  }
  if (access.annual && filter !== "upcoming") {
    // Cột DATE có hiệu lực đến hết ngày Việt Nam.
    const today = new Date(todayVietnam(new Date(now)));
    sources.push({ muc_ke_hoach: filter === "overdue"
      ? { han_hoan_thanh: { lt: today } }
      : { OR: [{ han_hoan_thanh: null }, { han_hoan_thanh: { gte: today } }] } });
  }
  return { AND: [inbox, access.actionable, { OR: sources }] };
}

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

  // Chỉ lượt hiện hành vào các nhóm việc. Báo cáo sai khác chỉ nằm trong Tất cả.
  const { pendingIds, scanIds, deadlines, reminders } = await contractScopes(tx, session);
  const contract: NoticeWhere = { hop_dong_id: { in: [...pendingIds] }, bao_cao_doi_chieu_id: null };
  const reports = differenceNoticeScope(session);
  // Chỉ thông báo kết quả cho đúng tài khoản và nhân sự vừa mất lượt đích danh.
  const stopped: NoticeWhere = { hop_dong: {
    company_id: session.companyId, trang_thai: "DA_DUNG",
    danh_sach_luot_xu_ly: { some: {
      tai_khoan_nhan_id: session.userId, nhan_su_nhan_id: session.employeeId ?? -1,
      trang_thai: "DA_HUY", quyet_dinh: "KET_THUC_LUOT",
    } },
  } };
  const owner: NoticeWhere = {
    company_id: session.companyId,
    tai_khoan_nhan_id: session.userId,
    OR: [
      contract, reports, stopped,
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

  // Xét bước và quyền hiện hành khi người dùng mở chuông.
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
    contract, reports, stopped,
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
  return { owner, pendingIds, scanIds, deadlines, reminders, task, taskVisible, workflowVisible, workflowFields, annual, payment, visible, actionable };
}

