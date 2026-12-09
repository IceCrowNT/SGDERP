import type { DiagramEdge, DiagramNode, WorkflowDiagram } from "./workflow-diagram";

export const DIAGRAM_NODE_WIDTH = 180;
export const DIAGRAM_NODE_HEIGHT = 68;
export const DIAGRAM_ROW_GAP = 144;
export const DIAGRAM_COLUMN_GAP = 240;
export const DIAGRAM_SYMBOL_SIZE = 48;

export function isDiagramSymbol(kind: DiagramNode["kind"]) {
  return kind !== "TASK" && kind !== "APPROVAL";
}

type Point = { x: number; y: number };
type WirePath = { path: string; x: number; y: number; right: number; bottom: number };

// Route around each node's full interaction area, then meet the visible symbol at its perimeter.
function symbolPort(node: DiagramNode, port: Point, entering: boolean) {
  if (!isDiagramSymbol(node.kind)) return port;
  const radius = DIAGRAM_SYMBOL_SIZE / 2;
  const centerX = node.x + DIAGRAM_NODE_WIDTH / 2;
  const centerY = node.y + DIAGRAM_NODE_HEIGHT / 2;
  if (port.x > centerX) return { x: centerX + radius + (entering ? 2 : 0), y: centerY };
  return { x: centerX, y: entering ? centerY - radius - 2 : centerY + radius };
}

// A new step can be placed in the free space to the left of the original design.
// Keep relative positions when converting that edit to the file format's positive coordinates.
export function diagramForStorage(diagram: WorkflowDiagram): WorkflowDiagram {
  const origin = Math.min(0, ...diagram.nodes.map(node => node.x));
  if (origin === 0) return diagram;
  return { ...diagram, nodes: diagram.nodes.map(node => ({ ...node, x: node.x - origin })) };
}

// Retain the positions the designer sees, including for files predating vertical layouts.
export function placeAddedDiagramNodes(graph: WorkflowDiagram, previous: WorkflowDiagram): WorkflowDiagram {
  const saved = new Map(verticalDiagram(previous).nodes.map(node => [node.id, node]));
  const placed = new Map<string, Point>();
  const pending = graph.nodes.filter(node => {
    const point = saved.get(node.id);
    if (point) placed.set(node.id, { x: point.x, y: point.y });
    return !point;
  });
  // Grow from a positioned neighbour, even when the model lists the new steps out of order.
  while (pending.length) {
    let index = pending.findIndex(node => graph.edges.some(edge =>
      (edge.to === node.id && placed.has(edge.from)) || (edge.from === node.id && placed.has(edge.to))));
    if (index < 0) index = 0;
    const [node] = pending.splice(index, 1);
    const incoming = graph.edges.find(edge => edge.to === node.id && placed.has(edge.from));
    const outgoing = graph.edges.find(edge => edge.from === node.id && placed.has(edge.to));
    const before = incoming && placed.get(incoming.from);
    const after = outgoing && placed.get(outgoing.to);
    const column = before?.x ?? after?.x ?? 32;
    let x = column;
    let y = 40;
    if (before && after) y = Math.round((before.y + after.y) / 2);
    else if (before) y = Math.min(24000, before.y + DIAGRAM_ROW_GAP);
    else if (after) y = Math.max(0, after.y - DIAGRAM_ROW_GAP);
    const occupied = [...placed.values()];
    const columnStep = column + DIAGRAM_COLUMN_GAP <= 24000 ? DIAGRAM_COLUMN_GAP : -DIAGRAM_COLUMN_GAP;
    while (occupied.some(point =>
      Math.abs(point.x - x) < DIAGRAM_NODE_WIDTH + 12 && Math.abs(point.y - y) < DIAGRAM_NODE_HEIGHT + 12)) {
      x += columnStep;
      if (x < 0 || x > 24000) {
        x = column;
        y = y + DIAGRAM_ROW_GAP > 24000 ? 0 : y + DIAGRAM_ROW_GAP;
      }
    }
    placed.set(node.id, { x, y });
  }
  return { ...graph, orientation: "vertical", nodes: graph.nodes.map(node => ({ ...node, ...placed.get(node.id)! })) };
}

// A saved vertical design already has author-selected positions. Only lay out older files.
export function verticalDiagram(graph: WorkflowDiagram): WorkflowDiagram {
  if (graph.orientation === "vertical") return graph;

  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const children = new Map<string, DiagramEdge[]>();
  for (const edge of graph.edges) {
    if (!byId.has(edge.from) || !byId.has(edge.to)) continue;
    const outgoing = children.get(edge.from) ?? [];
    outgoing.push(edge);
    children.set(edge.from, outgoing);
  }
  // Order tie breaks by the branch chosen as default, then the order of the original edges.
  for (const outgoing of children.values()) outgoing.sort((a, b) => Number(!!b.isDefault) - Number(!!a.isDefault));

  const discovery = new Map<string, number>();
  const ancestors = new Set<string>();
  const parents = new Map<string, string[]>();
  const postorder: string[] = [];
  function visit(id: string) {
    if (discovery.has(id)) return;
    discovery.set(id, discovery.size);
    ancestors.add(id);
    for (const edge of children.get(id) ?? []) {
      // A return to an ancestor is still drawn, but does not put that ancestor on a later row.
      if (ancestors.has(edge.to)) continue;
      const incoming = parents.get(edge.to) ?? [];
      incoming.push(id);
      parents.set(edge.to, incoming);
      visit(edge.to);
    }
    ancestors.delete(id);
    postorder.push(id);
  }
  for (const node of graph.nodes) if (node.kind === "START") visit(node.id);
  for (const node of graph.nodes) visit(node.id); // Detached nodes can exist in a draft.

  const rows = new Map<string, number>();
  for (const id of postorder.reverse()) {
    const previous = parents.get(id) ?? [];
    rows.set(id, Math.max(0, ...previous.map(parent => rows.get(parent)! + 1)));
  }
  // Keep alternative outcomes level with one another at the foot of the diagram.
  const lastRow = Math.max(0, ...rows.values());
  for (const node of graph.nodes) if (node.kind === "END") rows.set(node.id, lastRow);

  const columns = new Map<string, number>();
  const occupied = new Map<number, Set<number>>();
  const placementOrder = [...discovery.keys()].sort((a, b) =>
    rows.get(a)! - rows.get(b)! || discovery.get(a)! - discovery.get(b)!);
  for (const id of placementOrder) {
    const row = rows.get(id)!;
    const previous = parents.get(id) ?? [];
    const nearest = previous.reduce<string | undefined>((best, parent) =>
      best === undefined || rows.get(parent)! > rows.get(best)! ? parent : best, undefined);
    let column = nearest === undefined ? 0 : columns.get(nearest) ?? 0;
    const taken = occupied.get(row) ?? new Set<number>();
    while (taken.has(column)) column++;
    taken.add(column);
    occupied.set(row, taken);
    columns.set(id, column);
  }
  // The runtime maps stored steps to the original array order; only replace the coordinates.
  return { ...graph, orientation: "vertical", nodes: graph.nodes.map(node => ({
    ...node, x: 32 + columns.get(node.id)! * DIAGRAM_COLUMN_GAP, y: 40 + rows.get(node.id)! * DIAGRAM_ROW_GAP,
  })) };
}

function crossesNode(a: Point, b: Point, nodes: DiagramNode[]) {
  return nodes.some(node => a.x === b.x
    ? a.x > node.x && a.x < node.x + DIAGRAM_NODE_WIDTH
      && Math.max(a.y, b.y) > node.y && Math.min(a.y, b.y) < node.y + DIAGRAM_NODE_HEIGHT
    : a.y > node.y && a.y < node.y + DIAGRAM_NODE_HEIGHT
      && Math.max(a.x, b.x) > node.x && Math.min(a.x, b.x) < node.x + DIAGRAM_NODE_WIDTH);
}

// All coordinates refer to the same plane as the cards, including during a drag.
export function diagramWirePaths(nodes: DiagramNode[], edges: DiagramEdge[], returnRouting?: "near-branch") {
  const paths = new Map<string, WirePath>();
  const byId = new Map(nodes.map(node => [node.id, node]));
  const gutters: { x: number; top: number; bottom: number }[] = [];
  const labels: { x: number; y: number; halfWidth: number }[] = [];
  const destinations = new Map<string, Set<string>>();
  for (const edge of edges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue;

    const start = { x: from.x + DIAGRAM_NODE_WIDTH / 2, y: from.y + DIAGRAM_NODE_HEIGHT };
    const end = { x: to.x + DIAGRAM_NODE_WIDTH / 2, y: to.y - 2 };
    const clear = (route: Point[]) => route.every((point, i) => !i || !crossesNode(route[i - 1], point, nodes));
    const midY = (start.y + end.y) / 2;
    const lanes = [midY, start.y + 18, end.y - 18];
    const forward = lanes.map(y => [start, { x: start.x, y }, { x: end.x, y }, end]);
    const targets = destinations.get(from.id) ?? new Set<string>();
    let points = end.y >= start.y + 16 && !targets.has(to.id) ? forward.find(clear) : undefined;
    targets.add(to.id);
    destinations.set(from.id, targets);
    let label: Point;
    if (points) {
      label = { x: (start.x + end.x) / 2, y: points[1].y - 5 };
    } else {
      const sourceRight = { x: from.x + DIAGRAM_NODE_WIDTH, y: from.y + DIAGRAM_NODE_HEIGHT / 2 };
      const targetRight = { x: to.x + DIAGRAM_NODE_WIDTH + 2, y: to.y + DIAGRAM_NODE_HEIGHT / 2 };
      const top = Math.min(from.y, to.y);
      const bottom = Math.max(from.y, to.y) + DIAGRAM_NODE_HEIGHT;
      const gutterInUse = (x: number) => gutters.some(used => used.x === x && used.top < bottom && used.bottom > top);
      const sidePath = (x: number) => [sourceRight, { x, y: sourceRight.y }, { x, y: targetRight.y }, targetRight];
      let gutter = sourceRight.x + 24;
      // Use the space next to this branch for a return within its column.
      if (returnRouting !== "near-branch" || from.x !== to.x || from.y - to.y < 24 || gutterInUse(gutter) || !clear(sidePath(gutter))) {
        const neighbors = nodes.filter(node => node.y < bottom && node.y + DIAGRAM_NODE_HEIGHT > top);
        gutter = Math.max(...neighbors.map(node => node.x + DIAGRAM_NODE_WIDTH)) + 24;
        while (gutterInUse(gutter)) gutter += 24;
      }
      gutters.push({ x: gutter, top, bottom });
      const sideRoute = sidePath(gutter);
      if (from.id === to.id) {
        const gap = start.y + 22;
        points = [start, { x: start.x, y: gap }, { x: gutter, y: gap }, { x: gutter, y: targetRight.y }, targetRight];
        label = { x: (start.x + gutter) / 2, y: gap - 4 };
      } else if (Math.abs(sourceRight.y - targetRight.y) >= 24 && clear(sideRoute)) {
        points = sideRoute;
        label = { x: gutter, y: (sourceRight.y + targetRight.y) / 2 - 5 };
      } else {
        // Leave via the row gap when the side of a card is hidden by another branch.
        const leaveY = start.y + 18;
        const enterY = Math.max(0, end.y - 18);
        points = [start, { x: start.x, y: leaveY }, { x: gutter, y: leaveY },
          { x: gutter, y: enterY }, { x: end.x, y: enterY }, end];
        label = { x: (start.x + gutter) / 2, y: leaveY - 4 };
      }
    }
    const labelHalfWidth = Math.min(edge.label.length, 22) * 3.8;
    if (edge.label) {
      // Prefer the fork or the return gutter. When two decisions share a line, label a clear segment.
      const candidates = [label];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 20) continue;
        candidates.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 4 });
      }
      for (const candidate of candidates) {
        candidate.x = Math.max(candidate.x, labelHalfWidth + 2);
        const overlapsLabel = labels.some(other => Math.abs(other.x - candidate.x) < labelHalfWidth + other.halfWidth + 5
          && Math.abs(other.y - candidate.y) < 15);
        const overlapsCard = nodes.some(node => candidate.x + labelHalfWidth > node.x && candidate.x - labelHalfWidth < node.x + DIAGRAM_NODE_WIDTH
          && candidate.y + 3 > node.y && candidate.y - 12 < node.y + DIAGRAM_NODE_HEIGHT);
        if (!overlapsLabel && !overlapsCard) { label = candidate; break; }
      }
      labels.push({ ...label, halfWidth: labelHalfWidth });
    }
    points[0] = symbolPort(from, points[0], false);
    const endIndex = points.length - 1;
    points[endIndex] = symbolPort(to, points[endIndex], true);
    paths.set(edge.id, {
      path: points.map((p, i) => `${i ? "L" : "M"} ${p.x} ${p.y}`).join(" "),
      x: label.x, y: label.y,
      right: Math.max(label.x + labelHalfWidth, ...points.map(p => p.x)),
      bottom: Math.max(label.y + 6, ...points.map(p => p.y)),
    });
  }
  return paths;
}
