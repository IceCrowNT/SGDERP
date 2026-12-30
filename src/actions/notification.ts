"use server";

import { Prisma, type cong_viec_ho_tro, type LoaiThongBaoCongViec } from "@prisma/client";
import { z } from "zod";
import { formatDeadline } from "@/lib/contract-deadlines";
import { formatCalendarDate } from "@/lib/shared/date";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { actionFailure, ActionError } from "@/lib/shared/action-failure";
import { TASK_EVENTS } from "@/lib/support-task";
import { taskButtons, taskButtonFields, type TaskActor } from "@/lib/support-task-access";
import { CONTRACT_STATUS, type ContractStatus } from "@/lib/contract";
import { submittedVersionName, versionTurnFields } from "@/lib/contract-turns";
import { contractNoticeStatus, filterInbox, notificationAccess, notificationFilter } from "@/lib/notification-access";
import { paymentStatusLabels, type PaymentRequestStatus } from "@/lib/payment-request";
import { WORKFLOW_EVENTS } from "@/lib/workflow-labels";

const names = { select: { id: true, ho_ten: true } } as const;
const notificationErrors = {
  prefix: "TB",
  logName: "notification_failure",
  loadMessage: "Chưa tải được thông báo. Hãy thử tải lại.",
  saveMessage: "Chưa đánh dấu được thông báo. Hãy thử lại.",
};

// Nếu đã đổi tài khoản ở tab khác, không để chuông cũ đọc hoặc sửa thông báo của phiên mới.
function checkNotificationAccount(sessionAccountId: number, expectedAccountId?: number) {
  if (expectedAccountId !== undefined && sessionAccountId !== expectedAccountId)
    throw new ActionError("Phiên hoặc quyền truy cập đã thay đổi. Vui lòng tải lại trang.", "FORBIDDEN");
}

const notificationTaskFields = { ...taskButtonFields, id: true, tieu_de: true, han_hoan_thanh: true } as const;
const contractNoticeFields = {
  bao_cao_doi_chieu: { select: {
    id: true, phien_ban_da_duyet: { select: { so_phien_ban: true } },
  } },
  hop_dong: { select: {
    id:true, ma:true, ten:true, trang_thai:true, so_phien_ban_hien_tai:true, dot_xu_ly:true,
    phien_ban_chot_muc_1: { select: { so_phien_ban: true } },
    danh_sach_luot_xu_ly: {
      where: { OR: [
        versionTurnFields.where,
        { buoc: { in: ["THAM_DINH_LAI","DUYET_DONG_THOI"] }, trang_thai: "DA_XU_LY" },
        { quyet_dinh: { in: ["NHAP_BAN_QUET","DOI_CHIEU","LOI_DOI_CHIEU"] }, trang_thai: "DA_CHUYEN_GIAO" },
      ] },
      orderBy: [{ ket_thuc_luc: "desc" }, { id: "desc" }], select: { ...versionTurnFields.select, buoc:true, dot_xu_ly:true },
    },
  } },
} satisfies Prisma.thong_bao_cong_viecSelect;
function contractNotice(
  id: number,
  h: Prisma.hop_dongGetPayload<typeof contractNoticeFields.hop_dong>,
  report: Prisma.tep_hop_dongGetPayload<typeof contractNoticeFields.bao_cao_doi_chieu> | null,
  access: Awaited<ReturnType<typeof notificationAccess>>,
  now = Date.now(),
) {
  const { scanIds, deadlines } = access;
  const base = {
    id, source: "contract" as const, targetId: h.id, cong_viec_id: null,
    title: h.ma + " · " + h.ten, reportId: report?.id ?? null,
  };
  if (h.trang_thai === "DA_DUNG")
    return { ...base, actionLabel: null, summary: "Hồ sơ hợp đồng đã dừng." };
  if (report) {
    const label = submittedVersionName(h, report.phien_ban_da_duyet?.so_phien_ban);
    return { ...base, actionLabel: null, summary: `Bản quét có sai khác · ${label} · Báo cáo #${report.id} (chỉ xem)` };
  }
  const last = h.danh_sach_luot_xu_ly.find(t => t.buoc !== "THUONG_THAO");
  let actionLabel: string = CONTRACT_STATUS[h.trang_thai as ContractStatus];
  // Kế toán được giao nhập tệp chỉ cần biết khi nào cần quét hoặc quét lại.
  if (h.trang_thai === "CHO_BAN_QUET")
    actionLabel = scanIds.has(h.id) ? "Kế toán giao bạn nhập bản quét" : "Đã ký nháy · Kế toán chờ bản quét";
  if (h.trang_thai === "CHO_LUU_TRU")
    actionLabel = scanIds.has(h.id) ? "Kế toán giao bạn nhập lại bản quét" : "Đã đối chiếu · Kế toán kiểm tra để lưu";
  if (h.trang_thai === "CHO_XAC_NHAN_LAI")
    actionLabel = "Kế toán chờ xác nhận lại sau trao đổi";
  if (last?.dot_xu_ly === h.dot_xu_ly && last.quyet_dinh === "NHAP_BAN_QUET" && !scanIds.has(h.id))
    actionLabel = "Đã nhận bản quét · Chờ kết quả đối chiếu";
  if (last?.dot_xu_ly === h.dot_xu_ly && last.quyet_dinh === "LOI_DOI_CHIEU")
    actionLabel = "Chưa đối chiếu được bản quét · Cần thử lại";
  if (h.trang_thai === "THUONG_THAO") {
    actionLabel = last?.dot_xu_ly !== h.dot_xu_ly ? "Đã duyệt thẩm định · Đến lượt bạn thương thảo"
      : last.quyet_dinh === "YEU_CAU_SUA" ? "Có yêu cầu sửa · Quay lại thương thảo"
      : "Đã thẩm định lại · Tiếp tục thương thảo";
  }
  // Sau khi duyệt thẩm định có thể còn chỉnh sửa chờ xác nhận. Chỉ hồ sơ chi tiết có dữ liệu để phân biệt.
  const label = h.trang_thai === "THUONG_THAO" && h.phien_ban_chot_muc_1?.so_phien_ban === h.so_phien_ban_hien_tai
    ? "Đợt " + h.dot_xu_ly : submittedVersionName(h);
  const deadline = deadlines.get(h.id);
  if (deadline !== undefined) {
    const status = contractNoticeStatus(access, h.id, now);
    const timing = status === "overdue" ? "Quá hạn" : status === "upcoming" ? "Sắp đến hạn" : "";
    actionLabel = (timing ? timing + " · " : "") + actionLabel + " · Hạn " + formatDeadline.format(deadline);
  }
  return { ...base, actionLabel, summary: "Hợp đồng · " + label };
}
const paymentNoticeFields = { de_nghi_ke_toan: { select: { id: true, ma: true, ten_nguoi_lap: true, trang_thai:true } } } as const;

function paymentNotice(id: number, request: { id: number; ma: string; ten_nguoi_lap: string; trang_thai:string }) {
  return {
    id, source: "paymentRequest" as const, targetId: request.id, cong_viec_id: null,
    title: `Đề nghị thanh toán ${request.ma}`, actionLabel: paymentStatusLabels[request.trang_thai as PaymentRequestStatus],
    summary: `Người đề nghị · ${request.ten_nguoi_lap}`,
  };
}

type NoticeWhere = Prisma.thong_bao_cong_viecWhereInput;

const annualNoticeLabels: Partial<Record<LoaiThongBaoCongViec, string>> = {
  KE_HOACH_TRINH_DUYET: "Kế hoạch đã được trình duyệt",
  KE_HOACH_TRA_LAI: "Giám đốc yêu cầu điều chỉnh kế hoạch",
  KE_HOACH_DA_DUYET: "Kế hoạch đã có hiệu lực",
  KE_HOACH_GIAO_VIEC: "Bạn được giao việc từ kế hoạch",
  KE_HOACH_CHO_PHAN_CONG: "Việc kế hoạch chờ phân công",
  KE_HOACH_HOAN_THANH: "Đã hoàn thành việc kế hoạch",
  KE_HOACH_MO_LAI: "Việc kế hoạch được mở lại",
};
const annualNoticeFields = {
  muc_ke_hoach: { select: { id: true, ke_hoach_id: true, tieu_de: true, nguoi_thuc_hien_id: true, han_hoan_thanh: true } },
  ke_hoach_nam: { select: { id: true, tieu_de: true, trang_thai: true } },
} as const;

function annualNotice(row: Prisma.thong_bao_cong_viecGetPayload<{ select: typeof annualNoticeFields & { id: true; loai: true } }>, actionable: boolean) {
  const item = row.muc_ke_hoach;
  const plan = row.ke_hoach_nam;
  if (!item && !plan) return null;
  const target = item ?? plan!;
  const nextAction = item ? (item.nguoi_thuc_hien_id === null ? "Chờ bạn phân công" : "Cập nhật việc kế hoạch")
    : plan?.trang_thai === "CHO_DUYET" ? "Chờ bạn duyệt kế hoạch" : "Điều chỉnh kế hoạch";
  return {
    id: row.id, source: item ? "planItem" as const : "plan" as const, targetId: target.id,
    planHref: item ? `/plans/${item.ke_hoach_id}?item=${item.id}` : `/plans/${target.id}`,
    cong_viec_id: null, title: target.tieu_de, actionLabel: actionable ? nextAction : null,
    summary: annualNoticeLabels[row.loai] ?? "Cập nhật kế hoạch năm",
  };
}

function workflowNextAction(record: {
  trang_thai: string; danh_sach_buoc: { trang_thai: string; buoc_mau: { loai_buoc: string } }[];
}) {
  const step = record.danh_sach_buoc[0];
  if (!step || record.trang_thai !== "IN_PROGRESS") return null;
  if (record.danh_sach_buoc.length > 1) return `${record.danh_sach_buoc.length} bước chờ bạn xử lý`;
  if (step.trang_thai === "BLOCKED") return "Chờ bạn điều phối";
  return step.buoc_mau.loai_buoc === "APPROVAL" ? "Chờ bạn duyệt" : "Chờ bạn thực hiện";
}

export async function getNotificationPulse(afterId: number | null = null, expectedAccountId?: number) {
  const fail = (e: unknown) => actionFailure(e, "load", "getNotificationPulse", notificationErrors);
  if (afterId !== null && !z.number().int().min(0).max(2147483647).safeParse(afterId).success)
    return fail(new ActionError("Mốc thông báo không hợp lệ.", "VALIDATION"));
  const session = await getSession();
  if (!session) return fail(new ActionError("Vui lòng đăng nhập.", "UNAUTHENTICATED"));
  try {
    checkNotificationAccount(session.userId, expectedAccountId);
    return await db.$transaction(async (tx) => {
      const access = await notificationAccess(tx, session);
      const inbox = { ...access.owner, da_doc_luc: null };
      const unread = await tx.thong_bao_cong_viec.aggregate({
        where: inbox,
        _count: true,
        _max: { id: true },
      });
      const cursor = Math.max(afterId ?? 0, unread._max.id ?? 0);
      const badge = { success: true as const, unread: unread._count, cursor };
      if (afterId === null || afterId === cursor)
        return { ...badge, newCount: 0, latest: null };

      // Thông báo cũ có thể vẫn còn sau khi chuyển việc. Chỉ hiện nội dung nếu còn quyền xem.
      const where = {
        ...inbox,
        id: { gt: afterId, lte: cursor },
        AND: [access.visible],
      };
      const [newCount, latest] = await Promise.all([
        tx.thong_bao_cong_viec.count({ where }),
        tx.thong_bao_cong_viec.findFirst({
          where,
          orderBy: { id: "desc" },
          select: {
            id: true, loai: true, ...contractNoticeFields, ...paymentNoticeFields, ...annualNoticeFields, cong_viec: { select: notificationTaskFields }, ho_so: { select: access.workflowFields },
            su_kien: { select: { hanh_dong: true } }, su_kien_quy_trinh: { select: { hanh_dong: true } },
          },
        }),
      ]);
      let notice = null;
      if (latest?.hop_dong) {
        notice = contractNotice(latest.id, latest.hop_dong, latest.bao_cao_doi_chieu, access);
      } else if (latest?.de_nghi_ke_toan) {
        notice = paymentNotice(latest.id, latest.de_nghi_ke_toan);
      } else if (latest && (latest.muc_ke_hoach || latest.ke_hoach_nam)) {
        const pending = await tx.thong_bao_cong_viec.count({ where: { id: latest.id, AND: [access.owner, access.actionable] } });
        notice = annualNotice(latest, pending > 0);
      } else if (latest?.ho_so) {
        notice = { id: latest.id, source: "workflow" as const, targetId: latest.ho_so.id, cong_viec_id: null,
          title: latest.ho_so.tieu_de, actionLabel: workflowNextAction(latest.ho_so),
          summary: latest.su_kien_quy_trinh ? WORKFLOW_EVENTS[latest.su_kien_quy_trinh.hanh_dong] : null };
      } else if (latest?.cong_viec && access.task) {
        notice = { id: latest.id, source: "task" as const, targetId: latest.cong_viec.id, cong_viec_id: latest.cong_viec.id,
          title: latest.cong_viec.tieu_de, actionLabel: notificationNextAction(latest.cong_viec, access.task),
          summary: latest.su_kien ? TASK_EVENTS[latest.su_kien.hanh_dong] : null };
      }
      return { ...badge, newCount, latest: notice };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  } catch (e) {
    return fail(e);
  }
}

function notificationNextAction(task: Pick<cong_viec_ho_tro, keyof typeof taskButtonFields>, actor: TaskActor) {
  const actions = taskButtons(task, actor);
  if (actions.receive) return "Chờ bạn nhận việc";
  if (actions.accept) return "Chờ bạn nghiệm thu";
  if (actions.work) return task.trang_thai === "CAN_BO_SUNG" ? "Chờ bạn bổ sung" : "Bạn đang thực hiện";
  if (actions.assign && (!task.nguoi_duoc_yeu_cau_id || task.trang_thai === "TU_CHOI"))
    return "Chờ bạn phân công";
  return null;
}

export async function getAccountNotifications(
  page = 1, expectedAccountId?: number, filter: z.infer<typeof notificationFilter> = "all", throughId?: number, forChat = false,
) {
  const fail = (e: unknown) => actionFailure(e, "load", "getAccountNotifications", notificationErrors);
  if (!z.number().int().min(1).max(100000).safeParse(page).success ||
      !notificationFilter.safeParse(filter).success || typeof forChat !== "boolean" ||
      !z.number().int().min(0).max(2147483647).optional().safeParse(throughId).success)
    return fail(new ActionError("Bộ lọc thông báo không hợp lệ.", "VALIDATION"));
  const s = await getSession();
  if (!s) return fail(new ActionError("Vui lòng đăng nhập.", "UNAUTHENTICATED"));
  try {
    checkNotificationAccount(s.userId, expectedAccountId);
    return await db.$transaction(async (tx) => {
      const access = await notificationAccess(tx, s);
      // Chat dùng kết nối chung. Loại thông báo PC01 trước khi đếm, phân trang và đọc tiêu đề.
      const owner: NoticeWhere = forChat ? { ...access.owner, hop_dong_id: null } : access.owner;
      const latest = await tx.thong_bao_cong_viec.aggregate({ where: owner, _max: { id: true } });
      // Cố định mốc khi phân trang để thông báo mới không đẩy các dòng sang trang khác.
      const snapshot = Math.min(throughId ?? Infinity, latest._max.id ?? 0);
      const inbox = { ...owner, id: { lte: snapshot } };
      const now = Date.now();
      const filtered = filterInbox(inbox, access, filter, now);
      const [groups, taskCount, workflowCount, itemCount, planCount, paymentCount, contractCount, unread] = await Promise.all([
        tx.thong_bao_cong_viec.groupBy({
          by: ["cong_viec_id", "ho_so_quy_trinh_id", "muc_ke_hoach_id", "ke_hoach_nam_id", "de_nghi_ke_toan_id", "hop_dong_id", "bao_cao_doi_chieu_id"], where: filtered,
          orderBy: { _max: { id: "desc" } }, _max: { id: true }, _count: { _all: true, da_doc_luc: true },
          skip: (page - 1) * 20, take: 20,
        }),
        access.task && tx.cong_viec_ho_tro.count({ where: { danh_sach_thong_bao_cong_viec_viec: { some: filtered } } }),
        access.workflowVisible && tx.ho_so_quy_trinh.count({ where: { danh_sach_thong_bao: { some: filtered } } }),
        access.annual && tx.muc_ke_hoach.count({ where: { danh_sach_thong_bao: { some: filtered } } }),
        access.annual && tx.ke_hoach_nam.count({ where: { danh_sach_thong_bao: { some: filtered } } }),
        access.payment && tx.de_nghi_ke_toan.count({ where: { thong_bao: { some: filtered } } }),
        forChat ? 0 : tx.thong_bao_cong_viec.count({ where: { AND: [filtered, { hop_dong_id: { not: null } }] } }),
        tx.thong_bao_cong_viec.count({ where: { ...inbox, da_doc_luc: null } }),
      ]);
      const [rows, tasks, workflows, actionablePlanRows] = await Promise.all([
        tx.thong_bao_cong_viec.findMany({
          where: { ...owner, id: { in: groups.flatMap(g => g._max.id ?? []) } },
          orderBy: { id: "desc" },
          select: { id: true, cong_viec_id: true, ho_so_quy_trinh_id: true, loai: true, da_doc_luc: true, created_at: true, ...contractNoticeFields, ...paymentNoticeFields, ...annualNoticeFields,
            su_kien: { select: { hanh_dong: true, du_lieu_sau: true, nhan_su_thao_tac: names } },
            su_kien_quy_trinh: { select: { hanh_dong: true, ten_nguoi_thao_tac_luc_do: true } },
          },
        }),
        access.taskVisible ? tx.cong_viec_ho_tro.findMany({
          where: { AND: [access.taskVisible, { id: { in: groups.flatMap(g => g.cong_viec_id ?? []) } }] },
          select: notificationTaskFields,
        }) : [],
        access.workflowVisible ? tx.ho_so_quy_trinh.findMany({
          where: { AND: [access.workflowVisible, { id: { in: groups.flatMap(g => g.ho_so_quy_trinh_id ?? []) } }] },
          select: access.workflowFields,
        }) : [],
        access.annual ? tx.thong_bao_cong_viec.findMany({
          where: { id: { in: groups.filter(g => g.muc_ke_hoach_id || g.ke_hoach_nam_id).flatMap(g => g._max.id ?? []) }, AND: [access.owner, access.actionable] },
          select: { id: true },
        }) : [],
      ]);
      const taskById = new Map(tasks.map(task => [task.id, task]));
      const workflowById = new Map(workflows.map(record => [record.id, record]));
      const unreadByLatest = new Map(groups.map(g => [g._max.id, g._count._all - g._count.da_doc_luc]));
      return {
        success: true as const, unread, total: (taskCount ?? 0) + (workflowCount ?? 0) + (itemCount ?? 0) + (planCount ?? 0) + (paymentCount ?? 0) + contractCount, throughId: snapshot,
        rows: rows.map(({ su_kien, su_kien_quy_trinh, muc_ke_hoach, ke_hoach_nam, hop_dong, bao_cao_doi_chieu, de_nghi_ke_toan, ...row }) => {
          const unreadCount = unreadByLatest.get(row.id) ?? 0;
          if (hop_dong) return { ...row, ...contractNotice(row.id, hop_dong, bao_cao_doi_chieu, access, now), unreadCount };
          if (de_nghi_ke_toan) return { ...row, ...paymentNotice(row.id, de_nghi_ke_toan), unreadCount };
          const planNotice = annualNotice({ ...row, muc_ke_hoach, ke_hoach_nam }, actionablePlanRows.some(n => n.id === row.id));
          if (planNotice) return { ...row, ...planNotice, unreadCount,
            dueLabel: !forChat && planNotice.actionLabel && muc_ke_hoach?.han_hoan_thanh
              ? formatCalendarDate(muc_ke_hoach.han_hoan_thanh) : null };
          if (row.ho_so_quy_trinh_id !== null) {
            const record = workflowById.get(row.ho_so_quy_trinh_id);
            return {
              ...row, source: "workflow" as const, targetId: row.ho_so_quy_trinh_id, unreadCount,
              title: record?.tieu_de ?? null, actionLabel: record ? workflowNextAction(record) : null,
              summary: record && su_kien_quy_trinh
                ? `${su_kien_quy_trinh.ten_nguoi_thao_tac_luc_do} · ${WORKFLOW_EVENTS[su_kien_quy_trinh.hanh_dong] ?? "Cập nhật quy trình"}`
                : null,
            };
          }
          const targetId = row.cong_viec_id!; // DB chỉ cho phép một nguồn trên mỗi thông báo.
          const task = taskById.get(targetId);
          const after = su_kien?.du_lieu_sau;
          const handed = after && typeof after === "object" && !Array.isArray(after) && after.ban_giao === true;
          return {
            ...row, source: "task" as const, targetId, unreadCount,
            title: task?.tieu_de ?? null, actionLabel: task && access.task ? notificationNextAction(task, access.task) : null,
            dueLabel: !forChat && task?.han_hoan_thanh && ["CHO_NHAN", "DANG_THUC_HIEN", "CAN_BO_SUNG"].includes(task.trang_thai)
              ? formatDeadline.format(task.han_hoan_thanh) : null,
            summary: task && su_kien
              ? `${su_kien.nhan_su_thao_tac.ho_ten} · ${handed ? "Bàn giao công việc" : TASK_EVENTS[su_kien.hanh_dong]}`
              : null,
          };
        }),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  } catch (e) {
    return fail(e);
  }
}
export async function markNotificationRead(
  id: number, expectedAccountId?: number, scope: "one" | "task" | "inbox" = "one",
) {
  const fail = (e: unknown) => actionFailure(e, "save", "markNotificationRead", notificationErrors);
  const s = await getSession();
  if (!s) return fail(new ActionError("Vui lòng đăng nhập.", "UNAUTHENTICATED"));
  if (!z.number().int().positive().max(2147483647).safeParse(id).success ||
      !z.enum(["one", "task", "inbox"]).safeParse(scope).success)
    return fail(new ActionError("Thông báo không hợp lệ.", "VALIDATION"));
  try {
    checkNotificationAccount(s.userId, expectedAccountId);
    await db.$transaction(async (tx) => {
      const { owner } = await notificationAccess(tx, s, true);
      const boundary = await tx.thong_bao_cong_viec.findFirst({
        where: { ...owner, id }, select: { cong_viec_id: true, ho_so_quy_trinh_id: true, muc_ke_hoach_id: true, ke_hoach_nam_id: true, de_nghi_ke_toan_id: true, hop_dong_id: true, bao_cao_doi_chieu_id: true },
      });
      if (!boundary) return;
      // Giá trị "task" cũ đại diện cho cả nhóm cùng hồ sơ, kể cả hồ sơ ngoài Công việc.
      await tx.thong_bao_cong_viec.updateMany({
        where: {
          ...owner, da_doc_luc: null, id: scope === "one" ? id : { lte: id },
          ...(scope === "task" && boundary),
        },
        data: { da_doc_luc: new Date() },
      });
    });
    return { success: true as const };
  } catch (e) {
    return fail(e);
  }
}
