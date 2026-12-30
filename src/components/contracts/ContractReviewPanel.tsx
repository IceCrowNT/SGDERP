"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUp, Ban, Check, ChevronRight, Clock3, FileCheck2, Files, FileStack, GitCompareArrows, MessageCircle, MessageCirclePlus, PencilLine, Reply, RotateCcw, Scan, Trash2, Undo2, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { contractVersionName, contractWordType, type ContractComment, type ContractDetailData, type LegalWordView } from "@/lib/contract";
import { contractReportPath } from "@/lib/contract-link";
import { cn } from "@/lib/utils";
import { AssessmentProgress } from "./ContractAssessment";
import { ContractRegisterEditDialog } from "./ContractRegisterEditDialog";
import { ContractDraftDialog } from "./ContractDraftDialog";
import { ContractSuggestionDiff, suggestionLabel } from "./ContractInlineSuggestion";
import type { CommentFocus } from "./ContractPdf";
import { ContractProgressPanel } from "./ContractProgressPanel";
import { negotiationLabel, scopeLabels } from "./contract-progress";
import { commentTone, detailHref, formatAmount, formatContractDate, groupContractComments, reviewWordName } from "./contract-view";

type Props = {
  data: ContractDetailData;
  canLeaveSuggestion: () => boolean;
  attachments?: ReactNode;
  version: number;
  versionOptions: {value:string; label:string; selected:boolean}[];
  onSelectVersion: (value:string) => void;
  reviewCopies: LegalWordView[];
  activePdfId?: number;
  onVersion: (version: number, showComments?: boolean) => void;
  printId?: number;
  onPrintFile: (fileId: number) => void;
  tab: string;
  changes?: ReactNode;
  onTab: (tab: string) => void;
  focus?: CommentFocus;
  onLocate: (comment: ContractComment) => void;
  onEdit: (comment: ContractComment) => void;
  onDelete: (comment: ContractComment) => void;
  onComment: () => void;
  onReply: (parent: ContractComment) => void;
  reply?: {id: number; form: ReactNode};
  busy: boolean;
};

export function ContractReviewPanel(props: Props) {
  const { data, version, tab, onTab } = props;
  const count = data.comments.filter(c => !c.deleted && c.version === (version || data.version)).length;
  // Chỉ giới hạn các tab ngoài. Sơ đồ và Lịch sử có khung riêng hẹp cả trên máy tính.
  const compactHeight = props.changes && "@max-[55rem]:max-h-[36dvh]";
  const content = cn("min-h-0 p-4", compactHeight, props.changes ? "overflow-y-auto" : "@min-[55rem]:overflow-y-auto");
  return <Card className={cn("min-h-0 min-w-0 gap-0 overflow-clip py-0 shadow-none",
    props.changes && "@max-[55rem]:order-first")}>
    <Tabs className="min-h-0 min-w-0 gap-0" value={tab} onValueChange={onTab}>
      <TabsList variant="line" aria-label="Chi tiết hồ sơ" className={cn("grid w-full shrink-0 rounded-none border-b p-0 group-data-[orientation=horizontal]/tabs:h-12",
          props.changes ? "grid-cols-4 @max-[64rem]:[&_button]:gap-1 @max-[64rem]:[&_button]:text-xs" : "grid-cols-3")}>
        <TabsTrigger className="h-full px-1 group-data-[orientation=horizontal]/tabs:after:bottom-0 data-[state=active]:text-transfer-ink" value="info">Thông tin</TabsTrigger>
        <TabsTrigger className="h-full px-1 group-data-[orientation=horizontal]/tabs:after:bottom-0 data-[state=active]:text-transfer-ink" value="history">Tiến độ</TabsTrigger>
        <TabsTrigger className="h-full px-1 group-data-[orientation=horizontal]/tabs:after:bottom-0 data-[state=active]:text-transfer-ink" value="comments">
          Ý kiến{count > 0 && <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs tabular-nums">{count}</span>}
        </TabsTrigger>
        {props.changes && <TabsTrigger className="h-full px-1 group-data-[orientation=horizontal]/tabs:after:bottom-0 data-[state=active]:text-transfer-ink" value="changes">
          Thay đổi
        </TabsTrigger>}
      </TabsList>
      {props.changes && <TabsContent value="changes" className={cn(content, "p-3")}>{props.changes}</TabsContent>}
      <TabsContent value="info" className={content}><Information {...props} /></TabsContent>
      <TabsContent value="history" className={cn("flex min-h-0 min-w-0 flex-col", compactHeight)}>
        <ContractProgressPanel data={data} viewingVersion={version}
          viewingLabel={props.versionOptions.find(option => option.selected)?.label}>
          <History data={data} />
        </ContractProgressPanel>
      </TabsContent>
      <TabsContent value="comments" forceMount={props.reply ? true : undefined}
        className={cn(content, "p-3 data-[state=inactive]:hidden")}>
        {props.printId ? <div className="space-y-2 text-sm">
          <p>Ý kiến thẩm định gắn với bản đã trình trước khi ký nháy.</p>
          <Button tone="info" variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal" onClick={() => props.onVersion(version, true)}>
            Xem {contractVersionName(data, version).toLowerCase()}
          </Button>
        </div> : <Discussion key={version} {...props} />}
      </TabsContent>
    </Tabs>
  </Card>;
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  if (!value) return null;
  return <div className="min-w-0 space-y-1">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="font-medium">{value}</dd>
  </div>;
}

const registerLabels = {
  title:"Tên hợp đồng", number:"Số hợp đồng", type:"Loại hợp đồng", partner:"Đối tác", taxCode:"Mã số thuế",
  amount:"Giá trị", currency:"Tiền tệ", signedOn:"Ngày ký", validFrom:"Ngày hiệu lực", validTo:"Ngày hết hạn",
  location:"Nơi lưu bản giấy",
};

function registerValue(field:keyof typeof registerLabels, value:string) {
  if (!value) return "Chưa có";
  if (field === "amount") return formatAmount(value);
  return ["signedOn","validFrom","validTo"].includes(field) ? formatContractDate(value) : value;
}

function Information({ data, version, versionOptions, onSelectVersion, printId, onPrintFile, attachments, canLeaveSuggestion }: Props) {
  const initialDraft = data.status === "NHAP" || data.status === "DA_CAT";
  const parent = data.appendixParent;
  const kind = data.isAppendix ? "phụ lục" : "hợp đồng";
  const submitted = data.versions.find(v => v.version === version);
  const reports = data.archive?.reports ?? [];
  const snapshot = submitted?.snapshot;
  const onRegister = data.status === "HOAN_THANH" && (data.archive?.scan ? printId === data.archive.scan.id : version === data.version);
  const fields = !onRegister && snapshot && Object.keys(snapshot).length ? snapshot : data;
  const when = (value: string) => value && formatContractDate(value);
  return <div className="@container text-sm">
    <h2 className={initialDraft ? "sr-only" : "mb-4 font-semibold"}>
      Thông tin {kind}{fields !== data && " · " + contractVersionName(data, version)}
    </h2>
    <dl className="grid grid-cols-1 gap-x-4 gap-y-3 @min-[20rem]:grid-cols-2">
      {parent && <div className="col-span-full">
        <dt className="text-muted-foreground">Hợp đồng gốc</dt>
        <dd>
          <Button asChild variant="ghost" tone="info" className="h-auto min-h-10 w-full justify-between px-0 text-left whitespace-normal">
            <Link prefetch={false} href={detailHref(parent.id, data.backHref)}
              onNavigate={event => { if (!canLeaveSuggestion()) event.preventDefault(); }}>
              <span className="min-w-0 [overflow-wrap:anywhere]">{[parent.code, parent.number, parent.title].filter(Boolean).join(" · ")}</span>
              <ChevronRight aria-hidden />
            </Link>
          </Button>
        </dd>
      </div>}
      {fields.title && fields.title !== data.title && <div className="col-span-full"><Field label="Tên khi trình" value={fields.title} /></div>}
      <Field label="Đối tác" value={fields.partner} />
      <Field label="Mã số thuế đối tác" value={fields.taxCode} />
      <Field label={`Loại ${kind}`} value={fields.type} />
      <Field label={`Số ${kind}`} value={fields.number} />
      <Field label={`Giá trị ${kind}`} value={fields.amount && <span className="font-semibold tabular-nums">{formatAmount(fields.amount)} {fields.currency}</span>} />
      <Field label="Ngày lập" value={when(data.createdAt)} />
      {initialDraft && <>
        <Field label="Người lập" value={data.author} />
        <Field label="Đơn vị" value={data.department} />
      </>}
      {fields.signedOn && <Field label="Ngày ký" value={when(fields.signedOn)} />}
      {fields.validFrom && <Field label="Có hiệu lực từ" value={when(fields.validFrom)} />}
      {fields.validTo && <Field label="Hết hiệu lực" value={when(fields.validTo)} />}
      {data.completedAt && <Field label="Duyệt lưu lúc" value={formatContractDate(data.completedAt, true)} />}
      {data.archiveLocation && <Field label="Nơi lưu bản giấy" value={data.archiveLocation} />}
    </dl>
    {onRegister && data.canEditRegister && <div className="mt-3"><ContractRegisterEditDialog id={data.id} /></div>}
    {onRegister && !!data.registerHistory?.length && <details className="mt-3 border-t pt-2">
      <summary className="cursor-pointer py-2 font-medium text-transfer-ink">Lịch sử cập nhật sổ ({data.registerHistory.length})</summary>
      {data.registerHistory.map(({actor,at,changes},index) => <div key={at+index} className="space-y-1 border-b py-2 [overflow-wrap:anywhere]">
        <p className="font-medium">{actor} <time className="text-xs text-muted-foreground" dateTime={at}>{formatContractDate(at,true)}</time></p>
        {changes.map(({field,before,after}) => <div key={field}>
          <span className="font-medium">{registerLabels[field]}</span>{" · "}
          <del className="text-muted-foreground">{registerValue(field,before)}</del>{" → "}{registerValue(field,after)}
        </div>)}
      </div>)}
    </details>}
    <p className="mt-4 text-xs text-muted-foreground">
      {!onRegister && submitted ? "Tạo phiên bản " + formatContractDate(submitted.createdAt, true) : "Cập nhật " + formatContractDate(data.updatedAt, true)}
    </p>
    {data.canCreateAppendix && <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
      <h2 className="flex items-center gap-2 font-semibold">
        <Files aria-hidden className="size-4 text-transfer-ink" /> Phụ lục phát sinh
      </h2>
      <ContractDraftDialog parent={data} backHref={data.backHref}
        initialApprovalRoute={data.canChooseApprovalRoute ? "THONG_THUONG" : undefined} />
    </div>}
    {reports.length > 0 && <>
      <h2 className="mt-5 mb-3 flex items-center gap-2 border-t pt-4 font-semibold">
        <GitCompareArrows aria-hidden className="size-4 text-transfer-ink" /> Báo cáo đối chiếu
      </h2>
      <ol className="divide-y">{reports.map((entry, i) => <li key={entry.id}>
        <Button asChild variant="ghost" tone="info" className="h-auto min-h-12 w-full justify-between px-2 py-2 text-left whitespace-normal">
          <Link prefetch={false} href={contractReportPath(data.id, entry.id) + (data.backHref === "/contracts" ? "" : "&back=" + encodeURIComponent(data.backHref))}>
            <span className="min-w-0">{entry.name}
              <span className="mt-1 block text-xs font-normal text-muted-foreground">
                Lần {reports.length - i} · {formatContractDate(entry.createdAt, true)}{entry.id === data.archive?.reportId && " · Hiện tại"}
              </span>
            </span>
            <ChevronRight aria-hidden />
          </Link>
        </Button>
      </li>)}</ol>
    </>}
    {!!data.signing?.files.length && <>
      <h2 className="mt-5 mb-3 flex items-center gap-2 border-t pt-4 font-semibold">
        <FileCheck2 aria-hidden className="size-4 text-transfer-ink" /> Bản trình ký
      </h2>
      <ul className="divide-y">{data.signing.files.map((file, index) => <li key={file.id}>
        <Button variant={file.id === printId ? "secondary" : "ghost"} tone={file.id === printId ? "info" : "neutral"}
          aria-pressed={file.id === printId} className="h-auto min-h-12 w-full justify-between gap-1 py-2 text-left whitespace-normal"
          onClick={() => onPrintFile(file.id)}>
          <span className="min-w-0">
            {index ? "Đính kèm " + index : data.isAppendix ? "Phụ lục" : "Hợp đồng"}
            <span className="mt-1 block text-xs font-normal text-muted-foreground">{file.name}</span>
          </span>
          <ChevronRight aria-hidden />
        </Button>
      </li>)}</ul>
    </>}
    {!initialDraft && <>
      <h2 className="mt-5 mb-3 flex items-center gap-2 border-t pt-4 font-semibold">
        <FileStack aria-hidden className="size-4 text-transfer-ink" /> {data.signing?.files.length ? "Phiên bản trước khi ký nháy" : `Phiên bản ${kind}`}
      </h2>
      {versionOptions.length ? <ol className="divide-y">{versionOptions.map(item => {
        const {selected} = item;
        return <li key={item.value}>
          <Button variant={selected ? "secondary" : "ghost"} tone={selected ? "info" : "neutral"}
            aria-pressed={selected} className="h-auto min-h-10 w-full justify-between gap-2 text-left whitespace-normal"
            onClick={() => onSelectVersion(item.value)}>
            <span className="min-w-0">{item.label}</span>
            {selected ? <Check aria-hidden /> : <ChevronRight aria-hidden />}
          </Button>
        </li>;
      })}</ol> : <p className="text-muted-foreground">{data.workingFile ? "Bản soạn thảo chưa trình duyệt." : `Chưa có văn bản ${kind}.`}</p>}
    </>}
    {attachments}
  </div>;
}

function History({ data }: { data: ContractDetailData }) {
  return <div className="text-sm">
    <h2 className="mb-4 font-semibold">Tiến độ và lịch sử</h2>
    <AssessmentProgress data={data} />
    {data.canEdit && data.approvalPath.length > 0 && <div className="mb-5 space-y-2 rounded-lg bg-muted/60 p-3">
      <h3 className="font-medium">Khi trình duyệt</h3>
      {data.approvalPath.map((step,i) => <p key={i}>
        {step.role} · {step.name}
        {step.auto && <span className="text-muted-foreground"> · Tự duyệt</span>}
      </p>)}
    </div>}
    <ol aria-label="Lịch sử xử lý" className="space-y-5">
      {data.history.map(item => {
        const returned = item.outcomeCode === "TRA_BO_SUNG" || item.outcomeCode === "YEU_CAU_SUA" || item.outcomeCode === "CHO_KIEM_TRA";
        const stopped = item.outcomeCode === "DUNG_HO_SO";
        const ended = stopped || item.outcomeCode === "HUY";
        const cancelled = ended || item.outcomeCode === "DA_HUY" || item.outcomeCode === "KET_THUC_LUOT";
        const review = item.stepCode === "THAM_DINH_LAI" || item.stepCode === "DUYET_DONG_THOI";
        const assigned = item.outcomeCode === "GIAO_VIEC" || item.outcomeCode === "GIAO_LAI";
        const delegated = assigned || item.outcomeCode === "GIAO_NHAP";
        const recalled = item.outcomeCode === "THU_HOI";
        const approved = item.stepCode === "TRUONG_PHONG_KE_TOAN" && item.outcomeCode === "DONG_Y"
          && data.levelOneVersion === item.version;
        const negotiating = item.stepCode === "THUONG_THAO" && !item.endedAt;
        const Icon = !item.endedAt ? Clock3 : cancelled ? Ban : returned ? Undo2 : delegated ? UserRoundPlus : recalled ? RotateCcw : Check;
        return <li key={item.id} className="relative flex gap-3 before:absolute before:top-7 before:bottom-[-1.25rem] before:left-3.5 before:border-l before:border-border">
          <span className={cn("grid size-7 shrink-0 place-items-center rounded-full",
            ended ? "bg-negative/10 text-negative-ink"
            : cancelled ? "bg-muted text-muted-foreground" : !item.endedAt || delegated ? "bg-status-progress-soft text-status-progress-ink" : returned || recalled
              ? "bg-warning/10 text-warning-ink" : "bg-status-complete-soft text-status-complete-ink")}>
            <Icon aria-hidden className="size-4" />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-muted-foreground">{contractVersionName(data, item.version, stopped ? undefined : item.stepCode)} · Đợt {item.round}{review && " · " + item.step}</p>
            <h3 className="font-semibold">{item.role} · {item.actor || item.recipient}</h3>
            <p className={cn("font-medium", ended && "text-negative-ink", (returned || recalled) && "text-warning-ink", (!item.endedAt || delegated) && "text-transfer-ink",
              approved && "text-status-complete-ink")}>
              {negotiating ? negotiationLabel(data.phase4?.stage) : approved ? "Đã duyệt thẩm định" : cancelled && review ? "Dừng lượt duyệt" : item.outcome}
              {assigned && " cho " + item.recipient}
              {item.outcomeCode === "KY_NHAY" && " và chuyển bản số đến Kế toán"}
              {item.scope && item.outcomeCode === "GUI_THAM_DINH_LAI" && " · " + scopeLabels[item.scope]}
            </p>
            {item.reason && <p className="whitespace-pre-line">{item.reason}</p>}
            {stopped && item.endedAt ? <time className="text-xs text-muted-foreground" dateTime={item.endedAt}>{formatContractDate(item.endedAt, true)}</time>
            : <p className="text-xs text-muted-foreground">Nhận {formatContractDate(item.createdAt, true)}
              {item.endedAt && <span className="mt-1 block">Kết thúc {formatContractDate(item.endedAt, true)}</span>}
            </p>}
          </div>
        </li>;
      })}
      <li className="flex items-start gap-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-status-complete-soft text-status-complete-ink">
          <Check aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 space-y-1">
          <h3 className="font-semibold">Lập hồ sơ</h3>
          <p>{data.author}</p>
          <time className="text-xs text-muted-foreground" dateTime={data.createdAt}>{formatContractDate(data.createdAt, true)}</time>
        </div>
      </li>
    </ol>
  </div>;
}

function Discussion({data, version, focus, onComment, onLocate, onEdit, onDelete, onReply, reply, onVersion, busy, reviewCopies, activePdfId}: Props) {
  const v = version || data.version;
  const submitted = data.versions.find(item => item.version === v);
  const negotiationDraft = !version && data.canNegotiate && data.phase4?.stage === "external";
  const wordSource = (negotiationDraft ? data.workingFile : submitted)?.mime === contractWordType;
  const items = data.comments.filter(c => c.version === v);
  const active = data.canComment && v === data.version && !!v;
  const discussion = useRef<HTMLDivElement>(null);
  const selected = items.find(item => item.id === focus?.id);
  const threadId = selected?.parentId ?? selected?.id;
  const replying = !!reply && reply.id === threadId;
  useEffect(() => {
    if (!focus || !threadId || focus.target === "top") return;
    const thread = discussion.current?.querySelector('[data-thread="' + threadId + '"]');
    if (!thread) return;
    // Mở trước khi đo vị trí. Giữ nguyên các nhóm khác và bản trả lời đang nhập.
    const group = thread.closest<HTMLDetailsElement>("details[data-author]");
    if (group) group.open = true;
    // Sau khi gửi, mở đúng nhóm và đưa phản hồi mới vào vùng nhìn thấy.
    const form = replying ? thread.querySelector("form") : null;
    form?.querySelector("textarea")?.focus({preventScroll:true});
    const reply = thread.querySelector('[data-reply="' + focus.id + '"]');
    const details = thread.querySelector("details");
    if (reply && details) details.open = true;
    const target = form ?? reply ?? thread;
    const panel = thread.closest<HTMLElement>('[role="tabpanel"]');
    // Chỉ cuộn danh sách bên cạnh, tránh kéo đoạn góp ý ra khỏi màn hình.
    if (panel && getComputedStyle(panel).overflowY === "auto") {
      const box = target.getBoundingClientRect();
      const bounds = panel.getBoundingClientRect();
      // Giữ nguyên thẻ vừa bấm, kể cả khi chỉ một phần thẻ đang hiện.
      if (!form && focus.target === "document" && box.top < bounds.bottom && box.bottom > bounds.top) return;
      const top = bounds.top;
      if (box.top < top || box.height > panel.clientHeight) panel.scrollTop += box.top - top - 8;
      else if (box.bottom > bounds.bottom) panel.scrollTop += box.bottom - bounds.bottom + 8;
    } else if (form || focus.target === "comment") target.scrollIntoView({block:"nearest"});
  }, [focus, threadId, replying]);

  if (!v) return <p className="text-sm text-muted-foreground">Sau khi trình bản soạn thảo, người duyệt có thể đánh dấu điều khoản và để lại ý kiến tại đây.</p>;

  function renderThread(c: ContractComment, answers: ContractComment[], multipleRoles: boolean) {
    const tone = commentTone(c);
    const canReply = active && !c.deleted && (!reviewCopies.length || (c.pdfId ?? submitted?.pdfId) === activePdfId);
    const editable = canReply && c.suggestion?.canEdit && c.updatedAt;
    const copy = reviewCopies.find(word => word.draft?.pdfId === c.pdfId);
    const issued = c.pdfId && c.pdfId !== submitted?.pdfId
      ? reviewCopies.find(word => word.issued?.pdfId === c.pdfId)?.issued : undefined;
    const source = !!reviewCopies.length && (copy ? reviewWordName(copy)
      : issued?.label ?? submitted?.label ?? contractVersionName(data, v));
    return <article key={c.id} data-thread={c.id}
      onClick={event => {
        if (c.deleted || event.defaultPrevented || (event.target as Element).closest("button, a, summary, form")) return;
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.containsNode(event.currentTarget, true)) return;
        onLocate(c);
      }}
      className={cn("@container/comment space-y-1.5 px-3 py-2.5 last:rounded-b-lg transition-colors",
        !c.deleted && "cursor-pointer hover:bg-status-progress-soft/25",
        threadId === c.id && "bg-status-progress-soft/35 inset-ring-2 inset-ring-transfer-ink hover:bg-status-progress-soft/35")}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <div className="min-w-0 flex-1 basis-44 space-y-1.5 wrap-anywhere">
          {multipleRoles && <CommentRole item={c} standalone />}
          {c.suggestion && <CommentBody body={c.suggestion.replacement} quote={c.anchor?.quote} suggestion={c.suggestion} wordSource={wordSource} />}
          {c.deleted ? <p className="italic text-muted-foreground">{c.body}</p> : c.body && <CommentBody body={c.body} />}
        </div>
        <CommentTime item={c} />
      </div>
      {!c.deleted && <div className="flex flex-wrap items-center gap-1">
        <Button variant="ghost" tone={tone} size="sm" onClick={() => onLocate(c)}
          aria-label={(source ? source + " · " : "") + (c.anchor ? `Trang ${c.anchor.page} · Xem vị trí ý kiến của ${c.author}` : `Ý kiến chung của ${c.author} · Về đầu hồ sơ`)}
          className="h-auto min-h-8 max-w-full gap-1 py-1 text-left text-xs whitespace-normal has-[>svg]:px-1.5 max-md:min-h-10">
          {c.anchor ? <Scan aria-hidden /> : <ArrowUp aria-hidden />}
          {source && source + " · "}{c.anchor ? "Trang " + c.anchor.page : "Ý kiến chung"}
        </Button>
        {editable && <Button variant="ghost" tone="info" size="sm" disabled={busy} className="gap-1 text-xs has-[>svg]:px-1.5 max-md:min-h-10" onClick={() => onEdit(c)}>
          <PencilLine aria-hidden />Sửa lại
        </Button>}
        {canReply && c.canDelete && c.updatedAt && <Button variant="ghost" tone="danger" size="sm" disabled={busy}
          className="gap-1 text-xs has-[>svg]:px-1.5 max-md:min-h-10" aria-label="Xóa ý kiến của tôi" onClick={() => onDelete(c)}>
          <Trash2 aria-hidden />Xóa
        </Button>}
        {canReply && <Button variant="ghost" tone="info" size="sm" disabled={busy} aria-expanded={reply?.id === c.id}
          className="ml-auto gap-1 text-xs has-[>svg]:px-1.5 max-md:min-h-10" onClick={() => onReply(c)}>
          <Reply aria-hidden />Trả lời
        </Button>}
      </div>}
      {answers.length > 0 && <details className="group/replies">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 rounded text-xs font-medium text-transfer-ink hover:underline focus-visible:outline-ring md:min-h-6 [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden className="size-3.5 group-open/replies:rotate-90" />{answers.length} phản hồi
        </summary>
        <div className="mt-1 space-y-2 border-l-2 pl-2">
          {answers.map(item => <div key={item.id} data-reply={item.id} className="space-y-0.5">
            <header className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <h3 className="min-w-0 font-semibold">{item.author} <CommentRole item={item} /></h3>
              <CommentTime item={item} />
            </header>
            <CommentBody body={item.body} />
          </div>)}
        </div>
      </details>}
      {reply?.id === c.id && reply.form}
    </article>;
  }

  const groups = groupContractComments(items);
  return <div ref={discussion} className="space-y-2 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{reviewCopies.length ? "Ý kiến thẩm định" : "Ý kiến trên " + contractVersionName(data, negotiationDraft ? 0 : v).toLowerCase()}</h2>
      {active && <Button variant="outline" tone="info" size="sm" className="max-md:min-h-10" disabled={busy} onClick={() => onComment()}>
        <MessageCirclePlus aria-hidden />Ý kiến chung
      </Button>}
    </div>
    {!version && !negotiationDraft && <p className="text-muted-foreground">Tệp đang xem chưa được trình.
      <Button variant="link" tone="info" className="min-h-10" onClick={() => onVersion(v)}>Xem bản đã trình</Button>
    </p>}
    {!items.length && <p className="text-muted-foreground">Chưa có ý kiến trên bản này.</p>}
    {groups.map(({ author, threads, replyCount, multipleRoles }) =>
      <details key={author.authorEmployeeId} data-author={author.authorEmployeeId}
        className="group/author @container/author rounded-lg border open:border-transfer-ink/30">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-1.5 rounded-lg px-2.5 py-2 hover:bg-status-progress-soft/40 focus-visible:outline-ring group-open/author:rounded-b-none group-open/author:border-b group-open/author:border-transfer-ink/20 group-open/author:bg-status-progress-soft/60 [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden className="size-4 shrink-0 text-transfer-ink group-open/author:rotate-90" />
          <span className="flex min-w-0 flex-1 items-baseline gap-1 whitespace-nowrap">
            <strong className="min-w-0 truncate font-semibold" title={author.author}>{author.author}</strong>
            {!multipleRoles && <CommentRole item={author} compact />}
          </span>
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-status-progress-soft px-2 py-1 text-xs font-medium text-transfer-ink tabular-nums">
            <MessageCircle aria-hidden className="size-3.5 @min-[22rem]/author:hidden" />
            {threads.filter(({comment}) => !comment.deleted).length}<span className="@max-[22rem]/author:sr-only"> ý kiến</span>
            {replyCount > 0 && <>
              <span aria-hidden className="text-muted-foreground">·</span>
              <Reply aria-hidden className="size-3.5 @min-[22rem]/author:hidden" />
              {replyCount}<span className="@max-[22rem]/author:sr-only"> phản hồi</span>
            </>}
          </span>
        </summary>
        <div className="divide-y">
          {threads.map(({comment, answers}) => renderThread(comment, answers, multipleRoles))}
        </div>
      </details>)}
  </div>;
}

function CommentRole({item, compact, standalone}: {item: ContractComment; compact?: boolean; standalone?: boolean}) {
  const tone = commentTone(item);
  const role = item.role || item.suggestion?.role;
  if (!role) return null;
  return <span title={role} className={cn("text-xs font-medium", compact && "min-w-0 truncate @max-[20rem]/author:sr-only",
    tone === "info" ? "text-transfer-ink" : tone === "warning" ? "text-warning-ink" : "text-muted-foreground")}>
    {!standalone && <span aria-hidden className="text-muted-foreground">·&nbsp;</span>}{role}
  </span>;
}

function CommentTime({item}: {item: ContractComment}) {
  return <time className="ml-auto whitespace-nowrap text-xs text-muted-foreground" dateTime={item.createdAt}>{formatContractDate(item.createdAt,true)}</time>;
}

function CommentBody({body, quote, suggestion, wordSource = false}: {body: string; quote?: string; suggestion?: ContractComment["suggestion"]; wordSource?: boolean}) {
  const text = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  const label = suggestion && suggestionLabel(suggestion);
  useEffect(() => {
    const p = text.current;
    if (!p || expanded) return;
    const observer = new ResizeObserver(() => setClipped(p.scrollHeight > p.clientHeight + 1));
    observer.observe(p);
    return () => observer.disconnect();
  }, [expanded, body, quote, label]);
  return <div>
    <p ref={text} className={cn("whitespace-pre-wrap", !expanded && "line-clamp-3")}>
      {suggestion && <span className={cn("inline-flex items-center gap-1 align-middle text-xs font-medium",
        suggestion.mandatory || suggestion.status === "open" ? "text-muted-foreground" : "text-positive-ink")}>
        <GitCompareArrows aria-hidden className="size-3.5 shrink-0" />
        {label}
      </span>}{suggestion && " "}
      {quote && quote.length + body.length <= 400 ? <ContractSuggestionDiff quote={quote} replacement={body} wordSource={wordSource} />
        : quote ? <><span className="font-medium">Sửa thành </span>{body}</> : body}
    </p>
    {clipped && <Button variant="link" tone="info" size="xs" className="px-0 max-md:min-h-10"
      aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {expanded ? "Thu gọn" : "Xem thêm"}
    </Button>}
  </div>;
}
