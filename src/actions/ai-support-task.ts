"use server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { availableAcceptanceModes, TASK_EVENTS, TASK_STATUS, taskActionAvailability } from "@/lib/support-task";
import { canUseBusinessTool } from "@/lib/ai-tool-access";
import type { AiJob } from "@/lib/validations/ai-governance";
import {
  taskActor,
  resolveTaskDraft,
  accountTaskWhere,
  TaskError,
} from "@/lib/support-task-access";
import { getCreatedTaskByRequest, getSupportTask, getSupportTasks, getTaskOptions } from "./support-task";
import { matchesDirectoryEntry } from "@/lib/employee-directory-search";
import {
  SupportTargetLookupSchema,
  SupportTicketDraftSchema,
  TaskProposalSchema,
  TaskReadSchema,
  TaskSearchSchema,
  supportDraft,
  type AiSupportDraft,
  type SupportTarget,
} from "@/lib/ai-support-task";
import type { ChatTrace } from "@/lib/ai-chat";

type VisibleTask = Extract<Awaited<ReturnType<typeof getSupportTask>>, { success: true }>["task"];
function taskSummary(task: VisibleTask) {
  return {
    id: task.id, title: task.tieu_de, status: TASK_STATUS[task.trang_thai],
    requester: task.nguoi_yeu_cau.ho_ten, department: task.phong_ho_tro.ten_phong_ban,
    recipient: task.nguoi_duoc_yeu_cau?.ho_ten ?? null, worker: task.nguoi_thuc_hien?.ho_ten ?? null,
    reviewer: task.nguoi_nghiem_thu?.ho_ten ?? null, deadline: task.han_hoan_thanh, updatedAt: task.updated_at,
  };
}

export async function executeAiSupportTaskTool(
  name: string,
  input: unknown,
  requestId: string,
  job: AiJob = "GENERAL",
): Promise<{ output: unknown; trace: ChatTrace; draft?: AiSupportDraft }> {
  const s = await getSession(),
    trace: ChatTrace = { tool: name, filters: {}, references: [] };
  const fail = (error: string) => ({ output: { error }, trace });
  if (!s || !canUseBusinessTool(s, job, name))
    return fail("Bạn chưa có quyền dùng công cụ Công việc trong tác vụ này.");
  const readOnly = job === "LOOKUP";
  try {
    if (name === "search_support_tasks") {
      const filters = TaskSearchSchema.parse(input);
      const result = await getSupportTasks(filters);
      if (!result.success) return fail(result.message);
      trace.filters = { ...filters, search: filters.search.slice(0, 120), page: result.page };
      trace.supportTasks = result.rows.map(t => ({ id: t.id, title: t.tieu_de, version: t.version, readOnly }));
      return {
        output: { rows: result.rows.map(taskSummary), total: result.total, page: result.page, nextPage: result.page < result.pages ? result.page + 1 : null },
        trace,
      };
    }
    if (name === "get_support_task" || name === "prepare_support_task_action") {
      const proposal = name === "prepare_support_task_action" ? TaskProposalSchema.parse(input) : null;
      const lookup = proposal ? { id: proposal.id, historyPage: 1 } : TaskReadSchema.parse(input);
      let id = lookup.id;
      if (lookup.requestId) {
        const submitted = await getCreatedTaskByRequest(lookup.requestId);
        if (!submitted.success) return fail(submitted.message);
        if (!submitted.task) return { output: { submitted: false }, trace };
        id = submitted.task.id;
      }
      if (id === undefined) return fail("Chưa xác định được công việc.");
      const result = await getSupportTask(id, lookup.historyPage);
      if (!result.success) return fail(result.message);
      const available = taskActionAvailability(result.buttons);
      const task = result.task;
      const card = { id: task.id, title: task.tieu_de, version: task.version, readOnly };
      trace.filters = { id: task.id, historyPage: lookup.historyPage };
      trace.supportTasks = [card];
      if (proposal && !available[proposal.action])
        return fail("Bạn không thể thực hiện thao tác này ở trạng thái hiện tại của công việc.");
      if (proposal) {
        trace.supportTasks = [{ ...card, requestedAction: proposal.action, reason: proposal.reason }];
        return { output: { prepared: true, saved: false }, trace };
      }
      return {
        output: {
          ...taskSummary(task), description: task.noi_dung, priority: task.muc_do,
          requirePhoto: task.yeu_cau_anh_ket_qua,
          availableActions: readOnly ? [] : Object.entries(available).filter(([, allowed]) => allowed).map(([action]) => action),
          historyPage: lookup.historyPage, historyPages: result.historyPages,
          history: result.history.map(e => ({
            event: TASK_EVENTS[e.hanh_dong] ?? e.hanh_dong, reason: e.ly_do, actor: e.nhan_su_thao_tac?.ho_ten, at: e.created_at,
          })),
        }, trace,
      };
    }
    if (name === "lookup_support_targets") {
      const v = SupportTargetLookupSchema.parse(input),
        r = await getTaskOptions();
      if (!r.success) return fail(r.message);
      const people = r.people.map(p => ({ id: p.id, kind: "people" as const, name: p.name, code: p.code, position: p.position, department: p.department, departmentCode: p.departmentCode, canReceive: p.canReceive, unavailableReason: p.unavailableReason }));
      const departments = r.departments.map(d => ({ id: d.id, kind: "departments" as const, name: d.name, code: d.code, position: "", department: "", canReceive: d.canReceive, unavailableReason: d.unavailableReason }));
      let matched = [...(v.kind !== "departments" ? people : []), ...(v.kind !== "people" ? departments : [])].filter(x => matchesDirectoryEntry(x, v.search));
      const fallbackToPeople = v.kind === "departments" && v.search.length > 0 && matched.length === 0;
      if (fallbackToPeople) matched = people.filter(x => matchesDirectoryEntry(x, v.search));
      matched.sort((a, b) => Number(b.canReceive) - Number(a.canReceive) || a.name.localeCompare(b.name, "vi") || a.kind.localeCompare(b.kind) || a.id - b.id);
      const rows: SupportTarget[] = matched.slice((v.page - 1) * 20, v.page * 20).map(x => ({ id: x.id, kind: x.kind, name: x.name, code: x.code, position: x.position, department: x.department, canReceive: x.canReceive, unavailableReason: x.unavailableReason }));
      trace.filters = { kind: v.kind, search: v.search, page: v.page };
      trace.references = (["people", "departments"] as const).map(kind => ({ kind, ids: rows.filter(r => r.kind === kind).map(r => r.id) }));
      trace.supportTargets = rows;
      const nextPage = v.page * 20 < matched.length ? v.page + 1 : null;
      return { output: { rows, total: matched.length, hasMore: nextPage !== null, nextPage, fallbackToPeople }, trace };
    }
    if (name !== "prepare_support_ticket") return fail("Công cụ không hợp lệ.");
    const v = SupportTicketDraftSchema.parse(input);
    z.string().uuid().parse(requestId);
    const modes = await db.$transaction(async (tx) => {
      const a = await taskActor(tx, s, "CREATE");
      const { manager, target } = await resolveTaskDraft(tx, a, v);
      const reviewers = await tx.tai_khoan.findMany({
        where: { ...accountTaskWhere(s.companyId, "ACCEPT"), employee_id: { in: manager ? [manager.id, a.person.id] : [a.person.id] } },
        select: { employee_id: true },
      });
      const ids = new Set(reviewers.map(row => row.employee_id));
      return availableAcceptanceModes(ids.has(a.person.id), Boolean(manager && ids.has(manager.id)), manager?.id ?? null, target.nguoi_duoc_yeu_cau_id);
    });
    trace.references = [
      {
        kind: v.targetType === "CA_NHAN" ? "people" : "departments",
        ids: [v.targetId],
      },
    ];
    return {
      output: { prepared: true, saved: false },
      trace,
      draft: supportDraft({ requestId, values: { ...v, startAt: null }, ...(!modes.includes(v.acceptance) && { acceptanceChoices: modes }) }),
    };
  } catch (e) {
    if (e instanceof z.ZodError)
      return fail(
        "Thông tin công việc chưa hợp lệ. Kiểm tra tham số của công cụ rồi thử lại.",
      );
    if (e instanceof TaskError) return fail(e.message);
    return fail("Chưa lập được phiếu giao việc. Vui lòng thử lại.");
  }
}
