"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ban, Check, ChevronRight, Clock3, FileStack, GitCompareArrows, ListChecks, Loader2, MessageCirclePlus, Reply, RotateCcw, Scan, Undo2, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ContractComment, ContractDetailData } from "@/lib/contract";
import { cn } from "@/lib/utils";
import { maxSuggestions } from "@/lib/validations/contract";
import { AssessmentProgress } from "./ContractAssessment";
import { ContractSuggestionDiff, ResolveButtons, type ResolutionActions } from "./ContractInlineSuggestion";
import { ContractProgressPanel } from "./ContractProgressPanel";
import { scopeLabels } from "./contract-progress";
import { commentTone, formatAmount, formatContractDate } from "./contract-view";

type Props = {
  data: ContractDetailData;
  version: number;
  onVersion: (version: number) => void;
  tab: string;
  onTab: (tab: string) => void;
  focus?: {id: number};
  onLocate: (comment: ContractComment) => void;
  onComment: (parent?: ContractComment) => void;
  resolution: ResolutionActions & {
    eligible: Set<number>;
    checked: number[];
    onSelect: (ids: number[]) => void;
    onApply: () => void;
  };
};

export function ContractReviewPanel(props: Props) {
  const { data, version, tab, onTab } = props;
  const count = data.comments.filter(c => c.version === (version || data.version)).length;
  const content = "min-h-0 p-4 @min-[55rem]:overflow-y-auto";
  return <Card className="min-w-0 gap-0 overflow-clip py-0 shadow-none @min-[55rem]:sticky @min-[55rem]:top-16 @min-[55rem]:max-h-[calc(100dvh-6rem)]">
    <Tabs className="min-h-0 min-w-0 gap-0" value={tab} onValueChange={onTab}>
      <TabsList variant="line" aria-label="Chi tiết hồ sơ" className="grid w-full shrink-0 grid-cols-3 rounded-none border-b p-0 group-data-[orientation=horizontal]/tabs:h-auto">
        <TabsTrigger className="h-12 px-1 after:bottom-0 data-[state=active]:text-transfer-ink" value="info">Thông tin</TabsTrigger>
        <TabsTrigger className="h-12 px-1 after:bottom-0 data-[state=active]:text-transfer-ink" value="history">Tiến độ</TabsTrigger>
        <TabsTrigger className="h-12 px-1 after:bottom-0 data-[state=active]:text-transfer-ink" value="comments">
          Ý kiến{count > 0 && <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs tabular-nums">{count}</span>}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="info" className={content}><Information {...props} /></TabsContent>
      <TabsContent value="history" className="flex min-h-0 min-w-0 flex-col">
        <ContractProgressPanel data={data} viewingVersion={version}>
          <History data={data} />
        </ContractProgressPanel>
      </TabsContent>
      <TabsContent value="comments" className={cn(content, "p-3")}><Discussion {...props} /></TabsContent>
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

function Information({ data, version, onVersion }: Props) {
  const submitted = data.versions.find(v => v.version === version);
  const snapshot = submitted?.snapshot;
  const fields = snapshot && Object.keys(snapshot).length ? snapshot : data;
  const when = (value: string) => value && formatContractDate(value);
  return <div className="@container text-sm">
    <h2 className="mb-4 font-semibold">
      Thông tin hợp đồng{fields !== data && " · V" + version}
    </h2>
    <dl className="grid grid-cols-1 gap-x-4 gap-y-3 @min-[20rem]:grid-cols-2">
      {fields.title && fields.title !== data.title && <div className="col-span-full"><Field label="Tên khi trình" value={fields.title} /></div>}
      <Field label="Đối tác" value={fields.partner} />
      <Field label="Mã số thuế đối tác" value={fields.taxCode} />
      <Field label="Loại hợp đồng" value={fields.type} />
      <Field label="Số hợp đồng" value={fields.number} />
      <Field label="Giá trị hợp đồng" value={fields.amount && <span className="font-semibold tabular-nums">{formatAmount(fields.amount)} {fields.currency}</span>} />
      <Field label="Ngày lập" value={when(data.createdAt)} />
      {fields.signedOn && <Field label="Ngày ký" value={when(fields.signedOn)} />}
      {fields.validFrom && <Field label="Có hiệu lực từ" value={when(fields.validFrom)} />}
      {fields.validTo && <Field label="Hết hiệu lực" value={when(fields.validTo)} />}
      {data.completedAt && <Field label="Duyệt lưu lúc" value={formatContractDate(data.completedAt, true)} />}
      {data.archiveLocation && <Field label="Nơi lưu bản giấy" value={data.archiveLocation} />}
    </dl>
    <p className="mt-4 text-xs text-muted-foreground">
      {submitted ? "Đã trình " + formatContractDate(submitted.createdAt, true) : "Cập nhật " + formatContractDate(data.updatedAt, true)}
    </p>
    <h2 className="mt-5 mb-3 flex items-center gap-2 border-t pt-4 font-semibold">
      <FileStack aria-hidden className="size-4 text-transfer-ink" /> Phiên bản đã trình
    </h2>
    {data.versions.length ? <ol className="divide-y">{data.versions.map(item => {
      const count = data.comments.filter(c => c.version === item.version).length;
      return <li key={item.version}>
        <Button variant={item.version === version ? "secondary" : "ghost"} tone={item.version === version ? "info" : "neutral"}
          aria-pressed={item.version === version} className="h-auto min-h-12 w-full justify-between gap-1 py-2 text-left whitespace-normal"
          onClick={() => onVersion(item.version)}>
          <span className="min-w-0">
            V{item.version} · {item.author}
            {item.version === data.levelOneVersion && <span className="mt-1 block font-medium text-status-complete-ink">
              Bản chốt mức 1
            </span>}
            <span className="mt-1 block text-xs font-normal text-muted-foreground">
              {formatContractDate(item.createdAt, true)}{count > 0 && " · " + count + " ý kiến"}
            </span>
            {item.summary && <span className="mt-1 block font-normal whitespace-pre-line">{item.summary}</span>}
          </span>
          <ChevronRight aria-hidden />
        </Button>
      </li>;
    })}</ol> : <p className="text-muted-foreground">Chưa có phiên bản nào được trình duyệt.</p>}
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
        const returned = item.outcomeCode === "TRA_BO_SUNG" || item.outcomeCode === "YEU_CAU_SUA";
        const cancelled = item.outcomeCode === "DA_HUY";
        const review = item.stepCode === "THAM_DINH_LAI" || item.stepCode === "DUYET_DONG_THOI";
        const assigned = item.outcomeCode === "GIAO_VIEC" || item.outcomeCode === "GIAO_LAI";
        const recalled = item.outcomeCode === "THU_HOI";
        const approved = item.stepCode === "TRUONG_PHONG_KE_TOAN" && item.outcomeCode === "DONG_Y"
          && data.levelOneVersion === item.version;
        const negotiating = item.stepCode === "THUONG_THAO" && !item.endedAt;
        const Icon = !item.endedAt ? Clock3 : cancelled ? Ban : returned ? Undo2 : assigned ? UserRoundPlus : recalled ? RotateCcw : Check;
        return <li key={item.id} className="relative flex gap-3 before:absolute before:top-7 before:bottom-[-1.25rem] before:left-3.5 before:border-l before:border-border">
          <span className={cn("grid size-7 shrink-0 place-items-center rounded-full",
            cancelled ? "bg-muted text-muted-foreground" : !item.endedAt || assigned ? "bg-status-progress-soft text-status-progress-ink" : returned || recalled
              ? "bg-warning/10 text-warning-ink" : "bg-status-complete-soft text-status-complete-ink")}>
            <Icon aria-hidden className="size-4" />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-muted-foreground">V{item.version} · Đợt {item.round}{review && " · " + item.step}</p>
            <h3 className="font-semibold">{item.role} · {item.actor || item.recipient}</h3>
            <p className={cn("font-medium", (returned || recalled) && "text-warning-ink", (!item.endedAt || assigned) && "text-transfer-ink",
              approved && "text-status-complete-ink")}>
              {negotiating ? "Đang thương thảo" : approved ? "Đã duyệt và chốt mức 1" : cancelled && review ? "Dừng lượt duyệt" : item.outcome}
              {assigned && " cho " + item.recipient}
              {item.scope && item.outcomeCode === "GUI_THAM_DINH_LAI" && " · " + scopeLabels[item.scope]}
            </p>
            {item.reason && <p className="whitespace-pre-line">{item.reason}</p>}
            <p className="text-xs text-muted-foreground">Nhận {formatContractDate(item.createdAt, true)}
              {item.endedAt && <span className="mt-1 block">Kết thúc {formatContractDate(item.endedAt, true)}</span>}
            </p>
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

function Discussion({data, version, focus, onComment, onLocate, onVersion, resolution}: Props) {
  const v = version || data.version;
  const items = data.comments.filter(c => c.version === v);
  const active = data.canComment && v === data.version && !!v;
  const {canResolve, canApplyWord, busy, eligible, checked, onSelect, onApply} = resolution;
  const discussion = useRef<HTMLDivElement>(null);
  const selected = items.find(item => item.id === focus?.id);
  const threadId = selected?.parentId ?? selected?.id;
  const isSuggestion = !!selected?.suggestion;
  useEffect(() => {
    if (!focus || !threadId) return;
    const thread = discussion.current?.querySelector('[data-thread="' + threadId + '"]');
    if (!thread) return;
    // Sau khi gửi, mở đúng nhóm và đưa phản hồi mới vào vùng nhìn thấy.
    const reply = thread.querySelector('[data-reply="' + focus.id + '"]');
    const details = thread.querySelector("details");
    if (reply && details) details.open = true;
    const target = reply ?? thread;
    const panel = thread.closest<HTMLElement>('[role="tabpanel"]');
    // Chỉ cuộn danh sách bên cạnh, tránh kéo đoạn góp ý ra khỏi màn hình.
    if (panel && getComputedStyle(panel).overflowY === "auto") {
      const box = target.getBoundingClientRect();
      const bounds = panel.getBoundingClientRect();
      const top = bounds.top + (discussion.current?.querySelector<HTMLElement>("[data-batch]")?.offsetHeight ?? 0);
      if (box.top < top || box.bottom > bounds.bottom) panel.scrollTop += box.top - top - 8;
    } else if (!isSuggestion) target.scrollIntoView({block:"nearest"});
  }, [focus, threadId, isSuggestion]);

  if (!v) return <p className="text-sm text-muted-foreground">Sau khi trình V1, người duyệt có thể đánh dấu điều khoản và để lại ý kiến tại đây.</p>;

  const replies = new Map<number,ContractComment[]>();
  for (const item of items) {
    if (item.parentId) {
      const thread = replies.get(item.parentId) ?? [];
      thread.push(item);
      replies.set(item.parentId, thread);
    }
  }
  return <div ref={discussion} className="space-y-2 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Ý kiến trên V{v}</h2>
      {active && <Button variant="outline" tone="info" size="sm" className="max-md:min-h-10" disabled={busy} onClick={() => onComment()}>
        <MessageCirclePlus aria-hidden />Thêm ý kiến
      </Button>}
    </div>
    {!version && <p className="text-muted-foreground">Các ý kiến thuộc văn bản đã trình.
      <Button variant="link" tone="info" className="min-h-10" onClick={() => onVersion(v)}>Xem V{v}</Button>
    </p>}
    {canResolve && (busy || eligible.size > 1) && <div data-batch
      className="sticky top-16 z-10 -mx-3 flex flex-wrap items-center justify-between gap-1 border-b bg-card px-3 py-2 @min-[55rem]:-top-3">
      {busy ? <p role="status" className="flex min-h-8 items-center gap-2 font-medium text-transfer-ink">
        <Loader2 aria-hidden className="size-4 animate-spin" />Đang xử lý đề xuất…
      </p> : !checked.length ? <Button size="sm" variant="ghost" tone="info" className="px-1.5 text-xs max-md:min-h-10"
        onClick={() => onSelect([...eligible].slice(0,maxSuggestions))}>
        <ListChecks aria-hidden />{eligible.size > maxSuggestions ? "Chọn " + maxSuggestions + " đề xuất đầu tiên" : "Chọn tất cả (" + eligible.size + ")"}
      </Button> : <>
        <Button size="sm" variant="ghost" className="px-1.5 text-xs max-md:min-h-10" onClick={() => onSelect([])}>
          Bỏ chọn
        </Button>
        <Button size="sm" tone="positive" className="text-xs max-md:min-h-10" onClick={onApply}>
          <Check aria-hidden />Áp dụng vào Word ({checked.length})
        </Button>
        {checked.length === maxSuggestions && <p className="w-full text-xs text-muted-foreground">Mỗi lần áp dụng tối đa {maxSuggestions} đề xuất.</p>}
      </>}
    </div>}
    {!items.length && <p className="text-muted-foreground">Chưa có ý kiến trên V{v}.</p>}
    {items.filter(c => !c.parentId).map(c => {
      const answers = replies.get(c.id);
      const tone = commentTone(c);
      const chosen = checked.includes(c.id);
      const actions = canResolve && (c.suggestion?.status === "open" || c.suggestion?.canUndo);
      return <article key={c.id} data-thread={c.id}
        className={cn("@container/comment space-y-1.5 rounded-lg border px-2.5 py-2",
          tone === "warning" && "border-l-[3px] border-l-warning-ink/70",
          tone === "info" && "border-l-[3px] border-l-transfer-ink/70",
          threadId === c.id && (tone === "warning" ? "border-warning-ink bg-warning/5" : "border-transfer-ink bg-status-progress-soft/35"),
          chosen && "ring-2 ring-positive-mark")}>
        <div className="flex items-start gap-2">
          {eligible.size > 1 && eligible.has(c.id) && <Checkbox
            aria-label={"Chọn đề xuất của " + c.author + ", trang " + c.anchor?.page}
            className="relative border-control-border after:absolute after:-inset-2.5 data-[state=checked]:border-positive data-[state=checked]:bg-positive"
            disabled={busy || (!chosen && checked.length >= maxSuggestions)} checked={chosen}
            onCheckedChange={value => onSelect(value === true ? [...checked,c.id] : checked.filter(id => id !== c.id))} />}
          <CommentHeader item={c} />
        </div>
        {c.suggestion && <CommentBody body={c.suggestion.replacement} quote={c.anchor?.quote} />}
        {c.body && <CommentBody body={c.body} />}
        {canResolve && c.suggestion?.status === "open" && (!canApplyWord || !c.anchor?.quote) &&
          <p className="text-xs text-warning-ink">{!c.anchor?.quote ? "Vùng khoanh cần sửa thủ công." : "Cần đối chiếu và sửa hoặc thay tệp thủ công."}</p>}
        {(c.anchor || active || actions) && <div className="flex flex-wrap items-center gap-1">
          {c.anchor && <Button variant="secondary" tone={tone} size="sm" onClick={() => onLocate(c)}
            title={c.anchor.quote || "Xem vùng đã đánh dấu"}
            className="min-w-0 max-w-[calc(100%-5.5rem)] shrink justify-start text-xs max-md:min-h-10">
            <Scan aria-hidden />
            <span className="shrink-0">Trang {c.anchor.page}</span>
            <span className={cn("truncate font-normal text-foreground",actions && "@min-[23rem]/comment:sr-only")}>{c.suggestion ? "Xem đoạn góp ý" : c.anchor.quote || "Xem vùng"}</span>
          </Button>}
          {actions && <div className="order-last flex w-full flex-wrap items-center gap-1.5 @min-[23rem]/comment:order-none @min-[23rem]/comment:w-auto"
            title={checked.length ? "Bỏ chọn để xử lý từng đề xuất" : undefined}>
            <ResolveButtons {...resolution} comment={c} busy={busy || checked.length > 0} compact />
          </div>}
          {active && <Button variant="ghost" tone="info" size="sm" disabled={busy} className="ml-auto text-xs max-md:min-h-10" onClick={() => onComment(c)}>
            <Reply aria-hidden />Trả lời
          </Button>}
        </div>}
        {answers && <details className="group/replies">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 rounded text-xs font-medium text-transfer-ink hover:underline focus-visible:outline-ring md:min-h-6 [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden className="size-3.5 group-open/replies:rotate-90" />{answers.length} phản hồi
          </summary>
          <div className="mt-1 space-y-2 border-l-2 pl-2">
            {answers.map(item => <div key={item.id} data-reply={item.id} className="space-y-0.5">
              <CommentHeader item={item} />
              <CommentBody body={item.body} />
            </div>)}
          </div>
        </details>}
      </article>;
    })}
  </div>;
}

function CommentHeader({item}: {item: ContractComment}) {
  const tone = commentTone(item);
  const role = item.role || item.suggestion?.role;
  return <header className="min-w-0 flex-1">
    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
      <h3 className="min-w-0 font-semibold">{item.author}</h3>
      <time className="whitespace-nowrap text-xs text-muted-foreground" dateTime={item.createdAt}>{formatContractDate(item.createdAt,true)}</time>
    </div>
    {(role || item.suggestion) && <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {role && <span className={cn("font-medium", tone === "info" ? "text-transfer-ink" : tone === "warning" ? "text-warning-ink" : "text-muted-foreground")}>{role}</span>}
      {item.suggestion && <span className={cn("inline-flex items-center gap-1 font-medium",
        item.suggestion.status === "open" ? "text-muted-foreground" : "text-positive-ink")}>
        <GitCompareArrows aria-hidden className="size-3.5" />
        {{open:"Đề xuất sửa",accepted:"Đã nhận vào nháp Word",kept:"Đã giữ nguyên"}[item.suggestion.status]}
      </span>}
    </div>}
  </header>;
}

function CommentBody({body, quote}: {body: string; quote?: string}) {
  const text = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const p = text.current;
    if (!p || expanded) return;
    const observer = new ResizeObserver(() => setClipped(p.scrollHeight > p.clientHeight + 1));
    observer.observe(p);
    return () => observer.disconnect();
  }, [expanded, body]);
  return <div>
    <p ref={text} className={cn("whitespace-pre-wrap", !expanded && "line-clamp-3")}>
      {quote && quote.length + body.length <= 400 ? <ContractSuggestionDiff quote={quote} replacement={body} />
        : quote ? <><span className="font-medium">Đề nghị đổi thành </span>{body}</> : body}
    </p>
    {clipped && <Button variant="link" tone="info" size="xs" className="px-0 max-md:min-h-10"
      aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {expanded ? "Thu gọn" : "Xem thêm"}
    </Button>}
  </div>;
}
