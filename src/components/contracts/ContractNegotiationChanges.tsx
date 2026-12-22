import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronUp, Scan } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { NegotiationChanges, NegotiationEdit } from "@/lib/contract";
import { cn } from "@/lib/utils";
import { negotiationNotice } from "./contract-view";

export type ChangeAction = "view" | "original";
type ChangesProps = Pick<Partial<NegotiationChanges>, "edits" | "source" | "status"> & {
  busy: boolean;
  activeId?: string;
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

export function InlineNegotiationChange({edit, onClose}: {edit: NegotiationEdit; onClose: () => void}) {
  return <section aria-label="So sánh thay đổi sau thương thảo"
    className="sticky left-0 w-[100cqi] px-1 py-2 text-sm text-foreground @md:px-5 @2xl:px-[6cqi]">
    <div className="overflow-hidden rounded-lg border border-transfer-ink/30 bg-status-progress-soft/45 shadow-xs dark:bg-card">
      <div className="flex items-center justify-between gap-1 bg-status-progress-soft px-3 py-1 text-transfer-ink">
        <h3 className="font-semibold">Thay đổi sau thương thảo</h3>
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

function ChangeSummary({edit, selected, busy, onView}: {
  edit:NegotiationEdit; selected:boolean; busy:boolean; onView:()=>void;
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
      className="block w-full cursor-pointer space-y-1 rounded-lg p-2.5 text-left focus-visible:outline-ring disabled:cursor-wait"
      onClick={onView}>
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
          <DialogTitle>Thay đổi sau thương thảo</DialogTitle>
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
  const {edits:items, source, busy, activeId, original, onLocate} = props;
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

  if (!edits?.length) return <p role="status" className="text-sm text-muted-foreground">{notice}</p>;
  return <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
    <div ref={toolbar} className="sticky -top-3 z-10 -mt-2 flex flex-wrap items-center justify-between gap-x-1 bg-card pt-1">
      <h2 className="font-semibold">Thay đổi sau thương thảo</h2>
      <div className="ml-auto flex items-center">
        <Button variant="ghost" size="icon-lg" disabled={busy || index <= 0} aria-label="Thay đổi trước"
          onClick={() => onLocate(edits[index-1], "view")}><ChevronLeft aria-hidden /></Button>
        <span aria-live="polite" className="tabular-nums">{index < 0 ? "–" : index+1} / {edits.length}</span>
        <Button variant="ghost" size="icon-lg" disabled={busy || index === edits.length-1} aria-label="Thay đổi tiếp theo"
          onClick={() => onLocate(edits[index+1], "view")}><ChevronRight aria-hidden /></Button>
      </div>
    </div>
    {notice && <p role="status" className="text-warning-ink">{notice}</p>}
    {edits.map(edit => {
      const selected = edit.id === activeId;
      return <article key={edit.id} ref={selected ? active : undefined} className={cn("rounded-lg border",
        selected ? "border-transfer-ink bg-status-progress-soft/65" : "bg-card hover:border-transfer-ink/60")}>
        <ChangeSummary edit={edit} selected={selected} busy={busy} onView={() => onLocate(edit, "view")} />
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
