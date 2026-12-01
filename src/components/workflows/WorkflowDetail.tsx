"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ChevronRight, CircleStop, History, Printer, UserRound, Building2 } from "lucide-react";
import { useRouter } from "next/navigation";
import type {
  getWorkflowDetail,
  getWorkflowWorkspace,
} from "@/actions/workflow";
import { canWorkflow } from "@/lib/role-catalog";
import type {
  WorkflowCommandInput,
  WorkflowDraftInput,
} from "@/lib/validations/workflow";
import { WORKFLOW_STATUS, WORKFLOW_EVENTS } from "@/lib/workflow-labels";
import { diagramActionChoices } from "@/lib/workflow-diagram";
import { Button, type ButtonTone } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { CommandForm, DraftDialogContent } from "./WorkflowForms";
import { WorkflowRecordProgress } from "./WorkflowRecordProgress";
import { WorkflowWordDownload } from "./WorkflowWordDownload";
import { workflowHistoryText as detailText } from "@/lib/workflow-record-progress";
type Data = Extract<
  Awaited<ReturnType<typeof getWorkflowDetail>>,
  { success: true }
>;
type Workspace = Extract<
  Awaited<ReturnType<typeof getWorkflowWorkspace>>,
  { success: true }
>;
const subscribe = () => () => {};
const labels = {
  SUBMIT: "Gửi hồ sơ",
  APPROVE: "Duyệt",
  REJECT: "Từ chối",
  COMPLETE: "Hoàn tất công việc",
  REASSIGN: "Chuyển giao",
  CANCEL: "Hủy hồ sơ",
  FOLLOW_EDGE: "Chuyển bước",
};
type Command = WorkflowCommandInput["command"];
const commandTones = {
  SUBMIT: "info", APPROVE: "positive", REJECT: "danger", COMPLETE: "positive",
  REASSIGN: "info", CANCEL: "danger", FOLLOW_EDGE: "neutral",
} satisfies Record<Command, ButtonTone>;
type ActionOptions = { label?: string; edgeId?: string; target?: string; reasonRequired?: boolean; tone?: ButtonTone; primary?: boolean };
type SelectedAction = Omit<ActionOptions, "primary"> & { command: Command; label: string; tone: ButtonTone; version: string; recordId: number };
type HistoryEntry = Data["record"]["history"][number];

function TransitionNote({ entry }: { entry: HistoryEntry }) {
  if (!entry.reason) return null;
  const label = detailText(entry, "requiredNoteLabel");
  return <div className="text-sm">
    {label && <p className="font-medium break-words">{label}</p>}
    <p className="whitespace-pre-wrap break-words">{entry.reason}</p>
  </div>;
}
export function WorkflowDetail({
  data,
  workspace,
}: {
  data: Data;
  workspace: Workspace;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const router = useRouter();
  const r = data.record;
  const [choice, setSelected] = useState<SelectedAction | null>(null);
  const selected = choice?.recordId === r.id && choice.version === r.version ? choice : null;
  const actionPanel = useRef<HTMLElement>(null);
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (selected) confirmationTitle.current?.focus();
  }, [selected]);
  const [draft, setDraft] = useState<WorkflowDraftInput | null>(null);
  const owns = r.requesterId === data.employeeId;
  const manage = canWorkflow(data.actions, "MANAGE");
  const create = canWorkflow(data.actions, "CREATE") && owns;
  const [selectedStepId, setSelectedStepId] = useState<number | null>(null);
  const activeSteps = r.steps.filter(b => ["PENDING", "BLOCKED"].includes(b.status));
  const active = activeSteps.find(b => b.id === selectedStepId)
    ?? activeSteps.find(b => b.employeeId === data.employeeId && b.status === "PENDING" && !b.issue)
    ?? activeSteps.find(b => b.employeeId === data.employeeId) ?? activeSteps[0];
  const diagram = r.template.diagram;
  const activeNode = diagram?.nodes.find(node => node.id === active?.nodeId);
  const choices = diagram && activeNode ? diagramActionChoices(diagram, activeNode) : [];
  const finished = r.history.findLast(event => event.action === "FINISHED" || event.action === "REJECTED" || event.action === "CANCELLED");
  const output = detailText(finished, "output");
  const lastTransition = r.history.findLast(event => event.action === "EDGE_FOLLOWED" &&
    (!activeNode || detailText(event, "toNodeId") === activeNode.id));
  const terminal = ["COMPLETED", "REJECTED", "CANCELLED"].includes(r.status);
  const completed = r.status === "COMPLETED";
  const endNodeId = detailText(finished, "nodeId");
  let terminalDecision = finished;
  if (endNodeId && lastTransition && detailText(lastTransition, "toNodeId") === endNodeId) {
    terminalDecision = lastTransition;
  } else if (!diagram && completed) {
    terminalDecision = r.history.findLast(event => event.action === "APPROVED" || event.action === "TASK_COMPLETED") ?? finished;
  }
  const mayDecide = active?.status === "PENDING" && active.employeeId === data.employeeId && !active.issue &&
    canWorkflow(data.actions, active.kind === "APPROVAL" ? "APPROVE" : "EXECUTE");
  const selectedEdge = diagram?.edges.find(edge => edge.id === selected?.edgeId);
  const previousAnswer = activeNode && selectedEdge && !selectedEdge.requiredNoteLabel ? r.history.filter(event =>
    event.action === "EDGE_FOLLOWED" && detailText(event, "nodeId") === activeNode.id &&
    !detailText(event, "requiredNoteLabel") && Boolean(event.reason)
  ).at(-1) : undefined;
  const command = selected?.command;
  const act = (cmd: Command, {
    label = labels[cmd], tone = commandTones[cmd], primary = cmd === "SUBMIT" || tone === "positive", ...options
  }: ActionOptions = {}) => (
    <Button
      key={options.edgeId ?? cmd}
      type="button"
      className="h-auto min-h-10 max-w-full whitespace-normal"
      disabled={!ready}
      tone={tone}
      variant={cmd === "CANCEL" ? "ghost" : primary ? "default" : "outline"}
      onClick={() => setSelected({ command: cmd, label, tone, ...options, version: r.version, recordId: r.id })}
    >
      {label}
    </Button>
  );
  return (
    <div className="min-w-0 space-y-5">
      <Link href="/workflows" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Danh sách quy trình
      </Link>
      <header className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="break-words text-sm text-muted-foreground">{r.code} · {r.template.name} · v{r.template.revision}</p>
          <Badge variant="secondary">{WORKFLOW_STATUS[r.status]}</Badge>
        </div>
        <h1 className="break-words text-2xl font-bold">{r.title}</h1>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5"><UserRound className="size-4 shrink-0" aria-hidden="true" /><span className="sr-only">Người gửi </span>{r.requester}</span>
          <span className="flex items-center gap-1.5"><Building2 className="size-4 shrink-0" aria-hidden="true" /><span className="sr-only">Phòng nguồn </span>{r.department}</span>
        </div>
      </header>

      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-label="Xử lý hồ sơ" className="min-w-0 space-y-4">
          <section ref={actionPanel} tabIndex={-1} aria-label={terminal ? "Kết quả xử lý" : "Xử lý bước hiện tại"}
            className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
            {activeSteps.length > 1 && <div className="space-y-2" aria-label="Các bước đang chạy song song">
              <p className="text-sm font-medium">{activeSteps.length} bước đang xử lý đồng thời</p>
              <div className="flex flex-wrap gap-2">{activeSteps.map(step => <Button key={step.id} type="button"
                variant={step.id === active?.id ? "default" : "outline"} aria-pressed={step.id === active?.id}
                className="h-auto min-h-10 whitespace-normal text-left"
                onClick={() => { setSelectedStepId(step.id); setSelected(null); }}>
                {step.name} · {step.employeeName || "Chờ phân công"}{step.issue ? " · Cần điều phối" : ""}
              </Button>)}</div>
            </div>}
            {terminal ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">Kết quả xử lý</p>
                <h2 className="flex items-start gap-2 break-words text-lg font-semibold">
                  {completed
                    ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                    : <CircleStop aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />}
                  {detailText(finished, "nodeName") || WORKFLOW_STATUS[r.status]}
                </h2>
                {terminalDecision?.reason && <TransitionNote entry={terminalDecision} />}
                {output && <div className="pt-1 text-sm">
                  <h3 className="font-medium">Đầu ra của quy trình</h3>
                  <p className="whitespace-pre-wrap break-words">{output}</p>
                </div>}
                {completed && (r.hasStoredOutput || workspace.outputTemplate || workspace.outputLibraryUnavailable) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild className="min-h-10">
                      <a href={`/api/workflows/${r.id}/output/preview`} target="_blank" rel="noopener">
                        <Printer aria-hidden="true" /> Xem và in phiếu<span className="sr-only"> (mở thẻ mới)</span>
                      </a>
                    </Button>
                    <WorkflowWordDownload href={`/api/workflows/${r.id}/output`} fileName={`Phieu-${r.code}.docx`} label="Tải phiếu Word" />
                  </div>
                )}
              </div>
            ) : active ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">{active.issue ? "Cần điều phối" : mayDecide ? "Đến lượt bạn" : "Bước hiện tại"}</p>
                <h2 className="break-words text-lg font-semibold">{active.name}</h2>
                <p className="flex items-center gap-2 text-sm">
                  <UserRound aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  {active.employeeName || "Chờ phân công"}
                </p>
                {active.instructions && <p className="whitespace-pre-wrap break-words text-sm">{active.instructions}</p>}
                {activeNode?.output && <p className="whitespace-pre-wrap break-words text-sm"><strong>Đầu ra cần có</strong> · {activeNode.output}</p>}
                {lastTransition?.reason && <div className="space-y-1 rounded-md border-l-2 bg-muted/40 px-3 py-2">
                  <p className="break-words text-sm font-medium">{detailText(lastTransition, "nodeName")} · {detailText(lastTransition, "edgeLabel") || "Chuyển bước"}</p>
                  <TransitionNote entry={lastTransition} />
                </div>}
                {active.issue && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
                  {active.issue} Người điều phối quy trình có thể chuyển giao bước này.
                </p>}
              </div>
            ) : <h2 className="text-lg font-semibold">{r.status === "DRAFT" ? "Hồ sơ nháp" : WORKFLOW_STATUS[r.status]}</h2>}

            {selected && command ? (
              <section aria-label="Xác nhận thao tác" className="space-y-3 border-t pt-4">
                <h3 ref={confirmationTitle} tabIndex={-1} className="break-words font-semibold">{selected.label}</h3>
                {selected.target && <p className="break-words text-sm text-muted-foreground">Bước tiếp theo · {selected.target}</p>}
                {command === "SUBMIT" && <p className="text-sm text-muted-foreground">Sau khi gửi, nội dung được giữ nguyên trong suốt quá trình xử lý.</p>}
                <CommandForm
                  initial={{
                    id: r.id,
                    version: r.version,
                    stepId: active?.id,
                    stepVersion: active?.version,
                    command,
                    ...(selected.edgeId ? { edgeId: selected.edgeId } : {}),
                    reason: command === "FOLLOW_EDGE" && active?.kind === "TASK" ? previousAnswer?.reason ?? "" : "",
                  }}
                  noteLabel={command === "FOLLOW_EDGE" && active?.kind === "TASK" ? "Kết quả thực hiện / nội dung bổ sung" : undefined}
                  requiredNoteLabel={selectedEdge?.requiredNoteLabel}
                  reasonRequired={selected.reasonRequired}
                  submitLabel={selected.label}
                  tone={selected.tone}
                  people={workspace.people}
                  blocked={!ready}
                  onCancel={() => { setSelected(null); actionPanel.current?.focus(); }}
                  done={() => { setSelected(null); router.refresh(); }}
                />
              </section>
            ) : (
              <>
                {r.status === "DRAFT" && create && <div className="flex flex-wrap gap-2">
                  {act("SUBMIT")}
                  <Button className="min-h-10" disabled={!ready} variant="outline" tone="neutral" onClick={() =>
                    setDraft({ id: r.id, version: r.version, templateId: r.template.id, title: r.title, content: r.content })
                  }>Sửa nháp</Button>
                  {act("CANCEL")}
                </div>}
                {r.status === "REJECTED" && create && <Button tone="info" className="min-h-10" disabled={!ready}
                  onClick={() => setDraft({
                    previousId: r.id,
                    templateId: workspace.templates.find(t => t.code === r.template.code && t.status === "PUBLISHED")?.id
                      ?? workspace.templates.find(t => t.status === "PUBLISHED")?.id ?? r.template.id,
                    title: r.title,
                    content: r.content,
                  })}>Lập lại hồ sơ</Button>}
                {r.status === "IN_PROGRESS" && active && (mayDecide || manage) && <div className="space-y-3">
                  {mayDecide && <div className="flex flex-wrap gap-2">
                    {diagram && activeNode ? choices.map(({ edge, outcome, target, primary }) => {
                      const label = edge.label.trim() || (outcome === "REJECT" ? labels.REJECT : active.kind === "TASK" ? labels.COMPLETE : labels.APPROVE);
                      return act("FOLLOW_EDGE", {
                        label, edgeId: edge.id, target: target?.name,
                        reasonRequired: outcome === "REJECT", tone: commandTones[outcome], primary,
                      });
                    }) : !diagram && (active.kind === "APPROVAL" ? <>
                      {act("APPROVE")}{act("REJECT")}
                    </> : act("COMPLETE"))}
                  </div>}
                  {manage && <div className="flex flex-wrap gap-2 border-t pt-3">{act("REASSIGN")}{act("CANCEL")}</div>}
                </div>}
              </>
            )}
          </section>
          <section className="min-w-0 space-y-2 rounded-xl border bg-card p-4 sm:p-5">
            <h2 className="font-semibold">Nội dung yêu cầu</h2>
            <p className="whitespace-pre-wrap break-words text-sm">{r.content}</p>
            {r.previousId && <Link className="inline-block text-sm text-primary hover:underline" href={`/workflows/${r.previousId}`}>Xem hồ sơ bị từ chối trước đó</Link>}
          </section>
        </section>
        <WorkflowRecordProgress record={r} />
      </div>

      <details className="group/history rounded-xl border bg-card">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-semibold sm:px-5 [&::-webkit-details-marker]:hidden">
          <History className="size-4 text-muted-foreground" aria-hidden="true" /> Lịch sử xử lý
          <ChevronRight className="ml-auto size-4 text-muted-foreground group-open/history:rotate-90" aria-hidden="true" />
        </summary>
        <div className="space-y-4 border-t p-4 sm:p-5">
          {!r.history.length && <p className="text-sm text-muted-foreground">Chưa có thao tác xử lý.</p>}
          {r.history.map(h => (
            <div key={h.id} className="space-y-1 border-l-2 pl-4">
              <p className="break-words text-sm font-medium">
                {h.action === "EDGE_FOLLOWED"
                  ? [detailText(h, "nodeName"), detailText(h, "edgeLabel"), detailText(h, "toNodeName")].filter(Boolean).join(" → ")
                  : WORKFLOW_EVENTS[h.action] ?? h.action}
              </p>
              <p className="text-xs text-muted-foreground">
                {h.actor} · <time dateTime={h.time}>{new Date(h.time).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time>
              </p>
              <TransitionNote entry={h} />
            </div>
          ))}
        </div>
      </details>
      <Dialog
        open={Boolean(draft)}
        onOpenChange={(open) => {
          if (!open) setDraft(null);
        }}
      >
        {draft && (
          <DraftDialogContent
            title={draft.id ? "Sửa hồ sơ nháp" : "Lập lại hồ sơ"}
            initial={draft}
            templates={workspace.templates.filter(
              (t) => t.status === "PUBLISHED",
            )}
            done={(id) => {
              setDraft(null);
              router.push(`/workflows/${id}`);
              router.refresh();
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
