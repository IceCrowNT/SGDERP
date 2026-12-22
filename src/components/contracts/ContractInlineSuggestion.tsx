"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, ChevronUp, CornerDownLeft, GitCompareArrows, Loader2, PencilLine, Plus, Reply, Save, Send, Trash2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import type { QuoteHit } from "./contract-quote-matches";
import { contractWordAnchorError, type ContractAnchor, type ContractComment, type NegotiationEdit } from "@/lib/contract";
import { contractSuggestionSchema, contractSuggestionText } from "@/lib/validations/contract";
import { cn } from "@/lib/utils";
import { commentTone } from "./contract-view";

export type SuggestionActions = {
  canSuggest: boolean;
  wordSource: boolean;
  negotiating?: boolean;
  busy: boolean;
  onSuggest: (anchor: ContractAnchor, replacement: string, reason: string) => Promise<string | undefined>;
  onEdit: (comment: ContractComment) => void;
  onDiscardEdit?: () => void;
  onReply: (id: number) => void;
};

// Tìm dãy từ chung dài nhất để giữ nguyên các cụm không đổi giữa nhiều chỗ sửa.
// Hai đầu vào giới hạn lần lượt 2.000 và 3.000 ký tự.
function compare(quote: string, replacement: string, wordSource: boolean) {
  const tokens = (value: string) => contractSuggestionText(value, wordSource).match(/\S+|\n/gu) ?? [];
  const a = tokens(quote);
  const b = tokens(replacement);
  const matrix = Array.from({length: a.length + 1}, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      matrix[i][j] = a[i] === b[j] ? matrix[i + 1][j + 1] + 1 : Math.max(matrix[i + 1][j], matrix[i][j + 1]);
    }
  }
  const groups: {type: "same" | "delete" | "insert"; words: string[]; paragraph?: boolean}[] = [];
  function add(type: typeof groups[number]["type"], word: string) {
    const prev = groups.at(-1);
    if (word === "\n") groups.push({type, words:[], paragraph:true});
    else if (prev?.type === type && !prev.paragraph) prev.words.push(word);
    else groups.push({type, words: [word]});
  }
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) {
      add("same", a[i++]);
      j++;
    } else if (j === b.length || (i < a.length && matrix[i + 1][j] >= matrix[i][j + 1])) {
      add("delete", a[i++]);
    } else {
      add("insert", b[j++]);
    }
  }
  return groups;
}

export function ContractSuggestionDiff({quote, replacement, wordSource}: {quote?: string; replacement: string; wordSource: boolean}) {
  const groups = useMemo(() => quote && replacement ? compare(quote, replacement, wordSource) : [], [quote, replacement, wordSource]);
  if (!quote) return <span className="whitespace-pre-wrap">{replacement}</span>;
  return <>{groups.map(({type, words, paragraph}, index) => {
    if (paragraph) {
      if (type === "same") return <br key={index} />;
      if (type === "delete") return <del key={index} className="ml-1 rounded bg-negative-ink/10 px-1 text-negative-ink decoration-2">
        <span className="sr-only">Gộp đoạn</span><span aria-hidden>↵</span>
      </del>;
      return <span key={index}>
        <span className="sr-only">Tách đoạn</span><CornerDownLeft aria-hidden className="ml-1 inline size-4 text-positive-ink" /><br />
      </span>;
    }
    const prev = groups[index-1];
    const text = words.join(" ");
    return <span key={index}>{prev && (!prev.paragraph || prev.type === "delete") && " "}
      {type === "same" ? text : type === "delete"
        ? <del className="rounded bg-negative-ink/10 px-1 font-semibold text-negative-ink decoration-2"><span className="sr-only">Bỏ </span>{text}</del>
        : <ins className="rounded bg-positive-ink/10 px-1 font-semibold text-positive-ink decoration-2 underline-offset-2"><span className="sr-only">Thêm </span>{text}</ins>}
    </span>;
  })}</>;
}

export function suggestionLabel(suggestion: NonNullable<ContractComment["suggestion"]>) {
  if (suggestion.mandatory || suggestion.status === "open") return "Chỉnh sửa";
  if (suggestion.status === "kept") return "Đã giữ nguyên";
  if (suggestion.status === "agreed" && !suggestion.inDraft) return "Đã ghi nhận";
  return "Đã áp dụng";
}

export function RequiredChange({comment, wordSource, onOpen}: {comment: ContractComment; wordSource: boolean; onOpen: () => void}) {
  const suggestion = comment.suggestion!;
  const tone = commentTone(comment);
  return <section data-review-change={comment.id} aria-label="Chỉnh sửa của bên thẩm định"
    className="sticky left-0 w-[100cqi] px-1 py-1 text-sm text-foreground @md:px-5 @2xl:px-[6cqi]">
    <div className={cn("flex items-start gap-1 rounded-r-md border-l-[3px] bg-card px-2 py-1.5 @md:px-3",
      tone === "warning" ? "border-warning-ink bg-warning/5 dark:bg-card"
        : tone === "info" ? "border-transfer-ink bg-status-progress-soft/45 dark:bg-card" : "border-muted-foreground")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 text-xs">
          <span className="inline-flex items-center gap-1 font-medium text-muted-foreground">
            <GitCompareArrows aria-hidden className="size-3.5 shrink-0" />Chỉnh sửa
          </span>
          <span className={cn("font-medium", tone === "info" ? "text-transfer-ink" : tone === "warning" && "text-warning-ink")}>
            {[comment.author, comment.role || suggestion.role].filter(Boolean).join(" · ")}
          </span>
        </div>
        <p className="font-serif text-lg leading-relaxed">
          <ContractSuggestionDiff quote={comment.anchor?.quote} replacement={suggestion.replacement} wordSource={wordSource} />
        </p>
      </div>
      <Button type="button" aria-expanded={false} size="icon-sm" variant="ghost" tone={tone} className="max-md:size-10"
        aria-label={"Mở chỉnh sửa của " + comment.author} title="Mở chỉnh sửa" onClick={onOpen}>
        <ChevronDown aria-hidden />
      </Button>
    </div>
  </section>;
}

type Props = SuggestionActions & {
  anchor: ContractAnchor;
  loadingQuote?: boolean;
  comment?: ContractComment;
  original?: ContractComment;
  negotiationEdit?: NegotiationEdit;
  canComment: boolean;
  onClose: () => void;
  related?: {hits: QuoteHit[]; more: boolean};
  onInspect: (hit: QuoteHit) => void;
};

export function ContractInlineSuggestion(props: Props) {
  const {anchor, busy, comment, original, canComment, onClose, onReply} = props;
  const ref = useRef<HTMLElement>(null);
  const suggestion = comment?.suggestion;
  const tone = comment ? commentTone(comment) : original ? commentTone(original) : "info";

  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    // Giữ đầu khung và dòng cuối được chọn trong tầm nhìn.
    const bar = panel.closest("[data-slot=card]")?.querySelector<HTMLElement>("[data-pdf-toolbar]");
    const top = bar ? parseFloat(getComputedStyle(bar).top) + bar.offsetHeight + 48 : 0;
    const box = panel.getBoundingClientRect();
    const y = Math.max(top, window.innerHeight - box.height - 16);
    if (box.top > y || box.top < top) window.scrollBy({top: box.top - y, behavior: "instant"});
  }, [comment?.id]);

  const label = props.negotiating ? "Sửa bản sau thương thảo" : original ? "Sửa lại nội dung" : "Viết chỉnh sửa";
  return <section ref={ref} aria-label={comment ? "So sánh nội dung chỉnh sửa" : label}
    className="sticky left-0 w-[100cqi] px-1 py-2 text-sm text-foreground @md:px-5 @2xl:px-[6cqi]">
    <div className={cn("space-y-2 rounded-lg border p-3 shadow-xs @md:p-4 dark:bg-card",
      tone === "warning" ? "border-warning-ink/35 bg-warning/5" : tone === "info" ? "border-transfer-ink/30 bg-status-progress-soft/45" : "bg-muted/40")}>
      <div className={cn("flex flex-wrap items-center justify-between gap-x-2",
        tone === "warning" ? "text-warning-ink" : tone === "info" && "text-transfer-ink")}>
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <GitCompareArrows className="size-4 shrink-0" aria-hidden />
          {comment ? "Chỉnh sửa" : label} · Trang {anchor.page}
        </h3>
        {comment && <Button size="sm" type="button" aria-expanded className="max-md:min-h-10" variant="ghost" tone={tone} onClick={onClose}>
          <ChevronUp aria-hidden />Thu gọn
        </Button>}
      </div>
      {comment && suggestion ? <>
        <p className="font-serif text-lg leading-relaxed"><ContractSuggestionDiff quote={anchor.quote} replacement={suggestion.replacement} wordSource={props.wordSource} /></p>
        <p className="text-muted-foreground"><span className="font-medium">{[comment.author, comment.role || suggestion.role].filter(Boolean).join(" · ")}</span>
          {comment.body && <span className="whitespace-pre-wrap"> · {comment.body}</span>}
        </p>
        {!suggestion.mandatory && suggestion.status !== "open" && <p role="status" className="font-medium text-positive-ink">
          {suggestionLabel(suggestion)}
        </p>}
        {canComment && <div className="flex flex-wrap items-center gap-2">
          {props.canSuggest && suggestion.canEdit && comment.updatedAt && <Button type="button" variant="outline" tone="info"
            className="min-h-10" disabled={busy} onClick={() => props.onEdit(comment)}>
            <PencilLine aria-hidden />Sửa lại
          </Button>}
          <Button type="button" className="min-h-10" variant="ghost" tone="info" disabled={busy}
            onClick={() => onReply(comment.id)}><Reply aria-hidden />Trả lời</Button>
          {busy && <Loader2 className="size-4 animate-spin" aria-label="Đang xử lý" />}
        </div>}
      </> : <SuggestionForm {...props} />}
    </div>
  </section>;
}

function RelatedQuotes({related, onInspect}: Pick<Props, "related" | "onInspect">) {
  const [open, setOpen] = useState(false);
  const chosen = useRef<QuoteHit>(null);
  if (!related?.hits.length) return null;
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button type="button" variant="link" tone="info" size="sm" className="px-0 max-md:min-h-10">
        Xem {related.hits.length}{related.more ? "+" : ""} vị trí khác
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" aria-label="Vị trí khác trong hợp đồng"
      onCloseAutoFocus={event => {
        // Khi chọn kết quả, không để Radix cuộn ngược về nút mở danh sách.
        if (!chosen.current) return;
        event.preventDefault();
        onInspect(chosen.current);
        chosen.current = null;
      }}
      className="max-h-[min(22rem,var(--radix-popover-content-available-height))] w-96 max-w-[calc(100vw-2rem)] overflow-y-auto p-2">
      <p className="p-2 text-xs text-muted-foreground">Chỉ đoạn đã bôi đen được chỉnh sửa.</p>
      <ul className="divide-y">
        {related.hits.map((hit, index) => <li key={index}>
          <Button type="button" variant="ghost" onClick={() => { chosen.current = hit; setOpen(false); }}
            className="h-auto min-h-10 w-full justify-start gap-2 px-2 py-2 text-left whitespace-normal">
            <span className="shrink-0 text-xs text-muted-foreground">Trang {hit.page}</span>
            <span className="line-clamp-3 min-w-0 font-normal [overflow-wrap:anywhere]">
              {hit.before}<strong className="text-transfer-ink">{hit.text}</strong>{hit.after}
            </span>
          </Button>
        </li>)}
      </ul>
    </PopoverContent>
  </Popover>;
}

function SuggestionForm({anchor, wordSource, loadingQuote, original, negotiationEdit, negotiating, onDiscardEdit, busy, onSuggest, onClose, related, onInspect}: Props) {
  const savedReplacement = negotiationEdit?.replacement ?? original?.suggestion?.replacement;
  const savedReason = negotiationEdit?.reason ?? original?.body ?? "";
  const [showReason, setShowReason] = useState(!!savedReason);
  const form = useForm<{replacement: string; reason: string}>({
    resolver: zodResolver(contractSuggestionSchema),
    // Kết quả đối chiếu Word có thể về sau khi người dùng đã gõ hoặc thêm lý do.
    values: {replacement: savedReplacement ?? anchor.quote ?? "", reason: savedReason},
    resetOptions: {keepDirtyValues:true},
  });
  const replacement = useWatch({name: "replacement", control: form.control}).trim();
  const same = anchor.quote && contractSuggestionText(anchor.quote, wordSource) === contractSuggestionText(replacement, wordSource);
  const pending = busy || form.formState.isSubmitting;
  const submitPending = pending || loadingQuote;
  useLayoutEffect(() => {
    // Không cuộn trang lần hai khi đưa con trỏ vào nội dung được đánh dấu.
    form.setFocus("replacement");
  }, [form]);

  return <Form {...form}>
    <form className="space-y-3" noValidate onSubmit={form.handleSubmit(async data => {
      if (submitPending) return;
      if (savedReplacement !== undefined && data.replacement === savedReplacement && data.reason === savedReason) {
        onClose();
        return;
      }
      if (same && negotiating && !negotiationEdit) {
        if (data.reason) form.setError("replacement", {message:"Chưa có thay đổi để lưu kèm lý do."}, {shouldFocus:true});
        else onClose();
        return;
      }
      if (same && !negotiating) {
        form.setError("replacement", {message: "Hãy chỉnh sửa nội dung trước khi gửi."}, {shouldFocus: true});
        return;
      }
      const error = await onSuggest(anchor, data.replacement, data.reason);
      if (error?.startsWith(contractWordAnchorError)) form.setError("root.anchor", {message: error});
      else if (error) form.setError("replacement", {message: error}, {shouldFocus: true});
      else onClose();
    })}>
      {form.formState.errors.root?.anchor && <p role="alert" className="text-warning-ink">{form.formState.errors.root.anchor.message}</p>}
      <FormField control={form.control} name="replacement" render={({field}) => <FormItem className="gap-1">
        <FormLabel required>Nội dung thay thế</FormLabel>
        {!original && !negotiating && <p className="text-xs text-muted-foreground">Khi người lập xác nhận, nội dung này sẽ thay đoạn đã chọn.</p>}
        <FormControl><Textarea {...field} readOnly={pending} maxLength={3000} rows={3} aria-required
          className="max-h-56 bg-background font-serif md:text-lg" /></FormControl>
        <FormMessage />
      </FormItem>} />
      {anchor.quote && replacement && !same && <div>
        <div className="flex flex-wrap items-center gap-x-3">
          <span className="text-xs text-muted-foreground">Xem trước thay đổi</span>
          <RelatedQuotes related={related} onInspect={onInspect} />
        </div>
        <p className="font-serif text-lg leading-relaxed"><ContractSuggestionDiff quote={anchor.quote} replacement={replacement} wordSource={wordSource} /></p>
      </div>}
      <FormField control={form.control} name="reason" render={({field, fieldState}) =>
        !showReason && !field.value && !fieldState.error
          ? <Button type="button" variant="link" tone="info" className="min-h-10 px-0 sm:min-h-8"
              disabled={pending} onClick={() => setShowReason(true)}>
              <Plus aria-hidden />Thêm lý do chỉnh sửa
            </Button>
          : <FormItem className="gap-1">
              <FormLabel>Lý do chỉnh sửa <span className="font-normal text-muted-foreground">(nếu có)</span></FormLabel>
              <FormControl><Textarea {...field} autoFocus={!savedReason} readOnly={pending} maxLength={3000} rows={2} className="bg-background" /></FormControl>
              <FormMessage />
            </FormItem>} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="min-h-10" tone="info" disabled={submitPending} aria-busy={submitPending}>
          {submitPending ? <Loader2 className="animate-spin" aria-hidden /> : original || negotiating ? <Save aria-hidden /> : <Send aria-hidden />}
          {negotiating ? "Lưu vào bản nháp" : original ? "Lưu thay đổi" : "Ghi chỉnh sửa"}
        </Button>
        <Button type="button" className="min-h-10" variant="outline" disabled={pending} onClick={onClose}>Hủy</Button>
        {negotiationEdit && onDiscardEdit && <Button type="button" variant="ghost" tone="danger" className="min-h-10"
          disabled={pending} onClick={onDiscardEdit}>
          <Trash2 aria-hidden />Bỏ chỉnh sửa
        </Button>}
        <FormRequiredHint />
      </div>
    </form>
  </Form>;
}
