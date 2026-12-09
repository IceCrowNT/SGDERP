import type { WorkflowDiagram, WorkflowFormField } from "./workflow-diagram";
import { WORKFLOW_EVENTS } from "./workflow-labels";

type HistoryEntry = {
  action: string;
  actor: string;
  time: string;
  reason: string | null;
  details: unknown;
  stepId: number | null;
};

type RecordStep = {
  id: number;
  nodeId: string | null;
  name: string;
  status: string;
  employeeName?: string | null;
  issue?: string | null;
};

export type WorkflowProgressRecord = {
  status: string;
  issue: string | null;
  template: { diagram: WorkflowDiagram | null };
  steps: RecordStep[];
  history: HistoryEntry[];
};

export type WorkflowVisit = {
  nodeId: string | null;
  name: string;
  visit: number;
  state: "done" | "current" | "blocked" | "rejected" | "cancelled";
  actor?: string;
  time?: string;
  decision?: string;
  note?: string;
  noteLabel?: string;
  formAnswers?: Record<string, string>;
};

export function workflowHistoryFormAnswers(entry: { details: unknown } | undefined): Record<string, string> | undefined {
  const details = entry?.details;
  if (!details || typeof details !== "object" || !("formAnswers" in details)) return;
  const answers = details.formAnswers;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return;
  return Object.fromEntries(Object.entries(answers).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

export function workflowAnswerEntries(fields: WorkflowFormField[] | undefined, values: unknown) {
  if (!fields || !values || typeof values !== "object" || Array.isArray(values)) return [];
  const answers = values as Record<string, unknown>;
  return fields.flatMap(({ key, label }) => {
    const value = answers[key];
    return typeof value === "string" && value.trim() ? [{ key, label, value }] : [];
  });
}

export function workflowHistoryText(entry: { details: unknown } | undefined, key: string): string {
  const details = entry?.details;
  if (!details || typeof details !== "object" || Array.isArray(details)) return "";
  const value: unknown = (details as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

export function buildWorkflowRecordProgress(record: WorkflowProgressRecord, displayDiagram?: WorkflowDiagram) {
  const visits: WorkflowVisit[] = [];
  const followedEdgeIds = new Set<string>();
  const visitCounts = new Map<string, number>();
  const graph = record.template.diagram;
  const legacyDiagram = graph ? undefined : displayDiagram;

  function append(visit: Omit<WorkflowVisit, "visit">) {
    const count = visit.nodeId ? (visitCounts.get(visit.nodeId) ?? 0) + 1 : 1;
    if (visit.nodeId) visitCounts.set(visit.nodeId, count);
    visits.push({ ...visit, visit: count });
  }

  // Each graph departure is durable. The step table, in contrast, reuses its row on a return.
  const assignments = new Map<number, HistoryEntry>();
  const decisions = new Map<number, HistoryEntry>();
  let lastAssignment: HistoryEntry | undefined;
  let ending: HistoryEntry | undefined;
  for (const event of record.history) {
    if (event.action === "EDGE_FOLLOWED" && graph) {
      const edgeId = workflowHistoryText(event, "edgeId");
      if (edgeId) followedEdgeIds.add(edgeId);
      const nodeId = workflowHistoryText(event, "nodeId");
      if (!nodeId || graph.nodes.find(n => n.id === nodeId)?.kind === "PARALLEL_SPLIT") continue;
      append({
        nodeId, name: workflowHistoryText(event, "nodeName") || graph.nodes.find(n => n.id === nodeId)?.name || nodeId,
        state: "done", actor: event.actor, time: event.time, decision: workflowHistoryText(event, "edgeLabel") || undefined,
        note: event.reason ?? undefined, noteLabel: workflowHistoryText(event, "requiredNoteLabel") || undefined,
        formAnswers: workflowHistoryFormAnswers(event),
      });
    } else if (event.action === "PARALLEL_STARTED") {
      append({ nodeId: workflowHistoryText(event, "nodeId"), name: workflowHistoryText(event, "nodeName"), state: "done", actor: event.actor, time: event.time });
    } else if (event.stepId != null && (event.action === "STEP_ASSIGNED" || event.action === "BLOCKED")) {
      assignments.set(event.stepId, event);
      lastAssignment = event;
    } else if (!graph && event.action === "SUBMITTED") {
      const start = legacyDiagram?.nodes.find(node => node.kind === "START");
      append({ nodeId: start?.id ?? null, name: "Gửi hồ sơ", state: "done", actor: event.actor, time: event.time });
    } else if (!graph && event.stepId != null && ["APPROVED", "REJECTED", "TASK_COMPLETED"].includes(event.action)) {
      decisions.set(event.stepId, event);
      if (event.action === "REJECTED") ending = event;
    } else if (["FINISHED", "REJECTED", "CANCELLED"].includes(event.action)) {
      ending = event;
    }
  }

  for (const step of record.steps) {
    const nodeId = step.nodeId ?? `legacy-${step.id}`;
    const actor = step.employeeName ?? undefined;
    const assignment = assignments.get(step.id);
    if (record.status === "IN_PROGRESS" && (step.status === "PENDING" || step.status === "BLOCKED")) {
      append({ nodeId, name: step.name, state: step.status === "BLOCKED" || (step.issue === undefined ? record.issue : step.issue) ? "blocked" : "current",
        actor, time: assignment?.time, note: (step.issue === undefined ? record.issue : step.issue) ?? undefined });
    } else if (record.status === "CANCELLED" && step.status === "CANCELLED" && (graph ? assignments.has(step.id) : lastAssignment?.stepId === step.id)) {
      // Legacy cancellation also cancels future WAITING rows. Only the actual assignment was interrupted.
      append({ nodeId, name: step.name, state: "cancelled", actor });
    } else if (!graph && ["APPROVED", "COMPLETED", "REJECTED"].includes(step.status)) {
      const decision = decisions.get(step.id);
      append({ nodeId, name: step.name, state: step.status === "REJECTED" ? "rejected" : "done",
        actor: decision?.actor ?? actor, time: decision?.time, decision: decision && WORKFLOW_EVENTS[decision.action],
        note: decision?.reason ?? undefined });
    }
  }

  const terminalNames: Record<string, string> = {
    COMPLETED: "Hoàn tất quy trình", REJECTED: "Hồ sơ bị từ chối", CANCELLED: "Hồ sơ đã hủy",
  };
  const terminalName = terminalNames[record.status];
  const legacyEnd = legacyDiagram?.nodes.find(node => node.kind === "END" && (node.endStatus ?? "COMPLETED") === record.status);
  if (terminalName && (legacyEnd || !(record.status === "REJECTED" && visits.at(-1)?.state === "rejected"))) {
    const nodeId = workflowHistoryText(ending, "nodeId") || legacyEnd?.id || null;
    const state = record.status === "REJECTED" ? "rejected" : record.status === "CANCELLED" ? "cancelled" : "done";
    const reason = ending?.reason;
    append({ nodeId, name: workflowHistoryText(ending, "nodeName") || terminalName, state,
      actor: ending?.actor, time: ending?.time, note: reason && reason !== visits.at(-1)?.note ? reason : undefined });
  }

  if (legacyDiagram) {
    // Sequential templates have no edge events. Only join consecutive recorded visits.
    for (let index = 1; index < visits.length; index++) {
      const edge = legacyDiagram.edges.find(edge => edge.from === visits[index - 1].nodeId && edge.to === visits[index].nodeId);
      if (edge) followedEdgeIds.add(edge.id);
    }
  }
  return { visits, followedEdgeIds };
}
