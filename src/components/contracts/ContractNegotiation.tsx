import { Check, CircleCheck, Clock3, FileDown, Handshake, Loader2, PencilLine, Repeat2, RotateCcw, Send, Trash2, Undo2 } from "lucide-react";
import { contractWordType, finalRoleLabels, rolesInScope, type ContractDetailData, type ContractPhase4, type NegotiationEdit } from "@/lib/contract";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { ContractAction } from "./ContractActionDialog";
import { ContractOffice } from "./ContractOffice";
import { ContractSuggestionDiff } from "./ContractInlineSuggestion";
import { approved, changeRequest, negotiationLabel, scopeLabels } from "./contract-progress";
import { reviewDocumentName } from "./contract-view";

export type NegotiationTools = {
  editing: boolean;
  onStart?: () => void;
  onDraftSaved: () => void;
  onDiscard: () => void;
};

type Props = {
  tools: NegotiationTools;
  data: ContractDetailData;
  phase: ContractPhase4;
  viewingOther: boolean;
  goBack: () => void;
  busy: boolean;
  exporting: boolean;
  onExport: () => void;
  exportError?: string;
  onAction: (action: ContractAction) => void;
};

export function ContractNegotiation({data, phase, tools, viewingOther, goBack, onAction, busy, exporting, onExport, exportError}: Props) {
  const negotiating = data.status === "THUONG_THAO";
  const checking = data.status === "THAM_DINH_LAI";
  const complete = data.status === "CHO_KY_NHAY";
  const confirming = phase.stage === "decide" || phase.stage === "seal";
  const external = phase.stage === "external";
  const fileDraft = !data.negotiationDraft || data.negotiationDraft.source === "word";
  const mustCheck = phase.required || external;
  const author = data.canNegotiate ? "Bạn" : data.author;
  const version = reviewDocumentName(data).replace(/^Bản/, "bản");
  const request = changeRequest(data);
  const mine = phase.turns.filter(t => data.canReview && t.mine && t.state === "pending");
  const delegate = checking && (data.canAssign || data.canRecall);
  const approvedCount = phase.turns.filter(approved).length;
  const Icon = complete ? CircleCheck : request ? Undo2 : negotiating ? Handshake : Clock3;
  if (tools.editing) return <>
    <div className="space-y-1 text-sm">
      <h2 className="font-semibold text-transfer-ink">Sửa bản sau thương thảo</h2>
      <p>Bôi đen đoạn trên bản gốc rồi chọn Chỉnh sửa. Thay đổi chỉ lưu vào bản nháp.</p>
    </div>
    <Button variant="outline" tone="info" disabled={busy} onClick={goBack}>
      <RotateCcw aria-hidden />{external ? "Xem bản nháp" : "Thoát chỉnh sửa"}
    </Button>
  </>;
  const heading = negotiating ? (confirming ? negotiationLabel(phase.stage)
    : external ? "Chờ gửi thẩm định lại" : phase.required ? "Cần thẩm định lại" : author + " đang thương thảo")
    : checking ? "Thẩm định lại" + (phase.scope ? " · " + scopeLabels[phase.scope] : "")
    : complete ? "Đã duyệt đủ 4/4 vai trò" : "Duyệt đồng thời · " + approvedCount + "/4 vai trò đã duyệt";
  return <>
    <div className="flex min-w-0 gap-3">
      <span className="hidden size-10 shrink-0 place-items-center rounded-lg bg-background sm:grid">
        <Icon className={cn("size-5", complete ? "text-positive-ink" : request ? "text-warning-ink" : "text-transfer-ink")} aria-hidden />
      </span>
      <div className="min-w-0 space-y-1 text-sm">
        <h2 className={cn("text-base font-semibold text-pretty", complete ? "text-positive-ink" : request ? "text-warning-ink" : "text-transfer-ink")}>
          {heading}
        </h2>
        {request && <p className="whitespace-pre-line @max-[55rem]:max-h-24 @max-[55rem]:overflow-y-auto"><strong>{request.role} · {request.actor || request.recipient}</strong> {request.stepCode === "DUYET_DONG_THOI" ? "đã từ chối" : "yêu cầu sửa"}. {request.reason}</p>}
        {negotiating && <>
          {(confirming || external || phase.required) && !data.canNegotiate && <p>Người lập · {data.author}</p>}
          {confirming && data.canNegotiate && (data.legalWord?.draft
            ? <p>{reviewDocumentName(data)}{data.mandatoryChanges ? " và các chỉnh sửa đã ghi" : ""} cần xác nhận</p>
            : !!data.mandatoryChanges && <p>{data.mandatoryChanges} chỉnh sửa cần xác nhận</p>)}
          {!confirming && !external && data.canNegotiate && <p>{phase.required
            ? "Gửi bản này cho các phòng cần thẩm định lại."
            : "Giữ nguyên nội dung thì chuyển duyệt đồng thời."}</p>}
          {data.canNegotiate && phase.stage === "ready" && !mustCheck && phase.finalIssue && <p className="text-warning-ink">{phase.finalIssue}</p>}
          {data.canNegotiate && data.submitBlockedReason && <p className="text-warning-ink">{data.submitBlockedReason}</p>}
          {data.canNegotiate && confirming && exportError && <p role="alert" className="font-medium text-negative-ink">{exportError}</p>}
        </>}
        {complete && <p>Chờ {data.author} ký nháy {version}.</p>}
        {!negotiating && !complete && !mine.length && <p>Đang chờ {phase.turns.filter(t => t.state === "pending")
          .map(t => [t.label, t.name].filter(Boolean).join(" · ")).join(", ") || data.assignees.join(", ")}.</p>}
        {mine.length === 1 && !viewingOther && <p className="font-medium">{mine[0].label}</p>}
        {mine.length > 1 && !viewingOther && <p>Chọn một trong {mine.length} vai trò khi xử lý.</p>}
        {delegate && !data.legalCandidates.length && <p className="text-warning-ink">Chưa có người khác đủ quyền thẩm định Pháp chế.</p>}
      </div>
    </div>
    {viewingOther && <Button variant="outline" tone="info" className="h-auto min-h-10 max-w-full whitespace-normal" disabled={busy} onClick={goBack}>
      <RotateCcw aria-hidden />{negotiating && data.canNegotiate && external ? "Về bản sau thương thảo" : "Về " + version}
    </Button>}
    {/* Vẫn theo dõi bản lưu Word khi người lập thu nhỏ hộp chờ và xem lại bản gốc. */}
    {negotiating && data.canNegotiate && (confirming ? !viewingOther &&
      <Button type="button" tone="positive" className="h-auto min-h-10 max-w-full whitespace-normal max-sm:w-full"
        disabled={busy || !!data.submitBlockedReason} aria-busy={exporting} onClick={onExport}>
        {exporting ? <><Loader2 aria-hidden className="animate-spin" />Đang xuất PDF…</>
          : <><FileDown aria-hidden />Xác nhận chỉnh sửa và xuất PDF</>}
      </Button> : <div className={cn("flex min-w-0 flex-wrap gap-2 [&>button]:grow", viewingOther && "hidden")}>
      {tools.onStart && <Button variant="outline" tone="info" disabled={busy} onClick={tools.onStart}>
        <PencilLine aria-hidden />{external ? "Sửa tiếp" : "Sửa trên ERP"}
      </Button>}
      {fileDraft && data.canEditNegotiationWord && data.workingFile?.mime === contractWordType &&
        <ContractOffice contractId={data.id} fileId={data.workingFile.id} revision={data.revision}
          mime={data.workingFile.mime} disabled={busy} onSaved={tools.onDraftSaved} />}
      {external && <Button variant="ghost" tone="danger" disabled={busy} onClick={tools.onDiscard}>
        <Trash2 aria-hidden />Bỏ bản nháp
      </Button>}
      {mustCheck ? <Button tone="info" className="min-h-10 basis-full" title={data.submitBlockedReason || undefined}
        disabled={busy || !!data.submitBlockedReason} onClick={() => onAction({type:"reassess"})}>
        <Repeat2 aria-hidden />Gửi thẩm định lại
      </Button> : <Button tone="info" className="min-h-10 basis-full" disabled={busy || !!phase.finalIssue || !!data.submitBlockedReason}
        title={phase.finalIssue || data.submitBlockedReason || undefined} onClick={() => onAction({type:"final"})}>
        <Send aria-hidden />Chuyển duyệt đồng thời
      </Button>}
    </div>)}
  </>;
}

export function ReviewTurns({phase, preview = false}: {phase: ContractPhase4; preview?: boolean}) {
  const roles = !preview && phase.scope ? rolesInScope(phase.scope) : phase.turns.map(turn => turn.role);
  return <ul className="divide-y text-sm">
    {roles.map(role => {
      const turn = phase.turns.find(item => item.role === role);
      if (!turn) return <li key={role} className="flex min-w-0 items-center gap-2 py-1.5 text-muted-foreground last:pb-0">
        <span aria-hidden className="size-5 shrink-0 rounded-full border border-dashed border-current" />
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2">
          <span>{finalRoleLabels[role]}</span>
          <span className="text-xs">Chưa đến lượt</span>
        </div>
      </li>;
      const done = approved(turn);
      const Icon = done ? Check : Clock3;
      const label = turn.state === "auto" ? (preview ? "Sẽ tự duyệt" : "Tự duyệt")
        : preview ? null : done ? "Đã duyệt" : turn.mine ? "Đến lượt bạn" : "Đang chờ";
      return <li key={turn.role} className="flex min-w-0 items-start gap-2 py-1.5 first:pt-0 last:pb-0">
        {!preview && <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full",
          done ? "bg-status-complete-soft text-status-complete-ink" : "bg-status-progress-soft text-transfer-ink")}>
          <Icon aria-hidden className="size-3.5" />
        </span>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="font-medium">{turn.label}</span>
            {label && <span className={cn("text-xs font-medium", done ? "text-positive-ink" : "text-transfer-ink")}>{label}</span>}
          </div>
          {turn.name && <p className="text-xs text-muted-foreground">{turn.name}</p>}
        </div>
      </li>;
    })}
  </ul>;
}

export function DiscardNegotiationDialog({edit, wordSource, last, busy, onClose, onConfirm}: {
  edit?: NegotiationEdit; wordSource: boolean; last: boolean; busy: boolean; onClose: () => void; onConfirm: () => void;
}) {
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent showCloseButton={false} className="max-h-[85dvh] overflow-y-auto">
      <DialogHeader className="text-left">
        <DialogTitle>{edit ? "Bỏ chỉnh sửa này?" : "Bỏ bản nháp sau thương thảo?"}</DialogTitle>
        <DialogDescription>
          {!edit ? "Mọi thay đổi trong bản nháp sẽ bị bỏ. Bạn sẽ trở về bản đã chốt để thương thảo."
            : last ? "Đây là chỉnh sửa cuối cùng. Bạn sẽ trở về bản đã chốt để thương thảo."
            : "Đoạn này sẽ trở về nội dung gốc. Các thay đổi khác vẫn được giữ."}
        </DialogDescription>
      </DialogHeader>
      {edit && <p className="text-sm [overflow-wrap:anywhere]"><ContractSuggestionDiff quote={edit.anchor.quote} replacement={edit.replacement} wordSource={wordSource} /></p>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onClose}>Hủy</Button>
        <Button tone="danger" disabled={busy} onClick={onConfirm}>{edit ? "Bỏ chỉnh sửa" : "Bỏ bản nháp"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
