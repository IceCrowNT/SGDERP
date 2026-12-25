import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronUp, Scan } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ContractComment, NegotiationChanges, NegotiationEdit } from "@/lib/contract";
import { cn } from "@/lib/utils";
import { formatContractDate, negotiationNotice } from "./contract-view";
import type { ChangeGroup, ChangeOrigin } from "./contract-change-groups";

export type ChangeAction = "view" | "original";
type ChangesProps = Pick<Partial<NegotiationChanges>, "edits" | "source" | "status"> & {
  title?: string;
  busy: boolean;
  activeId?: string;
  onCollapse?: () => void;
  original: boolean;
  onLocate: (edit: NegotiationEdit, action: ChangeAction) => void;
};

function ChangeText({edit, labels = false}: {edit:NegotiationEdit; labels?:boolean}) {
  return <span className={cn("grid min-w-0 gap-x-4 gap-y-1 whitespace-pre-wrap", labels && "grid-cols-[auto_minmax(0,1fr)]")}>
    {labels && <span className="font-medium">Trước</span>}
    {edit.anchor.quote ? <del className={cn("text-negative-ink", !labels && "line-clamp-2")}>{edit.anchor.quote}</del>
      : labels && <span className="text-muted-foreground">Chưa có</span>}
    {labels && <span className="font-medium">Sau</span>}
    {edit.replacement ? <ins className={cn("font-medium text-positive-ink underline-offset-2", !labels && "line-clamp-2")}>{edit.replacement}</ins>
      : labels && <span className="text-muted-foreground">Đã xóa</span>}
  </span>;
}

export function InlineNegotiationChange({title = "Thay đổi sau thương thảo", edit, onClose}: {title?:string; edit: NegotiationEdit; onClose: () => void}) {
  return <section aria-label={"So sánh " + title[0].toLowerCase() + title.slice(1)}
    className="sticky left-0 w-[100cqi] px-1 py-2 text-sm text-foreground @md:px-5 @2xl:px-[6cqi]">
    <div className="overflow-hidden rounded-lg border border-transfer-ink/30 bg-status-progress-soft/45 shadow-xs dark:bg-card">
      <div className="flex items-center justify-between gap-1 bg-status-progress-soft px-3 py-1 text-transfer-ink">
        <h3 className="font-semibold">{title}</h3>
        <Button variant="ghost" tone="info" size="icon-lg" aria-label="Thu gọn thay đổi" aria-expanded onClick={onClose}>
          <ChevronUp aria-hidden />
        </Button>
      </div>
      <div className="max-h-[min(38dvh,24rem)] overflow-y-auto p-3 [overflow-wrap:anywhere] @md:p-4">
        <ChangeText edit={edit} labels />
      </div>
    </div>
  </section>;
}

function changeLabel(edit: NegotiationEdit) {
  // Chỉ dùng phần ngắn sát vị trí sửa, không suy diễn tiêu đề điều khoản.
  const prefix = edit.context?.prefix.trim().replace(/[:–-]$/, "").trim().split(/[.;!?\n]/).at(-1)?.trim();
  const pages = edit.after?.map(a => a.page);
  const page = pages?.length ? "Trang " + (pages.length > 1 ? pages[0] + "–" + pages.at(-1) : pages[0]) : "Chưa xác định trang";
  const location = edit.replacement || pages?.length ? page
    : edit.anchor.rects.length ? "Bản gốc trang " + edit.anchor.page : "Chưa xác định trang gốc";
  const operation = !edit.replacement ? "Đã xóa" : !edit.anchor.quote ? "Thêm mới" : undefined;
  return [operation, location, prefix && prefix.length <= 42 ? prefix : undefined].filter(Boolean).join(" · ");
}

function readingOrder(a: NegotiationEdit, b: NegotiationEdit) {
  const first = a.after?.[0], second = b.after?.[0];
  if (!first?.rects.length || !second?.rects.length)
    return Number(!!second?.rects.length) - Number(!!first?.rects.length);
  return first.page - second.page || first.rects[0].y - second.rects[0].y || first.rects[0].x - second.rects[0].x;
}

function ChangeSummary({title, edit, selected, busy, onView, onCollapse}: {
  title:string; edit:NegotiationEdit; selected:boolean; busy:boolean; onView:()=>void; onCollapse?:()=>void;
}) {
  const summary = useRef<HTMLButtonElement>(null);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const node = summary.current;
    if (!node) return;
    const lines = Array.from(node.querySelectorAll<HTMLElement>("del,ins,[data-reason]"));
    const observer = new ResizeObserver(() => setClipped(lines.some(el => el.scrollHeight > el.clientHeight + 1)));
    lines.forEach(line => observer.observe(line));
    return () => observer.disconnect();
  }, [edit.anchor.quote, edit.replacement, edit.reason]);
  return <>
    <button ref={summary} type="button" disabled={busy} aria-pressed={selected}
      aria-expanded={edit.after?.length ? !!onCollapse : undefined}
      className="block w-full cursor-pointer space-y-1 rounded-lg p-2.5 text-left focus-visible:outline-ring disabled:cursor-wait"
      onClick={onCollapse ?? onView}>
      <span className={cn("block font-semibold", selected && "text-transfer-ink")}>{changeLabel(edit)}</span>
      <ChangeText edit={edit} />
      {edit.reason && <span data-reason className="line-clamp-2 whitespace-pre-wrap text-muted-foreground">{edit.reason}</span>}
    </button>
    {clipped && <Dialog>
      <DialogTrigger asChild>
        <Button variant="link" tone="info" size="sm" className="mb-1 max-md:min-h-10">Xem đầy đủ</Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85dvh] flex-col p-4 sm:max-w-2xl sm:p-6">
        <DialogHeader className="pr-7 text-left [overflow-wrap:anywhere]">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{changeLabel(edit)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 overflow-y-auto text-sm [overflow-wrap:anywhere]">
          <ChangeText edit={edit} labels />
          {edit.reason && <p className="whitespace-pre-wrap"><strong>Lý do chỉnh sửa</strong> · {edit.reason}</p>}
        </div>
      </DialogContent>
    </Dialog>}
  </>;
}

export function ContractNegotiationChanges(props: ChangesProps) {
  const {title = "Thay đổi sau thương thảo", edits:items, source, busy, activeId, original, onLocate} = props;
  // Giữ thứ tự trong Word để những đoạn đã xóa, không còn tọa độ mới, vẫn nằm đúng giữa các thay đổi.
  const edits = useMemo(() => source === "word" ? items : items && [...items].sort(readingOrder), [items, source]);
  const notice = negotiationNotice(props);
  const active = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const index = edits?.findIndex(e => e.id === activeId) ?? -1;
  useEffect(() => {
    const card = active.current;
    const panel = card?.closest<HTMLElement>('[role="tabpanel"]');
    if (!card || !panel || !toolbar.current) return;
    const box = card.getBoundingClientRect();
    const top = toolbar.current.getBoundingClientRect().bottom;
    const bottom = panel.getBoundingClientRect().bottom;
    if (box.top < top || box.height > bottom - top) panel.scrollTop += box.top - top;
    else if (box.bottom > bottom) panel.scrollTop += box.bottom - bottom + 4;
  }, [index, original]);

  if (!edits?.length) return <div className="space-y-2 text-sm">
    {props.title && <h2 className="font-semibold">{title}</h2>}
    <p role="status" className="text-muted-foreground">{notice}</p>
  </div>;
  return <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
    <div ref={toolbar} className="sticky -top-3 z-10 -mt-2 flex flex-wrap items-center justify-between gap-x-1 bg-card pt-1">
      <h2 className="font-semibold">{title}</h2>
      <div className="ml-auto flex items-center">
        <Button variant="ghost" size="icon-lg" disabled={busy || index <= 0} aria-label="Thay đổi trước"
          onClick={() => onLocate(edits[index-1], "view")}><ChevronLeft aria-hidden /></Button>
        <span aria-live="polite" className="tabular-nums">{index < 0 ? edits.length + " thay đổi" : (index+1) + " / " + edits.length}</span>
        <Button variant="ghost" size="icon-lg" disabled={busy || index === edits.length-1} aria-label="Thay đổi tiếp theo"
          onClick={() => onLocate(edits[index+1], "view")}><ChevronRight aria-hidden /></Button>
      </div>
    </div>
    {notice && <p role="status" className="text-warning-ink">{notice}</p>}
    {edits.map(edit => {
      const selected = edit.id === activeId;
      return <article key={edit.id} ref={selected ? active : undefined} className={cn("rounded-lg border",
        selected ? "border-transfer-ink bg-status-progress-soft/65" : "bg-card hover:border-transfer-ink/60")}>
        <ChangeSummary title={title} edit={edit} selected={selected} busy={busy}
          onCollapse={selected ? props.onCollapse : undefined} onView={() => onLocate(edit, "view")} />
        {selected && (original ? !edit.anchor.rects.length : !!edit.replacement && !edit.after?.length) && <p role="status" className="px-2.5 pb-2 text-muted-foreground">
          {original && !edit.anchor.quote ? "Bản gốc chưa có nội dung này."
            : "Chưa xác định được vị trí trên bản này."}
        </p>}
        {selected && <Button variant="ghost" tone="info" size="sm" className="mb-1 ml-1 max-md:min-h-10" disabled={busy}
          onClick={() => onLocate(edit, original ? "view" : "original")}>
          <Scan aria-hidden />{original ? "Về bản mới" : "Xem bản gốc"}
        </Button>}
      </article>;
    })}
  </div>;
}

type HistoryProps = {
  groups:ChangeGroup[];
  busy:boolean;
  current?:NegotiationChanges;
  activeId?:string;
  commentId?:number;
  original:boolean;
  onCollapse?:()=>void;
  onLocate:(edit:NegotiationEdit, action:ChangeAction, origin:ChangeOrigin)=>void;
  onNote:(note:ContractComment)=>void;
};

export function ContractChangeHistory(props: HistoryProps) {
  const {groups, current, busy, commentId} = props;
  const [open, setOpen] = useState(() => new Set([
    groups.find(group => current && group.origin?.changes === current)?.key ??
      groups.find(group => group.notes.some(note => note.id === commentId))?.key ?? groups[0]?.key,
  ]));
  return <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
    {groups.map(group => {
      const {origin, notes, key} = group;
      const expanded = open.has(key);
      const count = origin?.changes.edits.length ?? 0;
      const word = origin?.changes.source === "word";
      const active = current && origin?.changes === current;
      return <section key={key} className="rounded-lg border">
        <button type="button" aria-expanded={expanded}
          onClick={() => setOpen(previous => {
            const next = new Set(previous);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
          })}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg p-2.5 text-left hover:bg-muted/60 focus-visible:outline-ring aria-expanded:bg-status-progress-soft/60">
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block font-semibold">{group.role} · {group.author}</span>
            <span className="block text-xs text-muted-foreground">
              {group.round != null && "Đợt " + group.round + " · "}{formatContractDate(group.time,true)}
            </span>
            <span className="block text-xs text-transfer-ink">
              {[word && (origin.changes.status === "unavailable" ? "Word chưa đối chiếu" : "Word · " + count),
                (notes.length || (origin && !word)) && "ERP · " + (notes.length + (word ? 0 : count)),
                origin?.kind === "draft" && "Chưa trình"].filter(Boolean).join("   /   ")}
            </span>
          </span>
          <span className="font-semibold tabular-nums">{count + notes.length || null}</span>
          <ChevronUp aria-hidden className={cn("size-4 shrink-0", !expanded && "rotate-180")} />
        </button>
        {expanded && <div className="space-y-2 p-2">
          {origin && <ContractNegotiationChanges {...origin.changes} busy={busy}
            title={origin.kind === "legal" ? "Thay đổi của " + group.role : "Thay đổi sau thương thảo"}
            activeId={active ? props.activeId : undefined} original={!!active && props.original}
            onCollapse={active ? props.onCollapse : undefined}
            onLocate={(edit,action) => props.onLocate(edit,action,origin)} />}
          {notes.map(note => {
            const edit = note.suggestion!;
            const selected = commentId === note.id;
            return <button key={note.id} type="button" disabled={busy} aria-pressed={selected}
              className="block w-full cursor-pointer space-y-1 rounded-lg border p-2.5 text-left hover:border-transfer-ink/60 focus-visible:outline-ring aria-pressed:border-transfer-ink aria-pressed:bg-status-progress-soft/60"
              onClick={() => props.onNote(note)}>
              <span className="block text-xs font-medium text-muted-foreground">ERP · Trang {note.anchor?.page} · {edit.status === "accepted"
                ? "Đã áp dụng" : edit.status === "kept" ? "Giữ nguyên" : edit.status === "agreed" ? "Đã đồng ý" : "Đề xuất"}</span>
              <del className="line-clamp-2 whitespace-pre-wrap text-negative-ink">{note.anchor?.quote}</del>
              <ins className="line-clamp-2 whitespace-pre-wrap font-medium text-positive-ink underline-offset-2">{edit.replacement}</ins>
            </button>;
          })}
        </div>}
      </section>;
    })}
  </div>;
}
