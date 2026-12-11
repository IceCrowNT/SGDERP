"use client";

import { useMemo } from "react";
import {
  Check, Circle, CirclePause, CircleX, CornerDownRight, Flag,
} from "lucide-react";
import type { getWorkflowDetail } from "@/actions/workflow";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { diagramForLegacyTemplate, type WorkflowDiagram } from "@/lib/workflow-diagram";
import { buildWorkflowRecordProgress, type WorkflowVisit } from "@/lib/workflow-record-progress";
import { cn } from "@/lib/utils";
import { statusColors } from "@/components/ui/badge";
import { WorkflowAnswerList } from "./WorkflowForms";
import { templateNodeSubtitle, WorkflowRunDiagram, type DiagramProgress } from "./WorkflowRunDiagram";

type RunRecord = Extract<Awaited<ReturnType<typeof getWorkflowDetail>>, { success: true }>["record"];
type MarkState = WorkflowVisit["state"] | "unvisited";

const marks = {
  done: { icon: Check, label: "Đã qua", style: "bg-secondary text-foreground" },
  current: { icon: Circle, label: "Đến lượt", style: cn("border-transparent", statusColors.pending) },
  blocked: { icon: CirclePause, label: "Tạm dừng", style: "border-warning-ink text-warning-ink" },
  rejected: { icon: CircleX, label: "Từ chối", style: "border-negative-ink text-negative-ink" },
  cancelled: { icon: CircleX, label: "Đã hủy", style: "text-muted-foreground" },
  unvisited: { icon: Circle, label: "Chưa đến", style: "border-dashed bg-background text-muted-foreground" },
} as const;

const localTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short",
});

function StepMark({ state, finished = false }: { state: MarkState; finished?: boolean }) {
  const Icon = finished ? Flag : marks[state].icon;
  return (
    <span aria-hidden="true" className={cn("relative grid size-7 shrink-0 place-items-center rounded-full border bg-card", finished ? cn("border-transparent", statusColors.complete) : marks[state].style)}>
      <Icon className="size-3.5" />
    </span>
  );
}

function VisitList({ visits, finished, graph }: { visits: WorkflowVisit[]; finished: boolean; graph: WorkflowDiagram }) {
  return (
    <ol className="space-y-0" aria-label="Các lượt xử lý">
      {visits.map((visit, index) => {
        const current = visit.state === "current" || visit.state === "blocked";
        const last = index === visits.length - 1;
        const end = finished && last && visit.state === "done";
        return (
          <li key={JSON.stringify([visit.nodeId, visit.visit, visit.name])} aria-current={current ? "step" : undefined} className="relative flex min-w-0 gap-3">
            {!last && <span aria-hidden="true" className="absolute top-7 bottom-0 left-3.5 border-l-2 border-border" />}
            <StepMark state={visit.state} finished={end} />
            <div className={cn("min-w-0 flex-1 pt-0.5", !last && "pb-4")}>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <h3 className={cn("break-words text-sm font-medium", current && "font-semibold")}>{visit.name}</h3>
                {visit.visit > 1 && <span className="text-xs text-muted-foreground">Lượt {visit.visit}</span>}
              </div>
              <p className={cn("text-xs", current ? "font-semibold text-foreground" : "text-muted-foreground")}>
                {end ? "Hoàn tất" : visit.decision || marks[visit.state].label}
                {visit.actor && <span className="break-words"> · {visit.actor}</span>}
              </p>
              {visit.note && (
                <details className="mt-1 text-xs">
                  <summary className="w-fit cursor-pointer rounded-sm font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">{visit.noteLabel || "Ý kiến xử lý"}</summary>
                  <p className="mt-1 whitespace-pre-wrap break-words">{visit.note}</p>
                </details>
              )}
              {visit.formAnswers && (
                <details className="mt-1">
                  <summary className="w-fit cursor-pointer rounded-sm text-xs font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">Kết quả biểu mẫu</summary>
                  <div className="mt-2"><WorkflowAnswerList fields={graph.nodes.find(node => node.id === visit.nodeId)?.formFields ?? []} answers={visit.formAnswers} /></div>
                </details>
              )}
              {visit.time && <time className="text-xs text-muted-foreground" dateTime={visit.time}>{localTime.format(new Date(visit.time))}</time>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function reachableFrom(graph: WorkflowDiagram, start: string) {
  const reachable = new Set([start]);
  // Set iteration includes newly discovered nodes and visits a loop only once.
  for (const from of reachable) {
    for (const edge of graph.edges) if (edge.from === from) reachable.add(edge.to);
  }
  return reachable;
}

function FullDiagram({ graph, record, visits, followedEdgeIds }: {
  graph: WorkflowDiagram; record: RunRecord; visits: WorkflowVisit[]; followedEdgeIds: ReadonlySet<string>;
}) {
  const latest = new Map(visits.map(visit => [visit.nodeId, visit]));
  const current = visits.find(visit => visit.state === "current" || visit.state === "blocked");
  const activeVisits = visits.filter(visit => visit.state === "current" || visit.state === "blocked");
  const reachable = new Set(activeVisits.flatMap(visit => visit.nodeId ? [...reachableFrom(graph, visit.nodeId)] : []));
  const nodes = new Map<string, { state: MarkState; label: string }>();
  for (const node of graph.nodes) {
    const visit = latest.get(node.id);
    if (visit) {
      const status = node.kind === "END" && visit.state === "done" ? "Hoàn tất" : marks[visit.state].label;
      nodes.set(node.id, { state: visit.state, label: visit.visit > 1 ? `${status} · Lượt ${visit.visit}` : status });
    } else {
      let label = "Chưa đi qua";
      if (record.status === "IN_PROGRESS") label = reachable && !reachable.has(node.id) ? "Ngoài nhánh hiện tại" : "Chưa đến";
      nodes.set(node.id, { state: "unvisited", label });
    }
  }
  for (const round of record.parallelRounds) {
    const arrived = round.branches.filter(branch => branch.arrived).length;
    nodes.set(round.joinId, { state: round.closed ? record.status === "CANCELLED" && arrived < round.branches.length ? "cancelled" : "done" : "current",
      label: `${arrived}/${round.branches.length} nhánh đã xong` });
  }
  const progress: DiagramProgress | undefined = record.status === "DRAFT" ? undefined : { nodes, followedEdgeIds };
  return <WorkflowRunDiagram fitToWidth diagram={graph} progress={progress} currentId={current?.nodeId ?? undefined}
    subtitle={node => latest.get(node.id)?.actor || templateNodeSubtitle(node,
      record.template.steps.find(step => step.employeeId === node.employeeId)?.employeeName)} />;
}

export function WorkflowRecordProgress({ record }: { record: RunRecord }) {
  const graph = useMemo(() => record.template.diagram ?? diagramForLegacyTemplate(record.template.steps), [record.template]);
  const { visits, followedEdgeIds } = buildWorkflowRecordProgress(record, graph);
  const olderCount = visits.length > 6 ? visits.length - 4 : 0;
  const current = visits.find(visit => visit.state === "current" || visit.state === "blocked");
  const nextEdges = graph.edges.filter(edge => edge.from === current?.nodeId);
  return (
    <section aria-label="Tiến trình hồ sơ" className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="mb-3 text-lg font-semibold">Tiến trình hồ sơ</h2>
      {record.parallelRounds.filter(round => !round.closed).map(round => <div key={round.id} role="status" className="mb-3 space-y-1 rounded-lg border p-3 text-sm">
        <p className="font-medium">Đã xong {round.branches.filter(branch => branch.arrived).length}/{round.branches.length} nhánh</p>
        <ul className="space-y-1">{round.branches.map(branch => <li key={branch.id}>
          {branch.name} · {branch.arrived ? "Đã xong — chờ các nhánh còn lại" : "Đang xử lý"}
        </li>)}</ul>
      </div>)}
      <Tabs key={record.id} defaultValue="diagram">
        <TabsList aria-label="Chế độ xem tiến trình" className="mb-2 grid h-auto min-h-11 w-full max-w-72 grid-cols-2">
          <TabsTrigger value="diagram" className="min-h-10 whitespace-normal">Sơ đồ quy trình</TabsTrigger>
          <TabsTrigger value="trace" className="min-h-10 whitespace-normal">Lịch sử từng lượt</TabsTrigger>
        </TabsList>
        <TabsContent value="diagram"><FullDiagram graph={graph} record={record} visits={visits} followedEdgeIds={followedEdgeIds} /></TabsContent>
        <TabsContent value="trace">
          {olderCount > 0 && <details className="mb-3">
            <summary className="w-fit cursor-pointer rounded-sm py-2 text-sm font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">Xem {olderCount} lượt trước</summary>
            <VisitList visits={visits.slice(0, olderCount)} finished={false} graph={graph} />
          </details>}
          {visits.length ? <VisitList visits={visits.slice(olderCount)} finished={record.status === "COMPLETED"} graph={graph} /> :
            <p className="text-sm text-muted-foreground">{record.status === "DRAFT" ? "Hồ sơ nháp chưa được gửi." : "Chưa có bước xử lý được ghi nhận."}</p>}
          {nextEdges.length > 0 && <div className="ml-3.5 mt-2 border-l border-dashed pl-4 text-xs text-muted-foreground">
            <p className="mb-1 font-medium">{nextEdges.length === 1 ? "Bước tiếp theo" : "Các hướng tiếp theo"}</p>
            <ul className="space-y-1">
              {nextEdges.map(edge => <li key={edge.id} className="flex items-baseline gap-1.5">
                <CornerDownRight aria-hidden="true" className="size-3 shrink-0 self-start" />
                <span className="min-w-0 break-words">{edge.label && `${edge.label} → `}{graph.nodes.find(node => node.id === edge.to)?.name}</span>
              </li>)}
            </ul>
          </div>}
        </TabsContent>
      </Tabs>
    </section>
  );
}
