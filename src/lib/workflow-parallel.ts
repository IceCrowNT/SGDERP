import type { WorkflowDiagram } from "./workflow-diagram";

export type ParallelGroup = {
  splitId: string;
  joinId: string;
  branches: { edgeId: string; nodeIds: Set<string> }[];
};

// Structured, single-level fork/join. Loops may stay inside one branch;
// entering/leaving it through another branch would mix execution rounds.
export function analyzeParallelGroups(graph: WorkflowDiagram) {
  const errors = new Set<string>();
  const groups: ParallelGroup[] = [];
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const outgoing = (id: string) => graph.edges.filter(edge => edge.from === id);
  const incoming = (id: string) => graph.edges.filter(edge => edge.to === id);
  const claimedJoins = new Set<string>();
  const claimedNodes = new Set<string>();
  for (const split of graph.nodes.filter(node => node.kind === "PARALLEL_SPLIT")) {
    const join = nodes.get(split.joinId ?? "");
    if (!join || join.kind !== "PARALLEL_JOIN") {
      errors.add(`Chọn điểm “Chờ tất cả” cho “${split.name}”.`);
      continue;
    }
    if (claimedJoins.has(join.id)) errors.add(`“${join.name}” chỉ được ghép với một điểm tách.`);
    claimedJoins.add(join.id);
    const exits = outgoing(split.id);
    if (incoming(split.id).length !== 1 || exits.length < 2)
      errors.add(`“${split.name}” cần một đường vào và ít nhất hai nhánh ra.`);
    if (outgoing(join.id).length !== 1) errors.add(`“${join.name}” cần đúng một đường ra.`);
    const group: ParallelGroup = { splitId: split.id, joinId: join.id, branches: [] };
    for (const exit of exits) {
      const seen = new Set<string>();
      const queue = [exit.to];
      while (queue.length) {
        const id = queue.pop()!;
        if (id === join.id || seen.has(id)) continue;
        const node = nodes.get(id);
        if (!node || (node.kind !== "TASK" && node.kind !== "APPROVAL")) {
          errors.add(`Nhánh của “${split.name}” chỉ gồm bước xử lý và quay về “${join.name}”; chưa hỗ trợ nhóm lồng hoặc kết thúc trong nhánh.`);
          continue;
        }
        seen.add(id);
        queue.push(...outgoing(id).map(edge => edge.to));
      }
      if (!seen.size) errors.add(`Mỗi nhánh của “${split.name}” cần ít nhất một bước xử lý.`);
      // Every node must have a path to the matching join, even with local return loops.
      const reachesJoin = new Set([join.id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const id of seen) if (!reachesJoin.has(id) && outgoing(id).some(e => reachesJoin.has(e.to))) {
          reachesJoin.add(id); changed = true;
        }
      }
      for (const id of seen) {
        if (!reachesJoin.has(id)) errors.add(`“${nodes.get(id)?.name}” chưa có đường đến điểm chờ tất cả.`);
        if (claimedNodes.has(id)) errors.add(`“${nodes.get(id)?.name}” không được dùng chung giữa các nhánh song song.`);
        claimedNodes.add(id);
        for (const edge of incoming(id)) if (!seen.has(edge.from) && edge.id !== exit.id)
          errors.add(`Không nối chéo hoặc đi vào giữa nhánh tại “${nodes.get(id)?.name}”.`);
      }
      group.branches.push({ edgeId: exit.id, nodeIds: seen });
    }
    const branchNodes = new Set(group.branches.flatMap(branch => [...branch.nodeIds]));
    if (incoming(join.id).some(edge => !branchNodes.has(edge.from)))
      errors.add(`“${join.name}” chỉ nhận đường từ các nhánh của điểm tách đã chọn.`);
    groups.push(group);
  }
  for (const join of graph.nodes.filter(node => node.kind === "PARALLEL_JOIN"))
    if (!claimedJoins.has(join.id)) errors.add(`“${join.name}” chưa được ghép với điểm tách song song.`);
  return { groups, errors: [...errors] };
}

export type ParallelPreview = { active: string[]; arrived: Record<string, string[]> };
export function advanceParallelPreview(graph: WorkflowDiagram, state: ParallelPreview, edgeId: string): ParallelPreview {
  const edge = graph.edges.find(e => e.id === edgeId);
  if (!edge || !state.active.includes(edge.from)) return state;
  const next = { active: state.active.filter(id => id !== edge.from), arrived: { ...state.arrived } };
  const { groups, errors } = analyzeParallelGroups(graph);
  if (errors.length) return state;
  function enter(id: string, from: string) {
    const node = graph.nodes.find(n => n.id === id)!;
    if (node.kind === "PARALLEL_SPLIT") {
      next.arrived[node.joinId!] = [];
      for (const e of graph.edges.filter(e => e.from === id)) enter(e.to, id);
    } else if (node.kind === "PARALLEL_JOIN") {
      const group = groups.find(g => g.joinId === id)!;
      const branch = group.branches.find(b => b.nodeIds.has(from))!;
      const arrivals = new Set(next.arrived[id] ?? []);
      arrivals.add(branch.edgeId);
      next.arrived[id] = [...arrivals];
      if (arrivals.size === group.branches.length) enter(graph.edges.find(e => e.from === id)!.to, id);
    } else next.active.push(id);
  }
  enter(edge.to, edge.from);
  return next;
}
