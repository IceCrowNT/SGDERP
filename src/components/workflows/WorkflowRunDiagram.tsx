import { diagramKindLabels, type DiagramNode, type WorkflowDiagram } from "@/lib/workflow-diagram";
import { verticalDiagram } from "@/lib/workflow-diagram-layout";
import { WORKFLOW_ASSIGNMENT_LABELS } from "@/lib/workflow-labels";
import { WorkflowDiagramCanvas, type DiagramProgress } from "./WorkflowDiagramCanvas";

export type { DiagramProgress } from "./WorkflowDiagramCanvas";

export function templateNodeSubtitle(node: DiagramNode, employeeName?: string | null): string {
  if (node.kind === "PARALLEL_SPLIT" || node.kind === "PARALLEL_JOIN") return diagramKindLabels[node.kind];
  if (node.kind !== "TASK" && node.kind !== "APPROVAL") return node.output || diagramKindLabels[node.kind];
  if (node.assignment === "SPECIFIC_EMPLOYEE" && employeeName) return employeeName;
  return WORKFLOW_ASSIGNMENT_LABELS[node.assignment];
}

export function WorkflowRunDiagram({ diagram, currentId, subtitle, fitToWidth = true, progress }: {
  diagram: WorkflowDiagram;
  currentId?: string;
  subtitle: (node: DiagramNode) => string;
  fitToWidth?: boolean;
  progress?: DiagramProgress;
}) {
  return <WorkflowDiagramCanvas
    diagram={verticalDiagram(diagram)}
    selectedId={null}
    runningId={currentId}
    progress={progress}
    disabled
    fitToWidth={fitToWidth}
    connectFrom={null}
    stepSubtitle={node => subtitle(node) || diagramKindLabels[node.kind]}
  />;
}
