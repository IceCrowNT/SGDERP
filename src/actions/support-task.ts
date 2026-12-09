"use server";
import { createHash, randomUUID } from "node:crypto";
import {
  Prisma,
  type cong_viec_ho_tro,
  type HanhDongCongViec,
  type LoaiThongBaoCongViec,
} from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { pendingPaymentReview, readablePaymentRequest } from "@/lib/payment-request-access";
import { paymentStatusLabels, type PaymentRequestStatus } from "@/lib/payment-request";
import { annualNoticeScope } from "@/lib/annual-plan-access";
import { canAnnualPlan } from "@/lib/role-catalog";
import { getSession, hasPermission, type SessionUser } from "@/lib/auth";
import { canWorkflow, workflowActor, workflowRecordScope } from "@/lib/workflow-access";
import { WORKFLOW_EVENTS } from "@/lib/workflow-labels";
import {
  CreateTaskSchema,
  isTaskPhoto,
  requiredPhotoMessage,
  TaskMutationSchema,
  TaskListSchema,
  TASK_EVENTS,
  DEPARTMENT_LANES,
  canTask,
  type TaskFailure,
  type TaskFailureCode,
} from "@/lib/support-task";
import {
  actionableTasks,
  taskActor,
  taskScope,
  taskButtons,
  taskButtonFields,
  isSelfAssigned,
  eligiblePerson,
  resolveTaskTarget,
  validateTaskCreation,
  accountTaskWhere,
  resolveTaskManager,
  TaskError,
  type TaskActor,
} from "@/lib/support-task-access";
import {
  loadManagerGraph,
  createManagerResolver,
} from "@/lib/employee-manager-resolution";
function failure(
  e: unknown,
  operation: "load" | "save",
  action: string,
  knownCode?: TaskFailureCode,
): TaskFailure {
  if (e instanceof TaskError) {
    // Keep existing business messages intact. Only classify known actor/version failures.
    const code =
      knownCode ??
      (e.message === "Vui lòng đăng nhập."
        ? "UNAUTHENTICATED"
        : e.message.startsWith("Công việc vừa thay đổi.")
          ? "CONFLICT"
          : [
                "Bạn chưa có quyền thực hiện thao tác này.",
                "Phiên hoặc quyền truy cập đã thay đổi. Vui lòng tải lại trang.",
                "Không tìm thấy công việc hoặc không còn quyền.",
                "Không tìm thấy công việc hoặc bạn không còn quyền xem.",
                "Không có quyền tải tệp.",
              ].includes(e.message)
            ? "FORBIDDEN"
            : "BUSINESS_RULE");
    return {
      success: false,
      message: e.message,
      code,
      reference: null,
      recovery:
        code === "UNAUTHENTICATED"
          ? "sign_in"
          : code === "CONFLICT" || code === "FORBIDDEN"
            ? "reload"
            : "none",
    };
  }
  const reference = `CV-${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
  const error =
    e && typeof e === "object"
      ? (e as { code?: unknown; meta?: { code?: unknown } })
      : null;
  const prismaCode =
    typeof error?.code === "string" && /^P\d{4}$/.test(error.code)
      ? error.code
      : null;
  const sqlState =
    typeof error?.meta?.code === "string" &&
    /^[0-9A-Z]{5}$/.test(error.meta.code)
      ? error.meta.code
      : null;
  // Never log the Error object/message: Prisma may include SQL, row values or connection details.
  console.error("support_task_failure", {
    reference,
    action,
    operation,
    prismaCode,
    sqlState,
  });
  return {
    success: false,
    message:
      operation === "load"
        ? "Chưa tải được dữ liệu công việc. Hãy thử tải lại."
        : "Chưa xác nhận được việc lưu công việc. Hãy giữ nội dung đang nhập và thử lại thao tác này.",
    code: operation === "load" ? "LOAD_FAILED" : "SAVE_FAILED",
    reference,
    recovery: "retry",
  };
}
function hash(v: unknown) {
  return createHash("sha256").update(JSON.stringify(v)).digest("hex");
}
function json(v: unknown): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(v));
}
function refresh(id?: number) {
  revalidatePath("/tasks");
  revalidatePath("/tasks/overview");
  revalidatePath("/tasks/department");
  revalidatePath("/");
  if (id) revalidatePath(`/tasks/${id}`);
}
const names = { select: { id: true, ho_ten: true } } as const;
const taskInclude = {
  nguoi_yeu_cau: names,
  nguoi_duoc_yeu_cau: names,
  nguoi_thuc_hien: names,
  nguoi_nghiem_thu: names,
  quan_ly_nguoi_yeu_cau: names,
  quan_ly_ben_ho_tro: names,
  phong_ho_tro: { select: { id: true, ten_phong_ban: true } },
} as const;
// All writes use the same company/RBAC lock before the task row and event.
export async function getTaskOptions() {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "load", "getTaskOptions", code);
  const s = await getSession();
  if (!s) return fail(new TaskError("Vui lòng đăng nhập."));
  try {
    return await db.$transaction(async (tx) => {
      const a = await taskActor(tx, s);
      const [people, departments] = await Promise.all([
        tx.nhan_su.findMany({
          where: { company_id: s.companyId, tinh_trang_lam_viec: "ACTIVE" },
          select: {
            id: true,
            ho_ten: true,
            ma_nhan_su: true,
            chuc_vu: true,
            department_id: true,
            quan_ly_truc_tiep_id: true,
            phong_ban: { select: { ten_phong_ban: true, ma_phong_ban: true } },
          },
          orderBy: { ho_ten: "asc" },
        }),
        tx.phong_ban.findMany({
          where: { company_id: s.companyId },
          select: {
            id: true,
            ma_phong_ban: true,
            ten_phong_ban: true,
            nguoi_phu_trach_id: true,
          },
          orderBy: { ten_phong_ban: "asc" },
        }),
      ]);
      const accounts = await tx.tai_khoan.findMany({
        where: accountTaskWhere(s.companyId),
        select: { employee_id: true },
      });
      const [receivers, coordinators, reviewers, graph] = await Promise.all([
        tx.tai_khoan.findMany({
          where: accountTaskWhere(s.companyId, "EXECUTE"),
          select: { employee_id: true },
        }),
        tx.tai_khoan.findMany({
          where: accountTaskWhere(s.companyId, "MANAGE"),
          select: { employee_id: true },
        }),
        tx.tai_khoan.findMany({
          where: accountTaskWhere(s.companyId, "ACCEPT"),
          select: { employee_id: true },
        }),
        loadManagerGraph(tx, s.companyId),
      ]);
      const canReceive = new Set(receivers.map((x) => x.employee_id));
      const canCoordinate = new Set(coordinators.map((x) => x.employee_id));
      const visible = new Set(accounts.map((x) => x.employee_id));
      const canAccept = new Set(reviewers.map((x) => x.employee_id));
      const resolver = createManagerResolver(graph);
      const managerInfo = (id: number) => {
        const r = resolver.resolve(id);
        return {
          managerId: r.managerId,
          managerSource: r.source,
          managerError:
            r.error ||
            (r.managerId && !visible.has(r.managerId)
              ? "Quản lý chưa có tài khoản hoạt động với quyền xem công việc."
              : null),
        };
      };
      return {
        success: true as const,
        me: {
          id: a.person.id,
          name: a.person.ho_ten,
          ...managerInfo(a.person.id),
        },
        actions: a.actions,
        people: people.map((p) => {
          const manager = managerInfo(p.id);
          const unavailableReason = !canReceive.has(p.id)
            ? "Chưa có tài khoản hoạt động với quyền nhận việc."
            : !p.department_id
              ? "Chưa được gắn phòng ban."
              : manager.managerError;
          return {
            id: p.id,
            name: p.ho_ten,
            code: p.ma_nhan_su,
            position: p.chuc_vu ?? "",
            departmentCode: p.phong_ban?.ma_phong_ban ?? "",
            departmentId: p.department_id,
            department: p.phong_ban?.ten_phong_ban ?? "",
            ...manager,
            canAccept: canAccept.has(p.id),
            canView: visible.has(p.id),
            unavailableReason,
            canReceive: !unavailableReason,
          };
        }),
        departments: departments.map((d) => ({
          id: d.id,
          name: d.ten_phong_ban,
          code: d.ma_phong_ban,
          unavailableReason: !d.nguoi_phu_trach_id
            ? "Chưa khai báo người phụ trách phòng."
            : !canCoordinate.has(d.nguoi_phu_trach_id)
              ? "Người phụ trách phòng chưa có tài khoản hoạt động với quyền phân công."
              : !people.some(
                    (p) => p.department_id === d.id && visible.has(p.id),
                  )
                ? "Phòng chưa có thành viên đủ điều kiện nhận thông báo công việc."
                : null,
          managerId: d.nguoi_phu_trach_id,
          canReceive:
            canCoordinate.has(d.nguoi_phu_trach_id) &&
            people.some((p) => p.department_id === d.id && visible.has(p.id)),
          unavailable: people.filter(
            (p) => p.department_id === d.id && !visible.has(p.id),
          ).length,
        })),
      };
    });
  } catch (e) {
    return fail(e);
  }
}
type TaskWhere = Prisma.cong_viec_ho_troWhereInput;
type Lane = keyof typeof DEPARTMENT_LANES;
const departmentLaneWhere: Record<Lane, TaskWhere> = {
  queue: { trang_thai: "CHO_NHAN", loai_dich_nhan: "PHONG_BAN" },
  receive: { trang_thai: "CHO_NHAN", loai_dich_nhan: "CA_NHAN" },
  work: { trang_thai: { in: ["DANG_THUC_HIEN", "CAN_BO_SUNG"] } },
  review: { trang_thai: "CHO_NGHIEM_THU" },
  closed: { trang_thai: { in: ["HOAN_THANH", "DA_HUY", "TU_CHOI"] } },
};

function doingTasks(personId: number): TaskWhere {
  return { ...departmentLaneWhere.work, nguoi_thuc_hien_id: personId };
}

function tasksDueBefore(cutoff: Date): TaskWhere {
  return {
    han_hoan_thanh: { lt: cutoff },
    trang_thai: { in: ["CHO_NHAN", "DANG_THUC_HIEN", "CAN_BO_SUNG"] },
  };
}

function heldWork(person?: number): TaskWhere {
  return { OR: [
    { ...departmentLaneWhere.receive, nguoi_duoc_yeu_cau_id: person ?? { not: null } },
    { ...departmentLaneWhere.work, nguoi_thuc_hien_id: person ?? { not: null } },
  ] };
}

async function departmentBoard(tx: Prisma.TransactionClient, scope: TaskWhere) {
  return Promise.all((Object.keys(DEPARTMENT_LANES) as Lane[]).map(async lane => {
    const where = { AND: [scope, departmentLaneWhere[lane]] };
    const cards = await tx.cong_viec_ho_tro.findMany({
      where, take: 5, orderBy: [{ updated_at: "desc" }, { id: "desc" }],
      select: {
        id: true, tieu_de: true, trang_thai: true, han_hoan_thanh: true,
        nguoi_thuc_hien: names, nguoi_duoc_yeu_cau: names, nguoi_nghiem_thu: names,
        phong_ho_tro: { select: { ten_phong_ban: true } },
      },
    });
    const count = cards.length < 5 ? cards.length : await tx.cong_viec_ho_tro.count({ where });
    return { lane, count, cards };
  }));
}

async function departmentWorkload(tx: Prisma.TransactionClient, companyId: number, scope: TaskWhere, overdue: TaskWhere) {
  const group = (filter: TaskWhere) => tx.cong_viec_ho_tro.groupBy({
    by: ["trang_thai", "nguoi_duoc_yeu_cau_id", "nguoi_thuc_hien_id"],
    where: { AND: [scope, heldWork(), filter] },
    _count: { _all: true },
  });
  const [all, late] = await Promise.all([group({}), group(overdue)]);
  function counts(rows: typeof all) {
    const totals = new Map<number, number>();
    for (const row of rows) {
      const id = row.trang_thai === "CHO_NHAN" ? row.nguoi_duoc_yeu_cau_id : row.nguoi_thuc_hien_id;
      if (id !== null) totals.set(id, (totals.get(id) ?? 0) + row._count._all);
    }
    return totals;
  }
  const totals = counts(all), lateCounts = counts(late);
  const people = await tx.nhan_su.findMany({
    where: { company_id: companyId, id: { in: [...totals.keys()] } }, ...names,
  });
  return people.map(person => ({
    id: person.id, name: person.ho_ten, total: totals.get(person.id)!, late: lateCounts.get(person.id) ?? 0,
  })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "vi") || a.id - b.id);
}

async function personalAttention(tx: Prisma.TransactionClient, actionable: TaskWhere, asOf: Date) {
  const take = 5;
  const dueWithinWeek = new Date(asOf.getTime() + 7 * 24 * 60 * 60 * 1000);
  const select = { id: true, tieu_de: true, trang_thai: true, han_hoan_thanh: true } as const;
  const urgent = await tx.cong_viec_ho_tro.findMany({
    where: { AND: [actionable, tasksDueBefore(dueWithinWeek)] },
    orderBy: [{ han_hoan_thanh: "asc" }, { id: "asc" }], take, select,
  });
  if (urgent.length === take) return urgent;
  const other = await tx.cong_viec_ho_tro.findMany({
    where: { AND: [actionable, { id: { notIn: urgent.map(row => row.id) } }] },
    orderBy: [{ updated_at: "desc" }, { id: "desc" }], take: take - urgent.length, select,
  });
  return [...urgent, ...other];
}

export async function getTaskOverview() {
  const session = await getSession();
  if (!session) return failure(new TaskError("Vui lòng đăng nhập."), "load", "getTaskOverview");
  try {
    return await db.$transaction(async tx => {
      const actor = await taskActor(tx, session);
      const asOf = new Date();
      const scope = taskScope(actor);
      const actionable = { AND: [scope, actionableTasks(actor)] };
      const overdue = tasksDueBefore(asOf);
      const countsByStatus = await tx.cong_viec_ho_tro.groupBy({
        by: ["trang_thai"],
        where: { AND: [actionable, { trang_thai: { in: ["CHO_NHAN", "CHO_NGHIEM_THU"] } }] },
        _count: { _all: true },
      });
      const overdueDoing = await tx.cong_viec_ho_tro.count({
        where: { AND: [scope, doingTasks(actor.person.id), overdue] },
      });
      const attention = await personalAttention(tx, actionable, asOf);
      let department = null;
      if (actor.managed.length > 0) {
        const managed = { AND: [scope, { phong_ho_tro_id: { in: actor.managed } }] };
        const unassigned = await tx.cong_viec_ho_tro.count({ where: { AND: [managed, departmentLaneWhere.queue] } });
        const workload = await departmentWorkload(tx, session.companyId, { AND: [managed, departmentLaneWhere.work] }, overdue);
        department = { unassigned, workload };
      }
      return {
        success: true as const, actions: actor.actions, asOf, department,
        counts: {
          receive: countsByStatus.find(row => row.trang_thai === "CHO_NHAN")?._count._all ?? 0,
          review: countsByStatus.find(row => row.trang_thai === "CHO_NGHIEM_THU")?._count._all ?? 0,
          overdue: overdueDoing,
        },
        attention: attention.map(row => ({
          id: row.id, title: row.tieu_de, status: row.trang_thai, owner: actor.person.ho_ten,
          deadline: row.han_hoan_thanh,
          late: row.trang_thai !== "CHO_NGHIEM_THU" && row.han_hoan_thanh !== null && row.han_hoan_thanh < asOf,
        })),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  } catch (e) {
    return failure(e, "load", "getTaskOverview");
  }
}

export async function getSupportTasks(input: unknown = {}) {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "load", "getSupportTasks", code);
  const parsed = TaskListSchema.safeParse(input);
  if (!parsed.success)
    return fail(new TaskError("Bộ lọc không hợp lệ."), "VALIDATION");
  const s = await getSession();
  if (!s) return fail(new TaskError("Vui lòng đăng nhập."));
  try {
    return await db.$transaction(async (tx) => {
      const a = await taskActor(tx, s),
        f = parsed.data,
        id = a.person.id;
      const tab: Prisma.cong_viec_ho_troWhereInput =
        f.tab === "actionable"
          ? actionableTasks(a)
          : f.tab === "receive"
            ? { trang_thai: "CHO_NHAN", nguoi_duoc_yeu_cau_id: id }
            : f.tab === "doing"
              ? doingTasks(id)
              : f.tab === "waiting"
                ? { nguoi_thuc_hien_id: id, trang_thai: "CHO_NGHIEM_THU" }
                : f.tab === "accept"
                  ? { nguoi_nghiem_thu_id: id, trang_thai: "CHO_NGHIEM_THU" }
                  : f.tab === "requested"
                    ? { nguoi_yeu_cau_id: id }
                    : f.tab === "closed"
                      ? { trang_thai: { in: ["HOAN_THANH", "DA_HUY"] } }
                      : f.tab === "department"
                        ? {
                            phong_ho_tro_id: {
                              in: [
                                ...new Set([
                                  ...a.managed,
                                  ...(a.person.department_id
                                    ? [a.person.department_id]
                                    : []),
                                ]),
                              ],
                            },
                          }
                        : {};
      const isDepartment = f.tab === "department";
      if (!isDepartment && (f.view !== "list" || f.assignee || f.lane || f.managed))
        throw new TaskError("Cách xem này thuộc Việc phòng ban.");
      const managedView = f.managed || f.view === "workload" || Boolean(f.assignee);
      if (managedView && !a.managed.length)
        throw new TaskError("Bạn chưa có quyền thực hiện thao tác này.");
      const asOf = new Date();
      const overdue = tasksDueBefore(asOf);
      const scope: Prisma.cong_viec_ho_troWhereInput = {
        AND: [
          taskScope(a),
          tab,
          ...(f.search
            ? [
                {
                  tieu_de: { contains: f.search, mode: "insensitive" as const },
                },
              ]
            : []),
          ...(f.category !== "ALL" ? [{ hang_muc: f.category }] : []),
          ...(f.overdue ? [overdue] : []),
          ...(f.lane ? [departmentLaneWhere[f.lane]] : []),
          ...(managedView ? [{ phong_ho_tro_id: { in: a.managed } }] : []),
          ...(f.assignee ? [heldWork(f.assignee)] : []),
        ],
      };
      const where: TaskWhere = f.status === "ALL" ? scope : { AND: [scope, { trang_thai: f.status }] };
      const board = f.view === "board" ? await departmentBoard(tx, where) : [];
      const workload = f.view === "workload" ? await departmentWorkload(tx, s.companyId, where, overdue) : [];
      const groups = f.view === "list" ? await tx.cong_viec_ho_tro.groupBy({
        by: ["trang_thai"], where: scope, _count: { _all: true },
      }) : [];
      const statusCounts = groups.map(group => ({ status: group.trang_thai, count: group._count._all }));
      const total = statusCounts.reduce((sum, item) =>
        f.status === "ALL" || f.status === item.status ? sum + item.count : sum, 0);
      const page = Math.min(f.page, Math.max(1, Math.ceil(total / 20)));
      const rows = f.view === "list" ? await tx.cong_viec_ho_tro.findMany({
        where,
        include: taskInclude,
        orderBy: [{ updated_at: "desc" }, { id: "desc" }],
        skip: (page - 1) * 20,
        take: 20,
      }) : [];
      return {
        success: true as const,
        rows, board, workload, statusCounts, asOf, canSeeWorkload: a.managed.length > 0,
        actions: a.actions,
        total,
        page,
        pages: Math.max(1, Math.ceil(total / 20)),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  } catch (e) {
    return fail(e);
  }
}
export async function getSupportTask(id: number, historyPage = 1) {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "load", "getSupportTask", code);
  if (
    !z.number().int().positive().safeParse(id).success ||
    !z.number().int().min(1).max(100000).safeParse(historyPage).success
  )
    return fail(new TaskError("Công việc không hợp lệ."), "VALIDATION");
  const s = await getSession();
  if (!s) return fail(new TaskError("Vui lòng đăng nhập."));
  try {
    return await db.$transaction(async (tx) => {
      const a = await taskActor(tx, s),
        task = await tx.cong_viec_ho_tro.findFirst({
          where: { AND: [taskScope(a), { id }] },
          include: taskInclude,
        });
      if (!task)
        throw new TaskError(
          "Không tìm thấy công việc hoặc bạn không còn quyền xem.",
        );
      const [history, count, files, latestSupplement, departmentAssignment] = await Promise.all([
        tx.lich_su_cong_viec.findMany({
          where: { cong_viec_id: id, company_id: s.companyId },
          select: {
            id: true,
            version: true,
            hanh_dong: true,
            ly_do: true,
            lan_bao_xong: true,
            du_lieu_truoc: true,
            du_lieu_sau: true,
            created_at: true,
            nhan_su_thao_tac: names,
          },
          orderBy: { version: "desc" },
          take: 30,
          skip: (historyPage - 1) * 30,
        }),
        tx.lich_su_cong_viec.count({
          where: { cong_viec_id: id, company_id: s.companyId },
        }),
        tx.tep_cong_viec.findMany({
          where: { cong_viec_id: id, company_id: s.companyId },
          select: {
            id: true,
            ten_goc: true,
            mime_type: true,
            kich_thuoc_byte: true,
            loai_tep: true,
            su_kien_bao_xong_id: true,
            su_kien_bao_xong: { select: { lan_bao_xong: true } },
            tai_khoan_tai_id: true,
            created_at: true,
          },
          orderBy: task.trang_thai === "CHO_NGHIEM_THU"
            ? [{ su_kien_bao_xong: { lan_bao_xong: { sort: "desc", nulls: "last" } } }, { id: "asc" }]
            : { id: "asc" },
        }),
        task.trang_thai === "CAN_BO_SUNG"
          ? tx.lich_su_cong_viec.findFirst({
              where: {
                cong_viec_id: id,
                company_id: s.companyId,
                hanh_dong: "YEU_CAU_BO_SUNG",
                version: { lte: task.version },
              },
              select: {
                ly_do: true,
                created_at: true,
                nhan_su_thao_tac: names,
              },
              orderBy: { version: "desc" },
            })
          : null,
        tx.lich_su_cong_viec.findFirst({
          where: {
            company_id: s.companyId, cong_viec_id: id, hanh_dong: "CHUYEN_DICH",
            version: { lte: task.version },
            du_lieu_truoc: { path: ["loai_dich_nhan"], equals: "PHONG_BAN" },
            du_lieu_sau: { path: ["loai_dich_nhan"], equals: "CA_NHAN" },
          },
          select: { id: true },
        }),
      ]);
      // Resolve the assignees on this page, including former staff outside today's picker.
      const recipientIds = history.flatMap(event => {
        const after = event.du_lieu_sau;
        if (event.hanh_dong !== "CHUYEN_DICH" || !after || typeof after !== "object" || Array.isArray(after)) return [];
        const personId = after.nguoi_duoc_yeu_cau_id;
        return typeof personId === "number" ? [personId] : [];
      });
      const historyRecipients = recipientIds.length
        ? await tx.nhan_su.findMany({
            where: { company_id: s.companyId, id: { in: recipientIds } },
            ...names,
          })
        : [];
      return {
        success: true as const,
        assignedByDepartment: Boolean(departmentAssignment),
        historyRecipients,
        task,
        buttons: taskButtons(task, a),
        history,
        latestSupplement,
        historyPages: Math.max(1, Math.ceil(count / 30)),
        files: files.map((f) => ({
          ...f,
          kich_thuoc_byte: Number(f.kich_thuoc_byte),
          mine: f.tai_khoan_tai_id === s.userId,
        })),
        actions: a.actions,
      };
    });
  } catch (e) {
    return fail(e);
  }
}
async function notify(
  tx: Prisma.TransactionClient,
  t: cong_viec_ho_tro,
  action: HanhDongCongViec,
  actorId: number,
  previousRecipients: number[] = [],
) {
  if (action === "THEM_TEP") return;
  const ids = [
    t.nguoi_yeu_cau_id,
    t.nguoi_duoc_yeu_cau_id,
    t.nguoi_thuc_hien_id,
    t.quan_ly_nguoi_yeu_cau_id,
    t.quan_ly_ben_ho_tro_id,
    t.nguoi_nghiem_thu_id,
    ...previousRecipients,
  ].filter((id): id is number => id !== null);
  const members: Prisma.tai_khoanWhereInput[] = [{ employee_id: { in: ids } }];
  if (t.loai_dich_nhan === "PHONG_BAN" && t.trang_thai === "CHO_NHAN")
    members.push({
      nhan_su: {
        department_id: t.phong_ho_tro_id,
        tinh_trang_lam_viec: "ACTIVE",
      },
    });
  let nextRecipient: number | null = null;
  let nextKind: LoaiThongBaoCongViec = "CAP_NHAT";
  if ((action === "TAO" || action === "CHUYEN_DICH") && t.loai_dich_nhan === "CA_NHAN") {
    nextRecipient = t.nguoi_duoc_yeu_cau_id;
    nextKind = "YEU_CAU_MOI";
  } else if (t.trang_thai === "CHO_NGHIEM_THU" && (action === "BAO_XONG" || action === "DOI_NGUOI_NGHIEM_THU")) {
    nextRecipient = t.nguoi_nghiem_thu_id;
    nextKind = "CAN_NGHIEM_THU";
  } else if (action === "YEU_CAU_BO_SUNG") {
    nextRecipient = t.nguoi_thuc_hien_id;
    nextKind = "CAN_BO_SUNG";
  } else if (action === "TU_CHOI_YEU_CAU" ||
      ((action === "TAO" || action === "CHUYEN_DICH") && t.loai_dich_nhan === "PHONG_BAN")) {
    // A worker's direct manager can differ from the department head who can assign this task.
    const coordinator = await tx.tai_khoan.findFirst({
      where: {
        AND: [
          accountTaskWhere(t.company_id, "MANAGE"),
          { nhan_su: { danh_sach_phong_phu_trach: { some: { id: t.phong_ho_tro_id } } } },
        ],
      },
      select: { employee_id: true },
    });
    if (coordinator?.employee_id != null) {
      nextRecipient = coordinator.employee_id;
      members.push({ employee_id: nextRecipient });
      if (action !== "TU_CHOI_YEU_CAU") nextKind = "YEU_CAU_MOI";
    }
  }
  const recipients = await tx.tai_khoan.findMany({
    where: {
      AND: [
        accountTaskWhere(t.company_id),
        { OR: members },
        ...(nextRecipient === actorId ? [] : [{ employee_id: { not: actorId } }]),
      ],
    },
    select: { id: true, employee_id: true },
  });
  let updateKind: LoaiThongBaoCongViec = "CAP_NHAT";
  if (action === "TAO") updateKind = "YEU_CAU_MOI";
  if (t.trang_thai === "HOAN_THANH") updateKind = "HOAN_THANH";
  if (t.trang_thai === "DA_HUY") updateKind = "DA_HUY";
  await tx.thong_bao_cong_viec.createMany({
    data: recipients.map((r) => ({
      company_id: t.company_id,
      cong_viec_id: t.id,
      version_su_kien: t.version,
      tai_khoan_nhan_id: r.id,
      loai: nextRecipient !== null && r.employee_id === nextRecipient ? nextKind : updateKind,
    })),
  });
}
async function event(
  tx: Prisma.TransactionClient,
  a: TaskActor,
  t: cong_viec_ho_tro,
  action: HanhDongCongViec,
  operationId: string,
  requestHash: string,
  before: unknown,
  reason: string,
  extra: object = {},
) {
  const previous = json(before) as Record<string, Prisma.InputJsonValue>;
  const next = json({
    ...t,
    request_hash: undefined,
    request_id: undefined,
  }) as Record<string, Prisma.InputJsonValue>;
  const changed = Object.keys(next).filter(
    (key) => JSON.stringify(previous[key]) !== JSON.stringify(next[key]),
  );
  const oldValues = Object.fromEntries(
    changed.filter((key) => key in previous).map((key) => [key, previous[key]]),
  );
  const newValues = Object.fromEntries(changed.map((key) => [key, next[key]]));
  const e = await tx.lich_su_cong_viec.create({
    data: {
      company_id: t.company_id,
      cong_viec_id: t.id,
      version: t.version,
      operation_id: operationId,
      request_hash: requestHash,
      tai_khoan_thao_tac_id: a.session.userId,
      nhan_su_thao_tac_id: a.person.id,
      hanh_dong: action,
      ly_do: reason || null,
      lan_bao_xong: ["BAO_XONG", "NGHIEM_THU", "YEU_CAU_BO_SUNG"].includes(
        action,
      )
        ? t.so_lan_bao_xong
        : null,
      du_lieu_truoc: json(oldValues),
      du_lieu_sau: json({ ...newValues, ...extra }),
      ket_qua: { id: t.id, version: t.version, status: t.trang_thai },
    },
  });
  await tx.nhat_ky_hoat_dong.create({
    data: {
      company_id: t.company_id,
      account_id: a.session.userId,
      ten_dang_nhap: a.session.username,
      ho_ten: a.person.ho_ten,
      phan_he: "SUPPORT_TASK",
      hanh_dong: action,
      doi_tuong_id: `cong_viec:${t.id}`,
      mo_ta: "Cập nhật công việc hỗ trợ",
      du_lieu_moi: { id: t.id, version: t.version },
    },
  });
  const previousRecipients = [
    oldValues.nguoi_duoc_yeu_cau_id,
    oldValues.nguoi_thuc_hien_id,
    oldValues.quan_ly_nguoi_yeu_cau_id,
    oldValues.quan_ly_ben_ho_tro_id,
    oldValues.nguoi_nghiem_thu_id,
  ].filter((id): id is number => typeof id === "number");
  await notify(tx, t, action, a.person.id, previousRecipients);
  return e;
}
export async function createSupportTask(input: unknown) {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "save", "createSupportTask", code);
  const p = CreateTaskSchema.safeParse(input);
  if (!p.success)
    return {
      ...fail(
        new TaskError("Kiểm tra các trường được đánh dấu."),
        "VALIDATION",
      ),
      fieldErrors: p.error.flatten().fieldErrors,
    };
  const s = await getSession();
  if (!s) return fail(new TaskError("Vui lòng đăng nhập."));
  try {
    const result = await db.$transaction(
      async (tx) => {
        const a = await taskActor(tx, s, "CREATE", true),
          v = p.data,
          h = hash({ ...v, requirePhoto: v.requirePhoto || undefined });
        const old = await tx.cong_viec_ho_tro.findUnique({
          where: {
            company_id_tai_khoan_tao_id_request_id: {
              company_id: s.companyId,
              tai_khoan_tao_id: s.userId,
              request_id: v.requestId,
            },
          },
        });
        if (old) {
          if (old.request_hash !== h)
            throw new TaskError(
              "Mã gửi đã dùng với nội dung khác. Hãy mở yêu cầu đã tạo.",
            );
          return { id: old.id, version: old.version };
        }
        const { manager, target, reviewer, now, start, deadline } =
          await validateTaskCreation(tx, a, v);
        const t = await tx.cong_viec_ho_tro.create({
          data: {
            company_id: s.companyId,
            tieu_de: v.title,
            noi_dung: v.description,
            hang_muc: v.category,
            tinh_chat: v.nature,
            muc_do: v.priority,
            nguoi_yeu_cau_id: a.person.id,
            tai_khoan_tao_id: s.userId,
            phong_nguoi_yeu_cau_id: a.person.department_id,
            quan_ly_nguoi_yeu_cau_id: manager?.id ?? null,
            ...target,
            che_do_nghiem_thu: v.acceptance,
            yeu_cau_anh_ket_qua: v.requirePhoto ?? false,
            nghiem_thu_bat_buoc: v.acceptance !== "KHONG_CAN",
            nguoi_nghiem_thu_id: reviewer?.id ?? null,
            bat_dau_luc: start,
            han_hoan_thanh: deadline,
            created_at: now,
            request_id: v.requestId,
            request_hash: h,
          },
        });
        await event(tx, a, t, "TAO", v.requestId, h, {}, "");
        return { id: t.id, version: t.version };
      },
      { timeout: 15000 },
    );
    refresh(result.id);
    return { success: true as const, ...result };
  } catch (e) {
    return fail(e);
  }
}
export async function mutateSupportTask(input: unknown) {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "save", p.success ? p.data.action : "mutateSupportTask", code);
  const p = TaskMutationSchema.safeParse(input);
  if (!p.success)
    return {
      ...fail(new TaskError("Nội dung thao tác chưa hợp lệ."), "VALIDATION"),
      fieldErrors: p.error.flatten().fieldErrors,
    };
  const s = await getSession();
  if (!s) return fail(new TaskError("Vui lòng đăng nhập."));
  try {
    const result = await db.$transaction(
      async (tx) => {
        const v = p.data,
          required = ["NHAN", "TU_CHOI_CA_NHAN", "BAO_XONG"].includes(v.action)
            ? "EXECUTE"
            : ["NGHIEM_THU", "YEU_CAU_BO_SUNG"].includes(v.action)
              ? "ACCEPT"
              : v.action === "SUA"
                ? "CREATE"
                : "VIEW";
        const a = await taskActor(tx, s, required, true);
        await tx.$queryRaw`SELECT id FROM cong_viec.cong_viec_ho_tro WHERE id=${v.id} AND company_id=${s.companyId} FOR UPDATE`;
        const t = await tx.cong_viec_ho_tro.findFirst({
          where: { AND: [taskScope(a), { id: v.id }] },
        });
        if (!t)
          throw new TaskError("Không tìm thấy công việc hoặc không còn quyền.");
        const h = hash({ ...v, version: undefined }),
          old = await tx.lich_su_cong_viec.findUnique({
            where: {
              cong_viec_id_operation_id: {
                cong_viec_id: t.id,
                operation_id: v.operationId,
              },
            },
          });
        if (old) {
          if (old.request_hash !== h || old.tai_khoan_thao_tac_id !== s.userId)
            throw new TaskError("Mã thao tác đã dùng cho nội dung khác.");
          return { id: t.id, version: t.version };
        }
        if (t.version !== v.version)
          throw new TaskError(
            "Công việc vừa thay đổi. Tải lại để xem trạng thái mới; nội dung đang nhập được giữ.",
          );
        const b = taskButtons(t, a),
          data: Prisma.cong_viec_ho_troUncheckedUpdateInput = {
            version: { increment: 1 },
          },
          now = new Date();
        const requireReason = [
          "TU_CHOI_CA_NHAN",
          "TU_CHOI_YEU_CAU",
          "YEU_CAU_BO_SUNG",
          "HUY",
          "CHUYEN_DICH",
          "BAN_GIAO",
          "DOI_NGUOI_NGHIEM_THU",
          "DOI_QUAN_LY",
        ].includes(v.action);
        if (requireReason && !v.reason)
          throw new TaskError("Nhập lý do cho thao tác này.");
        const requireAllowed = (allowed: boolean) => {
          if (!allowed)
            throw new TaskError(
              "Bạn không được thực hiện thao tác ở trạng thái hiện tại.",
            );
        };
        if (v.action === "NHAN") {
          requireAllowed(b.receive);
          const manager = await resolveTaskManager(
            tx,
            s.companyId,
            a.person.id,
          );
          if (t.nguoi_nghiem_thu_id === a.person.id &&
              !(t.che_do_nghiem_thu === "NGUOI_YEU_CAU" && isSelfAssigned(t)))
            throw new TaskError(
              "Cần đổi người nghiệm thu trước khi nhận việc.",
            );
          Object.assign(data, {
            nguoi_thuc_hien_id: a.person.id,
            nhan_luc: now,
            quan_ly_ben_ho_tro_id: manager?.id ?? null,
            trang_thai: "DANG_THUC_HIEN",
          });
        }
        if (v.action === "TU_CHOI_CA_NHAN") {
          requireAllowed(b.personalDecline);
        }
        if (v.action === "TU_CHOI_YEU_CAU") {
          requireAllowed(b.receive || b.assign);
          data.trang_thai = "TU_CHOI";
        }
        if (v.action === "SUA") {
          requireAllowed(b.edit);
          const start = v.startAt ? new Date(v.startAt) : t.bat_dau_luc,
            deadline =
              v.deadline === undefined
                ? t.han_hoan_thanh
                : v.deadline
                  ? new Date(v.deadline)
                  : null;
          if (deadline && deadline < start)
            throw new TaskError("Hạn phải từ thời gian bắt đầu trở đi.");
          Object.assign(data, {
            tieu_de: v.title ?? t.tieu_de,
            noi_dung: v.description ?? t.noi_dung,
            bat_dau_luc: start,
            han_hoan_thanh: deadline,
          });
        }
        if (v.action === "CHUYEN_DICH") {
          requireAllowed(b.assign);
          if (!v.targetType || !v.targetId)
            throw new TaskError("Chọn người/phòng nhận.");
          const target = await resolveTaskTarget(
            tx,
            s.companyId,
            v.targetType,
            v.targetId,
          );
          if (
            (t.loai_dich_nhan === "PHONG_BAN" || t.trang_thai === "CHO_NHAN") &&
            v.targetType === "CA_NHAN" &&
            target.phong_ho_tro_id !== t.phong_ho_tro_id
          )
            throw new TaskError(
              "Chọn nhân viên thuộc phòng đang nhận yêu cầu.",
            );
          if (t.trang_thai === "CHO_NHAN" && v.targetType === "CA_NHAN" &&
              target.nguoi_duoc_yeu_cau_id === t.nguoi_duoc_yeu_cau_id)
            throw new TaskError("Chọn người nhận khác người đang chờ nhận việc.");
          if (target.nguoi_duoc_yeu_cau_id === t.nguoi_nghiem_thu_id)
            throw new TaskError(
              "Cần chọn người nghiệm thu khác người thực hiện.",
            );
          Object.assign(data, target, { trang_thai: "CHO_NHAN" });
        }
        if (v.action === "BAN_GIAO") {
          requireAllowed(b.handoff);
          if (!v.personId || v.personId === t.nguoi_thuc_hien_id)
            throw new TaskError(
              "Chọn người tiếp nhận khác người đang thực hiện.",
            );
          const target = await resolveTaskTarget(
            tx,
            s.companyId,
            "CA_NHAN",
            v.personId,
          );
          if (target.phong_ho_tro_id !== t.phong_ho_tro_id)
            throw new TaskError("Chọn người tiếp nhận thuộc phòng đang xử lý.");
          if (target.nguoi_duoc_yeu_cau_id === t.nguoi_nghiem_thu_id)
            throw new TaskError(
              "Người nghiệm thu không được tự thực hiện công việc.",
            );
          Object.assign(data, target, {
            trang_thai: "CHO_NHAN",
            nguoi_thuc_hien_id: null,
            nhan_luc: null,
            bao_xong_luc: null,
          });
        }
        if (v.action === "DOI_NGUOI_NGHIEM_THU") {
          requireAllowed(b.manage);
          const person = await eligiblePerson(
            tx,
            s.companyId,
            v.personId,
            "ACCEPT",
          );
          if (person.id !== t.nguoi_yeu_cau_id) {
            const manager = await resolveTaskManager(
              tx,
              s.companyId,
              t.nguoi_yeu_cau_id,
            );
            if (person.id !== manager?.id)
              throw new TaskError(
                "Chỉ chọn người yêu cầu hoặc quản lý hiện tại của người yêu cầu để nghiệm thu.",
              );
          }
          if (
            person.id !== t.nguoi_yeu_cau_id &&
            (person.id === t.nguoi_thuc_hien_id || person.id === t.nguoi_duoc_yeu_cau_id)
          )
            throw new TaskError("Người thực hiện không được tự nghiệm thu.");
          Object.assign(data, {
            nguoi_nghiem_thu_id: person.id,
            che_do_nghiem_thu:
              person.id === t.nguoi_yeu_cau_id ? "NGUOI_YEU_CAU" : "QUAN_LY",
          });
        }
        if (v.action === "DOI_QUAN_LY") {
          requireAllowed(b.manage);
          if (!v.managerSide)
            throw new TaskError("Chọn bên cần chuyển quản lý.");
          const person = await eligiblePerson(tx, s.companyId, v.personId);
          Object.assign(
            data,
            v.managerSide === "REQUESTER"
              ? { quan_ly_nguoi_yeu_cau_id: person.id }
              : { quan_ly_ben_ho_tro_id: person.id },
          );
        }
        if (v.action === "BAO_XONG") {
          requireAllowed(b.work);
          if (now < t.bat_dau_luc)
            throw new TaskError("Chưa đến thời gian bắt đầu công việc.");
          let mode = t.che_do_nghiem_thu,
            reviewer = t.nguoi_nghiem_thu_id;
          if (v.addAcceptance && v.addAcceptance !== mode) {
            if (mode !== "KHONG_CAN")
              throw new TaskError(
                "Không được bỏ hoặc thay nghiệm thu đã yêu cầu.",
              );
            mode = v.addAcceptance;
            reviewer =
              mode === "NGUOI_YEU_CAU"
                ? t.nguoi_yeu_cau_id
                : mode === "QUAN_LY"
                  ? t.quan_ly_nguoi_yeu_cau_id
                  : null;
          }
          if (mode !== "KHONG_CAN") {
            const person = await eligiblePerson(
              tx,
              s.companyId,
              reviewer,
              "ACCEPT",
            );
            if (person.id === a.person.id &&
                !(mode === "NGUOI_YEU_CAU" && isSelfAssigned(t) && t.nguoi_yeu_cau_id === a.person.id))
              throw new TaskError("Người thực hiện không được tự nghiệm thu.");
          }
          Object.assign(data, {
            che_do_nghiem_thu: mode,
            nguoi_nghiem_thu_id: reviewer,
            bao_xong_luc: now,
            so_lan_bao_xong: { increment: 1 },
            trang_thai: mode === "KHONG_CAN" ? "HOAN_THANH" : "CHO_NGHIEM_THU",
            dong_luc: mode === "KHONG_CAN" ? now : null,
          });
          const ids = [...new Set(v.evidenceIds)];
          const selectedFiles = await tx.tep_cong_viec.findMany({
            select: { mime_type: true },
            where: {
              id: { in: ids },
              cong_viec_id: t.id,
              company_id: s.companyId,
              loai_tep: "BANG_CHUNG",
              su_kien_bao_xong_id: null,
              tai_khoan_tai_id: s.userId,
            },
          });
          if (selectedFiles.length !== ids.length)
            throw new TaskError(
              "Có bằng chứng không hợp lệ hoặc đã gửi trong lần báo xong trước.",
            );
          if (t.yeu_cau_anh_ket_qua && !selectedFiles.some(f => isTaskPhoto(f.mime_type)))
            throw new TaskError(requiredPhotoMessage);
        }
        if (v.action === "NGHIEM_THU") {
          requireAllowed(b.accept);
          Object.assign(data, {
            trang_thai: "HOAN_THANH",
            nghiem_thu_luc: now,
            dong_luc: now,
          });
        }
        if (v.action === "YEU_CAU_BO_SUNG") {
          requireAllowed(b.accept);
          Object.assign(data, {
            trang_thai: "CAN_BO_SUNG",
            bao_xong_luc: null,
          });
        }
        if (v.action === "HUY") {
          requireAllowed(b.manage);
          Object.assign(data, { trang_thai: "DA_HUY", dong_luc: now });
        }
        const updated = await tx.cong_viec_ho_tro.update({
          where: { id: t.id },
          data,
        });
        const before = json({
          ...t,
          request_id: undefined,
          request_hash: undefined,
        });
        const e = await event(
          tx,
          a,
          updated,
          v.action === "BAN_GIAO" ? "CHUYEN_DICH" : v.action,
          v.operationId,
          h,
          before,
          v.reason,
          {
            evidenceIds: v.evidenceIds,
            ...(v.action === "BAN_GIAO" ? { ban_giao: true } : {}),
          },
        );
        if (v.action === "BAO_XONG" && v.evidenceIds.length)
          await tx.tep_cong_viec.updateMany({
            where: {
              id: { in: v.evidenceIds },
              cong_viec_id: t.id,
              company_id: s.companyId,
            },
            data: { su_kien_bao_xong_id: e.id },
          });
        return { id: t.id, version: updated.version };
      },
      { timeout: 15000 },
    );
    refresh(result.id);
    return { success: true as const, ...result };
  } catch (e) {
    return fail(e);
  }
}
function checkNotificationAccount(sessionAccountId: number, expectedAccountId?: number) {
  if (expectedAccountId !== undefined && sessionAccountId !== expectedAccountId)
    throw new TaskError("Phiên hoặc quyền truy cập đã thay đổi. Vui lòng tải lại trang.");
}

const notificationTaskFields = { ...taskButtonFields, id: true, tieu_de: true } as const;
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
  muc_ke_hoach: { select: { id: true, ke_hoach_id: true, tieu_de: true, nguoi_thuc_hien_id: true } },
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

async function notificationAccess(tx: Prisma.TransactionClient, session: SessionUser, lock = false) {
  const task = session.isActiveEmployee && canTask(session.taskActions)
    ? await taskActor(tx, session, "VIEW", lock)
    : null;
  const workflow = canWorkflow(session.workflowActions) ? await workflowActor(tx, session, "VIEW") : null;
  const annual = canAnnualPlan(session.annualPlanActions) ? await annualNoticeScope(tx, session) : null;
  // Quyền tiếp nhận cho xem phiếu đã gửi. Cùng điều kiện cho cả số đếm và nội dung chuông.
  const payment: NoticeWhere = {de_nghi_ke_toan:readablePaymentRequest(session)};

  const owner: NoticeWhere = {
    company_id: session.companyId,
    tai_khoan_nhan_id: session.userId,
    OR: [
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
    ...(payment ? [payment] : []),
    ...(annual ? [{ muc_ke_hoach: annual.visible }, { ke_hoach_nam: annual.planVisible }] : []),
    ...(taskVisible ? [{ cong_viec: taskVisible }] : []),
    ...(workflowVisible ? [{ ho_so: workflowVisible }] : []),
  ] };
  const actionable: NoticeWhere = { OR: [
    {de_nghi_ke_toan:{OR:[pendingPaymentReview(session),{tai_khoan_lap_id:session.userId,trang_thai:"BO_SUNG"},
      ...(hasPermission(session,"ACCOUNTING_REQUEST")?[{trang_thai:"CHO_KIEM_TRA"}]:[])]}},
    ...(annual ? [{ muc_ke_hoach: annual.actionable }, { ke_hoach_nam: annual.planActionable }] : []),
    ...(task && taskVisible ? [{ cong_viec: { AND: [taskVisible, pendingNotificationTasks(task)] } }] : []),
    ...(workflowVisible ? [{ ho_so: { AND: [workflowVisible, {
      trang_thai: "IN_PROGRESS" as const, danh_sach_buoc: { some: pendingStep },
    }] } }] : []),
  ] };
  return { owner, task, taskVisible, workflowVisible, workflowFields, annual, payment, visible, actionable };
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

export async function getTaskNotificationPulse(afterId: number | null = null, expectedAccountId?: number) {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "load", "getTaskNotificationPulse", code);
  if (afterId !== null && !z.number().int().min(0).max(2147483647).safeParse(afterId).success)
    return fail(new TaskError("Mốc thông báo không hợp lệ."), "VALIDATION");
  const session = await getSession();
  if (!session) return fail(new TaskError("Vui lòng đăng nhập."));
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

      // A previous assignee can retain an inbox entry after losing access to the task.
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
            id: true, loai: true, ...paymentNoticeFields, ...annualNoticeFields, cong_viec: { select: notificationTaskFields }, ho_so: { select: access.workflowFields },
            su_kien: { select: { hanh_dong: true } }, su_kien_quy_trinh: { select: { hanh_dong: true } },
          },
        }),
      ]);
      let notice = null;
      if (latest?.de_nghi_ke_toan) {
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

function notificationNextAction(task: Pick<cong_viec_ho_tro, keyof typeof taskButtonFields>, actor: TaskActor) {
  const actions = taskButtons(task, actor);
  if (actions.receive) return "Chờ bạn nhận việc";
  if (actions.accept) return "Chờ bạn nghiệm thu";
  if (actions.work) return task.trang_thai === "CAN_BO_SUNG" ? "Chờ bạn bổ sung" : "Bạn đang thực hiện";
  if (actions.assign && (!task.nguoi_duoc_yeu_cau_id || task.trang_thai === "TU_CHOI"))
    return "Chờ bạn phân công";
  return null;
}

export async function getTaskNotifications(
  page = 1, expectedAccountId?: number, onlyActionable = false, throughId?: number,
) {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "load", "getTaskNotifications", code);
  if (!z.number().int().min(1).max(100000).safeParse(page).success ||
      !z.boolean().safeParse(onlyActionable).success ||
      !z.number().int().min(0).max(2147483647).optional().safeParse(throughId).success)
    return fail(new TaskError("Bộ lọc thông báo không hợp lệ."), "VALIDATION");
  const s = await getSession();
  if (!s) return fail(new TaskError("Vui lòng đăng nhập."));
  try {
    checkNotificationAccount(s.userId, expectedAccountId);
    return await db.$transaction(async (tx) => {
      const access = await notificationAccess(tx, s);
      const latest = await tx.thong_bao_cong_viec.aggregate({ where: access.owner, _max: { id: true } });
      const snapshot = Math.min(throughId ?? Infinity, latest._max.id ?? 0);
      const inbox = { ...access.owner, id: { lte: snapshot } };
      const filtered: NoticeWhere = onlyActionable ? { AND: [inbox, access.actionable] } : inbox;
      const [groups, taskCount, workflowCount, itemCount, planCount, paymentCount, unread] = await Promise.all([
        tx.thong_bao_cong_viec.groupBy({
          by: ["cong_viec_id", "ho_so_quy_trinh_id", "muc_ke_hoach_id", "ke_hoach_nam_id", "de_nghi_ke_toan_id"], where: filtered,
          orderBy: { _max: { id: "desc" } }, _max: { id: true }, _count: { _all: true, da_doc_luc: true },
          skip: (page - 1) * 20, take: 20,
        }),
        access.task && tx.cong_viec_ho_tro.count({ where: { danh_sach_thong_bao_cong_viec_viec: { some: filtered } } }),
        access.workflowVisible && tx.ho_so_quy_trinh.count({ where: { danh_sach_thong_bao: { some: filtered } } }),
        access.annual && tx.muc_ke_hoach.count({ where: { danh_sach_thong_bao: { some: filtered } } }),
        access.annual && tx.ke_hoach_nam.count({ where: { danh_sach_thong_bao: { some: filtered } } }),
        access.payment && tx.de_nghi_ke_toan.count({ where: { thong_bao: { some: filtered } } }),
        tx.thong_bao_cong_viec.count({ where: { ...inbox, da_doc_luc: null } }),
      ]);
      const [rows, tasks, workflows, actionablePlanRows] = await Promise.all([
        tx.thong_bao_cong_viec.findMany({
          where: { ...access.owner, id: { in: groups.flatMap(g => g._max.id ?? []) } },
          orderBy: { id: "desc" },
          select: { id: true, cong_viec_id: true, ho_so_quy_trinh_id: true, loai: true, da_doc_luc: true, created_at: true, ...paymentNoticeFields, ...annualNoticeFields,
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
        success: true as const, unread, total: (taskCount ?? 0) + (workflowCount ?? 0) + (itemCount ?? 0) + (planCount ?? 0) + (paymentCount ?? 0), throughId: snapshot,
        rows: rows.map(({ su_kien, su_kien_quy_trinh, muc_ke_hoach, ke_hoach_nam, de_nghi_ke_toan, ...row }) => {
          const unreadCount = unreadByLatest.get(row.id) ?? 0;
          if (de_nghi_ke_toan) return { ...row, ...paymentNotice(row.id, de_nghi_ke_toan), unreadCount };
          const planNotice = annualNotice({ ...row, muc_ke_hoach, ke_hoach_nam }, actionablePlanRows.some(n => n.id === row.id));
          if (planNotice) return { ...row, ...planNotice, unreadCount };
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
export async function readTaskNotification(
  id: number, expectedAccountId?: number, scope: "one" | "task" | "inbox" = "one",
) {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "save", "readTaskNotification", code);
  const s = await getSession();
  if (!s) return fail(new TaskError("Vui lòng đăng nhập."));
  if (!z.number().int().positive().max(2147483647).safeParse(id).success ||
      !z.enum(["one", "task", "inbox"]).safeParse(scope).success)
    return fail(new TaskError("Thông báo không hợp lệ."), "VALIDATION");
  try {
    checkNotificationAccount(s.userId, expectedAccountId);
    await db.$transaction(async (tx) => {
      const { owner } = await notificationAccess(tx, s, true);
      const boundary = await tx.thong_bao_cong_viec.findFirst({
        where: { ...owner, id }, select: { cong_viec_id: true, ho_so_quy_trinh_id: true, muc_ke_hoach_id: true, ke_hoach_nam_id: true, de_nghi_ke_toan_id: true },
      });
      if (!boundary) return;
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

export async function uploadTaskFile(form: FormData) {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "save", "uploadTaskFile", code);
  const s = await getSession();
  if (!s) return fail(new TaskError("Vui lòng đăng nhập."));
  const parsed = z
    .object({
      id: z.coerce.number().int().positive(),
      version: z.coerce.number().int().positive(),
      uploadId: z.string().uuid(),
    })
    .strict()
    .safeParse({
      id: form.get("id"),
      version: form.get("version"),
      uploadId: form.get("uploadId"),
    });
  const file = form.get("file");
  if (
    !parsed.success ||
    !(file instanceof File) ||
    [...form.keys()].some(
      (k) => !["id", "version", "uploadId", "file"].includes(k),
    )
  )
    return fail(
      new TaskError("Tệp hoặc công việc không hợp lệ."),
      "VALIDATION",
    );
  try {
    // Authenticate and authorize before parsing bytes; repeat after upload under the write lock.
    await db.$transaction(async (tx) => {
      const a = await taskActor(tx, s);
      const t = await tx.cong_viec_ho_tro.findFirst({
        where: { AND: [taskScope(a), { id: parsed.data.id }] },
      });
      if (!t) throw new TaskError("Không có quyền tải tệp.");
      const b = taskButtons(t, a);
      if (!b.work && !b.edit)
        throw new TaskError("Không thể thêm tệp ở trạng thái hiện tại.");
    });
    const { validateTaskFile, storeTaskBytes } =
      await import("@/lib/support-task-storage");
    const data = await validateTaskFile(file);
    // Bytes remain private if commit fails; do not delete blindly after a network timeout.
    const key = await storeTaskBytes(data.bytes);
    const result = await db.$transaction(
      async (tx) => {
        const a = await taskActor(tx, s, "VIEW", true),
          v = parsed.data;
        await tx.$queryRaw`SELECT id FROM cong_viec.cong_viec_ho_tro WHERE id=${v.id} AND company_id=${s.companyId} FOR UPDATE`;
        const t = await tx.cong_viec_ho_tro.findFirst({
          where: { AND: [taskScope(a), { id: v.id }] },
        });
        if (!t) throw new TaskError("Không có quyền tải tệp.");
        const old = await tx.tep_cong_viec.findUnique({
          where: {
            company_id_tai_khoan_tai_id_upload_id: {
              company_id: s.companyId,
              tai_khoan_tai_id: s.userId,
              upload_id: v.uploadId,
            },
          },
        });
        if (old) {
          if (
            old.cong_viec_id !== t.id ||
            old.sha256 !== data.sha ||
            old.ten_goc !== data.name
          )
            throw new TaskError("Mã tải đã được dùng với tệp khác.");
          return { id: t.id, fileId: old.id, version: t.version };
        }
        const b = taskButtons(t, a);
        if (!b.edit && !b.work)
          throw new TaskError("Không thể thêm tệp ở trạng thái hiện tại.");
        if (t.version !== v.version)
          throw new TaskError(
            "Công việc vừa thay đổi. Tải lại rồi thử tải tệp.",
          );
        const total = await tx.tep_cong_viec.aggregate({
          where: { cong_viec_id: t.id, company_id: s.companyId },
          _sum: { kich_thuoc_byte: true },
        });
        if (
          Number(total._sum.kich_thuoc_byte ?? 0) + data.bytes.length >
          50 * 1024 * 1024
        )
          throw new TaskError("Tổng tệp của một công việc không vượt 50 MiB.");
        const f = await tx.tep_cong_viec.create({
          data: {
            company_id: s.companyId,
            cong_viec_id: t.id,
            tai_khoan_tai_id: s.userId,
            upload_id: v.uploadId,
            khoa_luu_tru: key,
            ten_goc: data.name,
            mime_type: data.mime,
            kich_thuoc_byte: data.bytes.length,
            sha256: data.sha,
            loai_tep: b.work ? "BANG_CHUNG" : "MO_TA",
          },
        });
        const updated = await tx.cong_viec_ho_tro.update({
          where: { id: t.id },
          data: { version: { increment: 1 } },
        });
        await event(
          tx,
          a,
          updated,
          "THEM_TEP",
          v.uploadId,
          hash({ id: t.id, sha: data.sha, name: data.name }),
          t,
          "",
          { file: { id: f.id, name: data.name } },
        );
        return { id: t.id, fileId: f.id, version: updated.version };
      },
      { timeout: 15000 },
    );
    refresh(result.id);
    return { success: true as const, ...result };
  } catch (e) {
    return fail(e);
  }
}

export async function getSupportTaskCounts() {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "load", "getSupportTaskCounts", code);
  const s = await getSession();
  if (!s) return fail(new TaskError("Vui lòng đăng nhập."));
  try {
    return await db.$transaction(async (tx) => {
      const actor = await taskActor(tx, s);
      const actionable = await tx.cong_viec_ho_tro.count({
        where: { AND: [taskScope(actor), actionableTasks(actor)] },
      });
      return { success: true as const, actionable };
    });
  } catch (e) {
    return fail(e);
  }
}

export async function getCreatedTaskByRequest(requestId: string) {
  const fail = (e: unknown, code?: TaskFailureCode) =>
    failure(e, "load", "getCreatedTaskByRequest", code);
  const s = await getSession();
  if (!s) return fail(new TaskError("Vui lòng đăng nhập."));
  if (!z.string().uuid().safeParse(requestId).success)
    return fail(new TaskError("Yêu cầu không hợp lệ."), "VALIDATION");
  try {
    return await db.$transaction(async (tx) => {
      const a = await taskActor(tx, s, "CREATE");
      const task = await tx.cong_viec_ho_tro.findFirst({
        where: {
          AND: [
            taskScope(a),
            {
              company_id: s.companyId,
              tai_khoan_tao_id: s.userId,
              request_id: requestId,
            },
          ],
        },
        select: { id: true, tieu_de: true },
      });
      return { success: true as const, task };
    });
  } catch (e) {
    return fail(e);
  }
}
