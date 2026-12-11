import assert from "node:assert/strict";
import { test } from "node:test";
import samples from "../../src/lib/workflow-samples.json";
import {
  createDiagramNode,
  diagramActionChoices,
  diagramChoices,
  diagramFromSteps,
  diagramSchema,
  diagramForLegacyTemplate,
  diagramPublicationIssues,
  readWorkflowDiagram,
  validateDiagram,
  workflowDesignFileSchema,
} from "../../src/lib/workflow-diagram";
import { DIAGRAM_NODE_HEIGHT, DIAGRAM_NODE_WIDTH, DIAGRAM_SYMBOL_SIZE, diagramForStorage, diagramWirePaths, isDiagramSymbol, placeAddedDiagramNodes, verticalDiagram } from "../../src/lib/workflow-diagram-layout";
import { WorkflowTemplateSchema, type WorkflowTemplateInput } from "../../src/lib/validations/workflow";

const steps: WorkflowTemplateInput["steps"] = [
  { name: "Chuẩn bị thiết bị", kind: "TASK", assignment: "SPECIFIC_EMPLOYEE", employeeId: 31, instructions: "Ghi số sê-ri." },
  { name: "Xác nhận bàn giao", kind: "APPROVAL", assignment: "REQUESTER_DEPARTMENT_HEAD", employeeId: null, instructions: "Kiểm tra biên bản." },
];

test("the taxi approval, refusal and completion actions keep their outcomes while custom routes stay neutral", () => {
  const graph = diagramForLegacyTemplate([steps[1], steps[0]]);
  const [, approval, task] = graph.nodes;
  const [approve, reject] = diagramActionChoices(graph, approval);
  const [complete] = diagramActionChoices(graph, task);
  assert.deepEqual([approve.outcome, approve.primary], ["APPROVE", true]);
  assert.deepEqual([reject.outcome, reject.primary], ["REJECT", false]);
  assert.deepEqual([complete.outcome, complete.primary], ["COMPLETE", true]);
  const customEdges = [
    { ...approve.edge, id: "custom", isDefault: true }, { ...approve.edge, label: "Trình giám đốc" },
    { ...approve.edge, to: approval.id }, { ...reject.edge, label: "Duyệt" },
    { ...complete.edge, to: approval.id }, { ...complete.edge, to: approval.id, label: "Bàn giao" },
  ];
  const custom = { ...graph, edges: customEdges };
  assert.deepEqual(diagramActionChoices(custom, approval).map(choice => choice.outcome),
    ["FOLLOW_EDGE", "FOLLOW_EDGE", "FOLLOW_EDGE", "REJECT"]);
  assert.deepEqual(diagramActionChoices(custom, task).map(choice => choice.outcome), ["COMPLETE", "FOLLOW_EDGE"]);
  const alternatives = { ...graph, edges: [...graph.edges, { ...complete.edge, id: "finish-now", from: approval.id }] };
  assert.equal(diagramActionChoices(alternatives, approval).filter(choice => choice.primary).length, 0);
});

test("using the space left of the original drawing preserves relative positions on save and export", () => {
  const original = diagramFromSteps(steps);
  assert.equal(diagramForStorage(original), original);
  const draft = { ...original, nodes: original.nodes.map((node, i) => i === 1 ? { ...node, x: -127 } : node) };
  const saved = diagramForStorage(draft);
  assert.deepEqual(saved.nodes, draft.nodes.map(node => ({ ...node, x: node.x + 127 })));
  assert.equal(draft.nodes[1].x, -127);
  assert.equal(saved.edges, original.edges);
  assert.deepEqual(readWorkflowDiagram(saved), saved);
  assert.equal(diagramForStorage(saved), saved);
});

test("catalog designs open as portable drafts and can be published after local people are selected", () => {
  const designs = workflowDesignFileSchema.array().parse(samples);
  const codes = new Set(designs.map(design => design.code));
  assert.equal(codes.size, designs.length);
  for (const expected of ["QT_DE_XUAT_NOI_BO", "QT_GUI_CHUYEN_PHAT", "QT_YEU_CAU_MUA_SAM", "QT_CAP_THIET_BI"])
    assert.ok(codes.has(expected), expected);
  for (const { diagram } of designs) {
    for (const node of diagram.nodes) {
      assert.equal(node.employeeId, null, "Published catalog must never include tenant employee IDs");
      if (node.assignment === "SPECIFIC_EMPLOYEE") node.employeeId = 1;
    }
    assert.deepEqual(diagramPublicationIssues(diagram), []);
  }
});

test("a historical courier design opens vertically with a return loop and both final outcomes, preserving execution order", () => {
  const original = workflowDesignFileSchema.parse(samples.find(s => s.code === "QT_GUI_CHUYEN_PHAT")).diagram;
  const before = structuredClone(original);
  const vertical = verticalDiagram(original);
  assert.deepEqual(original, before, "Viewing a published template must not rewrite it");
  assert.deepEqual(vertical.edges, before.edges);
  assert.deepEqual(vertical.nodes.map((n, index) => ({ ...n, x: before.nodes[index].x, y: before.nodes[index].y })), before.nodes);
  const node = (id: string) => vertical.nodes.find(n => n.id === id)!;
  const main = ["start", "check", "dispatch", "track", "delivered"].map(node);
  for (let i = 1; i < main.length; i++) {
    assert.equal(main[i].x, main[0].x);
    assert.ok(main[i].y > main[i - 1].y + DIAGRAM_NODE_HEIGHT);
  }
  assert.notEqual(node("amend").x, node("check").x);
  assert.equal(node("delivered").y, node("returned").y);
  assert.notEqual(node("delivered").x, node("returned").x);
  node("amend").x += 37;
  const reopened = workflowDesignFileSchema.parse({ ...samples[0], diagram: vertical }).diagram;
  assert.deepEqual(verticalDiagram(reopened), vertical, "A hand-adjusted vertical layout must reopen exactly");
});

function wireCoordinates(path: string) {
  return [...path.matchAll(/[ML] ([-\d.]+) ([-\d.]+)/g)].map(match => ({ x: Number(match[1]), y: Number(match[2]) }));
}

test("inserting several nodes in a crowded corner preserves stored coordinates and yields distinct valid positions", () => {
  const original = diagramFromSteps(steps);
  const saved = { ...original, nodes: original.nodes.map((node, i) => ({ ...node, x: 24000, y: 23550 + i * 144 })) };
  const first = { ...saved.nodes[1], id: "first" }, second = { ...first, id: "second" };
  const graph = { ...saved, nodes: [second, first, ...saved.nodes], edges: [
    ...saved.edges, { id: "a", from: saved.nodes[2].id, to: first.id, label: "" },
    { id: "b", from: first.id, to: second.id, label: "" }, { id: "c", from: second.id, to: saved.nodes[3].id, label: "" },
  ] };
  const layout = placeAddedDiagramNodes(graph, saved);
  assert.deepEqual(layout.nodes.slice(2), saved.nodes);
  assert.deepEqual(layout.edges, graph.edges);
  assert(diagramSchema.safeParse(layout).success);
  for (const node of layout.nodes.slice(0, 2)) {
    assert(layout.nodes.every(other => other.id === node.id || Math.abs(other.x - node.x) >= DIAGRAM_NODE_WIDTH
      || Math.abs(other.y - node.y) >= DIAGRAM_NODE_HEIGHT));
  }
});

test("catalog routes avoid all nodes and only enter a symbol's interaction area to reach its perimeter", () => {
  for (const { diagram, code } of workflowDesignFileSchema.array().parse(samples)) {
    const graph = verticalDiagram(diagram);
    const paths = diagramWirePaths(graph.nodes, graph.edges);
    assert.equal(paths.size, graph.edges.length);
    for (const edge of graph.edges) {
      const coordinates = wireCoordinates(paths.get(edge.id)!.path);
      assert.ok(coordinates.length >= 2);
      for (let i = 1; i < coordinates.length; i++) {
        const a = coordinates[i - 1], b = coordinates[i];
        for (const n of graph.nodes) {
          const atPort = (i === 1 && n.id === edge.from) || (i === coordinates.length - 1 && n.id === edge.to);
          const width = atPort && isDiagramSymbol(n.kind) ? DIAGRAM_SYMBOL_SIZE : DIAGRAM_NODE_WIDTH;
          const height = atPort && isDiagramSymbol(n.kind) ? DIAGRAM_SYMBOL_SIZE : DIAGRAM_NODE_HEIGHT;
          const x = n.x + (DIAGRAM_NODE_WIDTH - width) / 2;
          const y = n.y + (DIAGRAM_NODE_HEIGHT - height) / 2;
          const intersects = a.x === b.x
            ? a.x > x && a.x < x + width && Math.min(a.y, b.y) < y + height && Math.max(a.y, b.y) > y
            : a.y > y && a.y < y + height && Math.min(a.x, b.x) < x + width && Math.max(a.x, b.x) > x;
          assert.equal(intersects, false, `${code}: ${edge.id} crosses ${n.id}`);
        }
      }
    }
  }
});

test("vertical and return connectors meet event circles and gateway diamonds", () => {
  const kinds = ["START", "CONDITION", "PARALLEL_SPLIT", "PARALLEL_JOIN", "END"] as const;
  const nodes = kinds.map((kind, i) => createDiagramNode(kind, 50, 80 + i * 144));
  const edges = nodes.slice(1).map((node, i) => ({ id: `forward-${i}`, label: "", from: nodes[i].id, to: node.id }));
  const retry = { id: "return", from: nodes[3].id, to: nodes[1].id, label: "" };
  const paths = diagramWirePaths(nodes, [...edges, retry]);
  const centerX = 50 + DIAGRAM_NODE_WIDTH / 2;
  const radius = DIAGRAM_SYMBOL_SIZE / 2;
  for (const [i, edge] of edges.entries()) {
    const coords = wireCoordinates(paths.get(edge.id)!.path);
    assert.deepEqual(coords[0], { x: centerX, y: nodes[i].y + DIAGRAM_NODE_HEIGHT / 2 + radius });
    assert.deepEqual(coords.at(-1), { x: centerX, y: nodes[i + 1].y + DIAGRAM_NODE_HEIGHT / 2 - radius - 2 });
  }
  const returning = wireCoordinates(paths.get(retry.id)!.path);
  assert.deepEqual(returning[0], { x: centerX + radius, y: nodes[3].y + DIAGRAM_NODE_HEIGHT / 2 });
  assert.deepEqual(returning.at(-1), { x: centerX + radius + 2, y: nodes[1].y + DIAGRAM_NODE_HEIGHT / 2 });
});

test("legacy relational steps with employee and numeric database fields convert to valid vertical nodes", () => {
  const storedSteps = steps.map((step, index) => ({ ...step, id: 600 + index, employeeName: "Nhân viên" }));
  const graph = diagramForLegacyTemplate(storedSteps);
  assert.equal(graph.orientation, "vertical");
  assert.deepEqual(diagramSchema.parse(graph), graph);
  assert.deepEqual(graph.nodes.map(n => n.id), ["node-0", "node-1", "node-2", "node-3", "legacy-rejected"]);
  assert.ok(graph.nodes[2].y > graph.nodes[1].y);
  assert.equal(graph.nodes.at(-1)?.y, graph.nodes[3].y);
});

test("near-branch returns use the adjacent lane only when it is clear and available", () => {
  const upper = createDiagramNode("TASK", 32, 40);
  const lower = createDiagramNode("TASK", 32, 320);
  const otherBranch = createDiagramNode("TASK", 512, 180);
  const edge = { id: "return", from: lower.id, to: upper.id, label: "" };
  const otherReturn = { ...edge, id: "second-return" };
  const nodes = [upper, lower, otherBranch];
  const near = lower.x + DIAGRAM_NODE_WIDTH + 24;
  const outer = otherBranch.x + DIAGRAM_NODE_WIDTH + 24;

  const original = diagramWirePaths(nodes, [edge]);
  assert.equal(original.get(edge.id)!.right, outer);
  const nearby = diagramWirePaths(nodes, [edge, otherReturn], "near-branch");
  assert.equal(nearby.get(edge.id)!.right, near);
  assert.equal(nearby.get(otherReturn.id)!.right, outer);
  const obstruction = createDiagramNode("TASK", near - 8, 180);
  const blocked = diagramWirePaths([...nodes, obstruction], [edge], "near-branch");
  assert.deepEqual(blocked.get(edge.id), original.get(edge.id));
});

test("two decisions to the same destination and a retry of the same task each get a distinct connector", () => {
  const graph = diagramFromSteps(steps);
  const first = graph.edges[1];
  const alternative = { ...first, id: "alternative", label: "Phương án khác" };
  const retry = { id: "retry", from: first.from, to: first.from, label: "Thử lại" };
  const paths = diagramWirePaths(graph.nodes, [first, alternative, retry]);
  assert.equal(new Set([...paths.values()].map(wire => wire.path)).size, 3);
  const task = graph.nodes[1];
  assert.ok(paths.get("retry")!.right > task.x + DIAGRAM_NODE_WIDTH);
  assert.ok(paths.get("retry")!.bottom > task.y + DIAGRAM_NODE_HEIGHT);
});

test("graph drafts preserve layout, outputs, node IDs and routes independently of array order", () => {
  const graph = diagramFromSteps(steps);
  graph.nodes.reverse();
  graph.edges.reverse();
  graph.nodes[1].x = 0;
  assert.deepEqual(validateDiagram(graph), []);
  assert.deepEqual(diagramPublicationIssues(graph), []);
  graph.nodes.find(node => node.kind === "TASK")!.output = "Biên bản";
  assert.deepEqual(readWorkflowDiagram(JSON.parse(JSON.stringify(graph))), graph);
});

test("a manually simulated condition may return for correction and reach an end", () => {
  const graph = diagramFromSteps(steps);
  const check = createDiagramNode("CONDITION", 0, 0);
  const [start, prepare, approve, end] = graph.nodes;
  graph.nodes.push(check);
  graph.edges = [
    { id: "in", from: start.id, to: prepare.id, label: "" },
    { id: "check", from: prepare.id, to: check.id, label: "" },
    { id: "redo", from: check.id, to: prepare.id, label: "Thiếu", isDefault: true },
    { id: "proceed", from: check.id, to: approve.id, label: "Đủ" },
    { id: "finish", from: approve.id, to: end.id, label: "Duyệt" },
  ];
  assert.deepEqual(validateDiagram(graph), []);
  assert.deepEqual(diagramChoices(graph, check.id).map(edge => edge.to), [prepare.id, approve.id]);
  assert.match(diagramPublicationIssues(graph).join(" "), /điều kiện tự động/);
  graph.edges[2].isDefault = false;
  graph.edges[3].label = " thiếu ";
  assert.match(validateDiagram(graph).join(" "), /nhánh mặc định/);
  assert.match(validateDiagram(graph).join(" "), /Đặt tên riêng/);
});

test("an isolated node, missing actor, dangling edge or cycle without an exit is flagged", () => {
  const graph = diagramFromSteps(steps);
  const [, task, approval, end] = graph.nodes;
  task.employeeId = null;
  graph.edges[2].to = task.id;
  graph.edges.push({ id: "dangling", from: end.id, to: "missing", label: "" });
  const problems = validateDiagram(graph).join(" ");
  assert.match(problems, /Chọn nhân sự/);
  assert.match(problems, /thiếu khối nguồn hoặc khối đích/);
  assert.match(problems, /chưa nối với điểm bắt đầu/);
  assert.match(problems, /chưa có đường đến kết thúc/);
  assert.match(problems, /có đường đi ra/);
  assert.ok(diagramPublicationIssues(graph).length);
  assert.ok(problems.includes(approval.name));
});

test("invalid JSON structure and oversized graphs are rejected prior to preview", () => {
  assert.equal(diagramSchema.safeParse({ nodes: [], edges: [{}] }).success, false);
  const graph = diagramFromSteps(steps);
  graph.nodes.push(...Array.from({ length: 64 }, () => createDiagramNode("TASK", 0, 0)));
  assert.equal(diagramSchema.safeParse(graph).success, false);
});

test("legacy approval keeps its reject-to-end route when opened in the graph editor", () => {
  const graph = diagramForLegacyTemplate(steps);
  const approve = graph.nodes.find(node => node.kind === "APPROVAL")!;
  const rejected = graph.nodes.find(node => node.endStatus === "REJECTED")!;
  assert.equal(rejected.kind, "END");
  assert.equal(diagramChoices(graph, approve.id).find(edge => edge.label === "Từ chối")?.to, rejected.id);
  assert.deepEqual(diagramPublicationIssues(graph), []);
  assert.equal(readWorkflowDiagram(null), null);
  assert.throws(() => readWorkflowDiagram({ edges: [] }), /Không đọc được/);
});

test("requester steps run and specific employees are assigned by ID", () => {
  const graph = diagramFromSteps(steps);
  const task = graph.nodes[1];
  assert.deepEqual(diagramPublicationIssues(graph), []);
  task.assignment = "REQUESTER";
  task.employeeId = null;
  graph.nodes[2].assignment = "REQUESTER";
  assert.deepEqual(diagramPublicationIssues(graph), []);
  const template = { code: "TEST", name: "Thử", description: "", steps: [
    ...steps, { ...steps[1], assignment: "REQUESTER", employeeId: null },
  ] };
  assert.ok(WorkflowTemplateSchema.safeParse(template).success);
  assert.equal(WorkflowTemplateSchema.safeParse({ ...template, steps: [{ ...steps[0], assignment: "FORM_EMPLOYEE" }] }).success, false);
  assert.equal(diagramSchema.safeParse({ ...graph, nodes: [{ ...task, assignmentField: "Duong Minh" }] }).success, false);
});

test("old form-assigned steps reopen from stored drafts and v1 files without choosing a person", () => {
  const graph = diagramFromSteps(steps);
  const old = { ...graph, nodes: graph.nodes.map((node, index) => index === 1
    ? { ...node, assignment: "FORM_EMPLOYEE", assignmentField: "Duong Minh" }
    : node) };
  const file = { format: "sdg-workflow-diagram", version: 1, code: "TEST", name: "Thử", description: "", diagram: old };
  assert.equal(diagramSchema.safeParse(old).success, false);
  const imported = workflowDesignFileSchema.parse(file).diagram;
  assert.deepEqual(readWorkflowDiagram(old), imported);
  assert.deepEqual(imported.nodes[1], { ...graph.nodes[1], assignment: "SPECIFIC_EMPLOYEE", employeeId: null });
  assert.deepEqual(imported.edges, old.edges);
  assert.match(diagramPublicationIssues(imported).join(" "), /Chọn nhân sự phụ trách/);
  assert.ok(diagramSchema.safeParse(imported).success);
  const corrected = { ...imported, nodes: imported.nodes.map((node, index) => index === 1 ? { ...node, employeeId: 57 } : node) };
  assert.deepEqual(diagramPublicationIssues(corrected), []);

  const unknown = { ...old, nodes: old.nodes.map(node => ({ ...node, unknownField: true })) };
  assert.equal(workflowDesignFileSchema.safeParse({ ...file, diagram: unknown }).success, false);
});

test("a required result belongs to a human step's selected branch", () => {
  const diagram = diagramFromSteps(steps);
  const [start, task, approve] = diagram.nodes;
  const dispatch = diagram.edges.find(edge => edge.from === task.id)!;
  dispatch.requiredNoteLabel = "Mã vận đơn";
  assert.deepEqual(diagramPublicationIssues(diagram), []);
  assert.deepEqual(readWorkflowDiagram(JSON.parse(JSON.stringify(diagram))), diagram);
  const other = diagramChoices(diagram, approve.id)[0];
  assert.equal(other.requiredNoteLabel, undefined);
  const first = diagramChoices(diagram, start.id)[0];
  first.requiredNoteLabel = "Không có người nhập";
  assert.match(diagramPublicationIssues(diagram).join(" "), /Chỉ bước do người xử lý/);
  dispatch.requiredNoteLabel = "   ";
  assert.equal(diagramSchema.safeParse(diagram).success, false);
});

test("text forms retain field keys, order and return exceptions in stored and exported designs", () => {
  const graph = diagramFromSteps(steps);
  const [start, task, approve] = graph.nodes;
  start.formFields = [{ key: "diem_don", label: "Điểm đón", type: "text", required: true }];
  task.formFields = [
    { key: "ket_qua", label: "Kết quả", type: "textarea", required: true },
    { key: "lien_he", label: "Liên hệ", type: "text", required: false },
  ];
  approve.formFields = [{ key: "ly_do", label: "Ý kiến", type: "textarea", required: false }];
  const redo = { id: "redo", from: task.id, to: task.id, label: "Bổ sung", requiredNoteLabel: "Nội dung cần sửa", skipRequiredFields: true };
  graph.edges.find(e => e.from === task.id)!.label = "Hoàn tất";
  graph.edges.push(redo);
  task.formFields[1].label = "Số điện thoại liên hệ";
  const file = { format: "sdg-workflow-diagram", version: 1, code: "PHIEU", name: "Có biểu mẫu", description: "", diagram: graph };
  assert.deepEqual(workflowDesignFileSchema.parse(JSON.parse(JSON.stringify(file))).diagram, graph);
  assert.deepEqual(readWorkflowDiagram(graph), graph);
  assert.deepEqual(diagramPublicationIssues(graph), []);
});

test("QR signing is optional on human steps and survives a saved or exported design", () => {
  const legacy = diagramFromSteps(steps);
  assert.ok(legacy.nodes.every(node => node.qrSignature === undefined));
  const graph = diagramForLegacyTemplate(steps.map(step => ({ ...step, qrSignature: true })));
  const [start, task, approval] = graph.nodes;
  assert.equal(task.qrSignature, true);
  assert.equal(approval.qrSignature, true);
  assert.deepEqual(diagramPublicationIssues(graph), []);
  const file = { ...samples[0], diagram: diagramForStorage(graph) };
  assert.deepEqual(readWorkflowDiagram(workflowDesignFileSchema.parse(JSON.parse(JSON.stringify(file))).diagram), graph);
  start.qrSignature = true;
  assert.match(diagramPublicationIssues(graph).join(" "), /Chỉ bước Thực hiện hoặc Phê duyệt/);
});

test("form validation rejects ambiguous fields and fields on automatic nodes", () => {
  const graph = diagramFromSteps(steps);
  const [start, , , end] = graph.nodes;
  const field = { key: "diem_don", label: "Điểm đón", type: "text" as const, required: true };
  end.formFields = [field];
  assert.match(validateDiagram(graph).join(" "), /chứa biểu mẫu/);
  delete end.formFields;
  start.formFields = [field, field];
  assert.match(validateDiagram(graph).join(" "), /mã trường trùng/);
  for (const key of ["__proto__", "constructor", "prototype", "Điểm đón", "field.name"]) {
    start.formFields = [{ ...field, key }];
    assert.equal(diagramSchema.safeParse(graph).success, false);
  }
  start.formFields = [{ ...field, label: "    " }];
  assert.equal(diagramSchema.safeParse(graph).success, false);
});

test("requested month is a required, stable field on the initial form", () => {
  const graph = diagramFromSteps(steps);
  const [start, task] = graph.nodes;
  const field = { key: "thang_de_nghi_cap", label: "Kỳ nhận VPP", type: "month" as const, required: true };
  start.formFields = [field];
  assert.deepEqual(diagramPublicationIssues(graph), []);
  assert.deepEqual(readWorkflowDiagram(diagramForStorage(graph))?.nodes[0].formFields, [field]);
  for (const invalid of [{ ...field, key: "truong_khac" }, { ...field, required: false }]) {
    start.formFields = [invalid];
    assert.equal(diagramSchema.safeParse(graph).success, false);
  }
  start.formFields = [];
  task.formFields = [field];
  assert.match(diagramPublicationIssues(graph).join(" "), /Tháng đề nghị cấp thuộc phiếu khởi tạo/);
});
