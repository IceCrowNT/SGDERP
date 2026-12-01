import { diagramSchema } from "../../src/lib/workflow-diagram";

export function parallelDiagram(people: Record<string, number> = {}) {
  const nodes = [
    ["start", "START"], ["B", "TASK"], ["split", "PARALLEL_SPLIT"],
    ["C", "TASK"], ["C2", "APPROVAL"], ["D", "TASK"], ["E", "TASK"],
    ["join", "PARALLEL_JOIN"], ["F", "TASK"], ["end", "END"],
  ].map(([id, kind], index) => ({
    id, kind, name: id === "split" ? "Tách song song" : id === "join" ? "Chờ tất cả" : id,
    x: id === "C" || id === "C2" ? 32 : id === "E" ? 512 : 272,
    y: ["C", "D", "E"].includes(id) ? 472 : id === "C2" ? 616 : id === "join" ? 760 : id === "F" ? 904 : id === "end" ? 1048 : 40 + index * 144,
    instructions: "", output: "", assignment: people[id] ? "SPECIFIC_EMPLOYEE" : "REQUESTER",
    employeeId: people[id] ?? null, ...(id === "split" ? { joinId: "join" } : {}),
  }));
  const edges = [
    ["start", "B"], ["B", "split"], ["split", "C"], ["split", "D"], ["split", "E"],
    ["C", "C2"], ["C2", "C"], ["C2", "join"], ["D", "join"], ["E", "join"],
    ["join", "F"], ["F", "end"], ["F", "B"],
  ].map(([from, to]) => ({ id: `${from}-${to}`, from, to, label: from === "split" ? `Nhánh ${to}` : `Sang ${to}` }));
  return diagramSchema.parse({ orientation: "vertical", nodes, edges });
}
