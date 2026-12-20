"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, ChevronUp, GitCompareArrows, Loader2, Reply, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import type { ContractAnchor, ContractComment } from "@/lib/contract";
import { contractSuggestionSchema } from "@/lib/validations/contract";
import { cn } from "@/lib/utils";
import { commentTone } from "./contract-view";

export type SuggestionActions = {
  canSuggest: boolean;
  busy: boolean;
  onSuggest: (anchor: ContractAnchor, replacement: string, reason: string) => Promise<boolean>;
  onReply: (id: number) => void;
};

// Tìm dãy từ chung dài nhất để giữ nguyên các cụm không đổi giữa nhiều chỗ sửa.
// Hai đầu vào giới hạn lần lượt 2.000 và 3.000 ký tự.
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

export function suggestionLabel(suggestion: NonNullable<ContractComment["suggestion"]>) {
  if (suggestion.mandatory || suggestion.status === "open") return "Chỉnh sửa";
  if (suggestion.status === "kept") return "Đã giữ nguyên";
  if (suggestion.status === "agreed" && !suggestion.inDraft) return "Đã ghi nhận";
  return "Đã áp dụng";
}

export function RequiredChange({comment, onOpen}: {comment: ContractComment; onOpen: () => void}) {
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
          <ContractSuggestionDiff quote={comment.anchor?.quote} replacement={suggestion.replacement} />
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
  comment?: ContractComment;
  canComment: boolean;
  onClose: () => void;
};

export function ContractInlineSuggestion(props: Props) {
  const {anchor, busy, comment, canComment, onClose, onReply} = props;
  const ref = useRef<HTMLElement>(null);
  const suggestion = comment?.suggestion;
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

  return <section ref={ref} aria-label={comment ? "So sánh nội dung chỉnh sửa" : "Viết chỉnh sửa"}
    className="sticky left-0 w-[100cqi] px-1 py-2 text-sm text-foreground @md:px-5 @2xl:px-[6cqi]">
    <div className={cn("space-y-2 rounded-lg border p-3 shadow-xs @md:p-4 dark:bg-card",
      tone === "warning" ? "border-warning-ink/35 bg-warning/5" : tone === "info" ? "border-transfer-ink/30 bg-status-progress-soft/45" : "bg-muted/40")}>
      <div className={cn("flex flex-wrap items-center justify-between gap-x-2",
        tone === "warning" ? "text-warning-ink" : tone === "info" && "text-transfer-ink")}>
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <GitCompareArrows className="size-4 shrink-0" aria-hidden />
          {comment ? "Chỉnh sửa" : "Viết chỉnh sửa"} · Trang {anchor.page}
        </h3>
        {comment && <Button size="sm" type="button" aria-expanded className="max-md:min-h-10" variant="ghost" tone={tone} onClick={onClose}>
          <ChevronUp aria-hidden />Thu gọn
        </Button>}
      </div>
      {comment && suggestion ? <>
        <p className="font-serif text-lg leading-relaxed"><ContractSuggestionDiff quote={anchor.quote} replacement={suggestion.replacement} /></p>
        <p className="text-muted-foreground"><span className="font-medium">{[comment.author, comment.role || suggestion.role].filter(Boolean).join(" · ")}</span>
          {comment.body && <span className="whitespace-pre-wrap"> · {comment.body}</span>}
        </p>
        {!suggestion.mandatory && suggestion.status !== "open" && <p role="status" className="font-medium text-positive-ink">
          {suggestionLabel(suggestion)}
        </p>}
        {canComment && <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className="min-h-10" variant="ghost" tone="info" disabled={busy}
            onClick={() => onReply(comment.id)}><Reply aria-hidden />Trả lời</Button>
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
        <FormLabel required>Viết lại câu được đánh dấu</FormLabel>
        <p className="text-xs text-muted-foreground">Khi người lập xác nhận, ERP sẽ áp dụng tất cả chỉnh sửa. Nếu chỉ muốn trao đổi, hãy dùng Ghi ý kiến.</p>
        <FormControl><Textarea {...field} readOnly={pending} maxLength={3000} rows={3} aria-required
          className="max-h-56 bg-background font-serif md:text-lg" /></FormControl>
        <FormMessage />
      </FormItem>} />
      {anchor.quote && replacement && !same && <div>
        <p className="text-xs text-muted-foreground">Xem trước thay đổi</p>
        <p className="font-serif text-lg leading-relaxed"><ContractSuggestionDiff quote={anchor.quote} replacement={replacement} /></p>
      </div>}
      <FormField control={form.control} name="reason" render={({field}) => <FormItem className="gap-1">
        <FormLabel>Lý do chỉnh sửa <span className="font-normal text-muted-foreground">(nếu có)</span></FormLabel>
        <FormControl><Textarea {...field} readOnly={pending} maxLength={3000} rows={2} className="bg-background" /></FormControl>
        <FormMessage />
      </FormItem>} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="min-h-10" tone="info" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}Ghi chỉnh sửa
        </Button>
        <Button type="button" className="min-h-10" variant="outline" disabled={pending} onClick={onClose}>Hủy</Button>
        <FormRequiredHint />
      </div>
    </form>
  </Form>;
}
