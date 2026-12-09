import { diagramStepNodes, type WorkflowDiagram } from "./workflow-diagram";
import { isWorkflowQrSignatureEvent } from "./workflow-qr-signature";

type SignatureEvent = {
  action: string;
  details: unknown;
  actor: string;
  actorEmployeeId: number | null;
  actorAccountId: number | null;
  time: string;
};

export type WorkflowSignatureSlot = {
  nodeId: string;
  label: string;
  signature: { employeeId: number; accountId: number; name: string; time: string } | null;
};

export const workflowSignerPath = (employeeId: number) => `/employees?employeeId=${employeeId}`;

/** Thứ tự ô theo các đường đi từ Bắt đầu, kể cả khi người thiết kế đã chèn các khối không theo thứ tự xử lý. */
export function workflowSignatureSlots(diagram: WorkflowDiagram | null, history: readonly SignatureEvent[]): WorkflowSignatureSlot[] {
  if (!diagram) return [];
  const slots = new Map<string, WorkflowSignatureSlot>(diagramStepNodes(diagram).filter(node => node.qrSignature)
    .map(node => [node.id, { nodeId: node.id, label: node.name, signature: null }]));
  if (!slots.size) return [];
  for (const event of history) {
    const detail = event.details;
    if (!detail || typeof detail !== "object" || !("nodeId" in detail) || typeof detail.nodeId !== "string") continue;
    const slot = slots.get(detail.nodeId);
    if (!slot) continue;
    // Bước trở lại sau vòng bổ sung cần một lượt ký mới, kể cả khi chưa tìm được người xử lý.
    if (event.action === "STEP_ASSIGNED" || event.action === "BLOCKED") slot.signature = null;
    if (isWorkflowQrSignatureEvent(event.action, detail) && event.actorAccountId && event.actorEmployeeId) {
      slot.signature = { employeeId: event.actorEmployeeId, accountId: event.actorAccountId, name: event.actor, time: event.time };
    }
  }
  const start = diagram.nodes.find(node => node.kind === "START");
  const order = new Set(start ? [start.id] : []);
  for (const source of order) {
    for (const edge of diagram.edges) if (edge.from === source) order.add(edge.to);
  }
  // Khi xem nháp, vẫn hiển thị được những ô của các khối chưa nối vào luồng chính.
  for (const nodeId of slots.keys()) order.add(nodeId);
  return Array.from(order).flatMap(nodeId => {
    const slot = slots.get(nodeId);
    return slot ? [slot] : [];
  });
}
