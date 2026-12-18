"use server";
import { createHash } from "node:crypto";
import { actionFailure } from "@/lib/shared/action-failure";
import {
  Prisma,
  type cong_viec_ho_tro,
  type HanhDongCongViec,
  type LoaiThongBaoCongViec,
} from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import {
  CreateTaskSchema,
  isTaskPhoto,
  requiredPhotoMessage,
  TaskMutationSchema,
  TaskListSchema,
  DEPARTMENT_LANES,
  type TaskFailure,
  type TaskFailureCode,
} from "@/lib/support-task";
import {
  actionableTasks,
  taskActor,
  taskScope,
  taskButtons,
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
  return actionFailure(e, operation, action, {
    prefix: "CV",
    logName: "support_task_failure",
    loadMessage: "Chưa tải được dữ liệu công việc. Hãy thử tải lại.",
    saveMessage: "Chưa xác nhận được việc lưu công việc. Hãy giữ nội dung đang nhập và thử lại thao tác này.",
  }, knownCode);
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
      mo_ta: "Cập nhật phiếu giao việc",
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
        const a = await taskActor(tx, s, "CREATE", true);
        const v = p.data;
        const payload = { ...v, requirePhoto: v.requirePhoto || undefined };
        const h = hash({ ...payload, startAt: null });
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
          // Phiếu gửi bằng biểu mẫu cũ có thể đã tính cả giờ bắt đầu trong mã đối chiếu.
          if (old.request_hash !== h && old.request_hash !== hash(payload))
            throw new TaskError(
              "Mã gửi đã dùng với nội dung khác. Hãy mở phiếu giao việc đã tạo.",
            );
          return { id: old.id, version: old.version };
        }
        const { manager, target, reviewer, now, deadline } =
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
            bat_dau_luc: now,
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
              t.nguoi_yeu_cau_id !== a.person.id)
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
          if (v.startAt && new Date(v.startAt).getTime() !== t.bat_dau_luc.getTime())
            throw new TaskError("Giờ bắt đầu của phiếu đã được ghi nhận và không thể sửa.");
          const deadline =
            v.deadline === undefined
              ? t.han_hoan_thanh
              : v.deadline
                ? new Date(v.deadline)
                : null;
          if (deadline && deadline < t.bat_dau_luc)
            throw new TaskError("Hạn phải từ thời gian bắt đầu trở đi.");
          Object.assign(data, {
            tieu_de: v.title ?? t.tieu_de,
            noi_dung: v.description ?? t.noi_dung,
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
          if (target.nguoi_duoc_yeu_cau_id !== null && target.nguoi_duoc_yeu_cau_id !== t.nguoi_yeu_cau_id &&
              target.nguoi_duoc_yeu_cau_id === t.nguoi_nghiem_thu_id)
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
          if (target.nguoi_duoc_yeu_cau_id !== null && target.nguoi_duoc_yeu_cau_id !== t.nguoi_yeu_cau_id &&
              target.nguoi_duoc_yeu_cau_id === t.nguoi_nghiem_thu_id)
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
                t.nguoi_yeu_cau_id !== a.person.id)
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
