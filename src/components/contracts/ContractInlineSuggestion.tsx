"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, ChevronUp, GitCompareArrows, Loader2, Reply, Send, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import type { ContractAnchor, ContractComment } from "@/lib/contract";
import { contractSuggestionSchema } from "@/lib/validations/contract";
import { cn } from "@/lib/utils";
import { commentTone, undoLabel } from "./contract-view";

export type SuggestionActions = {
  canSuggest: boolean;
  canResolve: boolean;
  canApplyWord: boolean;
  busy: boolean;
  onSuggest: (anchor: ContractAnchor, replacement: string, reason: string) => Promise<boolean>;
  onResolve: (id: number, decision: "accept" | "keep" | "undo") => void;
  onReply: (id: number) => void;
};

export type ResolutionActions = Pick<SuggestionActions, "canResolve" | "canApplyWord" | "busy" | "onResolve">;

export function ResolveButtons({comment, compact, busy, canResolve, canApplyWord, onResolve}:
  ResolutionActions & {comment: ContractComment; compact?: boolean}) {
  if (!canResolve || !comment.suggestion) return null;
  const size = compact ? "sm" : "default";
  const style = compact ? "px-2 text-xs max-md:min-h-10" : "min-h-10";
  if (comment.suggestion.status !== "open") return comment.suggestion.canUndo &&
    <Button type="button" size={size} className={style} variant="outline" disabled={busy}
      onClick={() => onResolve(comment.id, "undo")}><Undo2 aria-hidden />{undoLabel(comment)}</Button>;
  return <>
    {canApplyWord && comment.anchor?.quote && <Button type="button" size={size} variant={compact ? "outline" : "default"}
      tone="positive" disabled={busy} className={style} onClick={() => onResolve(comment.id, "accept")}>
      <Check aria-hidden />{compact ? "Áp dụng" : "Nhận vào nháp Word"}
    </Button>}
    <Button type="button" size={size} variant="outline" disabled={busy} className={style}
      onClick={() => onResolve(comment.id, "keep")}>Giữ nguyên</Button>
  </>;
}

// Tìm dãy từ chung dài nhất để giữ nguyên các cụm không đổi giữa nhiều chỗ sửa.
// Hai đầu vào giới hạn lần lượt 2.000 và 3.000 ký tự. Chỉ tính cho đề xuất đang mở.
function compare(quote: string, replacement: string) {
  const a = quote.split(/\s+/);
  const b = replacement.split(/\s+/);
  const matrix = Array.from({length: a.length + 1}, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      matrix[i][j] = a[i] === b[j] ? matrix[i + 1][j + 1] + 1 : Math.max(matrix[i + 1][j], matrix[i][j + 1]);
    }
  }
  const groups: {type: "same" | "delete" | "insert"; words: string[]}[] = [];
  function add(type: typeof groups[number]["type"], word: string) {
    const prev = groups.at(-1);
    if (prev?.type === type) prev.words.push(word);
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

export function ContractSuggestionDiff({quote, replacement}: {quote?: string; replacement: string}) {
  const groups = useMemo(() => quote && replacement ? compare(quote, replacement) : [], [quote, replacement]);
  if (!quote) return <span className="whitespace-pre-wrap">{replacement}</span>;
  return <>{groups.map(({type, words}, index) => {
    const text = words.join(" ");
    return <span key={index}>{index > 0 && " "}
      {type === "same" ? text : type === "delete"
        ? <del className="rounded bg-negative-ink/10 px-1 font-semibold text-negative-ink decoration-2"><span className="sr-only">Bỏ </span>{text}</del>
        : <ins className="rounded bg-positive-ink/10 px-1 font-semibold text-positive-ink decoration-2 underline-offset-2"><span className="sr-only">Thêm </span>{text}</ins>}
    </span>;
  })}</>;
}

type Props = SuggestionActions & {
  anchor: ContractAnchor;
  comment?: ContractComment;
  canComment: boolean;
  onClose: () => void;
};

export function ContractInlineSuggestion(props: Props) {
  const {anchor, busy, comment, canResolve, canApplyWord, canComment, onClose, onReply} = props;
  const ref = useRef<HTMLElement>(null);
  const suggestion = comment?.suggestion;
  const open = suggestion?.status === "open";
  const canAccept = canApplyWord && !!anchor.quote;
  const tone = comment ? commentTone(comment) : "info";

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

  return <section ref={ref} aria-label={comment ? "So sánh nội dung đề xuất" : "Viết đề xuất sửa"}
    className="sticky left-0 w-[100cqi] px-1 py-2 text-sm text-foreground @md:px-5 @2xl:px-[6cqi]">
    <div className={cn("space-y-2 rounded-lg border p-3 shadow-xs @md:p-4 dark:bg-card",
      tone === "warning" ? "border-warning-ink/35 bg-warning/5" : tone === "info" ? "border-transfer-ink/30 bg-status-progress-soft/45" : "bg-muted/40")}>
      <div className={cn("flex flex-wrap items-center justify-between gap-x-2",
        tone === "warning" ? "text-warning-ink" : tone === "info" && "text-transfer-ink")}>
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <GitCompareArrows className="size-4 shrink-0" aria-hidden />
          {comment ? "Đề xuất sửa" : "Viết đề xuất"} · Trang {anchor.page}
        </h3>
        {comment && <Button size="sm" type="button" className="max-md:min-h-10" variant="ghost" tone={tone} onClick={onClose}>
          <ChevronUp aria-hidden />Thu gọn
        </Button>}
      </div>
      {comment && suggestion ? <>
        <p className="font-serif text-lg leading-relaxed"><ContractSuggestionDiff quote={anchor.quote} replacement={suggestion.replacement} /></p>
        <p className="text-muted-foreground"><span className="font-medium">{[comment.author, comment.role || suggestion.role].filter(Boolean).join(" · ")}</span>
          {comment.body && <span className="whitespace-pre-wrap"> · {comment.body}</span>}
        </p>
        {canResolve && open && !canAccept && <p className="text-warning-ink">
          {canApplyWord ? "Vùng khoanh chỉ xác định vị trí. Hãy sửa trực tiếp trong bản nháp Word."
            : "Hãy đối chiếu với bản nháp và sửa hoặc tải tệp thay thế."}
        </p>}
        {!open && <p role="status" className="font-medium text-positive-ink">
          {suggestion.status === "accepted" ? "Đã nhận vào nháp Word" : "Đã giữ nguyên nội dung"}
        </p>}
        {(canResolve || canComment) && <div className="flex flex-wrap items-center gap-2">
          <ResolveButtons {...props} comment={comment} />
          {canComment && <Button type="button" className="min-h-10" variant="ghost" tone="info" disabled={busy}
            onClick={() => onReply(comment.id)}><Reply aria-hidden />Trả lời</Button>}
          {busy && <Loader2 className="size-4 animate-spin" aria-label="Đang xử lý" />}
        </div>}
      </> : <SuggestionForm {...props} />}
    </div>
  </section>;
}

function SuggestionForm({anchor, busy, onSuggest, onClose}: Props) {
  const form = useForm<{replacement: string; reason: string}>({
    resolver: zodResolver(contractSuggestionSchema),
    defaultValues: {replacement: anchor.quote ?? "", reason: ""},
  });
  const replacement = useWatch({name: "replacement", control: form.control}).trim();
  const same = anchor.quote && anchor.quote.replace(/\s+/g, " ") === replacement.replace(/\s+/g, " ");
  const pending = busy || form.formState.isSubmitting;
  useLayoutEffect(() => {
    // Không cuộn trang lần hai khi đưa con trỏ vào nội dung được đánh dấu.
    form.setFocus("replacement");
  }, [form]);

  return <Form {...form}>
    <form className="space-y-3" noValidate onSubmit={form.handleSubmit(async data => {
      if (pending) return;
      if (same) {
        form.setError("replacement", {message: "Hãy chỉnh sửa nội dung trước khi gửi."}, {shouldFocus: true});
        return;
      }
      if (await onSuggest(anchor, data.replacement, data.reason)) onClose();
    })}>
      <FormField control={form.control} name="replacement" render={({field}) => <FormItem className="gap-1">
        <FormLabel required>{anchor.quote ? "Viết lại câu được đánh dấu" : "Nội dung đề xuất cho vùng đã khoanh"}</FormLabel>
        <FormControl><Textarea {...field} readOnly={pending} maxLength={3000} rows={3} aria-required
          className="max-h-56 bg-background font-serif md:text-lg" /></FormControl>
        <FormMessage />
      </FormItem>} />
      {anchor.quote && replacement && !same && <div>
        <p className="text-xs text-muted-foreground">Xem trước thay đổi</p>
        <p className="font-serif text-lg leading-relaxed"><ContractSuggestionDiff quote={anchor.quote} replacement={replacement} /></p>
      </div>}
      <FormField control={form.control} name="reason" render={({field}) => <FormItem className="gap-1">
        <FormLabel>Lý do đề xuất <span className="font-normal text-muted-foreground">(nếu có)</span></FormLabel>
        <FormControl><Textarea {...field} readOnly={pending} maxLength={3000} rows={2} className="bg-background" /></FormControl>
        <FormMessage />
      </FormItem>} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="min-h-10" tone="info" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}Gửi đề xuất
        </Button>
        <Button type="button" className="min-h-10" variant="outline" disabled={pending} onClick={onClose}>Hủy</Button>
        <FormRequiredHint />
      </div>
    </form>
  </Form>;
}
