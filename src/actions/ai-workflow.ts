"use server";

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { getSession, type SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { ChatTrace } from "@/lib/ai-chat";
import type { AiJob } from "@/lib/validations/ai-governance";
import { WorkflowCommandSchema, type WorkflowCommandInput } from "@/lib/validations/workflow";
import {
  AiWorkflowAction, AiWorkflowAssigneeSearch, AiWorkflowDesign, AiWorkflowReadSchema,
  AiWorkflowRecordDraft, AiWorkflowRecordRead, AiWorkflowRecordSearch, AiWorkflowTemplateSearch,
  canUseWorkflowTool, type AiWorkflowProposal,
} from "@/lib/ai-workflow";
import { canDesignWorkflowTemplates, assigneeIssue, canWorkflow, workflowAccountWhere, workflowRecordScope } from "@/lib/workflow-access";
import { completesParallelJoin, diagramChoices, diagramForLegacyTemplate, diagramPublicationIssues, diagramStepNodes, nextAssignmentTargets, readWorkflowDiagram, type WorkflowDiagram, type WorkflowFormField } from "@/lib/workflow-diagram";
import { placeAddedDiagramNodes, verticalDiagram } from "@/lib/workflow-diagram-layout";
import { isWorkflowQrSignatureEvent, requiresWorkflowQrSignature, workflowQrSignatureActionLabel } from "@/lib/workflow-qr-signature";
import { workflowAnswerEntries, workflowHistoryFormAnswers, workflowHistoryText } from "@/lib/workflow-record-progress";
import { WORKFLOW_EVENTS } from "@/lib/workflow-labels";
import { normalizeSearchText } from "@/lib/search-text";
import { matchesDirectoryEntry } from "@/lib/employee-directory-search";
import { getWorkflowDetail } from "./workflow";

const pageSize = 20;
type RecordDetail = Extract<Awaited<ReturnType<typeof getWorkflowDetail>>, {success: true}>;
type AvailableAction = {
  command: WorkflowCommandInput["command"]; label: string;
  stepId?: number; edgeId?: string; targetName?: string; requiredNote?: string;
  qrSignature?: true;
  requiresAssignment?: true;
};
type ToolResult = { trace: ChatTrace; output: unknown; proposal?: AiWorkflowProposal };

function availableActions(detail: RecordDetail, session: SessionUser): AvailableAction[] {
  const { record, employeeId, actions } = detail;
  if (record.status === "DRAFT" && session.isActiveEmployee && employeeId === record.requesterId && canWorkflow(actions, "CREATE")) {
    return [
      ...(session.departmentId && record.template.status === "PUBLISHED" ? [{
        command: "SUBMIT" as const, label: "Gửi hồ sơ",
        ...(record.assignmentOptions.length > 0 && { requiresAssignment: true as const }),
      }] : []),
      { command: "CANCEL", label: "Hủy hồ sơ", requiredNote: "Lý do hủy" },
    ];
  }
  if (record.status !== "IN_PROGRESS") return [];
  const result: AvailableAction[] = [];
  const manage = canWorkflow(actions, "MANAGE");
  for (const step of record.steps.filter(s => s.status === "PENDING" || s.status === "BLOCKED")) {
    if (manage) result.push({ command: "REASSIGN", stepId: step.id, label: "Chuyển giao", requiredNote: "Lý do chuyển giao" });
    if (!session.isActiveEmployee || step.status !== "PENDING" || step.issue || step.employeeId !== employeeId
      || !canWorkflow(actions, step.kind === "APPROVAL" ? "APPROVE" : "EXECUTE")) continue;
    const graph = record.template.diagram;
    if (graph && step.nodeId) {
      const node = graph.nodes.find(n => n.id === step.nodeId);
      const completesJoin = completesParallelJoin(record.parallelRounds, step.branchId);
      for (const edge of diagramChoices(graph, step.nodeId)) {
        const target = graph.nodes.find(n => n.id === edge.to);
        const sign = requiresWorkflowQrSignature(node, edge, target);
        const label = edge.label.trim() || (step.kind === "APPROVAL" ? "Duyệt" : "Hoàn tất công việc");
        result.push({
          command: "FOLLOW_EDGE", stepId: step.id, edgeId: edge.id, targetName: target?.name,
          label: sign ? workflowQrSignatureActionLabel(label) : label,
          ...(sign && { qrSignature: true }),
          ...(nextAssignmentTargets(graph, edge.id, completesJoin).length > 0 && { requiresAssignment: true }),
          requiredNote: edge.requiredNoteLabel || (target?.endStatus === "REJECTED" ? "Lý do từ chối" : undefined),
        });
      }
    } else if (!graph && step.kind === "APPROVAL") {
      result.push({ command: "APPROVE", label: "Duyệt", stepId: step.id }, { command: "REJECT", label: "Từ chối", stepId: step.id, requiredNote: "Lý do từ chối" });
    } else if (!graph) result.push({ command: "COMPLETE", label: "Hoàn tất công việc", stepId: step.id });
  }
  if (manage) result.push({ command: "CANCEL", label: "Hủy hồ sơ", requiredNote: "Lý do hủy" });
  return result;
}

function templateScope(s: SessionUser): Prisma.mau_quy_trinhWhereInput {
  return { company_id: s.companyId, ...(!canDesignWorkflowTemplates(s.permissions, s.workflowActions) && { trang_thai: "PUBLISHED" }) };
}

function makeDiagram(input: z.infer<typeof AiWorkflowDesign>, previous: WorkflowDiagram | null): WorkflowDiagram | null {
  if (input.steps) {
    if (!previous) return diagramForLegacyTemplate(input.steps);
    // The short form has no node IDs. Only update fields of the existing steps in order.
    const steps = diagramStepNodes(previous);
    const updates = input.steps;
    if (steps.length !== updates.length || steps.some((step, i) => step.kind !== updates[i].kind)) return null;
    const byId = new Map(steps.map((step, i) => [step.id, updates[i]]));
    const layout = verticalDiagram(previous);
    return { ...layout, nodes: layout.nodes.map(node => ({ ...node, ...byId.get(node.id) })) };
  }
  const graph = input.diagram!;
  const draft = {
    ...(previous?.returnRouting && { returnRouting: previous.returnRouting }),
    nodes: graph.nodes.map(n => {
      const original = previous?.nodes.find(old => old.id === n.id && old.kind === n.kind);
      return { ...n, formFields: n.formFields ?? original?.formFields, qrSignature: n.qrSignature ?? original?.qrSignature,
        x: 0, y: 0, assignment: n.assignment ?? "REQUESTER_DEPARTMENT_HEAD" };
    }),
    edges: graph.edges.map(edge => {
      const original = previous?.edges.find(old => old.id === edge.id && old.from === edge.from && old.to === edge.to);
      return { ...edge, skipRequiredFields: edge.skipRequiredFields ?? original?.skipRequiredFields };
    }),
  };
  return previous ? placeAddedDiagramNodes(draft, previous) : verticalDiagram(draft);
}

function pageResult<T>(rows: T[], total: number, page: number) {
  return { rows, total, page, nextPage: page * pageSize < total ? page + 1 : null };
}

function answerPreview(fields: WorkflowFormField[] | undefined, values: unknown, limit: number) {
  const text = workflowAnswerEntries(fields, values).map(({ label, value }) => `${label}: ${value}`).join("\n");
  return text ? { text: text.slice(0, limit), truncated: text.length > limit } : undefined;
}

export async function executeAiWorkflowTool(name: string, input: unknown, job: AiJob = "GENERAL"): Promise<ToolResult> {
  const session = await getSession();
  const trace: ChatTrace = { tool: name, filters: {}, references: [] };
  const fail = (error: string): ToolResult => ({ output: { error }, trace });
  const prepared = (proposal: AiWorkflowProposal): ToolResult => ({ output: { prepared: true, saved: false }, proposal, trace });
  if (!session || !canUseWorkflowTool(session, job, name)) return fail("Bạn chưa có quyền dùng công cụ quy trình cho tác vụ này.");
  const link = (kind: "template" | "record", rows: {id: number; label: string}[]) => {
    trace.references.push({ kind: kind === "template" ? "workflowTemplates" : "workflowRecords", ids: rows.map(r => r.id) });
    trace.workflowLinks = rows.map(row => ({ kind, ...row }));
  };

  try {
    if (name === "search_workflow_templates") {
      const v = AiWorkflowTemplateSearch.parse(input);
      trace.filters = { search: v.search, page: v.page, status: v.status ?? null,
        templateDesignerScope: v.status !== "PUBLISHED" && canDesignWorkflowTemplates(session.permissions, session.workflowActions) };
      const where: Prisma.mau_quy_trinhWhereInput = {
        AND: [templateScope(session), {
          trang_thai: v.status,
          ...(v.search && { OR: [{ ma: { contains: v.search, mode: "insensitive" } }, { ten: { contains: v.search, mode: "insensitive" } }] }),
        }],
      };
      const [rows, total] = await db.$transaction([db.mau_quy_trinh.findMany({
        where, select: { id: true, ma: true, ten: true, phien_ban: true, trang_thai: true },
        orderBy: [{ ma: "asc" }, { phien_ban: "desc" }], skip: (v.page - 1) * pageSize, take: pageSize,
      }), db.mau_quy_trinh.count({ where })]);
      link("template", rows.map(r => ({ id: r.id, label: r.ten })));
      return { trace, output: pageResult(rows.map(r => ({ id: r.id, code: r.ma, name: r.ten, revision: r.phien_ban, status: r.trang_thai })), total, v.page) };
    }

    if (name === "lookup_workflow_assignees") {
      const v = AiWorkflowAssigneeSearch.parse(input);
      const departmentQuery = normalizeSearchText(v.search).replace(/[^a-z0-9]+/g, " ").trim();
      const headPrefix = /^(?:(?:truong|(?:nguoi )?phu trach) (?:phong|ban|bo phan|don vi)|nguoi phu trach)(?:\s+|$)/;
      const headsOnly = v.departmentHeadOnly || headPrefix.test(departmentQuery);
      const departmentName = departmentQuery.replace(headPrefix, "").replace(/^(phong|ban|bo phan|trung tam)\s+/, "");
      trace.filters = { search: v.search, page: v.page, kind: v.kind, departmentHeadOnly: headsOnly };

      // Chỉ đọc nhãn phòng để khớp tên viết tắt. Danh sách nhân sự vẫn được lọc quyền và phân trang tại DB.
      const departments = departmentName ? await db.phong_ban.findMany({
        where: { company_id: session.companyId }, select: { id: true, ten_phong_ban: true, ma_phong_ban: true },
      }) : [];
      const departmentIds = departments.filter(d => matchesDirectoryEntry({
        kind: "departments", name: d.ten_phong_ban, code: d.ma_phong_ban,
      }, departmentName)).map(d => d.id);
      // Người phụ trách có thể công tác ở một phòng khác. Liên kết phân công là căn cứ chọn trưởng phòng.
      const managesDepartment = { danh_sach_phong_phu_trach: { some: {
        company_id: session.companyId, ...((departmentName || !headsOnly) && { id: { in: departmentIds } }),
      } } };
      const where: Prisma.nhan_suWhereInput = {
        company_id: session.companyId, tinh_trang_lam_viec: "ACTIVE",
        danh_sach_tai_khoan: { some: workflowAccountWhere(session.companyId, v.kind === "APPROVAL" ? "APPROVE" : "EXECUTE") },
        ...(headsOnly ? managesDepartment : v.search && { OR: [
          { ho_ten: { contains: v.search, mode: "insensitive" } }, { ma_nhan_su: { contains: v.search, mode: "insensitive" } },
          { department_id: { in: departmentIds } }, managesDepartment,
        ] }),
      };
      const [rows, total] = await db.$transaction([db.nhan_su.findMany({
        where, select: {
          id: true, ho_ten: true, ma_nhan_su: true, chuc_vu: true, phong_ban: { select: { ten_phong_ban: true } },
          danh_sach_phong_phu_trach: { where: { company_id: session.companyId }, select: { ten_phong_ban: true }, orderBy: { id: "asc" } },
        }, orderBy: [{ ho_ten: "asc" }, { id: "asc" }],
        take: pageSize, skip: (v.page - 1) * pageSize,
      }), db.nhan_su.count({ where })]);
      trace.references = [{ kind: "people", ids: rows.map(r => r.id) }];
      return { trace, output: pageResult(rows.map(r => ({
        id: r.id, name: r.ho_ten, code: r.ma_nhan_su, position: r.chuc_vu, department: r.phong_ban?.ten_phong_ban ?? null,
        managedDepartments: r.danh_sach_phong_phu_trach.map(d => d.ten_phong_ban),
      })), total, v.page) };
    }

    if (name === "search_workflow_records") {
      const v = AiWorkflowRecordSearch.parse(input);
      trace.filters = { search: v.search, page: v.page, scope: v.scope, status: v.status ?? null, stepKind: v.stepKind ?? null,
        companyRecordScope: v.scope === "visible" && canWorkflow(session.workflowActions, "MANAGE") };
      const permittedKinds = (["APPROVAL", "TASK"] as const).filter(kind => canWorkflow(session.workflowActions, kind === "APPROVAL" ? "APPROVE" : "EXECUTE") && (!v.stepKind || v.stepKind === kind));
      const where: Prisma.ho_so_quy_trinhWhereInput = { AND: [workflowRecordScope(session), {
        trang_thai: v.status,
        ...(v.scope === "requested" && { nguoi_gui_id: session.employeeId ?? -1 }),
        ...(v.scope === "assigned" ? {
          danh_sach_buoc: { some: { nguoi_duoc_giao_id: session.isActiveEmployee && session.employeeId || -1, trang_thai: "PENDING", buoc_mau: { loai_buoc: { in: permittedKinds } } } },
        } : v.stepKind ? { danh_sach_buoc: { some: { trang_thai: "PENDING", buoc_mau: { loai_buoc: v.stepKind } } } } : {}),
        ...(v.search && { OR: [{ ma: { contains: v.search, mode: "insensitive" } }, { tieu_de: { contains: v.search, mode: "insensitive" } }, { mau: { ten: { contains: v.search, mode: "insensitive" } } }] }),
      }] };
      const [rows, total] = await db.$transaction([db.ho_so_quy_trinh.findMany({
        where, select: { id: true, ma: true, tieu_de: true, trang_thai: true, nguoi_gui: { select: { ho_ten: true } } },
        orderBy: [{ updated_at: "desc" }, { id: "desc" }], take: pageSize, skip: (v.page - 1) * pageSize,
      }), db.ho_so_quy_trinh.count({ where })]);
      link("record", rows.map(r => ({ id: r.id, label: r.tieu_de })));
      return { trace, output: pageResult(rows.map(r => ({ id: r.id, code: r.ma, title: r.tieu_de, status: r.trang_thai, requester: r.nguoi_gui.ho_ten })), total, v.page) };
    }

    if (name === "get_workflow_template" || name === "prepare_workflow_publication") {
      const { id } = AiWorkflowReadSchema.parse(input);
      const t = await db.mau_quy_trinh.findFirst({
        where: { ...templateScope(session), id },
        select: { id: true, ma: true, ten: true, mo_ta: true, phien_ban: true, trang_thai: true, updated_at: true, so_do: true,
          danh_sach_buoc: { orderBy: { thu_tu: "asc" }, select: { ten: true, huong_dan: true, loai_buoc: true, cach_chon_nguoi: true, nguoi_chi_dinh_id: true, nguoi_chi_dinh: { select: { ho_ten: true } } } } },
      });
      if (!t) return fail("Không tìm thấy mẫu trong phạm vi được xem.");
      link("template", [{ id, label: t.ten }]);
      const version = t.updated_at.toISOString();
      const diagram = readWorkflowDiagram(t.so_do);
      if (name === "prepare_workflow_publication") {
        if (t.trang_thai !== "DRAFT") return fail("Chỉ phát hành được phiên bản mẫu đang ở trạng thái nháp.");
        const steps = diagram ? diagramStepNodes(diagram).map(n => ({ kind: n.kind, employeeId: n.assignment === "SPECIFIC_EMPLOYEE" ? n.employeeId : null, name: n.name }))
          : t.danh_sach_buoc.map(b => ({ kind: b.loai_buoc, employeeId: b.nguoi_chi_dinh_id, name: b.ten }));
        if (!steps.length) return fail("Mẫu cần có ít nhất một bước xử lý.");
        if (diagram) {
          const [issue] = diagramPublicationIssues(diagram);
          if (issue) return fail(issue);
        }
        for (const step of steps) if (step.employeeId) {
          const issue = await assigneeIssue(db, session.companyId, step.employeeId, step.kind);
          if (issue) return fail(`${step.name}: ${issue}`);
        }
        const current = await db.mau_quy_trinh.findFirst({
          where: { company_id: session.companyId, ma: t.ma, trang_thai: "PUBLISHED" }, select: { phien_ban: true },
        });
        return prepared({ kind: "publish", templateName: t.ten, code: t.ma, revision: t.phien_ban,
          replacesRevision: current?.phien_ban ?? null, values: { id, version, command: "PUBLISH" } });
      }
      const steps = t.danh_sach_buoc.map(b => ({ name: b.ten, instructions: b.huong_dan ?? "", kind: b.loai_buoc,
        assignment: b.cach_chon_nguoi, employeeId: b.nguoi_chi_dinh_id, employeeName: b.nguoi_chi_dinh?.ho_ten }));
      const compactDiagram = diagram && { nodes: diagram.nodes.map(n => ({
        id: n.id, name: n.name, kind: n.kind, instructions: n.instructions, output: n.output, joinId: n.joinId,
        endStatus: n.endStatus, assignment: n.assignment, employeeId: n.employeeId, formFields: n.formFields, qrSignature: n.qrSignature,
      })), edges: diagram.edges };
      return { trace, output: { id, code: t.ma, name: t.ten, description: t.mo_ta, version, revision: t.phien_ban, status: t.trang_thai, steps, diagram: compactDiagram } };
    }

    if (name === "prepare_workflow_template") {
      const v = AiWorkflowDesign.parse(input);
      const existing = await db.mau_quy_trinh.findFirst({ where: {
        company_id: session.companyId, ...(v.id ? { id: v.id } : { ma: v.code }),
      }, select: { id: true, ma: true, ten: true, updated_at: true, trang_thai: true, so_do: true } });
      if (v.id) {
        if (!existing || existing.trang_thai !== "DRAFT" || existing.ma !== v.code || existing.updated_at.toISOString() !== v.version)
          return fail("Mẫu nháp hoặc phiên bản đã thay đổi. Đọc lại mẫu trước khi sửa.");
        link("template", [{ id: existing.id, label: existing.ten }]);
      } else if (existing) return fail("Mã mẫu đã tồn tại. Tra cứu mẫu hiện có hoặc chọn một mã mới.");
      const diagram = makeDiagram(v, existing ? readWorkflowDiagram(existing.so_do) : null);
      if (!diagram) return fail("Để thêm, bỏ hoặc đổi loại bước trên mẫu đã vẽ, dùng diagram từ get_workflow_template và giữ ID các bước cũ.");
      const [issue] = diagramPublicationIssues(diagram);
      if (issue) return fail(issue);
      const ids = new Set<number>();
      for (const step of diagramStepNodes(diagram)) if (step.assignment === "SPECIFIC_EMPLOYEE" && step.employeeId) {
        const issue = await assigneeIssue(db, session.companyId, step.employeeId, step.kind);
        if (issue) return fail(`${step.name}: ${issue}`);
        ids.add(step.employeeId);
      }
      const rows = ids.size ? await db.nhan_su.findMany({ where: { company_id: session.companyId, id: { in: [...ids] } }, select: { id: true, ho_ten: true } }) : [];
      if (ids.size) trace.references.push({ kind: "people", ids: [...ids] });
      return prepared({ kind: "template", values: { ...(v.id && { id: v.id, version: v.version }), code: v.code, name: v.name, description: v.description, diagram },
        people: rows.map(row => ({ id: row.id, name: row.ho_ten })) });
    }
    if (name === "prepare_workflow_record") {
      const values = AiWorkflowRecordDraft.parse(input);
      if (values.id) {
        const draft = await db.ho_so_quy_trinh.findFirst({
          where: { company_id: session.companyId, id: values.id, nguoi_gui_id: session.employeeId ?? -1, trang_thai: "DRAFT" },
          select: { id: true, tieu_de: true, updated_at: true },
        });
        if (!draft || draft.updated_at.toISOString() !== values.version)
          return fail("Chỉ sửa hồ sơ nháp của chính bạn ở phiên bản hiện tại. Hãy đọc lại hồ sơ.");
        link("record", [{ id: draft.id, label: draft.tieu_de }]);
      }
      const t = await db.mau_quy_trinh.findFirst({ where: { id: values.templateId, company_id: session.companyId, trang_thai: "PUBLISHED" }, select: { id: true, ten: true } });
      if (!t) return fail("Chọn một phiên bản mẫu đang phát hành trong công ty.");
      if (values.id) trace.references.push({ kind: "workflowTemplates", ids: [t.id] });
      else link("template", [{ id: t.id, label: t.ten }]);
      return prepared({ kind: "record", templateName: t.ten, values });
    }

    const action = name === "prepare_workflow_action" ? AiWorkflowAction.parse(input) : null;
    const { id, historyPage } = action ? { id: action.id, historyPage: 1 } : AiWorkflowRecordRead.parse(input);
    const result = await getWorkflowDetail(id);
    if (!result.success) return fail(result.message);
    const r = result.record;
    link("record", [{ id, label: r.title }]);
    const available = availableActions(result, session);
    if (!action) {
      const end = Math.max(0, r.history.length - (historyPage - 1) * pageSize);
      const history = r.history.slice(Math.max(0, end - pageSize), end).map(e => ({
        action: e.action, label: WORKFLOW_EVENTS[e.action] ?? e.action, stepId: e.stepId,
        stepName: workflowHistoryText(e, "nodeName") || r.steps.find(b => b.id === e.stepId)?.name,
        decision: workflowHistoryText(e, "edgeLabel") || undefined, nextStep: workflowHistoryText(e, "toNodeName") || undefined,
        actor: e.actor, reason: e.reason, at: e.time,
        ...(isWorkflowQrSignatureEvent(e.action, e.details) && { qrSignature: true }),
        answers: answerPreview(r.template.diagram?.nodes.find(n => n.id === workflowHistoryText(e, "nodeId"))?.formFields, workflowHistoryFormAnswers(e), 2000),
      }));
      return { trace, output: {
        id, code: r.code, title: r.title, content: r.content, status: r.status, version: r.version, requester: r.requester,
        answers: answerPreview(r.template.diagram?.nodes.find(n => n.kind === "START")?.formFields, r.formAnswers, 8000),
        templateId: r.template.id, templateName: r.template.name, department: r.department, history, totalHistory: r.history.length,
        historyPage, nextHistoryPage: end > pageSize ? historyPage + 1 : null,
        steps: r.steps.map(b => ({ id: b.id, name: b.name, kind: b.kind, assignee: b.employeeName, status: b.status, issue: b.issue })),
        availableActions: job === "LOOKUP" ? [] : available,
      } };
    }
    const choice = available.find(a => a.command === action.command && a.edgeId === action.edgeId && a.stepId === action.stepId);
    if (!choice) return fail("Thao tác đã chọn không phù hợp với quyền, bước hoặc trạng thái hiện tại. Đọc lại hồ sơ để xem các lựa chọn.");
    if (choice.requiresAssignment) return fail(`Mở hồ sơ /workflows/${id} và chọn phòng ban, người xử lý cho từng bước cần phân công trước khi chuyển.`);
    if (choice.requiredNote && !action.reason) return fail(`Cần người dùng cung cấp “${choice.requiredNote}”.`);
    const step = r.steps.find(b => b.id === choice.stepId);
    if (action.command !== "REASSIGN" && action.employeeId) return fail("Chỉ chọn người nhận khi chuyển giao bước.");
    let employeeName: string | undefined;
    if (action.command === "REASSIGN" && step) {
      const issue = await assigneeIssue(db, session.companyId, action.employeeId ?? null, step.kind);
      if (issue) return fail(issue);
      const employee = await db.nhan_su.findFirst({ where: { id: action.employeeId, company_id: session.companyId }, select: { id: true, ho_ten: true } });
      if (!employee) return fail("Không tìm thấy người nhận trong công ty.");
      employeeName = employee.ho_ten;
      trace.references.push({ kind: "people", ids: [employee.id] });
    }
    const values = WorkflowCommandSchema.parse({
      ...action, version: r.version, ...(step && { stepVersion: step.version }),
      ...(choice.qrSignature && { qrSignatureConfirmed: true }),
    });
    return prepared({ kind: "action", recordTitle: r.title, actionLabel: choice.label, values,
      ...(step && { stepName: step.name }), ...(choice.targetName && { targetName: choice.targetName }), ...(employeeName && { employeeName }) });
  } catch (error) {
    if (error instanceof z.ZodError) return fail(`Kiểm tra thông tin quy trình: ${error.issues[0]?.message || "Dữ liệu chưa hợp lệ."}`);
    return fail("Chưa tra cứu hoặc chuẩn bị được quy trình. Hãy thử lại.");
  }
}
