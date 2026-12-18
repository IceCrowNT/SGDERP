import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { getAnnualPlan } from "@/actions/annual-plan";
import { suggestAnnualPlanItems } from "@/actions/annual-plan-ai";
import { annualCommand, type AnnualPlanCommand, type AnnualPlanDetail, type AnnualResult } from "./annual-plan";
import {
  AnnualError,
  readAnnualHistory,
  annualAccessMap,
  canReadReviewedPlan,
  eligiblePersonWhere,
  readAnnualActor,
  visiblePlanScope,
} from "./annual-plan-access";
import type { SessionUser } from "./auth";
import type { ChatTrace } from "./ai-chat";
import type { ExtensionContext, ExtensionResponse } from "./ai-extension";
import { canUse, commandTitles, deskFilters, deskId, deskLink, deskPage } from "./ai-desk";
import { readDeskInbox } from "./ai-desk-inbox";
import { todayVietnam } from "./shared/date";
import { db } from "./db";
import { taskActor, taskScope } from "./support-task-access";
import { canTask } from "./support-task-permissions";
import { canWorkflow, workflowRecordScope } from "./workflow-access";
import { readablePaymentRequest } from "./payment-request-access";

type Ref = { kind: string; id: number };
const size = 15;
const yearSchema = z.number().int().min(1900).max(2200);
const planSearch = z.object({ year: yearSchema.optional(), page: deskPage }).strict();
const detailSearch = z
  .object({
    planId: deskId,
    itemId: deskId.optional(),
    page: deskPage,
    section: z.enum(["items", "people"]).default("items"),
    search: z.string().trim().max(160).default(""),
  })
  .strict();
const historySearch = z.object({ planId: deskId, itemId: deskId, page: deskPage }).strict();
const suggestInput = z.object({ planId: deskId, goal: z.string().trim().min(1).max(2000) }).strict();
const reject = (message: string): never => {
  throw new AnnualError(message);
};
const requireResult = <T>(result: AnnualResult<T>) => (result.success ? result.data : reject(result.message));
function pageOf<T>(all: T[], page: number) {
  const start = (page - 1) * size;
  return {
    rows: all.slice(start, start + size),
    total: all.length,
    page,
    nextPage: start + size < all.length ? page + 1 : null,
  };
}
const norm = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replaceAll("đ", "d");

function previewAction(c: AnnualPlanCommand, plan: AnnualPlanDetail, refs: Ref[]) {
  const item =
    "itemId" in c ? plan.items.find((i) => i.id === c.itemId && !i.archived && i.access === "full") : undefined;
  const parent =
    "parentId" in c && c.parentId ? plan.items.find((i) => i.id === c.parentId && !i.archived) : undefined;
  if (("planVersion" in c && c.planVersion !== plan.version) || ("version" in c && c.version !== item?.version))
    reject("Kế hoạch đã thay đổi. Hãy đọc lại phiên bản hiện hành.");
  if (("itemId" in c && !item) || ("parentId" in c && c.parentId && !parent))
    reject("Không tìm thấy hạng mục trong phạm vi được xử lý.");
  const canProceed =
    c.kind === "approvePlan" || c.kind === "returnPlan"
      ? plan.canReview
      : c.kind === "submitPlan" || c.kind === "editPlan"
        ? plan.canSubmit
        : c.kind === "progress"
          ? item?.canUpdate
          : c.kind === "createItem"
            ? plan.canSubmit || (plan.status === "CO_HIEU_LUC" && parent?.canSplit)
            : plan.canManage && plan.status !== "CHO_DUYET";
  if (!canProceed) reject("Tài khoản hoặc trạng thái hiện tại chưa cho phép thao tác này.");
  if (item) refs.push({ kind: "itemFull", id: item.id });
  if (parent) refs.push({ kind: "itemFull", id: parent.id });
  const lines = [plan.department + " · " + plan.title];
  if (item) lines.push("Đầu việc · " + item.title);
  if (parent) lines.push("Mục cha · " + parent.title);
  if ("assigneeId" in c && c.assigneeId !== undefined) {
    const person = plan.people.find((p) => p.id === c.assigneeId);
    const self = c.assigneeId !== null && c.assigneeId === plan.personId;
    if (c.assigneeId !== null && !person && !self)
      reject("Người được giao chưa đủ điều kiện nhận việc của phòng này.");
    if (person) refs.push({ kind: "person", id: person.id });
    lines.push("Người thực hiện · " + (person?.name ?? (self ? "Bản thân" : "Chưa giao")));
  }
  const fieldLabels: Record<string, string> = {
    title: "Tên",
    itemKind: "Loại mục",
    description: "Nội dung",
    target: "Kết quả cần đạt",
    solution: "Giải pháp",
    conditions: "Điều kiện",
    schedule: "Lịch",
    due: "Hạn",
    points: "Điểm",
    status: "Trạng thái",
    outcome: "Kết quả",
    blocker: "Vướng mắc",
    reason: "Lý do",
    mode: "Cách chia điểm",
  };
  const values: Record<string, string> = {
    NHOM: "Nhóm",
    CONG_VIEC: "Công việc",
    CHUA_THUC_HIEN: "Chưa thực hiện",
    DANG_THUC_HIEN: "Đang thực hiện",
    HOAN_THANH: "Hoàn thành",
    equal: "Chia đều",
    parent: "Giữ tại cha",
    manual: "Nhập từng dòng",
  };
  for (const [k, v] of Object.entries(c))
    if (fieldLabels[k])
      lines.push(fieldLabels[k] + " · " + (v == null || v === "" ? "Để trống" : (values[String(v)] ?? String(v))));
  if (c.kind === "allocate")
    for (const row of c.allocations ?? []) {
      const child = plan.items.find(
        (i) => i.id === row.itemId && i.parentId === c.itemId && !i.archived && i.access === "full",
      );
      if (!child) throw new AnnualError("Danh sách phân bổ có mục ngoài nhánh được xem.");
      refs.push({ kind: "itemFull", id: child.id });
      lines.push(child.title + " · " + (row.points ?? "Chưa có") + " điểm");
    }
  return lines;
}

export async function execute(name: string, input: unknown, ctx: ExtensionContext): Promise<ExtensionResponse> {
  const { session, requestId } = ctx;
  if (!canUse(session, ctx.job, name)) reject("Không có quyền dùng công cụ này.");
  const refs: Ref[] = [];
  const trace: ChatTrace = { tool: name, references: [], filters: {}, extensionRefs: refs };
  if (name === "list_my_work") {
    const filters = deskFilters.parse(input);
    const groups = await readDeskInbox(session, filters);
    trace.filters = filters;
    for (const group of groups)
      for (const row of group.rows)
        refs.push({ kind: group.source === "annual" ? "itemFull" : group.source, id: row.id });
    return {
      trace,
      output: {
        groups: groups.map((g) => ({
          ...g,
          rows: g.rows.map((row) => ({ id: row.id, due: row.due, href: deskLink(g.source, row) })),
        })),
        page: filters.page,
        period: filters.period,
      },
      card: { domain: "desk", title: "Việc cần xử lý", data: { type: "inbox", groups, page: filters.page } },
    };
  }
  if (name === "search_annual_plans") {
    const q = planSearch.parse(input),
      year = q.year ?? Number(todayVietnam().slice(0, 4));
    const output = await db.$transaction(async (tx) => {
      const a = await readAnnualActor(tx, session);
      if (!a) throw new AnnualError("Không có quyền xem kế hoạch.");
      const where = { ...visiblePlanScope(a), nam: year };
      const total = await tx.ke_hoach_nam.count({ where });
      const plans = await tx.ke_hoach_nam.findMany({
        where,
        select: {
          id: true,
          tieu_de: true,
          trang_thai: true,
          department_id: true,
          phong_ban: { select: { ten_phong_ban: true } },
        },
        orderBy: { id: "asc" },
        skip: (q.page - 1) * size,
        take: size,
      });
      const departments = pageOf(
        a.departments.filter((d) => a.managed.has(d.id)),
        q.page,
      );
      refs.push(
        ...plans.map((p) => ({ kind: "plan", id: p.id })),
        ...departments.rows.map((d) => ({ kind: "department", id: d.id })),
      );
      return {
        year,
        plans: plans.map((p) => ({
          id: p.id,
          title: p.tieu_de,
          status: p.trang_thai,
          departmentId: p.department_id,
          department: p.phong_ban.ten_phong_ban,
        })),
        managedDepartments: departments.rows.map((d) => ({ id: d.id, name: d.ten_phong_ban })),
        total,
        nextPage: q.page * size < total || departments.nextPage ? q.page + 1 : null,
      };
    });
    return { trace, output };
  }
  if (name === "prepare_annual_plan_action") {
    const args = z.record(z.unknown()).parse(input);
    if ("workflowTemplateId" in args)
      reject("Để gắn hoặc bỏ mẫu quy trình, hãy mở hạng mục trong bản nháp kế hoạch.");
    if (
      !(typeof args.kind === "string" && Object.hasOwn(commandTitles, args.kind)) ||
      "requestId" in args ||
      "children" in args
    )
      reject("Thao tác kế hoạch không hợp lệ.");
    const cmd = annualCommand.parse({ ...args, requestId });
    if (cmd.kind === "allocate" && (cmd.allocations?.length ?? 0) > 197)
      reject("Thẻ phân bổ hỗ trợ tối đa 197 hạng mục con. Hãy mở kế hoạch để phân bổ cho nhánh lớn hơn.");
    const title = commandTitles[cmd.kind as keyof typeof commandTitles];
    let lines: string[];
    if (cmd.kind === "createPlan") {
      const a = await readAnnualActor(db, session);
      const dept = a?.departments.find((d) => a.managed.has(d.id) && d.id === cmd.departmentId);
      if (!dept) throw new AnnualError("Không thể lập kế hoạch cho phòng này.");
      refs.push({ kind: "department", id: dept.id });
      lines = [dept.ten_phong_ban + " · " + cmd.year, cmd.title];
    } else {
      const p = requireResult(await getAnnualPlan(cmd.planId));
      trace.filters.planId = p.id;
      refs.push({ kind: "plan", id: p.id });
      lines = previewAction(cmd, p, refs);
    }
    const card = { domain: "desk" as const, title, data: { type: "action", command: cmd, lines } };
    return { trace, output: { title, awaitingConfirmation: true }, card };
  }
  if (name === "prepare_annual_suggestions") {
    const q = suggestInput.parse(input);
    const preview = requireResult(await suggestAnnualPlanItems(q));
    trace.filters.planId = q.planId;
    refs.push({ kind: "managedPlan", id: q.planId });
    return {
      trace,
      output: { count: preview.suggestions.length, awaitingSelection: preview.suggestions.length > 0 },
      ...(preview.suggestions.length
        ? {
            card: {
              domain: "desk",
              title: "Gợi ý hạng mục kế hoạch",
              data: { type: "suggestions", planId: q.planId, ...preview },
            },
          }
        : {}),
    };
  }
  if (name === "get_annual_item_history") {
    const q = historySearch.parse(input);
    const history = await db.$transaction(
      async (tx) => {
        const a = await readAnnualActor(tx, session);
        if (!a) throw new AnnualError("Không có quyền đọc lịch sử kế hoạch.");
        return readAnnualHistory(tx, a, q.planId, q.itemId, q.page);
      },
      { isolationLevel: "RepeatableRead" },
    );
    refs.push({ kind: "itemFull", id: q.itemId });
    if (history.wholePlan) refs.push({ kind: "wholePlan", id: q.planId });
    return {
      trace,
      output: {
        rows: history.rows.map((row) => ({ id: row.id, at: row.at, action: row.action })),
        nextPage: history.nextPage,
      },
      card: {
        domain: "desk",
        title: "Lịch sử hạng mục",
        data: { type: "history", planId: q.planId, itemId: q.itemId, rows: history.rows },
      },
    };
  }
  if (name !== "get_annual_plan") throw new AnnualError("Công cụ không tồn tại.");
  const q = detailSearch.parse(input),
    p = requireResult(await getAnnualPlan(q.planId));
  trace.filters.planId = p.id;
  refs.push({ kind: "plan", id: p.id });
  const info = {
    id: p.id,
    title: p.title,
    department: p.department,
    status: p.status,
    version: p.version,
    canManage: p.canManage,
    canReview: p.canReview,
    canSubmit: p.canSubmit,
  };
  if (q.section === "people") {
    if (!p.canManage) reject("Chỉ quản lý kế hoạch của phòng mới tra người đủ điều kiện nhận việc.");
    const people = pageOf(
      p.people.filter((person) => norm(person.name).includes(norm(q.search))),
      q.page,
    );
    refs.push({ kind: "managedPlan", id: p.id }, ...people.rows.map((person) => ({ kind: "person", id: person.id })));
    trace.results = people.rows.map((person) => ({ id: person.id, label: person.name.slice(0, 160) }));
    return {
      trace,
      output: { ...info, people: { ...people, rows: people.rows.map((person) => ({ id: person.id })) } },
    };
  }
  const items = pageOf(
    p.items.filter((i) => !i.archived && (!q.itemId || i.id === q.itemId) && norm(i.title).includes(norm(q.search))),
    q.page,
  );
  for (const item of items.rows)
    refs.push({
      kind: item.access === "full" ? "itemFull" : item.access === "progress" ? "itemProgress" : "itemAncestor",
      id: item.id,
    });
  return {
    trace,
    output: {
      ...info,
      items: {
        ...items,
        rows: items.rows.map((i) => ({
          id: i.id,
          parentId: i.parentId,
          title: i.title,
          kind: i.kind,
          version: i.version,
          target: i.target,
          due: i.due,
          status: i.status,
          points: i.points,
          assigneeId: i.assigneeId,
          outcome: i.outcome,
          blocker: i.blocker,
          canUpdate: i.canUpdate,
          canSplit: i.canSplit,
        })),
      },
    },
  };
}

export async function assertAccess(tx: Prisma.TransactionClient, session: SessionUser, trace: ChatTrace) {
  const grouped = new Map<string, Set<number>>();
  for (const ref of trace.extensionRefs ?? []) {
    const ids = grouped.get(ref.kind) ?? new Set<number>();
    ids.add(ref.id);
    grouped.set(ref.kind, ids);
  }
  const ids = (key: string) => [...(grouped.get(key) ?? [])];
  const deny = () => reject("Quyền xem nguồn dữ liệu của cuộc chat đã thay đổi.");
  const expect = async (key: string, count: Promise<number>) => {
    if ((await count) !== ids(key).length) deny();
  };
  const known = new Set([
    "plan",
    "wholePlan",
    "managedPlan",
    "department",
    "person",
    "itemFull",
    "itemProgress",
    "itemAncestor",
    "task",
    "workflow",
    "payment",
  ]);
  for (const k of grouped.keys()) if (!known.has(k)) deny();
  if (grouped.has("task")) {
    if (!canTask(session.taskActions)) deny();
    const actor = await taskActor(tx, session);
    await expect("task", tx.cong_viec_ho_tro.count({ where: { ...taskScope(actor), id: { in: ids("task") } } }));
  }
  if (grouped.has("workflow")) {
    if (!canWorkflow(session.workflowActions)) deny();
    await expect(
      "workflow",
      tx.ho_so_quy_trinh.count({ where: { ...workflowRecordScope(session), id: { in: ids("workflow") } } }),
    );
  }
  if (grouped.has("payment"))
    await expect(
      "payment",
      tx.de_nghi_ke_toan.count({ where: { ...readablePaymentRequest(session), id: { in: ids("payment") } } }),
    );
  const annual = nameIsAnnual(trace.tool) || [...grouped.keys()].some((k) => k.startsWith("item"));
  if (!annual) return;
  const a = await readAnnualActor(tx, session);
  if (!a) throw new AnnualError("Quyền xem kế hoạch của tài khoản đã thay đổi.");
  if (ids("department").some((id) => !a.managed.has(id))) deny();
  const itemKinds = ["itemFull", "itemProgress", "itemAncestor"];
  const itemIds = itemKinds.flatMap(ids);
  const items = itemIds.length
    ? await tx.muc_ke_hoach.findMany({
        where: { id: { in: itemIds }, company_id: session.companyId },
        select: { id: true, ke_hoach_id: true, deleted_at: true },
      })
    : [];
  if (items.length !== new Set(itemIds).size) deny();
  const planIds = [
    ...new Set([...ids("plan"), ...ids("managedPlan"), ...ids("wholePlan"), ...items.map((i) => i.ke_hoach_id)]),
  ];
  if (grouped.has("person") && !planIds.includes(Number(trace.filters.planId))) deny();
  if (!planIds.length) return;
  const plans = await tx.ke_hoach_nam.findMany({
    where: { ...visiblePlanScope(a), id: { in: planIds } },
    select: { id: true, department_id: true, trang_thai: true, nguoi_duyet_id: true },
  });
  if (plans.length !== planIds.length) deny();
  for (const p of plans) {
    const manages = a.managed.has(p.department_id);
    const whole = manages || canReadReviewedPlan(a, p) || (a.all && p.trang_thai === "CO_HIEU_LUC");
    if ((!manages && ids("managedPlan").includes(p.id)) || (!whole && ids("wholePlan").includes(p.id))) deny();
    if (grouped.has("person") && trace.filters.planId === p.id) {
      if (!manages) deny();
      await expect(
        "person",
        tx.nhan_su.count({ where: { ...eligiblePersonWhere(a, p.department_id), id: { in: ids("person") } } }),
      );
    }
    const related = items.filter((i) => i.ke_hoach_id === p.id);
    if (!related.length) continue;
    if (!manages && related.some((i) => i.deleted_at)) deny();
    if (whole) continue;
    const tree = await tx.muc_ke_hoach.findMany({
      where: { ke_hoach_id: p.id, company_id: session.companyId, deleted_at: null },
      select: { id: true, parent_id: true, nguoi_thuc_hien_id: true },
    });
    const access = annualAccessMap(a, p.department_id, tree, false);
    const ranks = { ancestor: 1, progress: 2, full: 3 };
    for (const i of related) {
      const level = access.get(i.id);
      const expected = grouped.get("itemFull")?.has(i.id) ? 3 : grouped.get("itemProgress")?.has(i.id) ? 2 : 1;
      if (!level || ranks[level] < expected) deny();
    }
  }
}
function nameIsAnnual(name: string) {
  return name.includes("annual");
}
