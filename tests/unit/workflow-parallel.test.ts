import assert from "node:assert/strict";
import { test } from "node:test";
import { parallelDiagram } from "../helpers/workflow-parallel";
import { advanceParallelPreview, analyzeParallelGroups, type ParallelPreview } from "../../src/lib/workflow-parallel";
import { diagramPublicationIssues } from "../../src/lib/workflow-diagram";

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
