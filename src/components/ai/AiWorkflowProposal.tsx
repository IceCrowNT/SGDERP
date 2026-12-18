"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { confirmAiWorkflowProposal } from "@/actions/workflow";
import { Button } from "@/components/ui/button";
import { templateNodeSubtitle, WorkflowRunDiagram } from "@/components/workflows/WorkflowRunDiagram";
import { workflowCommandTones } from "@/components/workflows/workflow-command-tones";
import { workflowDetailHref } from "@/lib/return-navigation";
import type { AiWorkflowProposal } from "@/lib/ai-workflow";
import type { ChatMessage } from "@/lib/ai-chat";

type Result = NonNullable<ChatMessage["workflowResult"]>;

function workflowHref(kind: "template" | "record", id: number, returnHref: string) {
  return kind === "template" ? `/workflows?template=${id}#workflow-template-${id}` : workflowDetailHref(id, returnHref);
}

export function AiWorkflowLinks({ links, returnHref }: { links: NonNullable<ChatMessage["workflowLinks"]>; returnHref: string }) {
  return <ul aria-label="Quy trình liên quan" className="mt-2 max-h-52 divide-y overflow-y-auto rounded-lg border bg-background px-3">
    {links.map(item => <li key={`${item.kind}-${item.id}`}>
      <Link className="flex min-h-10 items-center gap-2 py-2 text-sm hover:underline" href={workflowHref(item.kind, item.id, returnHref)}>
        <span className="shrink-0 text-xs text-muted-foreground">{item.kind === "record" ? "Hồ sơ" : "Mẫu"}</span>
        <span className="min-w-0 break-words">{item.label}</span>
      </Link>
    </li>)}
  </ul>;
}

export function workflowProposalLabel(proposal: AiWorkflowProposal) {
  switch (proposal.kind) {
    case "template": return proposal.values.id ? "Cập nhật mẫu nháp" : "Lưu mẫu nháp";
    case "publish": return "Phát hành mẫu";
    case "record": return proposal.values.id ? "Cập nhật hồ sơ nháp" : "Lưu hồ sơ nháp";
    case "action": return proposal.actionLabel;
  }
}

export function AiWorkflowProposalPanel({ proposal, conversationId, requestId, result, archived, disabled, returnHref, onBusy, onConfirmed }: {
  proposal: AiWorkflowProposal;
  conversationId: number;
  requestId: string;
  result?: Result;
  archived: boolean;
  disabled: boolean;
  returnHref: string;
  onBusy: (value: boolean) => void;
  onConfirmed: (result: Result) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const template = proposal.kind === "template" || proposal.kind === "publish";
  const title = proposal.kind === "template" ? proposal.values.name
    : proposal.kind === "publish" ? proposal.templateName
    : proposal.kind === "record" ? proposal.values.title : proposal.recordTitle;
  const reviewHref = proposal.kind === "action" ? workflowHref("record", proposal.values.id, returnHref)
    : proposal.kind === "record" ? (proposal.values.id ? workflowHref("record", proposal.values.id, returnHref) : workflowHref("template", proposal.values.templateId, returnHref))
    : proposal.values.id ? workflowHref("template", proposal.values.id, returnHref) : null;

  async function confirm() {
    if (inFlight.current || result || archived || disabled) return;
    inFlight.current = true;
    setPending(true);
    onBusy(true);
    setError("");
    try {
      const reply = await confirmAiWorkflowProposal({ conversationId, requestId });
      if (!reply.success) { setError(reply.message); return; }
      onConfirmed({ id: reply.id, message: reply.message });
    } catch {
      setError("Chưa nhận được kết quả. Bạn có thể xác nhận lại để kiểm tra thao tác này.");
    } finally {
      inFlight.current = false;
      setPending(false);
      onBusy(false);
    }
  }

  return <section aria-label="Đề xuất quy trình" className="min-w-0 space-y-4 p-4">
    <h4 className="break-words text-base font-semibold">{title}</h4>
    {proposal.kind === "template" && <>
      <p className="break-words text-sm text-muted-foreground">{proposal.values.code}</p>
      {proposal.values.description && <p className="whitespace-pre-wrap break-words text-sm">{proposal.values.description}</p>}
      <WorkflowRunDiagram diagram={proposal.values.diagram} subtitle={node =>
        templateNodeSubtitle(node, proposal.people.find(person => person.id === node.employeeId)?.name)} />
      <details className="min-w-0 text-sm">
        <summary className="min-h-10 cursor-pointer py-2 font-medium">Chi tiết các bước</summary>
        <ul className="divide-y">
          {proposal.values.diagram.nodes.map(node => <li key={node.id} className="space-y-1 py-2">
            <p className="break-words font-medium">{node.name}</p>
            <p className="break-words text-muted-foreground">{templateNodeSubtitle(node, proposal.people.find(person => person.id === node.employeeId)?.name)}</p>
            {node.instructions && <p className="whitespace-pre-wrap break-words">{node.instructions}</p>}
            {node.output && <p className="whitespace-pre-wrap break-words">Đầu ra · {node.output}</p>}
          </li>)}
        </ul>
      </details>
    </>}
    {proposal.kind === "publish" && <div className="space-y-2 text-sm">
      {(proposal.code || proposal.revision) && <p className="break-words text-muted-foreground">{[proposal.code, proposal.revision && `Phiên bản ${proposal.revision}`].filter(Boolean).join(" · ")}</p>}
      <Button asChild variant="outline" className="min-h-10"><Link href={workflowHref("template", proposal.values.id, returnHref)}>Xem sơ đồ của phiên bản này</Link></Button>
      {!result && <p>Hồ sơ mới sẽ dùng phiên bản này.{proposal.replacesRevision
        ? ` Phiên bản ${proposal.replacesRevision} sẽ ngừng nhận hồ sơ mới.`
        : proposal.replacesRevision === undefined ? " Nếu có phiên bản cùng mã đang phát hành, hệ thống sẽ ngừng dùng phiên bản đó cho hồ sơ mới." : ""}</p>}
    </div>}
    {proposal.kind === "record" && <>
      <p className="break-words text-sm text-muted-foreground">Mẫu · {proposal.templateName}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{proposal.values.content}</p>
    </>}
    {proposal.kind === "action" && <dl className="space-y-2 text-sm">
      {[
        ["Thao tác", proposal.actionLabel], ["Bước hiện tại", proposal.stepName],
        ["Bước tiếp theo", proposal.targetName], ["Người nhận", proposal.employeeName],
        ["Nội dung xử lý", proposal.values.reason],
      ].filter(([, value]) => value).map(([label, value]) => <div key={label} className="grid gap-1 sm:grid-cols-[8rem_1fr]">
        <dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 whitespace-pre-wrap break-words">{value}</dd>
      </div>)}
    </dl>}
    <div className="space-y-2 border-t pt-3">
      {result ? <>
        <p role="status" className="flex items-start gap-2 text-sm font-medium"><CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true"/>{result.message}</p>
        <Button asChild variant="outline" className="min-h-10"><Link href={workflowHref(template ? "template" : "record", result.id, returnHref)}>{template ? "Mở mẫu quy trình" : "Mở hồ sơ quy trình"}</Link></Button>
      </> : archived ? <p className="text-sm text-muted-foreground">Khôi phục cuộc chat để xác nhận đề xuất này.</p> : <>
        {proposal.kind === "action" && proposal.values.qrSignatureConfirmed && <p className="text-sm">Khi bạn xác nhận, phiếu sẽ ghi QR nhân sự, họ tên và thời điểm ký của bạn.</p>}
        <Button type="button" tone={proposal.kind === "publish" || (proposal.kind === "action" && proposal.values.qrSignatureConfirmed) ? "positive" : proposal.kind === "action" ? workflowCommandTones[proposal.values.command] : undefined} disabled={pending || disabled} className="min-h-10" onClick={confirm}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {pending ? "Đang xử lý…" : workflowProposalLabel(proposal)}
        </Button>
        {error && <>
          <p role="alert" className="text-sm text-destructive">{error}</p>
          {reviewHref && proposal.kind !== "publish" && <Link href={reviewHref} className="inline-flex min-h-10 items-center text-sm text-primary underline underline-offset-4">
            {proposal.kind === "action" || (proposal.kind === "record" && proposal.values.id) ? "Xem hồ sơ hiện tại" : "Xem mẫu quy trình"}
          </Link>}
        </>}
      </>}
    </div>
  </section>;
}
