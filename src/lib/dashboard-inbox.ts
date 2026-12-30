import type { Prisma, TrangThaiCongViecHoTro } from "@prisma/client";
import type { SessionUser } from "./auth";
import { contractDeskProgress } from "./contract-desk-progress";
import { paymentProgress, taskProgress } from "./desk-progress";
import type { StepProgress } from "./shared/step-progress";
import { workflowProgressCache } from "./workflow-progress";
import { contractScopes, participatedContracts } from "./contract-access";
import { CONTRACT_STATUS, type ContractStatus } from "./contract";
import { db } from "./db";
import { actionableTasks, personalTaskRoles, taskActor, taskButtons, taskButtonFields, taskScope, type TaskActor } from "./support-task-access";
import { TASK_STATUS } from "./support-task";
import { canTask } from "./support-task-permissions";
import { canWorkflow, workflowParticipantScope } from "./workflow-access";
import { WORKFLOW_STATUS } from "./workflow-labels";
import { paymentSopScope, pendingPaymentReview, personalPaymentRequest } from "./payment-request-access";
import { paymentStatusLabels, type PaymentRequestStatus } from "./payment-request";

const DAY = 86_400_000;
const PAGE_SIZE = 10;
const titles = {
  actionable: "Cần tôi xử lý", approve: "Chờ tôi duyệt", following: "Việc khởi tạo", completed: "Việc đã hoàn thành", ended: "Đã kết thúc",
  coordination: "Điều phối", draft: "Bản nháp của tôi",
};
type View = keyof typeof titles;
export const dashboardViews = Object.keys(titles) as [View, ...View[]];
type Scope = { tasks?: Prisma.cong_viec_ho_troWhereInput; flows?: Prisma.ho_so_quy_trinhWhereInput; payments?: Prisma.de_nghi_ke_toanWhereInput };
const taskResults: TrangThaiCongViecHoTro[] = ["HOAN_THANH", "TU_CHOI", "DA_HUY"];
const names = { select: { ho_ten: true } };
export const taskSelect = {
  ...taskButtonFields, id: true, dong_luc: true, tieu_de: true, updated_at: true, han_hoan_thanh: true,
  nguoi_nghiem_thu: names, nguoi_thuc_hien: names, nguoi_duoc_yeu_cau: names,
  phong_ho_tro: { select: { ten_phong_ban: true } },
} satisfies Prisma.cong_viec_ho_troSelect;
export const flowSelect = {
  id: true, ma: true, tieu_de: true, trang_thai: true, updated_at: true,
  danh_sach_buoc: {
    where: { trang_thai: { in: ["PENDING", "BLOCKED"] } },
    orderBy: { id: "asc" },
    select: { trang_thai: true, nguoi_duoc_giao_id: true, nguoi_duoc_giao: names,
      buoc_mau: { select: { ten: true, loai_buoc: true } } },
  },
} satisfies Prisma.ho_so_quy_trinhSelect;
type Ticket = Prisma.cong_viec_ho_troGetPayload<{ select: typeof taskSelect }>;
type Flow = Prisma.ho_so_quy_trinhGetPayload<{ select: typeof flowSelect }>;
type Row = { kind: "task" | "workflow" | "payment" | "contract"; id: number; title: string; code?: string;
  progress?: StepProgress; steps: string[]; updated: number; deadline: number | null; approval?: boolean;
  taskType?: "receive" | "accept" | "supplement" | "execute" };

export function inboxScopes(session: SessionUser, actor: TaskActor | null, cutoff: Date) {
  const scopes: Record<View, Scope> = { actionable: {}, approve: {}, following: {}, completed: {}, ended: {}, coordination: {}, draft: {} };
  const personId = session.employeeId;
  if (personId) {
    const review = pendingPaymentReview(session);
    scopes.following.payments = { company_id: session.companyId, AND: [paymentSopScope],
      tai_khoan_lap_id: session.userId, trang_thai: { notIn: ["NHAP", "DA_DUYET"] } };
    scopes.completed.payments = scopes.ended.payments = { ...personalPaymentRequest(session),
      trang_thai: "DA_DUYET", updated_at: { gte: cutoff } };
    scopes.approve.payments = { AND: [paymentSopScope, review] };
    scopes.actionable.payments = { company_id: session.companyId, AND: [paymentSopScope],
      OR: [review, { tai_khoan_lap_id: session.userId, trang_thai: "BO_SUNG" }] };
  }
  if (actor) {
    const id = actor.person.id;
    const scope = taskScope(actor);
    scopes.actionable.tasks = { AND: [scope, actionableTasks(actor)] };
    scopes.following.tasks = { company_id: session.companyId, nguoi_yeu_cau_id: id, trang_thai: { notIn: taskResults } };
    scopes.ended.tasks = { company_id: session.companyId, OR: personalTaskRoles(id),
      trang_thai: { in: taskResults },
      AND: [{ OR: [{ dong_luc: { gte: cutoff } }, { dong_luc: null, updated_at: { gte: cutoff } }] }] };
    scopes.completed.tasks = { ...scopes.ended.tasks, trang_thai: "HOAN_THANH" };
    if (actor.managed.length) scopes.coordination.tasks = { company_id: session.companyId,
      phong_ho_tro_id: { in: actor.managed }, trang_thai: { in: ["CHO_NHAN", "TU_CHOI"] } };
  }
  if (canWorkflow(session.workflowActions) && personId) {
    const own = { company_id: session.companyId, nguoi_gui_id: personId };
    scopes.following.flows = { ...own, trang_thai: "IN_PROGRESS" };
    scopes.draft.flows = { ...own, trang_thai: "DRAFT" };
    scopes.ended.flows = { company_id: session.companyId, ...workflowParticipantScope(personId),
      trang_thai: { in: ["COMPLETED", "REJECTED", "CANCELLED"] }, thoi_diem_ket_thuc: { gte: cutoff } };
    scopes.completed.flows = { ...scopes.ended.flows, trang_thai: "COMPLETED" };
    const mine = { nguoi_duoc_giao_id: personId, trang_thai: "PENDING" } as const;
    const actions: Prisma.ho_so_quy_trinhWhereInput[] = [];
    if (session.isActiveEmployee && canWorkflow(session.workflowActions, "APPROVE")) {
      const approval = { danh_sach_buoc: { some: { ...mine, buoc_mau: { loai_buoc: "APPROVAL" } } } } as const;
      scopes.approve.flows = { company_id: session.companyId, trang_thai: "IN_PROGRESS", ...approval };
      actions.push(approval);
    }
    if (session.isActiveEmployee && canWorkflow(session.workflowActions, "EXECUTE")) {
      actions.push({ danh_sach_buoc: { some: { ...mine, buoc_mau: { loai_buoc: "TASK" } } } });
    }
    if (actions.length) scopes.actionable.flows = { company_id: session.companyId, trang_thai: "IN_PROGRESS", OR: actions };
  }
  if (canWorkflow(session.workflowActions, "MANAGE")) scopes.coordination.flows = {
    company_id: session.companyId, trang_thai: "IN_PROGRESS", danh_sach_buoc: { some: { trang_thai: "BLOCKED" } },
  };
  return scopes;
}

// Biểu đồ nhóm theo trạng thái của phiếu, để đổi câu chữ hiển thị vẫn đếm đúng.
function ticketType(status: TrangThaiCongViecHoTro): NonNullable<Row["taskType"]> {
  switch (status) {
    case "CHO_NHAN": return "receive";
    case "CHO_NGHIEM_THU": return "accept";
    case "CAN_BO_SUNG": return "supplement";
    default: return "execute";
  }
}

export function ticketStep(t: Ticket, actor: TaskActor, view: View) {
  const actions = taskButtons(t, actor);
  const department = t.phong_ho_tro.ten_phong_ban;
  switch (t.trang_thai) {
    case "TU_CHOI": return view === "coordination" ? `Chờ phân công lại · ${department}` : TASK_STATUS.TU_CHOI;
    case "CHO_NHAN": return actions.receive ? "Tôi cần nhận việc" : t.nguoi_duoc_yeu_cau
      ? `Chờ ${t.nguoi_duoc_yeu_cau.ho_ten} nhận việc` : `Chờ phân công · ${department}`;
    case "CHO_NGHIEM_THU": return actions.accept ? "Tôi cần nghiệm thu" : `Chờ nghiệm thu · ${t.nguoi_nghiem_thu?.ho_ten ?? department}`;
    case "CAN_BO_SUNG": return actions.work ? "Tôi cần bổ sung" : `Chờ bổ sung · ${t.nguoi_thuc_hien?.ho_ten ?? department}`;
    case "DANG_THUC_HIEN": return actions.work ? "Tôi cần thực hiện" : `Đang thực hiện · ${t.nguoi_thuc_hien?.ho_ten ?? department}`;
    default: return TASK_STATUS[t.trang_thai];
  }
}
export function flowSteps(flow: Flow, session: SessionUser, view: View) {
  if (flow.trang_thai !== "IN_PROGRESS") return [WORKFLOW_STATUS[flow.trang_thai]];
  return flow.danh_sach_buoc.flatMap(step => {
    if (step.trang_thai !== "PENDING" && step.trang_thai !== "BLOCKED") return [];
    const approve = step.buoc_mau.loai_buoc === "APPROVAL";
    const blocked = step.trang_thai === "BLOCKED";
    const mine = !blocked && session.isActiveEmployee && step.nguoi_duoc_giao_id === session.employeeId &&
      canWorkflow(session.workflowActions, approve ? "APPROVE" : "EXECUTE");
    if (view === "approve" && (!mine || !approve)) return [];
    if ((view === "actionable" && !mine) || (view === "coordination" && !blocked)) return [];
    const who = blocked ? "Chờ điều phối" : mine ? (approve ? "Tôi cần duyệt" : "Tôi cần thực hiện")
      : `Chờ ${step.nguoi_duoc_giao?.ho_ten ?? "phân công"}`;
    return [`${who} · ${step.buoc_mau.ten}`];
  });
}

export async function getDashboardInbox(session: SessionUser, requested?: string, page?: string, output: "page" | "all" = "page") {
  const all = output === "all";
  const now = Date.now();
  const soon = now + 3 * DAY;
  const actor = session.isActiveEmployee && canTask(session.taskActions) ? await taskActor(db, session) : null;
  const cutoff = new Date(now - 30 * DAY);
  const scopes = inboxScopes(session, actor, cutoff);
  // Chỉ lấy chi tiết lượt hợp đồng cho danh sách đang mở. Các thẻ khác chỉ cần số lượng.
  const contracts = session.isActiveEmployee && session.employeeId ? await db.$transaction(async tx => {
    const access = await contractScopes(tx, session);
    const following = { ...access.mine, trang_thai: { notIn: ["NHAP", "DA_CAT", "DA_HUY", "DA_DUNG", "HOAN_THANH"] } };
    const completed = { ...participatedContracts(session), trang_thai: "HOAN_THANH", hoan_thanh_luc: { gte: cutoff } };
    const approving = { ...access.pending, trang_thai: { in: [
      "CHO_DUYET_KHDT", "CHO_DUYET_BQLDA", "CHO_TRUONG_BO_PHAN", "CHO_TRUONG_PHONG",
      "KE_TOAN_TRUONG", "TRUONG_PHONG_KE_TOAN", "DUYET_DONG_THOI",
    ] } };
    const pending = access.pendingIds.size;
    const closed = await tx.hop_dong.count({ where: completed });
    const counts = {
      actionable: pending, approve: pending ? await tx.hop_dong.count({ where: approving }) : 0,
      following: await tx.hop_dong.count({ where: following }), completed: closed, ended: closed, coordination: 0, draft: 0,
    };
    const where = requested === "following" || requested === "sent" ? following
      : requested === "completed" || requested === "ended" ? completed
      : requested === "approve" && counts.approve ? approving : access.pending;
    const rows = where === access.pending && !pending ? [] : await tx.hop_dong.findMany({ where,
      select: { id: true, ma: true, ten: true, trang_thai: true, updated_at: true, hoan_thanh_luc: true,
        luong_duyet_noi_bo: true, dot_xu_ly: true, so_phien_ban_hien_tai: true,
        danh_sach_luot_xu_ly: { where: { buoc: { in: ["CHO_TRUONG_BO_PHAN", "DUYET_DONG_THOI", "THAM_DINH_LAI"] } },
          select: { buoc: true, vai_tro: true, dot_xu_ly: true, quyet_dinh: true, pham_vi_tham_dinh_lai: true,
            phien_ban: { select: { so_phien_ban: true } } } },
      } });
    return { counts, rows: rows.map(h => ({ ...h, deadline: access.deadlines.get(h.id) ?? null,
      approval: access.pendingIds.has(h.id) && approving.trang_thai.in.includes(h.trang_thai) })) };
  }, { isolationLevel: "RepeatableRead" }) : null;
  const contractCount = (key: View) => contracts?.counts[key] ?? 0;
  const aliases: Record<string, View> = { execute: "actionable", sent: "following", blocked: "coordination" };
  const generalInbox = Boolean(actor || canWorkflow(session.workflowActions));
  const available = generalInbox || Boolean(scopes.actionable.payments) || !!contracts;
  const views = dashboardViews.filter(key => key === "actionable" ||
    Boolean(scopes[key].tasks || scopes[key].flows || scopes[key].payments) || contractCount(key) > 0 ||
    (generalInbox && (key === "following" || key === "ended" || key === "completed")));
  const view = views.find(key => key === requested || key === aliases[requested ?? ""]) ?? "actionable";
  // Đếm chung hai nhóm kết quả theo trạng thái, tránh đọc lại cả ba nguồn cho thẻ hoàn thành.
  const closed = scopes.ended;
  const totals = Promise.all([
    closed.tasks ? db.cong_viec_ho_tro.groupBy({ by: ["trang_thai"], where: closed.tasks, _count: true }) : [],
    closed.flows ? db.ho_so_quy_trinh.groupBy({ by: ["trang_thai"], where: closed.flows, _count: true }) : [],
    closed.payments ? db.de_nghi_ke_toan.count({ where: closed.payments }) : 0,
  ]);
  const filters = await Promise.all(views.map(async key => {
    // Khi lấy đủ mọi dòng, đếm ngay trên kết quả để số trên thẻ khớp với danh sách.
    if (all && key === view) return { key, title: titles[key], count: 0 };
    if (key === "ended" || key === "completed") {
      const [tasks, flows, payments] = await totals;
      const finished = [...tasks, ...flows].filter(row => key === "ended" || row.trang_thai === "HOAN_THANH" || row.trang_thai === "COMPLETED");
      return { key, title: titles[key], count: finished.reduce((n, row) => n + row._count, payments + contractCount(key)) };
    }
    const { tasks, flows, payments } = scopes[key];
    const [tickets, records, requests] = await Promise.all([
      tasks ? db.cong_viec_ho_tro.count({ where: tasks }) : 0,
      flows ? db.ho_so_quy_trinh.count({ where: flows }) : 0,
      payments ? db.de_nghi_ke_toan.count({ where: payments }) : 0,
    ]);
    return { key, title: titles[key], count: tickets + records + requests + contractCount(key) };
  }));
  const selected = filters.find(f => f.key === view)!;
  const pages = Math.max(1, Math.ceil(selected.count / PAGE_SIZE));
  const current = Math.min(pages, Math.max(1, Number.isSafeInteger(Number(page)) ? Number(page) : 1));
  const offset = (current - 1) * PAGE_SIZE;
  const scope = scopes[view];
  const recent = [{ updated_at: "desc" }, { id: "desc" }] as const;
  // Khi trộn nhiều nguồn mới cần đọc từ đầu đến trang đang xem rồi sắp xếp chung.
  const mixed = Object.keys(scope).length > 1 || contractCount(view) > 0;
  const window: { skip?: number; take?: number } = all ? {} : {
    skip: mixed ? 0 : offset, take: mixed ? offset + PAGE_SIZE : PAGE_SIZE,
  };
  const priority = view === "actionable";
  const urgent = { han_hoan_thanh: { lte: new Date(soon) } };
  // Khi phân trang, tách phiếu sắp đến hạn để không đẩy hồ sơ chưa có hạn xuống cuối.
  const split = !all && priority && !!scope.tasks;
  const ticketWindow = split ? { take: offset + PAGE_SIZE } : window;
  const [due, tickets, flows, payments] = await Promise.all([
    scope.tasks && split ? db.cong_viec_ho_tro.findMany({ where: { AND: [scope.tasks, urgent] }, select: taskSelect,
      orderBy: [{ han_hoan_thanh: "asc" }, ...recent], ...ticketWindow }) : [],
    scope.tasks ? db.cong_viec_ho_tro.findMany({ where: split ? { AND: [scope.tasks, { OR: [
      { han_hoan_thanh: null }, { han_hoan_thanh: { gt: new Date(soon) } },
    ] }] } : scope.tasks, select: taskSelect, orderBy: [...recent], ...ticketWindow }) : [],
    scope.flows ? db.ho_so_quy_trinh.findMany({ where: scope.flows, select: {
      ...flowSelect, thoi_diem_ket_thuc: true, mau_quy_trinh_id: true, mau: { select: { so_do: true } },
      danh_sach_buoc: { orderBy: flowSelect.danh_sach_buoc.orderBy, select: {
        ...flowSelect.danh_sach_buoc.select, buoc_mau: { select: { ten: true, loai_buoc: true, thu_tu: true } },
      } },
    }, orderBy: [...recent], ...window }) : [],
    scope.payments ? db.de_nghi_ke_toan.findMany({ where: scope.payments, orderBy: [...recent], ...window,
      select: { id: true, ma: true, noi_dung: true, ten_nguoi_lap: true, trang_thai: true, updated_at: true,
        lan_trinh: true, lich_su_duyet: { where: { buoc: "GIAM_DOC_TAI_CHINH", quyet_dinh: "APPROVE" }, select: { lan_trinh: true } } } }) : [],
  ]);
  const flowProgress = workflowProgressCache();
  const contractRows = contractCount(view) ? contracts!.rows : [];
  const rows: Row[] = [
    ...contractRows.map((h): Row => ({ kind: "contract", id: h.id, code: h.ma, title: h.ten,
      ...(all && { approval: h.approval, progress: contractDeskProgress(h) }),
      steps: [CONTRACT_STATUS[h.trang_thai as ContractStatus]], deadline: h.deadline, updated: +(h.hoan_thanh_luc ?? h.updated_at) })),
    ...[...due, ...tickets].map((t): Row => ({ kind: "task", id: t.id, title: t.tieu_de,
      ...(all && { approval: false, progress: taskProgress(t.trang_thai, t.che_do_nghiem_thu), taskType: ticketType(t.trang_thai) }),
      steps: [ticketStep(t, actor!, view)], deadline: t.han_hoan_thanh?.getTime() ?? null, updated: +(t.dong_luc ?? t.updated_at) })),
    ...payments.map((p): Row => ({ kind: "payment", id: p.id, code: p.ma,
      ...(all && { approval: (view === "approve" || view === "actionable") && p.trang_thai !== "BO_SUNG",
        progress: paymentProgress(p.trang_thai as PaymentRequestStatus, p.lan_trinh, p.lich_su_duyet) }),
      title: p.noi_dung.trim() || `Đề nghị thanh toán của ${p.ten_nguoi_lap}`,
      steps: [paymentStatusLabels[p.trang_thai as PaymentRequestStatus]], deadline: null, updated: +p.updated_at })),
    ...flows.map((f): Row => ({ kind: "workflow", id: f.id, title: f.tieu_de, code: f.ma,
      // Một hồ sơ có thể có nhiều nhánh song song. Chỉ cần một nhánh đến lượt mình duyệt.
      ...(all && { progress: flowProgress(f), approval: f.trang_thai === "IN_PROGRESS" && flowSteps(f, session, "approve").length > 0 }),
      steps: flowSteps(f, session, view), deadline: null, updated: +(f.thoi_diem_ket_thuc ?? f.updated_at) })),
  ];
  const rank = (row: Row) => priority && row.deadline !== null && row.deadline <= soon ? row.deadline : Infinity;
  rows.sort((a, b) => rank(a) - rank(b) || b.updated - a.updated || a.kind.localeCompare(b.kind) || b.id - a.id);
  const start = mixed || split ? offset : 0;
  if (all) selected.count = rows.length;
  return { filters, view, current, pages, total: selected.count, rows: all ? rows : rows.slice(start, start + PAGE_SIZE), available, now,
    canCreate: !!actor && canTask(actor.actions, "CREATE"), workflow: canWorkflow(session.workflowActions) };
}
export type DashboardInbox = Awaited<ReturnType<typeof getDashboardInbox>>;
