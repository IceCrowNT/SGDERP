"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, Download, FileCheck2, Minus, Plus, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Skeleton } from "@/components/ui/skeleton";
import type { ContractArchive, ContractDetailData } from "@/lib/contract";
import type { ContractRect } from "@/lib/contract-compare-types";
import { openPdfDocument } from "@/lib/shared/pdf-viewer";
import { cn } from "@/lib/utils";
import { formatContractDate, pageReviewItems } from "./contract-view";

type Props = {
  id: number;
  prints: NonNullable<ContractDetailData["signing"]>["files"];
  scan: NonNullable<ContractArchive["scan"]>;
  report: NonNullable<ContractArchive["report"]>;
};

export function ContractComparison({id, prints, scan, report}: Props) {
  // Giữ cả những trang không có cảnh báo để Kế toán đối chiếu toàn bộ giấy.
  const rows = report.pages.flatMap(page => {
    const index = prints.findIndex(print => print.id === page.printId);
    const print = prints[index];
    const label = !page.printPage ? "Bản quét · Trang " + page.scanPage
      : (index > 0 ? "Đính kèm " + index : "Hợp đồng") + " · Trang " + page.printPage;
    return (page.issues.length ? pageReviewItems(page.issues) : [null]).map(issue => ({page, print, label, issue}));
  });
  const [selected, select] = useState(() => {
    const priority = rows.findIndex(row => row.page.priority && row.issue && row.issue.kind !== "signature");
    if (priority >= 0) return priority;
    const first = rows.findIndex(row => row.issue && row.issue.kind !== "signature");
    return first < 0 ? Math.max(0, rows.findIndex(row => row.page.priority || row.issue)) : first;
  });
  const [zoom, setZoom] = useState(100);
  const workspace = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const section = workspace.current;
    if (!section) return;
    // Khi có hai thẻ, cuộn cả trang trước để không làm lệch vùng đối chiếu đang chọn.
    const liftCards = (event: WheelEvent) => {
      if (!event.cancelable || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.deltaY <= Math.abs(event.deltaX) || !list.current?.offsetWidth) return;
      const gap = section.getBoundingClientRect().top - parseFloat(getComputedStyle(section).scrollMarginTop);
      if (gap < 1) return;
      const delta = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? Math.max(1, event.deltaY) : gap;
      event.preventDefault();
      window.scrollBy({ top: Math.min(delta, gap), behavior: "instant" });
    };
    section.addEventListener("wheel", liftCards, { passive: false });
    return () => section.removeEventListener("wheel", liftCards);
  }, []);
  useEffect(() => {
    const pane = list.current;
    const item = pane?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!pane || !item) return;
    const top = item.offsetTop - pane.scrollTop;
    if (top < 0 || top + item.offsetHeight > pane.clientHeight) pane.scrollTop = item.offsetTop - 4;
  }, [selected]);
  if (!rows.length) return <p role="alert">Báo cáo chưa có trang nào để đối chiếu.</p>;
  const {page, issue, print} = rows[selected];
  const changes = rows.filter(row => row.issue && row.issue.kind !== "signature").length;
  const summary = changes ? changes + " điểm cần kiểm tra" : "Chưa thấy sai khác trong phần đọc được";
  const before = issue && (issue.before || issue.after) ? issue.before || "Không có trích đoạn tương ứng." : undefined;
  const after = issue && (issue.before || issue.after) ? issue.after || "Không có trích đoạn tương ứng." : undefined;
  const matched = report.pages.some(p => p.issues.some(i => i.kind === "missing" || i.kind === "extra"))
    ? "Đã ghép trang · Chưa so nội dung" : "Chưa thấy sai khác";
  const label = issue ? [issue.label, issue.clause].filter(Boolean).join(" · ") : matched;
  // Trừ khoảng ghim của trình đọc và đệm đáy AppContent. Nút về đầu trang không làm tăng khoảng cuộn.
  return <section ref={workspace} aria-label="Báo cáo đối chiếu"
    className="grid min-w-0 gap-3 text-sm [--reader-top:4.5rem] scroll-mt-[var(--reader-top)] @min-[65rem]:mb-0 @min-[65rem]:h-[max(25rem,100dvh-var(--reader-top)-1.5rem)] @min-[65rem]:grid-cols-[16rem_minmax(0,1fr)] @min-[65rem]:grid-rows-[minmax(0,1fr)]">
    <Card className="hidden min-h-0 min-w-0 gap-0 overflow-hidden py-0 shadow-none @min-[65rem]:flex">
      <h2 className="px-3 pt-3 font-semibold">Kết quả theo trang</h2>
      <p className="px-3 pt-1 pb-2 text-muted-foreground">{summary}</p>
      <div className="relative min-h-0 flex-1 space-y-1 overflow-y-auto border-t p-1.5" ref={list}>
        {rows.map(({page, label, issue}, i) => <Button key={i} type="button" aria-pressed={selected === i}
          variant={selected === i ? "secondary" : "ghost"} tone={selected === i ? "info" : "neutral"}
          onClick={() => select(i)} className="h-auto min-h-10 w-full flex-col items-start gap-1 px-2.5 py-2 text-left whitespace-normal">
          <span className="font-semibold">{label}</span>
          <span className={cn("text-xs", issue && issue.kind !== "signature" ? "text-warning-ink" : "font-normal text-muted-foreground")}>
            {issue ? issue.label : matched}{page.priority && " · AI ưu tiên"}
          </span>
          {issue?.clause && <span className="line-clamp-2 text-xs font-normal">{issue.clause}</span>}
        </Button>)}
      </div>
    </Card>
    <Card className="min-h-0 min-w-0 gap-0 overflow-hidden py-0 shadow-none">
      <div className="mx-2 mt-2 space-y-1 @min-[65rem]:hidden">
        <h2 className="font-semibold">Kết quả theo trang · {summary}</h2>
        <SearchableSelect value={String(selected)} label="Chọn mục đối chiếu" searchPlaceholder="Tìm trang, điều khoản…"
          onValueChange={value => select(Number(value))} options={rows.map(({page, issue, label}, i) => ({
            value:String(i), label:label + (page.priority ? " · AI ưu tiên" : ""),
            description:issue ? [issue.label,issue.clause].filter(Boolean).join(" · ") : matched,
          }))} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 border-b px-2 py-1">
        <div className="flex items-center gap-1 tabular-nums">
          <Button variant="ghost" size="icon-lg" aria-label="Mục đối chiếu trước" disabled={!selected} onClick={() => select(selected - 1)}><ChevronLeft aria-hidden /></Button>
          {selected + 1} / {rows.length}
          <Button variant="ghost" size="icon-lg" aria-label="Mục đối chiếu sau" disabled={selected === rows.length - 1} onClick={() => select(selected + 1)}><ChevronRight aria-hidden /></Button>
        </div>
        <p className="sr-only @min-[65rem]:not-sr-only @min-[65rem]:min-w-0 @min-[65rem]:flex-1 @min-[65rem]:font-medium" aria-live="polite">
          {label}{page.priority && <span className="ml-2 text-xs text-transfer-ink">AI ưu tiên kiểm tra</span>}
        </p>
        <div className="flex items-center tabular-nums">
          <Button variant="ghost" size="icon-lg" aria-label="Thu nhỏ hai bản" disabled={zoom <= 100} onClick={() => setZoom(zoom - 25)}><Minus aria-hidden /></Button>
          {zoom}%
          <Button variant="ghost" size="icon-lg" aria-label="Phóng to hai bản" disabled={zoom >= 250} onClick={() => setZoom(zoom + 25)}><Plus aria-hidden /></Button>
        </div>
      </div>
      {(before || after) && <dl className="grid grid-cols-2 divide-x border-b @min-[42rem]:hidden">
        <div className="max-h-32 overflow-y-auto bg-status-progress-soft p-2 text-transfer-ink">
          <dt className="text-xs">Bản ký nháy</dt><dd className="font-semibold">{before}</dd>
        </div>
        <div className="max-h-32 overflow-y-auto bg-warning/10 p-2 text-warning-ink">
          <dt className="text-xs">Bản quét</dt><dd className="font-semibold">{after}</dd>
        </div>
      </dl>}
      <div className="grid divide-y @min-[42rem]:grid-cols-2 @min-[42rem]:divide-x @min-[42rem]:divide-y-0 @min-[65rem]:min-h-0 @min-[65rem]:flex-1 @min-[65rem]:grid-rows-[minmax(0,1fr)]">
        <Source id={id} file={print} page={page.printPage} excerpt={before} rect={issue?.printRect} zoom={zoom} />
        <Source id={id} file={scan} page={page.scanPage} excerpt={after} rect={issue?.scanRect} zoom={zoom} scanned />
      </div>
      <p className="border-t px-3 py-2 text-xs text-muted-foreground">
        {scan.uploadedBy} nhập bản quét · {formatContractDate(scan.createdAt, true)}. Cần kiểm tra trực tiếp chữ ký và con dấu.
      </p>
    </Card>
  </section>;
}

type PageProps = { page: number; zoom: number; rect?: ContractRect | null };
function Source({id, file, page, excerpt, rect, zoom, scanned}: Omit<PageProps,"page"> & {
  id:number; file?:{id:number;name:string}; page:number|null; excerpt?:string; scanned?:boolean;
}) {
  const title = scanned ? "Bản quét" : "Bản ký nháy";
  const Icon = scanned ? ScanLine : FileCheck2;
  const url = file && `/api/contracts/${id}/files/${file.id}?preview=1`;
  return <div className="flex min-h-0 min-w-0 flex-col">
    <div className="flex items-center justify-between gap-1 px-3 py-1.5">
      <div className="min-w-0">
        <h3 className="flex items-center gap-1.5 font-semibold"><Icon aria-hidden className="size-4 shrink-0" />{title}{page && " · Trang " + page}</h3>
        {file && <p className="truncate text-xs text-muted-foreground" title={file.name}>{file.name}</p>}
      </div>
      {file && url && <Button asChild variant="ghost" tone="info" size="icon-lg">
        <a aria-label={"Tải " + title.toLocaleLowerCase("vi")} href={url} download={file.name}><Download aria-hidden /></a>
      </Button>}
    </div>
    {excerpt && <p className={cn("hidden max-h-36 overflow-y-auto px-3 py-2 font-medium whitespace-pre-wrap @min-[42rem]:block",
      scanned ? "bg-warning/10 text-warning-ink" : "bg-status-progress-soft text-transfer-ink")}>{excerpt}</p>}
    {url && page ? <PdfSource key={url} url={url} page={page} rect={rect} zoom={zoom} scanned={scanned} />
      : <p className="grid flex-1 place-items-center bg-muted/40 p-6 text-muted-foreground">
        {page ? "Không tìm thấy tệp đối chiếu." : "Không có trang tương ứng."}
      </p>}
  </div>;
}

// Mỗi bên chỉ mở một tài liệu, giữ lại khi đổi trang. Đổi tệp thì hủy tài liệu cũ.
function PdfSource({url, ...props}: PageProps & {url:string; scanned?:boolean}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    let task: ReturnType<typeof openPdfDocument> | undefined;
    import("pdfjs-dist").then(async lib => {
      if (!active) return;
      task = openPdfDocument(lib, url);
      const doc = await task.promise;
      if (active) setPdf(doc);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; void task?.destroy(); };
  }, [url, attempt]);
  if (failed) return <p className="p-3" role="alert">Không mở được PDF.
    <Button variant="link" tone="info" className="min-h-10" onClick={() => {setFailed(false); retry(attempt + 1);}}>Thử lại</Button>
  </p>;
  if (!pdf) return <Skeleton className="h-60" role="status"><span className="sr-only">Đang mở PDF…</span></Skeleton>;
  return <PageCanvas key={props.page} {...props} pdf={pdf} />;
}

function PageCanvas({pdf, page, zoom, rect, scanned}: PageProps & {pdf:PDFDocumentProxy; scanned?:boolean}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    let active = true;
    let render: RenderTask | undefined;
    pdf.getPage(page).then(async source => {
      const canvas = ref.current;
      if (!active || !canvas) return;
      const size = source.getViewport({scale:1});
      const viewport = source.getViewport({scale: 2400 / Math.max(size.width, size.height)});
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      render = source.render({canvas, viewport});
      await render.promise;
      if (active) setState("ready");
    }).catch(() => { if (active) setState("error"); });
    return () => { active = false; render?.cancel(); };
  }, [pdf, page]);
  useEffect(() => {
    const area = pane.current;
    if (!area || state !== "ready") return;
    // Mỗi bản có thể có khổ giấy và vị trí đoạn khác nhau.
    const observer = new ResizeObserver(() => {
      area.scrollTop = rect ? area.scrollHeight * (rect.y + rect.height / 2) - area.clientHeight / 2 : 0;
      area.scrollLeft = rect ? area.scrollWidth * (rect.x + rect.width / 2) - area.clientWidth / 2 : 0;
    });
    observer.observe(area);
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [state, zoom, rect]);
  if (state === "error") return <p role="alert" className="p-3">Không đọc được trang {page}. Hãy tải tệp để kiểm tra.</p>;
  return <div ref={pane} tabIndex={0} role="region" aria-label={(scanned ? "Bản quét" : "Bản ký nháy") + " · Trang " + page}
    className="min-h-0 flex-1 overflow-auto border-t bg-muted/50 focus-visible:outline-ring @max-[65rem]:max-h-[50dvh]">
    {state === "loading" && <Skeleton className="h-60" role="status"><span className="sr-only">Đang mở trang {page}…</span></Skeleton>}
    <div hidden={state !== "ready"} className="relative" style={{width: zoom + "%"}}>
      <canvas ref={ref} aria-label={"Trang " + page} className="block w-full" />
      {rect && <span aria-hidden className={cn("pointer-events-none absolute rounded-sm ring-2 ring-offset-1",
        scanned ? "bg-warning/15 ring-warning" : "bg-transfer/15 ring-transfer")}
        style={{left: rect.x * 100 + "%", top: rect.y * 100 + "%", width: rect.width * 100 + "%", height: rect.height * 100 + "%"}} />}
    </div>
  </div>;
}
