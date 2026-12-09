import type { DiagramEdge, DiagramNode } from "./workflow-diagram";

export function requiresWorkflowQrSignature(node?: DiagramNode, edge?: DiagramEdge, target?: DiagramNode): boolean {
  return Boolean(node?.qrSignature && (node.kind === "TASK" || node.kind === "APPROVAL")
    && edge && target && edge.from === node.id && edge.to === target.id
    && !edge.skipRequiredFields && !(target.kind === "END" && target.endStatus === "REJECTED"));
}

export function workflowQrSignatureActionLabel(label: string): string {
  const action = label.trim();
  return action && action.toLocaleLowerCase("vi") !== "ký xác nhận" ? `Ký xác nhận · ${action}` : "Ký xác nhận";
}

export function isWorkflowQrSignatureEvent(action: string, details: unknown): boolean {
  return action === "EDGE_FOLLOWED" && !!details && typeof details === "object"
    && "qrSignature" in details && details.qrSignature === true;
}
