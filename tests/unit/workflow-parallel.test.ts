import assert from "node:assert/strict";
import { test } from "node:test";
import { parallelDiagram } from "../helpers/workflow-parallel";
import { advanceParallelPreview, analyzeParallelGroups, type ParallelPreview } from "../../src/lib/workflow-parallel";
import { completesParallelJoin, diagramPublicationIssues, nextAssignmentTargets, readWorkflowDiagram } from "../../src/lib/workflow-diagram";
import { WorkflowCommandSchema } from "../../src/lib/validations/workflow";

test("only prompt for immediate dynamic destinations of the chosen edge, including the last arrival", () => {
  const graph = parallelDiagram();
  for (const node of graph.nodes) if (["C", "C2", "E", "F"].includes(node.id)) node.assignment = "PREVIOUS_ACTOR";
  assert.deepEqual(diagramPublicationIssues(graph), []);
  assert.deepEqual(readWorkflowDiagram(graph), graph);
  const targets = (edge: string, last = false) => nextAssignmentTargets(graph, edge, last).map(n => n.id);
  assert.deepEqual(targets("B-split"), ["C", "E"]);
  assert.deepEqual(targets("C-C2"), ["C2"]);
  assert.deepEqual(targets("C2-C"), ["C"]);
  assert.deepEqual(targets("F-end"), []);
  assert.deepEqual(targets("D-join"), []);
  assert.deepEqual(targets("D-join", true), ["F"]);
  const round = { closed: false, branches: [{ id: 1, arrived: true }, { id: 2, arrived: false }] };
  assert.equal(completesParallelJoin([round], 1), false);
  assert.equal(completesParallelJoin([round], 2), true);
  assert.equal(completesParallelJoin([{ ...round, closed: true }], 2), false);
  graph.nodes.find(n => n.id === "C")!.employeeId = 3;
  assert.match(diagramPublicationIssues(graph).join(" "), /để người ở bước trước/);
});

test("assignment payload is limited to unique node IDs on submit and follow-edge", () => {
  const pick = { nodeId: "C", employeeId: 2, departmentId: 5 };
  const command = { id: 1, version: "v", reason: "", command: "SUBMIT", nextAssignments: [pick] };
  assert.ok(WorkflowCommandSchema.safeParse(command).success);
  assert.ok(!WorkflowCommandSchema.safeParse({ ...command, command: "CANCEL", reason: "Hủy" }).success);
  for (const nextAssignments of [[pick, pick], [{ ...pick, employeeId: -1 }], [{ ...pick, departmentId: undefined }]])
    assert.ok(!WorkflowCommandSchema.safeParse({ ...command, nextAssignments }).success);
});

test("structured split/join publishes, branch return loops are valid", () => {
  const graph = parallelDiagram();
  assert.deepEqual(diagramPublicationIssues(graph), []);
  assert.equal(analyzeParallelGroups(graph).groups[0].branches.length, 3);
});

test("all six completion orders wait for every branch and open F once", () => {
  for (const order of [["C", "D", "E"], ["C", "E", "D"], ["D", "C", "E"], ["D", "E", "C"], ["E", "C", "D"], ["E", "D", "C"]]) {
    const graph = parallelDiagram();
    let state: ParallelPreview = { active: ["B"], arrived: {} };
    const go = (edge: string) => { state = advanceParallelPreview(graph, state, edge); };
    go("B-split"); assert.deepEqual(state.active, ["C", "D", "E"]);
    for (const [index, branch] of order.entries()) {
      if (branch === "C") { go("C-C2"); go("C2-C"); go("C-C2"); go("C2-join"); }
      else go(`${branch}-join`);
      assert.equal(state.active.includes("F"), index === 2);
      assert.equal(state.arrived.join.length, index + 1);
      const snapshot = state; go(`${branch}-join`); assert.equal(state, snapshot);
    }
    assert.deepEqual(state.active, ["F"]);
    go("F-B"); go("B-split"); assert.deepEqual(state.active, ["C", "D", "E"]); assert.deepEqual(state.arrived.join, []);
  }
});

test("reject missing pair, external entry, cross branches, dead-end, bypass and nesting", () => {
  for (const mutate of [
    (g: ReturnType<typeof parallelDiagram>) => { g.nodes.find(n => n.id === "split")!.joinId = "missing"; },
    (g: ReturnType<typeof parallelDiagram>) => { g.edges.push({ id: "outside", from: "B", to: "C2", label: "Đi tắt" }); },
    (g: ReturnType<typeof parallelDiagram>) => { g.edges.push({ id: "cross", from: "C", to: "D", label: "Chéo" }); },
    (g: ReturnType<typeof parallelDiagram>) => { g.edges = g.edges.filter(e => e.id !== "C2-join"); },
    (g: ReturnType<typeof parallelDiagram>) => { g.edges.find(e => e.id === "D-join")!.to = "end"; },
    (g: ReturnType<typeof parallelDiagram>) => { g.nodes.find(n => n.id === "D")!.kind = "PARALLEL_SPLIT"; },
  ]) {
    const graph = parallelDiagram(); mutate(graph); assert(diagramPublicationIssues(graph).length > 0);
  }
});
