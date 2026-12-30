import { diagramStepNodes, readWorkflowDiagram, type WorkflowDiagram } from "./workflow-diagram";
import { stepProgress } from "./shared/step-progress";

type Step = { trang_thai: string; buoc_mau: { thu_tu: number } };
const passed = (status?: string) => status === "APPROVED" || status === "COMPLETED";

// Dùng lại sơ đồ của cùng một phiên bản mẫu trong một lần tải hộp việc.
export function workflowProgressCalculator(stored: unknown) {
  let graph: WorkflowDiagram | null;
  try {
    graph = readWorkflowDiagram(stored);
  } catch {
    // Mẫu cũ không đọc được vẫn phải mở được hồ sơ.
    return () => null;
  }
  if (!graph) return (steps: Step[]) => stepProgress(steps.filter(s => passed(s.trang_thai)).length, steps.length);
  const steps = diagramStepNodes(graph);
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const start = graph.nodes.find(n => n.kind === "START");
  const outgoing = new Map<string, Set<string>>();
  for (const edge of graph.edges) {
    if (nodes.get(edge.to)?.endStatus === "REJECTED") continue;
    if (!outgoing.has(edge.from)) outgoing.set(edge.from, new Set());
    outgoing.get(edge.from)!.add(edge.to);
  }

  // Một đường chỉ dẫn về bước đã qua là vòng yêu cầu sửa, không tăng tổng số bước.
  function reachesEnd(id: string, seen: Set<string>) {
    const queue = new Set([id]);
    for (const next of queue) {
      if (seen.has(next)) continue;
      if (nodes.get(next)?.kind === "END") return true;
      for (const to of outgoing.get(next) ?? []) queue.add(to);
    }
    return false;
  }

  return (rows: Step[]) => {
    const states = new Map(rows.map(s => [steps[s.buoc_mau.thu_tu - 1]?.id, s.trang_thai]));
    const seen = new Set<string>();
    let done = 0, total = 0;
    // Khi quay lại, các bước sau điểm đang chờ có thể vẫn mang kết quả của lượt cũ.
    // Mỗi nhánh tự giữ kết quả của mình. Chỉ đi tiếp sau điểm hợp khi đủ mọi nhánh.
    function visit(id: string, valid: boolean, stop?: string): boolean | null {
      if (id === stop) return valid;
      const node = nodes.get(id);
      if (!node || seen.has(id)) return null;
      seen.add(id);
      if (node.kind === "END") return stop ? null : valid;
      if (node.kind === "TASK" || node.kind === "APPROVAL") {
        total++;
        valid = valid && passed(states.get(id));
        if (valid) done++;
      }
      const next = [...(outgoing.get(id) ?? [])].filter(to => !seen.has(to));
      if (node.kind === "PARALLEL_SPLIT") {
        if (!node.joinId || next.length < 2) return null;
        let joined = valid;
        for (const target of next) {
          const branch = visit(target, valid, node.joinId);
          if (branch === null) return null;
          joined = joined && branch;
        }
        return visit(node.joinId, joined, stop);
      }
      if (next.length === 1) return visit(next[0], valid, stop);
      const forward = next.filter(to => reachesEnd(to, seen));
      if (forward.length === 1) return visit(forward[0], valid, stop);
      // Nhiều kết quả thành công ở cùng một bước có cùng mẫu số.
      if (forward.length && forward.every(to => nodes.get(to)?.kind === "END")) return valid;
      return null;
    }
    if (!start || visit(start.id, true) === null || done === total) return null;
    // Không đoán tỷ lệ nếu đang xử lý ở một đường phụ chưa tính được.
    for (const [id, state] of states) {
      if ((state === "PENDING" || state === "BLOCKED") && !seen.has(id)) return null;
    }
    return stepProgress(done, total);
  };
}

export function workflowProgressCache() {
  const templates = new Map<number, ReturnType<typeof workflowProgressCalculator>>();
  return (flow: { trang_thai: string; mau_quy_trinh_id: number; mau: { so_do: unknown }; danh_sach_buoc: Step[] }) => {
    if (flow.trang_thai === "COMPLETED") {
      const done = flow.danh_sach_buoc.filter(s => passed(s.trang_thai)).length;
      return stepProgress(done, done);
    }
    if (flow.trang_thai !== "IN_PROGRESS") return null;
    const id = flow.mau_quy_trinh_id;
    if (!templates.has(id)) templates.set(id, workflowProgressCalculator(flow.mau.so_do));
    return templates.get(id)!(flow.danh_sach_buoc);
  };
}
