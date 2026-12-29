"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronDown, ChevronLeft, ChevronRight, Download, Eye, FileCheck2, FileText, Info, Minus, Plus, ScanLine, Signature, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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

const sections = [
  {key:"change", name:"Có thay đổi", Icon:TriangleAlert, tone:"danger"},
  {key:"unclear", name:"Mờ hoặc không rõ", Icon:Eye, tone:"warning"},
  {key:"recognition", name:"Nghi lỗi nhận dạng", Icon:FileText, tone:"info"},
  {key:"signature", name:"Chữ ký và con dấu", Icon:Signature, tone:"neutral"},
  {key:"matched", name:"Trang không có cảnh báo", Icon:FileCheck2, tone:"neutral"},
] as const;
type Group = typeof sections[number]["key"];
const colors = {
  change: { badge:"bg-negative", strip:"bg-negative/10", ink:"text-negative-ink" },
  unclear: { badge:"bg-warning", strip:"bg-warning/10", ink:"text-warning-ink" },
  recognition: { badge:"bg-transfer", strip:"bg-transfer/10", ink:"text-transfer-ink" },
};

function reviewList(prints: Props["prints"], report: Props["report"]) {
  const pairs = report.pages.filter(p => p.printPage && p.scanPage).length;
  const expected = report.pages.filter(p => p.printPage).length;
  const matched = report.method === "structure" || pairs !== report.pages.length
    ? "Đã ghép trang · Chưa so nội dung" : "Chưa thấy sai khác";
  const rows = report.pages.flatMap(page => {
    const index = prints.findIndex(print => print.id === page.printId);
    const print = prints[index];
    const location = !page.printPage ? "Bản quét · Trang " + page.scanPage
      : (index > 0 ? "Đính kèm " + index + " · " : "") + "Trang " + page.printPage;
    return (page.issues.length ? pageReviewItems(page.issues) : [null]).map(issue => {
      const clause = issue?.clause.trim();
      const position = clause && clause !== issue?.title && clause !== "Nội dung trang"
        ? location + " · " + clause : location;
      return { page, print, issue, position, title:issue?.title ?? matched, group:issue?.group ?? "matched" as const };
    });
  });
  // Cùng điểm giữ thứ tự tài liệu. Chữ ký và trang khớp có bộ đếm riêng.
  rows.sort((a,b) => (b.issue?.score ?? -1) - (a.issue?.score ?? -1));
  const groups = sections.map(section => ({ ...section, items:rows.flatMap((row,i) => row.group === section.key ? [i] : []) }));
  const count = rows.filter(row => row.issue?.score).length;
  const summary = (count ? count + " mục cần kiểm tra" : "Chưa thấy sai khác trong phần đọc được")
    + " · " + pairs + "/" + expected + " trang";
  return { rows, groups, count, summary };
}

function Score({group, score}: {group:Group; score:number}) {
  if (group === "signature" || group === "matched") return null;
  return <span className={cn("inline-flex min-w-10 shrink-0 justify-center rounded-md px-1.5 py-1 font-semibold text-on-action tabular-nums", colors[group].badge)}>
    <span className="sr-only">Ưu tiên </span>{score}
  </span>;
}

export function ContractComparison({id, prints, scan, report}: Props) {
  const {rows, groups, count, summary} = useMemo(() => reviewList(prints, report), [prints, report]);
  const [selected, setSelected] = useState(0);
  const [opened, setOpened] = useState(() => ({
    change:true, unclear:true, recognition:rows[0]?.group === "recognition",
    signature:!count, matched:!count,
  }));
  const controls = useId();
  function select(i:number) {
    setSelected(i);
    setOpened(current => ({...current, [rows[i].group]:true}));
  }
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
  const {page, issue, print, title, position, group} = rows[selected];
  const priority = group === "signature" || group === "matched" ? null : colors[group];
  const others = groups.find(section => section.key === group)!.items;
  const total = priority ? count : others.length;
  const offset = priority ? selected : others.indexOf(selected);
  const before = issue && (issue.before || issue.after) ? issue.before || "Không có trích đoạn tương ứng." : undefined;
  const after = issue && (issue.before || issue.after) ? issue.after || "Không có trích đoạn tương ứng." : undefined;
  // Trừ khoảng ghim của trình đọc và đệm đáy AppContent.
  return <section ref={workspace} aria-label="Báo cáo đối chiếu"
    className="grid min-w-0 gap-3 text-sm [--reader-top:4.5rem] scroll-mt-[var(--reader-top)] @min-[65rem]:mb-0 @min-[65rem]:h-[max(31rem,100dvh-var(--reader-top)-1.5rem)] @min-[65rem]:grid-cols-[clamp(18rem,25%,22rem)_minmax(0,1fr)] @min-[65rem]:grid-rows-[minmax(0,1fr)]">
    <Card className="hidden min-h-0 min-w-0 gap-0 overflow-hidden py-0 shadow-none @min-[65rem]:flex">
      <h2 className="px-3 pt-3 text-lg font-semibold">Kết quả đối chiếu</h2>
      <p className="px-3 pt-1 pb-2 text-muted-foreground">{summary}</p>
      <div className="relative min-h-0 flex-1 space-y-3 overflow-y-auto p-2" ref={list}>
        {groups.map(({key, name, Icon, tone, items}) => {
          if (tone === "neutral" && !items.length) return null;
          const expanded = opened[key] && items.length > 0;
          const panel = controls + key;
          return <div key={key}>
            <h3>
              <Button type="button" variant="secondary" tone={tone} aria-expanded={expanded}
                aria-controls={panel} disabled={!items.length} onClick={() => setOpened(prev => ({...prev,[key]:!expanded}))}
                className="h-auto min-h-11 w-full justify-start gap-2 px-2 text-left font-semibold whitespace-normal disabled:opacity-100 has-[>svg]:px-2">
                <ChevronDown aria-hidden className={cn(!expanded && "-rotate-90", !items.length && "invisible")} />
                <Icon aria-hidden className="size-4.5" />{name}
                <span className="ml-auto tabular-nums">{items.length}</span>
              </Button>
            </h3>
            <div id={panel} hidden={!expanded} className="divide-y rounded-b-lg border border-t-0 p-1">
              {expanded && items.map(i => {
                const row = rows[i];
                return <Button key={i} type="button" aria-pressed={selected === i} variant="ghost" tone="info"
                  onClick={() => select(i)}
                  className="h-auto min-h-11 w-full justify-start gap-2.5 border border-transparent px-2 py-2.5 text-left whitespace-normal aria-pressed:border-transfer-ink aria-pressed:bg-status-progress-soft">
                  {row.issue && <Score group={key} score={row.issue.score} />}
                  <span className="min-w-0 text-foreground [overflow-wrap:anywhere]">
                    <span className="line-clamp-2 font-semibold">{row.title}</span>
                    <span className="mt-0.5 line-clamp-2 text-xs font-normal text-muted-foreground">{row.position}</span>
                  </span>
                </Button>;
              })}
            </div>
          </div>;
        })}
      </div>
      {count > 0 && <p className="px-3 py-2 text-xs text-muted-foreground">Điểm ưu tiên từ 1 đến 100</p>}
    </Card>
    <Card className="min-h-0 min-w-0 gap-0 overflow-hidden py-0 shadow-none">
      <div className="mx-2 mt-2 space-y-1 @min-[65rem]:hidden">
        <h2 className="font-semibold">Kết quả đối chiếu</h2>
        <p className="text-muted-foreground">{summary}</p>
        <SearchableSelect value={String(selected)} label="Chọn mục đối chiếu" searchPlaceholder="Tìm trang, điều khoản…"
          onValueChange={value => select(Number(value))} options={rows.map((row, i) => ({
            value:String(i), label:row.title,
            icon:row.issue && <Score group={row.group} score={row.issue.score} />,
            description:(row.issue?.score ? groups.find(g => g.key === row.group)!.name + " · " : "") + row.position,
          }))} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-2">
        <div className="flex items-center gap-2 font-medium tabular-nums">
          <Button variant="outline" size="icon-lg" aria-label="Mục đối chiếu trước" disabled={!offset} onClick={() => select(selected - 1)}><ChevronLeft aria-hidden /></Button>
          {offset + 1} / {total}
          <Button variant="outline" size="icon-lg" aria-label="Mục đối chiếu sau" disabled={offset === total - 1} onClick={() => select(selected + 1)}><ChevronRight aria-hidden /></Button>
        </div>
        <p className="sr-only @min-[65rem]:not-sr-only @min-[65rem]:mx-2 @min-[65rem]:min-w-0 @min-[65rem]:flex-1 @min-[65rem]:border-l @min-[65rem]:pl-4 [overflow-wrap:anywhere]" aria-live="polite">
          <span className="block text-base font-semibold">{title}</span>
          <span className="block text-muted-foreground">{position}</span>
        </p>
        <div className="flex items-center gap-2 tabular-nums">
          <Button variant="outline" size="icon-lg" aria-label="Thu nhỏ hai bản" disabled={zoom <= 100} onClick={() => setZoom(zoom - 25)}><Minus aria-hidden /></Button>
          {zoom}%
          <Button variant="outline" size="icon-lg" aria-label="Phóng to hai bản" disabled={zoom >= 250} onClick={() => setZoom(zoom + 25)}><Plus aria-hidden /></Button>
        </div>
      </div>
      {priority && issue && <div className={cn("mx-2 mb-2 rounded-lg px-3 py-2", priority.strip)}>
        <div className="flex flex-wrap items-center gap-x-4 text-base font-semibold tabular-nums @min-[65rem]:text-lg">
          <span className={priority.ink}>Ưu tiên {issue.score}/100</span>
          <div className="flex items-center @min-[42rem]:border-l @min-[42rem]:border-current/30 @min-[42rem]:pl-4">
            {issue.clause === "Mã QR hợp đồng" && issue.confidence == null ? "Kiểm tra mã QR"
              : report.method === "ocr" ? "OCR dự phòng" : report.method === "structure" ? "Kiểm tra bộ trang"
              : "Độ tin cậy AI " + (issue.confidence == null ? "chưa xác định" : issue.confidence + "%")}
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="icon-lg" aria-label="Giải thích điểm ưu tiên và độ tin cậy"><Info aria-hidden /></Button>
              </PopoverTrigger>
              <PopoverContent aria-label="Cách đọc kết quả" className="max-w-[min(20rem,calc(100vw-2rem))] space-y-2 p-3 text-sm">
                <p>Điểm ưu tiên càng cao, mục này càng cần kiểm tra trước.</p>
                <p>Độ tin cậy do AI tự đánh giá khi đối chiếu vùng ảnh. Những mục do ERP kiểm tra riêng có thể không có chỉ số này.</p>
              </PopoverContent>
            </Popover>
          </div>
        </div>
        <p className="[overflow-wrap:anywhere]">{issue.reason}</p>
      </div>}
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
