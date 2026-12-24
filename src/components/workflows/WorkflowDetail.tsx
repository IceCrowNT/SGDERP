"use client";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ChevronRight, CircleStop, History, Printer, UserRound, Building2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { returnLabel, workflowDetailHref } from "@/lib/return-navigation";
import type {
  getWorkflowDetail,
  getWorkflowWorkspace,
} from "@/actions/workflow";
import { actOnWorkflow } from "@/actions/workflow";
import { canWorkflow } from "@/lib/role-catalog";
import type {
  WorkflowCommandInput,
  WorkflowDraftInput,
} from "@/lib/validations/workflow";
import { WorkflowCommandSchema } from "@/lib/validations/workflow";
import { WORKFLOW_STATUS, WORKFLOW_EVENTS } from "@/lib/workflow-labels";
import { workflowCommandTones } from "./workflow-command-tones";
import { completesParallelJoin, diagramActionChoices, nextAssignmentTargets, type WorkflowFormField } from "@/lib/workflow-diagram";
import { isWorkflowQrSignatureEvent, requiresWorkflowQrSignature, workflowQrSignatureActionLabel } from "@/lib/workflow-qr-signature";
import { workflowSignatureSlots } from "@/lib/workflow-signatures";
import { Button, type ButtonTone } from "@/components/ui/button";
import { WorkflowStatusBadge } from "./WorkflowStatusBadge";
import { Dialog } from "@/components/ui/dialog";
import { Form, FormRequiredHint } from "@/components/ui/form";
import { applyErrors, CommandForm, DraftDialogContent, WorkflowAnswerFields, WorkflowAnswerList } from "./WorkflowForms";
import { WorkflowRecordProgress } from "./WorkflowRecordProgress";
import { WorkflowWordDownload } from "./WorkflowWordDownload";
import { WorkflowAttachments } from "./WorkflowAttachments";
import { WorkflowSignatures } from "./WorkflowSignatures";
import { workflowHistoryFormAnswers, workflowHistoryText as detailText } from "@/lib/workflow-record-progress";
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
type Command = Exclude<WorkflowCommandInput["command"], "SAVE_STEP_DRAFT">;
type ActionOptions = { label?: string; edgeId?: string; target?: string; reasonRequired?: boolean; sign?: boolean; tone?: ButtonTone; primary?: boolean };
type SelectedAction = Omit<ActionOptions, "primary"> & {
  command: Command; label: string; tone: ButtonTone; version: string; recordId: number; stepId?: number; stepVersion?: string;
};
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
  returnHref,
}: {
  data: Data;
  workspace: Workspace;
  returnHref: string;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const router = useRouter();
  const r = data.record;
  const [choice, setSelected] = useState<SelectedAction | null>(null);
  const actionPanel = useRef<HTMLElement>(null);
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  const [draft, setDraft] = useState<WorkflowDraftInput | null>(null);
  const [missingStartFields, setMissingStartFields] = useState<WorkflowFormField[]>([]);
  const [savingStep, startSavingStep] = useTransition();
  const owns = r.requesterId === data.employeeId;
  const manage = canWorkflow(data.actions, "MANAGE");
  const create = canWorkflow(data.actions, "CREATE") && owns;
  const [selectedStepId, setSelectedStepId] = useState<number | null>(null);
  const [editsByStepVersion, setEditsByStepVersion] = useState<Record<string, Record<string, string>>>({});
  const activeSteps = r.steps.filter(b => ["PENDING", "BLOCKED"].includes(b.status));
  const activeStepLabel = (step: typeof activeSteps[number]) => {
    if (!activeSteps.some(other => other.id !== step.id && other.name === step.name)) return step.name;
    const branches = r.parallelRounds.find(round => !round.closed && round.branches.some(b => b.id === step.branchId))?.branches;
    const branch = branches?.find(b => b.id === step.branchId);
    if (!branch || !branches) return step.name;
    const label = branch.name !== step.name && !branches.some(b => b.id !== branch.id && b.name === branch.name)
      ? branch.name : `Nhánh ${branches.indexOf(branch) + 1}`;
    return `${label} · ${step.name}`;
  };
  const active = activeSteps.find(b => b.id === selectedStepId)
    ?? activeSteps.find(b => b.employeeId === data.employeeId && b.status === "PENDING" && !b.issue)
    ?? activeSteps.find(b => b.employeeId === data.employeeId) ?? activeSteps[0];
  const sameStep = choice?.stepId === active?.id && choice?.stepVersion === active?.version;
  const independentBranch = active?.branchId && choice?.command === "FOLLOW_EDGE";
  const selected = choice?.recordId === r.id && sameStep && (independentBranch || choice.version === r.version) ? choice : null;
  useEffect(() => {
    if (selected) confirmationTitle.current?.focus();
  }, [selected]);
  const diagram = r.template.diagram;
  const activeNode = diagram?.nodes.find(node => node.id === active?.nodeId);
  const startNode = diagram?.nodes.find(node => node.kind === "START");
  const startFields = startNode?.formFields ?? [];
  const stepFields = activeNode?.formFields ?? [];
  const activeStepKey = active && `${r.id}/${active.id}/${active.version}`;
  const stepForm = useForm<WorkflowCommandInput>({
    resolver: zodResolver(WorkflowCommandSchema),
    values: {
      id: r.id, version: "", stepId: active?.id, stepVersion: active?.version,
      command: "SAVE_STEP_DRAFT", reason: "",
      formAnswers: (activeStepKey && editsByStepVersion[activeStepKey]) || active?.formAnswers || {},
    },
  });
  const stepAnswers = useWatch({ control: stepForm.control, name: "formAnswers" });
  const choices = diagram && activeNode ? diagramActionChoices(diagram, activeNode) : [];
  const signatureSlots = diagram ? workflowSignatureSlots(diagram, r.history) : [];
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
  const lastAnswers = workflowHistoryFormAnswers(lastTransition);
  const editDraft = (missing: WorkflowFormField[] = []) => {
    setMissingStartFields(missing);
    setDraft({ id: r.id, version: r.version, templateId: r.template.id, title: r.title, content: r.content, formAnswers: r.formAnswers });
  };
  const previousAnswer = activeNode && selectedEdge && !selectedEdge.requiredNoteLabel ? r.history.filter(event =>
    event.action === "EDGE_FOLLOWED" && detailText(event, "nodeId") === activeNode.id &&
    !detailText(event, "requiredNoteLabel") && Boolean(event.reason)
  ).at(-1) : undefined;
  const command = selected?.command;
  const routeId = command === "SUBMIT" ? diagram?.edges.find(edge => edge.from === startNode?.id)?.id : selectedEdge?.id;
  const assignmentTargets = diagram && routeId
    ? nextAssignmentTargets(diagram, routeId, completesParallelJoin(r.parallelRounds, active?.branchId)).map(node => {
        const option = r.assignmentOptions.find(item => item.nodeId === node.id);
        const branch = diagram.edges.find(edge => edge.to === node.id &&
          diagram.nodes.some(source => source.id === edge.from && source.kind === "PARALLEL_SPLIT"));
        const label = branch?.label.trim();
        return {
          nodeId: node.id,
          name: label && label !== node.name ? `${label} · ${node.name}` : node.name,
          people: option?.people ?? [],
        };
      })
    : [];
  const act = (cmd: Command, {
    label = labels[cmd], tone = workflowCommandTones[cmd], primary = cmd === "SUBMIT" || tone === "positive", ...options
  }: ActionOptions = {}) => (
    <Button
      key={options.edgeId ?? cmd}
      type="button"
      className="h-auto min-h-10 max-w-full whitespace-normal"
      disabled={!ready || savingStep}
      tone={tone}
      variant={(cmd === "CANCEL" || tone === "danger") ? "ghost" : primary ? "default" : "outline"}
      onClick={() => {
        if (cmd === "SUBMIT") {
          const missing = startFields.filter(field => field.required && !r.formAnswers[field.key]?.trim());
          if (missing.length) {
            editDraft(missing);
            toast.error(`Điền “${missing[0].label}” trước khi gửi hồ sơ.`);
            return;
          }
        }
        if (cmd === "FOLLOW_EDGE" && stepFields.length) {
          const route = choices.find(choice => choice.edge.id === options.edgeId);
          if (!route?.edge.skipRequiredFields && route?.outcome !== "REJECT") {
            const missing = stepFields.filter(field => field.required && !stepForm.getValues("formAnswers")?.[field.key]?.trim());
            missing.forEach((field, index) => stepForm.setError(`formAnswers.${field.key}`,
              { message: `Vui lòng nhập “${field.label}”.` }, { shouldFocus: index === 0 }));
            if (missing.length) return;
          }
        }
        setSelected({ command: cmd, label, tone, ...options, version: r.version, recordId: r.id,
          stepId: active?.id, stepVersion: active?.version });
      }}
    >
      {label}
    </Button>
  );
  return (
    <div className="min-w-0 space-y-5">
      <Link href={returnHref} className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> {returnLabel(returnHref)}
      </Link>
      <header className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="break-words text-sm text-muted-foreground">{r.code} · {r.template.name} · v{r.template.revision}</p>
          <WorkflowStatusBadge status={r.status} />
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
                disabled={savingStep}
                onClick={() => {
                  if (step.id === active?.id) return;
                  if (activeStepKey && mayDecide && stepFields.length) {
                    const answers = { ...stepForm.getValues("formAnswers") };
                    setEditsByStepVersion(previous => ({ ...previous, [activeStepKey]: answers }));
                  }
                  setSelectedStepId(step.id);
                  setSelected(null);
                }}>
                {activeStepLabel(step)} · {step.employeeName || "Chờ phân công"}{step.issue ? " · Cần điều phối" : ""}
              </Button>)}</div>
            </div>}
            {terminal ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">Kết quả xử lý</p>
                <h2 className="flex items-start gap-2 break-words text-lg font-semibold">
                  {completed
                    ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-positive-ink" />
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
                <h2 className="break-words text-lg font-semibold">{activeStepLabel(active)}</h2>
                <p className="flex items-center gap-2 text-sm">
                  <UserRound aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  {active.employeeName || "Chờ phân công"}
                </p>
                {active.instructions && <p className="whitespace-pre-wrap break-words text-sm">{active.instructions}</p>}
                {activeNode?.output && <p className="whitespace-pre-wrap break-words text-sm"><strong>Đầu ra cần có</strong> · {activeNode.output}</p>}
                {lastTransition && (lastTransition.reason || lastAnswers) && <div className="space-y-1 rounded-md border-l-2 bg-muted/40 px-3 py-2">
                  <p className="break-words text-sm font-medium">{detailText(lastTransition, "nodeName")} · {detailText(lastTransition, "edgeLabel") || "Chuyển bước"}</p>
                  <TransitionNote entry={lastTransition} />
                  {lastAnswers && <WorkflowAnswerList fields={diagram?.nodes.find(node => node.id === detailText(lastTransition, "nodeId"))?.formFields ?? []} answers={lastAnswers} />}
                </div>}
                {active.issue && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
                  {active.issue} Người điều phối quy trình có thể chuyển giao bước này.
                </p>}
              </div>
            ) : <h2 className="text-lg font-semibold">{r.status === "DRAFT" ? "Hồ sơ nháp" : WORKFLOW_STATUS[r.status]}</h2>}

            {mayDecide && active && stepFields.length > 0 && (
              <Form {...stepForm}>
                <form aria-label="Biểu mẫu của bước" noValidate className="space-y-3 border-t pt-4"
                  onSubmit={stepForm.handleSubmit(values => startSavingStep(async () => {
                    const result = await actOnWorkflow({ ...values, version: r.version });
                    if (!result.success) {
                      stepForm.setError("root", { message: result.message });
                      applyErrors(stepForm, result);
                      return;
                    }
                    toast.success(result.message);
                    router.refresh();
                  }))}>
                  <fieldset disabled={!ready || savingStep || Boolean(selected)} className="space-y-3">
                    <legend className="font-semibold">Biểu mẫu của bước</legend>
                    {stepFields.some(field => field.required) && <FormRequiredHint />}
                    <WorkflowAnswerFields fields={stepFields} />
                    {stepForm.formState.errors.root?.message && <p role="alert" className="text-sm text-destructive">{stepForm.formState.errors.root.message}</p>}
                    <Button type="submit" variant="outline" className="min-h-10">{savingStep ? "Đang lưu…" : "Lưu dở"}</Button>
                  </fieldset>
                </form>
              </Form>
            )}

            {selected && command ? (
              <section aria-label="Xác nhận thao tác" className="space-y-3 border-t pt-4">
                <h3 ref={confirmationTitle} tabIndex={-1} className="break-words font-semibold">{selected.label}</h3>
                {selected.target && <p className="break-words text-sm text-muted-foreground">Bước tiếp theo · {selected.target}</p>}
                {selected.sign && <p className="text-sm">Khi bạn xác nhận, phiếu sẽ ghi QR nhân sự, họ tên và thời điểm ký của bạn vào ô “{active?.name}”.</p>}
                {command === "SUBMIT" && <p className="text-sm text-muted-foreground">Sau khi gửi, nội dung được giữ nguyên trong suốt quá trình xử lý.</p>}
                <CommandForm
                  initial={{
                    id: r.id,
                    version: r.version,
                    stepId: active?.id,
                    stepVersion: active?.version,
                    command,
                    ...(selected.edgeId ? { edgeId: selected.edgeId } : {}),
                    ...(selected.sign ? { qrSignatureConfirmed: true as const } : {}),
                    reason: command === "FOLLOW_EDGE" && active?.kind === "TASK" ? previousAnswer?.reason ?? "" : "",
                  }}
                  noteLabel={command === "FOLLOW_EDGE" && active?.kind === "TASK" ? "Kết quả thực hiện / nội dung bổ sung" : undefined}
                  requiredNoteLabel={selectedEdge?.requiredNoteLabel}
                  formAnswers={command === "FOLLOW_EDGE" && stepFields.length ? stepAnswers : undefined}
                  reasonRequired={selected.reasonRequired}
                  submitLabel={selected.label}
                  assignmentTargets={assignmentTargets}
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
                  <Button className="min-h-10" disabled={!ready} variant="outline" tone="neutral" onClick={() => editDraft()}>Sửa nháp</Button>
                  {act("CANCEL")}
                </div>}
                {r.status === "REJECTED" && create && <Button className="min-h-10" disabled={!ready}
                  onClick={() => {
                    const target = workspace.templates.find(t => t.code === r.template.code && t.status === "PUBLISHED")
                      ?? workspace.templates.find(t => t.status === "PUBLISHED");
                    const fields = target?.diagram?.nodes.find(node => node.kind === "START")?.formFields ?? [];
                    setDraft({ previousId: r.id, templateId: target?.id ?? r.template.id, title: r.title, content: r.content,
                      formAnswers: target?.code === r.template.code
                        ? Object.fromEntries(fields.map(field => [field.key, r.formAnswers[field.key] ?? ""])) : {} });
                  }}>Lập lại hồ sơ</Button>}
                {r.status === "IN_PROGRESS" && active && (mayDecide || manage) && <div className="space-y-3">
                  {mayDecide && <div className="flex flex-wrap gap-2">
                    {diagram && activeNode ? choices.map(({ edge, outcome, target, primary }) => {
                      const label = edge.label.trim() || (outcome === "REJECT" ? labels.REJECT : active.kind === "TASK" ? labels.COMPLETE : labels.APPROVE);
                      const sign = requiresWorkflowQrSignature(activeNode, edge, target);
                      return act("FOLLOW_EDGE", {
                        label: sign ? workflowQrSignatureActionLabel(edge.label.trim()) : label, edgeId: edge.id, target: target?.name, sign,
                        reasonRequired: outcome === "REJECT", tone: sign ? "positive" : workflowCommandTones[outcome], primary: primary || (sign && choices.length === 1),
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
            {r.content && <p className="whitespace-pre-wrap break-words text-sm">{r.content}</p>}
            <WorkflowAnswerList fields={startFields} answers={r.formAnswers} />
            {r.previousId && <Link className="inline-block text-sm text-primary hover:underline" href={workflowDetailHref(r.previousId, returnHref)}>Xem hồ sơ bị từ chối trước đó</Link>}
          </section>
          <WorkflowSignatures slots={signatureSlots} />
          <WorkflowAttachments recordId={r.id} files={r.attachments}
            uploadTarget={r.status === "DRAFT" && create && data.isActiveEmployee ? { version: r.version }
              : r.status === "IN_PROGRESS" && mayDecide && active ? { stepId: active.id, version: active.version, stepName: active.name }
              : undefined} />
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
                {isWorkflowQrSignatureEvent(h.action, h.details) && " · Đã ký bằng QR nhân sự"}
              </p>
              <TransitionNote entry={h} />
              <WorkflowAnswerList fields={diagram?.nodes.find(node => node.id === detailText(h, "nodeId"))?.formFields ?? []}
                answers={workflowHistoryFormAnswers(h)} />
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
            missingFields={draft.id ? missingStartFields : undefined}
            templates={workspace.templates.filter(
              (t) => t.status === "PUBLISHED",
            )}
            done={(id) => {
              setDraft(null);
              router.push(workflowDetailHref(id, returnHref));
              router.refresh();
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
