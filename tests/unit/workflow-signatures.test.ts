import { test } from "node:test";
import assert from "node:assert/strict";
import { diagramFromSteps } from "../../src/lib/workflow-diagram";
import { workflowSignatureSlots } from "../../src/lib/workflow-signatures";

test("orders slots by their paths and requires a signed event from the current visit and authenticated actor", () => {
  const graph = diagramFromSteps(["first", "second", "ordinary"].map(name => ({
    name, kind: "TASK", instructions: "", assignment: "REQUESTER", employeeId: null,
    qrSignature: name !== "ordinary",
  })));
  graph.nodes.reverse();
  const signed = {
    action: "EDGE_FOLLOWED", details: { nodeId: "node-1", qrSignature: true }, actor: "Người đã ký",
    time: "2026-12-03T03:00:00Z", actorAccountId: 5, actorEmployeeId: 100,
  };
  const visits = [
    signed, { ...signed, details: { nodeId: "node-2", qrSignature: true }, actorAccountId: null },
    { ...signed, details: { nodeId: "node-2", employeeId: 424 } },
  ];
  const slots = workflowSignatureSlots(graph, visits);
  assert.deepEqual(slots.map(slot => slot.label), ["first", "second"]);
  assert.deepEqual(slots[0].signature, { employeeId: 100, accountId: 5, name: signed.actor, time: signed.time });
  assert.equal(slots[1].signature, null);
  for (const action of ["STEP_ASSIGNED", "BLOCKED"]) {
    const more = [...visits, { ...signed, action, details: { nodeId: "node-1" } }];
    assert.equal(workflowSignatureSlots(graph, more)[0].signature, null);
    assert.equal(workflowSignatureSlots(graph, [...more, { ...signed, actorEmployeeId: 7 }])[0].signature?.employeeId, 7);
  }
});
