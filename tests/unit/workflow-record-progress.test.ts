import { strict as assert } from "node:assert";
import { test } from "node:test";
import { buildWorkflowRecordProgress, type WorkflowProgressRecord } from "../../src/lib/workflow-record-progress";
import { createDiagramNode, diagramForLegacyTemplate, legacyStepNodeId, type WorkflowDiagram } from "../../src/lib/workflow-diagram";

const graph: WorkflowDiagram = {
  nodes: [
    { ...createDiagramNode("APPROVAL", 300, 0), id: "review", name: "Chọn báo giá" },
    { ...createDiagramNode("END", 500, 200), id: "declined", name: "Dừng mua", endStatus: "REJECTED" },
    { ...createDiagramNode("START", 0, 0), id: "start", name: "Mở hồ sơ" },
    { ...createDiagramNode("TASK", 100, 0), id: "quote", name: "Lấy báo giá" },
    { ...createDiagramNode("END", 500, 0), id: "approved", name: "Đã chọn báo giá" },
  ],
  edges: [
    { id: "send", from: "start", to: "quote", label: "" },
    { id: "submit", from: "quote", to: "review", label: "Trình báo giá" },
    { id: "return", from: "review", to: "quote", label: "Hỏi lại", requiredNoteLabel: "Nội dung cần hỏi lại" },
    { id: "accept", from: "review", to: "approved", label: "Chọn báo giá" },
    { id: "stop", from: "review", to: "declined", label: "Dừng mua" },
  ],
};
type Event = WorkflowProgressRecord["history"][number];
function event(action: string, props: Partial<Event> = {}): Event {
  return { action, time: "2026-11-28T01:00:00.000Z", actor: "Người lập", reason: null, details: null, stepId: null, ...props };
}
function edge(id: string, actor: string, reason: string | null = null, formAnswers?: Record<string, string>) {
  const e = graph.edges.find(e => e.id === id)!;
  return event("EDGE_FOLLOWED", {
    actor, reason,
    details: { edgeId: id, nodeId: e.from, toNodeId: e.to, edgeLabel: e.label, requiredNoteLabel: e.requiredNoteLabel, formAnswers },
  });
}
function record(props: Partial<WorkflowProgressRecord> = {}): WorkflowProgressRecord {
  return { status: "IN_PROGRESS", issue: null, template: { diagram: graph }, history: [], steps: [], ...props };
}

test("a second visit is distinct from a handover and preserves the actual previous actor and return note", () => {
  const r = record({
    history: [
      edge("send", "Người lập"),
      event("STEP_ASSIGNED", { stepId: 1 }),
      edge("submit", "Người lấy báo giá lần đầu", null, { ma_bao_gia: "BG-01" }),
      event("STEP_ASSIGNED", { stepId: 2 }),
      edge("return", "Trưởng phòng", "Hỏi lại thời hạn bảo hành"),
      event("BLOCKED", { stepId: 1 }),
      event("REASSIGNED", { stepId: 1 }),
      event("STEP_ASSIGNED", { stepId: 1 }),
    ],
    steps: [
      { id: 2, nodeId: "review", name: "Chọn báo giá", status: "COMPLETED" },
      { id: 1, nodeId: "quote", name: "Lấy báo giá", status: "PENDING", employeeName: "Người thay thế" },
    ],
  });
  const { visits, followedEdgeIds } = buildWorkflowRecordProgress(r);
  assert.deepEqual(visits.map(v => [v.nodeId, v.visit, v.state, v.actor]), [
    ["start", 1, "done", "Người lập"], ["quote", 1, "done", "Người lấy báo giá lần đầu"],
    ["review", 1, "done", "Trưởng phòng"], ["quote", 2, "current", "Người thay thế"],
  ]);
  assert.equal(visits[2].decision, "Hỏi lại");
  assert.equal(visits[2].noteLabel, "Nội dung cần hỏi lại");
  assert.equal(visits[2].note, "Hỏi lại thời hạn bảo hành");
  assert.deepEqual(visits[1].formAnswers, { ma_bao_gia: "BG-01" });
  assert.equal(visits[3].formAnswers, undefined);
  assert.deepEqual([...followedEdgeIds], ["send", "submit", "return"]);
  const blocked = buildWorkflowRecordProgress({ ...r, issue: "Đã thu hồi quyền thực hiện" }).visits.at(-1)!;
  assert.equal(blocked.state, "blocked");
  assert.equal(blocked.note, "Đã thu hồi quyền thực hiện");
});

test("only the recorded terminal branch appears, and a draft with a template has no visits", () => {
  const { visits, followedEdgeIds } = buildWorkflowRecordProgress(record({
    status: "REJECTED",
    history: [edge("send", "Lan"), edge("submit", "Lan"), edge("stop", "Trưởng phòng", "Vượt hạn mức"),
      event("REJECTED", { actor: "Trưởng phòng", reason: "Vượt hạn mức", details: { nodeId: "declined", nodeName: "Dừng mua" } })],
  }));
  assert.deepEqual(visits.map(v => v.nodeId), ["start", "quote", "review", "declined"]);
  assert.equal(visits.at(-1)?.state, "rejected");
  assert.equal(visits.filter(v => v.note === "Vượt hạn mức").length, 1);
  assert.equal(followedEdgeIds.has("accept"), false);
  assert.deepEqual(buildWorkflowRecordProgress(record({ status: "DRAFT" })).visits, []);
});

test("cancelling a legacy record distinguishes its interrupted assignment from future steps cancelled in bulk", () => {
  const { visits } = buildWorkflowRecordProgress(record({
    status: "CANCELLED", template: { diagram: null },
    history: [
      event("SUBMITTED"), event("STEP_ASSIGNED", { stepId: 4 }),
      event("APPROVED", { stepId: 4, actor: "Người đã duyệt", reason: "Đồng ý" }),
      event("STEP_ASSIGNED", { stepId: 6 }),
      event("CANCELLED", { actor: "Điều phối", reason: "Ngừng mua" }),
    ],
    steps: [
      { id: 4, nodeId: null, name: "Duyệt", status: "APPROVED" },
      { id: 6, nodeId: null, name: "Mua", status: "CANCELLED", employeeName: "Thu mua" },
      { id: 8, nodeId: null, name: "Bàn giao", status: "CANCELLED" },
    ],
  }));
  assert.deepEqual(visits.map(v => [v.name, v.state]), [
    ["Gửi hồ sơ", "done"], ["Duyệt", "done"], ["Mua", "cancelled"], ["Hồ sơ đã hủy", "cancelled"],
  ]);
  assert.equal(visits[1].actor, "Người đã duyệt");
  assert.equal(visits.at(-1)?.note, "Ngừng mua");
});

test("a rejected sequential record highlights the recorded rejection branch and leaves later steps untouched", () => {
  const diagram = diagramForLegacyTemplate([
    { kind: "APPROVAL", name: "Duyệt", instructions: "", assignment: "REQUESTER_DEPARTMENT_HEAD", employeeId: null },
    { kind: "TASK", name: "Giao hàng", instructions: "", assignment: "REQUESTER", employeeId: null },
  ]);
  const result = buildWorkflowRecordProgress(record({
    status: "REJECTED", template: { diagram: null },
    history: [event("SUBMITTED"), event("STEP_ASSIGNED", { stepId: 41 }), event("REJECTED", { stepId: 41, reason: "Vượt hạn mức" })],
    steps: [
      { id: 41, nodeId: legacyStepNodeId(1), name: "Duyệt", status: "REJECTED" },
      { id: 56, nodeId: legacyStepNodeId(2), name: "Giao hàng", status: "CANCELLED" },
    ],
  }), diagram);
  assert.deepEqual(result.visits.map(v => v.nodeId), [legacyStepNodeId(0), legacyStepNodeId(1), "legacy-rejected"]);
  assert.deepEqual([...result.followedEdgeIds], ["edge-0", "reject-node-1"]);
  assert.equal(result.visits.filter(v => v.note === "Vượt hạn mức").length, 1);
});
