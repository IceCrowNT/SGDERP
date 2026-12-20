import { Check, CircleCheck, Clock3, FileDown, Handshake, Loader2, Repeat2, RotateCcw, Send, ShieldAlert, Undo2, UserRoundPlus } from "lucide-react";
import { versionLabel, type ContractDetailData, type ContractPhase4 } from "@/lib/contract";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ContractAction } from "./ContractActionDialog";
import { ContractFilePicker } from "./ContractFilePicker";
import { approved, changeRequest, scopeLabels } from "./contract-progress";

type Props = {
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

export function ContractNegotiation({data, phase, viewingOther, goBack, onAction, busy, exporting, onExport, exportError}: Props) {
  const negotiating = data.status === "THUONG_THAO";
  const checking = data.status === "THAM_DINH_LAI";
  const complete = data.status === "CHO_KY_NHAY";
  const confirming = phase.stage === "decide" || phase.stage === "seal";
  const external = phase.stage === "external";
  const mustCheck = phase.required || external;
  const author = data.canNegotiate ? "Bạn" : data.author;
  const version = versionLabel(data.version);
  const nextVersion = versionLabel(data.version + 1);
  const request = changeRequest(data);
  const mine = phase.turns.filter(t => data.canReview && t.mine && t.state === "pending");
  const delegate = checking && (data.canAssign || data.canRecall);
  const approvedCount = phase.turns.filter(approved).length;
  const Icon = complete ? CircleCheck : request ? Undo2 : negotiating ? Handshake : Clock3;
  const heading = negotiating ? (confirming ? (data.canNegotiate ? "Xác nhận bản đi thương thảo" : "Chờ " + data.author + " xác nhận chỉnh sửa")
    : external ? "Bản sau thương thảo" : phase.required ? "Cần thẩm định lại" : author + " đang thương thảo")
    : checking ? "Thẩm định lại" + (phase.scope ? " · " + scopeLabels[phase.scope] : "")
    : complete ? "Đã duyệt đủ 4/4 vai trò" : "Duyệt đồng thời · " + approvedCount + "/4 vai trò đã duyệt";
  return <>
    <div className="flex min-w-0 flex-1 basis-64 gap-3">
      <span className="hidden size-10 shrink-0 place-items-center rounded-lg bg-background sm:grid">
        <Icon className={cn("size-5", complete ? "text-positive-ink" : request ? "text-warning-ink" : "text-transfer-ink")} aria-hidden />
      </span>
      <div className="min-w-0 space-y-1 text-sm">
        <h2 className={cn("text-base font-semibold", complete ? "text-positive-ink" : request ? "text-warning-ink" : "text-transfer-ink")}>
          {heading} · {negotiating && confirming ? version + " → " + nextVersion : negotiating && external ? "Chờ trình " + nextVersion : version}
        </h2>
        {request && <p className="whitespace-pre-line"><strong>{request.role} · {request.actor || request.recipient}</strong> yêu cầu sửa. {request.reason}</p>}
        {negotiating && <>
          <p>
            {confirming ? <>ERP áp dụng toàn bộ {data.mandatoryChanges} chỉnh sửa của các bên thẩm định vào {nextVersion} và giữ nguyên {version} cùng các ý kiến.</>
              : external ? <>Tệp đã tải lên khác {version}. Khi gửi thẩm định lại, ERP tạo {nextVersion} và giữ nguyên {version}.</>
              : phase.required ? <>Vẫn cần thẩm định lại theo yêu cầu sửa, kể cả khi giữ nguyên {version}.</>
              : data.canNegotiate ? <>Nếu giữ nguyên {version}, chuyển duyệt đồng thời. Nếu có thay đổi, tải bản sau thương thảo lên để thẩm định lại.</>
              : <>Bản chốt mức 1 là {versionLabel(data.levelOneVersion ?? data.version)}.</>}
          </p>
          {data.canNegotiate && phase.stage === "ready" && !mustCheck && phase.finalIssue && <p className="text-warning-ink">{phase.finalIssue}</p>}
          {data.canNegotiate && data.submitBlockedReason && <p className="text-warning-ink">{data.submitBlockedReason}</p>}
          {data.canNegotiate && confirming && exportError && <p role="alert" className="font-medium text-negative-ink">{exportError}</p>}
          {data.canNegotiate && !confirming && data.otherReaderCount > 0 && <p className="flex items-start gap-1.5 text-xs text-warning-ink">
            <ShieldAlert aria-hidden className="size-4 shrink-0" />
            {data.otherReaderCount} tài khoản khác có quyền đọc toàn bộ hợp đồng, gồm cả bản thương thảo.
          </p>}
        </>}
        {checking && <p>Kết thúc thẩm định, hồ sơ sẽ về {data.author} để tiếp tục thương thảo.</p>}
        {complete && <p>Chờ {data.author} ký nháy trên {version}.</p>}
        {!negotiating && !complete && !mine.length && <p>Đang chờ {phase.turns.filter(t => t.state === "pending")
          .map(t => [t.label, t.name].filter(Boolean).join(" · ")).join(", ") || data.assignees.join(", ")}.</p>}
        {mine.length > 1 && <p>Bạn có {mine.length} vai trò cần xử lý. Mỗi lần xác nhận chỉ áp dụng cho một vai trò.</p>}
        {delegate && !data.legalCandidates.length && <p className="text-warning-ink">Chưa có người khác đủ quyền thẩm định Pháp chế.</p>}
      </div>
    </div>
    {viewingOther ? <Button variant="outline" tone="info" className="min-h-10" disabled={busy} onClick={goBack}>
      <RotateCcw aria-hidden />{negotiating && data.canNegotiate && external ? "Về bản sau thương thảo" : "Về " + version}
    </Button> : negotiating ? data.canNegotiate && (confirming ?
      <Button type="button" tone="positive" className="h-auto min-h-10 max-w-full whitespace-normal max-sm:w-full"
        disabled={busy || !!data.submitBlockedReason} aria-busy={exporting} onClick={onExport}>
        {exporting ? <><Loader2 aria-hidden className="animate-spin" />Đang xuất PDF…</>
          : <><FileDown aria-hidden />Xác nhận chỉnh sửa và xuất PDF</>}
      </Button> : <div className="flex min-w-0 flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:grow">
      <ContractFilePicker contractId={data.id} revision={data.revision} replacing negotiatedVersion={data.version}
        disabled={busy} onImported={goBack} />
      {mustCheck ? <Button tone="info" className="min-h-10"
        disabled={busy || !!data.submitBlockedReason} onClick={() => onAction({type:"reassess"})}>
        <Repeat2 aria-hidden />Gửi thẩm định lại
      </Button> : <Button tone="info" className="min-h-10" disabled={busy || !!phase.finalIssue || !!data.submitBlockedReason}
        onClick={() => onAction({type:"final"})}>
        <Send aria-hidden />Chuyển duyệt đồng thời
      </Button>}
    </div>) : !complete && (delegate || mine.length > 0) && <div className="min-w-0 space-y-2 max-sm:w-full">
      {delegate && <div className="flex flex-wrap items-center justify-end gap-2 max-sm:[&>button]:grow">
        {data.canRecall && <Button variant="outline" tone="warning" className="min-h-10" onClick={() => onAction({type:"recall"})}>
          <RotateCcw aria-hidden />Thu hồi
        </Button>}
        <Button variant="outline" tone="info" className="min-h-10" disabled={!data.legalCandidates.length} onClick={() => onAction({type:"assign"})}>
          <UserRoundPlus aria-hidden />{data.canRecall ? "Giao lại Pháp chế" : "Giao thẩm định Pháp chế"}
        </Button>
      </div>}
      {mine.map(turn => <div key={turn.id} role="group" aria-label={turn.label}
        className="flex flex-wrap items-center justify-end gap-2 text-sm max-sm:[&>button]:grow">
        <strong className="font-medium max-sm:w-full">{turn.label}</strong>
        <Button variant="outline" tone="warning" className="min-h-10" onClick={() => onAction({type:"return", turn})}>
          <Undo2 aria-hidden />Yêu cầu sửa
        </Button>
        <Button tone="positive" className="min-h-10" onClick={() => onAction({type:"approve", turn})}>
          <Check aria-hidden />{checking ? "Đồng ý" : "Duyệt"}
        </Button>
      </div>)}
    </div>}
  </>;
}

export function ReviewTurns({phase, preview = false}: {phase: ContractPhase4; preview?: boolean}) {
  return <ul className="divide-y text-sm">
    {phase.turns.map(turn => {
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
