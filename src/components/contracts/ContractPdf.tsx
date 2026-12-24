"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { openPdfDocument } from "@/lib/shared/pdf-viewer";
import type { PDFDocumentProxy, RenderTask, TextLayer } from "pdfjs-dist";
import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Highlighter, Loader2, MessageSquareText, Minus, PencilLine, Plus, Scan, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ContractAnchor, ContractComment, NegotiationEdit } from "@/lib/contract";
import { InlineNegotiationChange } from "./ContractNegotiationChanges";
import { RequiredChange, ContractInlineSuggestion, type SuggestionActions } from "./ContractInlineSuggestion";
import { overlapsSelection, pageQuotes, type QuoteHit } from "./contract-quote-matches";
import { changeMarksByPage, commentTone, reselectedEdit, reselectedSuggestion, type ChangeMark } from "./contract-view";

type Rect = ContractAnchor["rects"][number];
type Point = { x: number; y: number };
export type ReadingPosition = Point & { page: number };
export type SuggestionDraft = {
  anchor: ContractAnchor;
  loadingQuote?: boolean;
  negotiationEdit?: NegotiationEdit;
  negotiationRevision?: number;
  original?: ContractComment & {updatedAt: string};
};
export type CommentFocus = {id: number; target: "comment" | "top"}
  | {id:0; target:"missing"; changeId:string}
  | {id: number; target: "document"; changeId?: string; anchor: ContractAnchor};
type Props = SuggestionActions & {
  url: string;
  children: ReactNode;
  fileSelector: ReactNode;
  draftTools?: ReactNode;
  wordDownload?: ReactNode;
  fileActions?: ReactNode;
  placeholder?: ReactNode;
  showChanges?: boolean;
  readingChanges?: boolean;
  zoom: number;
  getPosition: (key: string) => ReadingPosition | undefined;
  onPosition: (key: string, point: ReadingPosition) => void;
  onZoom: (zoom: number) => void;
  comments: ContractComment[];
  canComment: boolean;
  commentRoleCode?: string;
  focus?: CommentFocus;
  collapsed: boolean;
  onCollapse: () => void;
  onMark: (anchor: ContractAnchor) => void;
  onRead: (id: number) => void;
  writing?: SuggestionDraft;
  negotiationEdits?: NegotiationEdit[];
  changes?: NegotiationEdit[];
  change?: NegotiationEdit;
  changeTitle?: string;
  onWritingChange: (draft?: SuggestionDraft) => void;
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));
function position(box: DOMRect, x: number, y: number) {
  return {x: clamp((x-box.left)/box.width), y: clamp((y-box.top)/box.height)};
}
function rectangle(a: Point, b: Point): Rect {
  return { x: Math.min(a.x,b.x), y: Math.min(a.y,b.y), width: Math.abs(b.x-a.x), height: Math.abs(b.y-a.y) };
}

function afterAnchor(anchor: ContractAnchor) {
  return clamp(Math.max(...anchor.rects.map(r => r.y + r.height)) + 0.001);
}

// Nếu khung khoanh kết thúc giữa dòng thì đẩy chỗ chèn tới khoảng trắng
// gần nhất bên dưới. Chỉ đọc một dải ảnh tại chỗ, không thay đổi vùng đã lưu.
function belowLine(canvas: HTMLCanvasElement, start: number) {
  const {width, height} = canvas;
  const top = Math.ceil(start * height);
  const rows = Math.min(height - top, Math.ceil(height * 0.035));
  if (!width || rows < 2) return start;
  try {
    const pixels = canvas.getContext("2d")?.getImageData(0, top, width, rows).data;
    if (!pixels) return start;
    for (let y = 0; y < rows; y++) {
      let ink = 0;
      for (let x = 0; x < width; x += 2) {
        if (pixels[(y * width + x) * 4 + 1] < 180 && ++ink > 2) break;
      }
      if (ink <= 2) return (top + y) / height;
    }
  } catch {
    // Trình duyệt có thể chặn quyền đọc điểm ảnh.
  }
  return start;
}

// Tọa độ theo tỉ lệ của trang PDF đang hiển thị, dùng được ở mọi mức phóng to.
function selectedText(surface: HTMLElement, page: number) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  const sheet = surface.closest("[data-pdf-page]");
  if (!sheet?.contains(range.endContainer)) return;
  // Có thể bôi qua nhiều dải trên cùng một trang. Không lấy chữ của thẻ so sánh.
  const parts: string[] = [];
  const rects: Rect[] = [];
  const same = surface.contains(range.endContainer);
  for (const layer of sheet.querySelectorAll<HTMLElement>("[data-strip-text]")) {
    if (!range.intersectsNode(layer)) continue;
    const part = range.cloneRange();
    if (!layer.contains(part.startContainer)) part.setStart(layer, 0);
    if (!layer.contains(part.endContainer)) part.setEnd(layer, layer.childNodes.length);
    if (same) parts.push(selection.toString());
    else {
      const content = part.cloneContents();
      content.querySelectorAll("br").forEach(br => br.replaceWith("\n"));
      parts.push(content.textContent ?? "");
    }
    const box = layer.closest("[data-pdf-surface]")!.getBoundingClientRect();
    for (const r of part.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      const rect = rectangle(position(box, r.left, r.top), position(box, r.right, r.bottom));
      if (rect.width && rect.height) rects.push(rect);
    }
  }
  const quote = parts.join(" ").trim();
  return quote && rects.length ? {page, quote, rects} : undefined;
}

const layerStyle = cn(
  "absolute inset-0 origin-top-left overflow-clip text-left leading-none tracking-normal [--scale-round-x:1px] [--scale-round-y:1px] [--min-font-size:1] [text-size-adjust:none]",
  "[&_span]:absolute [&_span]:origin-top-left [&_span]:cursor-text [&_span]:text-transparent [&_span]:whitespace-pre [&_span]:select-text [&_br]:absolute",
  "[&_span]:[font-size:calc(var(--total-scale-factor)*var(--font-height)*var(--min-font-size))] [&_span]:[transform:rotate(var(--rotate,0deg))_scaleX(var(--scale-x,1))_scale(calc(1/var(--min-font-size)))]",
  "data-[main-rotation=90]:[transform:rotate(90deg)_translateY(-100%)] data-[main-rotation=180]:[transform:rotate(180deg)_translate(-100%,-100%)] data-[main-rotation=270]:[transform:rotate(270deg)_translateX(-100%)]"
);

// Chỉ dựng lớp chữ tạm cho trang có cụm trùng. Đo bằng Range như vùng người dùng
// bôi đen để tránh suy tỉ lệ theo số ký tự khi các chữ có độ rộng khác nhau.
async function relatedQuotes(pdf: PDFDocumentProxy, anchor: ContractAnchor, signal: AbortSignal) {
  const hits: QuoteHit[] = [];
  const lib = await import("pdfjs-dist");
  for (let page = 1; page <= pdf.numPages; page++) {
    signal.throwIfAborted();
    const source = await pdf.getPage(page);
    const content = await source.getTextContent();
    signal.throwIfAborted();
    const matches = pageQuotes(content.items.filter(item => "str" in item), anchor.quote!);
    if (!matches.length) continue;
    const viewport = source.getViewport({scale: 1});
    const container = document.createElement("div");
    container.className = layerStyle;
    container.style.setProperty("--total-scale-factor", String(source.userUnit));
    const layer = new lib.TextLayer({textContentSource: content, container, viewport});
    await layer.render();
    signal.throwIfAborted();
    const frame = document.createElement("div");
    frame.className = "pointer-events-none invisible fixed inset-0 overflow-hidden";
    frame.inert = true;
    frame.append(container);
    document.body.append(frame);
    try {
      const box = container.getBoundingClientRect();
      const range = document.createRange();
      for (const {first, last, before, text, after} of matches) {
        const rects: Rect[] = [];
        for (let i = first.item; i <= last.item; i++) {
          const node = layer.textDivs[i]?.firstChild;
          if (!node) continue;
          range.setStart(node, i === first.item ? first.start : 0);
          range.setEnd(node, i === last.item ? last.end : node.textContent!.length);
          const r = range.getBoundingClientRect();
          const rect = rectangle(position(box, r.left, r.top), position(box, r.right, r.bottom));
          if (rect.width && rect.height) rects.push(rect);
        }
        if (!rects.length || overlapsSelection({page,rects}, anchor)) continue;
        if (hits.length === 100) return {hits, more:true};
        hits.push({page, rects, before, text, after});
      }
    } finally {
      frame.remove();
    }
  }
  return {hits, more:false};
}

type LoadedPdf = { pdf: PDFDocumentProxy; ratios: number[]; qrWarning?: string };

// Phần chèn không thuộc hệ tọa độ PDF. Trừ tất cả phần chèn phía trên điểm
// đọc khi lưu, cộng lại theo chiều cao thực khi mở lại hoặc phóng to.
function geometry(sheet: Element) {
  const box = sheet.getBoundingClientRect();
  const gaps = Array.from(sheet.children).filter(gap => gap.hasAttribute("data-pdf-gap")).map(gap => {
    const rect = gap.getBoundingClientRect();
    return {y: Number(gap.getAttribute("data-pdf-gap")), top: rect.top - box.top, height: rect.height};
  });
  const full = gaps.reduce((v, gap) => v - gap.height, box.height);
  return {
    box,
    offset: (y: number) => gaps.reduce((v, gap) => v + (y >= gap.y ? gap.height : 0), y * full),
    fraction: (pixels: number) => gaps.reduce((v, gap) =>
      v - Math.min(gap.height, Math.max(0, pixels - gap.top)), pixels) / full,
  };
}

// Toàn bộ trang có kích thước thật từ đầu. Chỉ những trang gần màn hình cần canvas và lớp chữ.
function useDocumentView(doc: LoadedPdf | undefined, {url, getPosition, onPosition, focus}: Props, appliedIds: string) {
  const toolbar = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const sheets = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [near, setNear] = useState<Set<number>>(new Set());

  useEffect(() => {
    const list = sheets.current;
    if (!doc || !list) return;
    const observer = new IntersectionObserver(entries => {
      setNear(prev => {
        const next = new Set(prev);
        for (const entry of entries) {
          const index = Number((entry.target as HTMLElement).dataset.pdfPage);
          if (entry.isIntersecting) next.add(index);
          else next.delete(index);
        }
        return next;
      });
    }, { rootMargin: "640px 0px" });
    for (const sheet of list.children) observer.observe(sheet);
    return () => observer.disconnect();
  }, [doc]);

  // Đo thanh công cụ theo kích thước thực. Vị trí trang luôn tính dưới thanh ghim.
  const jump = useCallback((number: number, mark?: Rect) => {
    const bar = toolbar.current;
    const pane = viewport.current;
    const sheet = sheets.current?.children[number - 1];
    if (!bar || !pane || !sheet) return;
    const {box, offset} = geometry(sheet);
    const top = parseFloat(getComputedStyle(bar).top) + bar.offsetHeight + 12;
    const available = Math.max(0, window.innerHeight - top);
    const y = mark ? offset(mark.y) - Math.min(available / 3, 180) : 0;
    if (mark) {
      pane.scrollLeft += box.left + box.width * (mark.x + mark.width / 2)
        - pane.getBoundingClientRect().left - pane.clientWidth / 2;
    }
    window.scrollBy({top: box.top + y - top, behavior:"instant"});
  }, []);

  useLayoutEffect(() => {
    const list = sheets.current;
    const pane = viewport.current;
    const bar = toolbar.current;
    if (!doc || !list || !pane || !bar) return;
    let frame = 0;
    let width = 0;
    let toolbarHeight = 0;
    let top = 0;
    function track() {
      // Khi thu hẹp cửa sổ, trình duyệt có thể cuộn trước khi ResizeObserver chạy.
      // Chờ khôi phục điểm đọc theo kích thước mới rồi mới ghi vị trí tiếp theo.
      if (!list || !pane || width !== list.offsetWidth || toolbarHeight !== bar?.offsetHeight) return;
      // Tìm trang ở đầu vùng đọc, không đo lại toàn bộ hợp đồng mỗi lần cuộn.
      const line = top + Math.min(100, Math.max(0, (window.innerHeight - top) / 4));
      let first = 0;
      let last = list.children.length - 1;
      while (first < last) {
        const mid = Math.floor((first + last) / 2);
        if (list.children[mid].getBoundingClientRect().bottom < line) first = mid + 1;
        else last = mid;
      }
      // Trang cuối nằm ngang có thể ngắn hơn phần còn lại của màn hình.
      if (list.getBoundingClientRect().bottom <= window.innerHeight + 1) first = list.children.length - 1;
      const {box, fraction} = geometry(list.children[first]);
      if (!box.height) return;
      setPage(first + 1);
      onPosition(url, {page: first + 1, x: pane.scrollLeft / pane.scrollWidth, y: fraction(top - box.top)});
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(track);
    }
    function measure() {
      if (!list || !pane || !bar) return;
      const newTop = parseFloat(getComputedStyle(bar).top) + bar.offsetHeight + 12;
      if (width === list.offsetWidth && top === newTop) return;
      const old = getPosition(url);
      width = list.offsetWidth;
      toolbarHeight = bar.offsetHeight;
      top = newTop;
      // Ghi nhớ riêng từng bản, kể cả khi độ rộng thay đổi do zoom hoặc đóng/mở menu.
      if (old) {
        const sheet = list.children[old.page - 1];
        if (sheet && (old.page > 1 || old.y > 0)) {
          const {box, offset} = geometry(sheet);
          window.scrollBy({top: box.top + offset(old.y) - top, behavior:"instant"});
        }
        pane.scrollLeft = old.x * pane.scrollWidth;
      }
      track();
    }
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(list);
    resize.observe(bar);
    window.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    pane.addEventListener("scroll", schedule);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      pane.removeEventListener("scroll", schedule);
    };
  }, [doc, url, getPosition, onPosition, appliedIds]);

  useLayoutEffect(() => {
    if (doc && focus?.target === "document") jump(focus.anchor.page, focus.anchor.rects[0]);
  }, [doc, focus, jump]);
  return {toolbar, viewport, sheets, near, page, jump};
}

export function ContractPdf(props: Props) {
  const {url, zoom, onZoom, comments, canComment, canSuggest, focus, onRead, onMark, children} = props;
  const [loaded, setDoc] = useState<LoadedPdf>();
  const paused = !!props.placeholder;
  const doc = paused ? undefined : loaded;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectArea, setAreaMode] = useState(false);
  const moreTools = useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = useState<ContractAnchor>();
  const editing = props.writing?.anchor;
  const loadingQuote = props.writing?.loadingQuote;
  const original = props.writing?.original;
  const [related, setRelated] = useState<{pdf: PDFDocumentProxy; anchor: ContractAnchor; hits: QuoteHit[]; more: boolean}>();
  const [preview, setPreview] = useState<QuoteHit>();
  const backToEdit = useRef<HTMLButtonElement>(null);
  const matches = related && related.pdf === doc?.pdf && related.anchor === editing ? related : undefined;
  const inspecting = preview && matches?.hits.includes(preview) ? preview : undefined;
  useEffect(() => {
    // Chờ ranh giới đoạn từ Word để chỉ dò các vị trí trùng một lần.
    if (!doc || !editing?.quote || loadingQuote || !canSuggest) return;
    const controller = new AbortController();
    relatedQuotes(doc.pdf, editing, controller.signal).then(result => {
      if (!controller.signal.aborted) setRelated({pdf:doc.pdf, anchor:editing, ...result});
    }).catch(() => {
      // Không để lỗi dò cụm trùng trên bản xem trước cản người dùng ghi chỉnh sửa.
    });
    return () => controller.abort();
  }, [doc, editing, loadingQuote, canSuggest]);
  const areaMode = canComment && selectArea && !editing;
  const existingEdit = props.negotiating && highlight && props.negotiationEdits ? reselectedEdit(props.negotiationEdits, highlight) : undefined;
  const existing = canSuggest && highlight?.quote && highlight.rects.length <= 100
    ? reselectedSuggestion(comments, highlight) : undefined;
  const selectedId = comments.find(c => c.id === focus?.id)?.parentId ?? focus?.id;
  const selected = editing || props.collapsed ? undefined : comments.find(c => c.id === selectedId && c.suggestion);
  const inline = editing ?? selected?.anchor;
  const changeMarks = useMemo(() => changeMarksByPage(props.changes), [props.changes]);
  const comparison = !editing && !selected && !focus?.id && !props.collapsed ? props.change : undefined;
  const comparisonAnchor = comparison?.after?.[0];
  const [noTextPages, setNoTextPages] = useState<Set<number>>(new Set());
  const noTextOn = useCallback((number: number) => {
    setNoTextPages(prev => prev.has(number) ? prev : new Set(prev).add(number));
  }, []);
  const required = props.showChanges ? comments.filter(c => c.anchor && c.suggestion?.mandatory) : [];
  const {toolbar, viewport, sheets, near, page, jump} = useDocumentView(doc, props, required.map(c => c.id).join(","));
  const [compactToolbar, setCompactToolbar] = useState(false);
  useLayoutEffect(() => {
    const bar = toolbar.current;
    if (!bar) return;
    // Menu nằm ngoài container PDF. Đưa điều hướng trang và thu phóng
    // vào cuối menu ở cùng ngưỡng 36rem với thanh công cụ.
    const update = () => setCompactToolbar(bar.clientWidth < 36 * parseFloat(getComputedStyle(document.documentElement).fontSize));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [toolbar]);
  const noText = noTextPages.has(page);

  useEffect(() => {
    if (paused) return;
    let active = true;
    const controller = new AbortController();
    let task: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    Promise.all([import("pdfjs-dist"), fetch(url, { signal: controller.signal, cache: "no-store" })]).then(async ([lib, response]) => {
      if (!response.ok) throw new Error();
      const warning = response.headers.get("X-Contract-QR-Warning");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!active) return;
      task = openPdfDocument(lib, bytes);
      const pdf = await task.promise;
      if (!active) return;
      const ratios = await Promise.all(Array.from({length: pdf.numPages}, async (_,index) => {
        try {
          const source = await pdf.getPage(index + 1);
          const size = source.getViewport({scale: 1});
          return size.width / size.height;
        } catch {
          // Một trang lỗi vẫn có chỗ hiển thị nút thử lại, các trang khác tiếp tục đọc được.
          return 1 / Math.SQRT2;
        }
      }));
      if (active) setDoc({pdf, ratios, qrWarning: warning ? decodeURIComponent(warning) : undefined});
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; controller.abort(); void task?.destroy(); };
  }, [url, attempt, paused]);

  useEffect(() => {
    if ((!canComment && !canSuggest) || areaMode || editing) return;
    function read() {
      const selection = window.getSelection();
      const start = selection?.rangeCount ? selection.getRangeAt(0).startContainer : null;
      const element = start instanceof Element ? start : start?.parentElement;
      const surface = element?.closest<HTMLElement>("[data-pdf-surface]");
      if (surface && sheets.current?.contains(surface)) {
        setHighlight(selectedText(surface, Number(surface.dataset.pdfSurface)));
      } else if (!toolbar.current?.contains(document.activeElement) && !moreTools.current?.contains(document.activeElement)) {
        setHighlight(prev => prev?.quote ? undefined : prev);
      }
    }
    document.addEventListener("selectionchange", read);
    return () => document.removeEventListener("selectionchange", read);
  }, [canComment, canSuggest, areaMode, editing, sheets, toolbar]);

  function close() {
    if (editing) props.onWritingChange();
    setAreaMode(false);
    setHighlight(undefined);
    if (!original) props.onCollapse();
  }

  function clearSelection() {
    window.getSelection()?.removeAllRanges();
    setHighlight(undefined);
  }

  function see(id: number) {
    if (editing) {
      toast.info("Hãy gửi hoặc hủy chỉnh sửa đang viết trước khi mở ý kiến khác.");
      return;
    }
    setHighlight(undefined);
    onRead(id);
  }

  function add(suggest: boolean) {
    if (!highlight) return;
    if ((highlight.quote?.length ?? 0) > 2000 || highlight.rects.length > 100) {
      toast.error("Đoạn đã chọn quá dài. Hãy chọn một phần ngắn hơn hoặc khoanh vùng.");
      return;
    }
    if (suggest) {
      if (!highlight.quote) return;
      if (existingEdit) props.onWritingChange({anchor:existingEdit.anchor, negotiationEdit:existingEdit});
      else if (existing) props.onEdit(existing);
      else props.onWritingChange({anchor:highlight});
      props.onCollapse();
    } else {
      onMark(highlight);
    }
    clearSelection();
  }

  const hint = props.negotiating
    ? noText ? "Trang này không có lớp chữ. Bạn có thể tải lên bản đã sửa bên ngoài."
      : "Bôi đen đoạn cần sửa trên bản gốc rồi chọn Chỉnh sửa. Chỉ bản nháp sau thương thảo được cập nhật."
    : original ? "Bạn đang sửa lại nội dung đã ghi."
    : editing ? "Để trao đổi, hãy chọn Ghi ý kiến."
    : areaMode ? "Kéo trên trang để khoanh vùng cần góp ý."
    : existing ? "Bạn đã chỉnh sửa đoạn này. Chọn Sửa lại để cập nhật nội dung đã ghi."
    : highlight ? "Đã chọn " + (highlight.quote ? "đoạn văn" : "vùng") + " ở trang " + highlight.page + ". " +
      (canSuggest && highlight.quote ? "Chọn Ghi ý kiến để trao đổi hoặc Chỉnh sửa để thay chữ."
        : canSuggest ? "Ghi ý kiến cho vùng này hoặc bôi đen chữ để chỉnh sửa." : "Bấm Ghi ý kiến để lưu cùng vị trí này.")
    : noText ? "Không có lớp chữ. Chọn Khoanh vùng để đánh dấu."
    : "Bôi đen đoạn chữ hoặc khoanh vùng để góp ý.";
  const pages = doc && <div className="flex shrink-0 items-center text-sm">
    <Button aria-label="Trang trước" size="icon-lg" variant="ghost" disabled={page <= 1} onClick={() => jump(page-1)}><ChevronLeft /></Button>
    <span className="min-w-12 text-center tabular-nums" aria-live="polite">{page} / {doc.pdf.numPages}</span>
    <Button aria-label="Trang sau" size="icon-lg" variant="ghost" disabled={page >= doc.pdf.numPages} onClick={() => jump(page+1)}><ChevronRight /></Button>
  </div>;
  const zoomTools = doc && <div className="flex shrink-0 items-center text-sm">
    <Button aria-label="Thu nhỏ" size="icon-lg" variant="ghost" disabled={zoom <= 100} onClick={() => onZoom(zoom-25)}><Minus /></Button>
    <span className="w-11 text-center tabular-nums">{zoom}%</span>
    <Button aria-label="Phóng to" size="icon-lg" variant="ghost" disabled={zoom >= 300} onClick={() => onZoom(zoom+25)}><Plus /></Button>
  </div>;
  const cancel = (canComment || canSuggest) && highlight && <Button size="icon-lg" type="button" variant="ghost"
    aria-label="Bỏ chọn" title="Bỏ chọn" onPointerDown={event => event.preventDefault()} onClick={clearSelection}>
    <X aria-hidden />
  </Button>;
  const areaLabel = areaMode ? "Hủy khoanh" : "Khoanh vùng";
  const editLabel = existing || existingEdit ? "Sửa lại" : "Chỉnh sửa";
  const files = props.wordDownload || props.fileActions;
  const menuLabel = files ? "Tệp" : "Thêm công cụ";
  const toolStyle = "size-10 has-[>svg]:px-0 @min-[45rem]/pdf:w-auto @min-[45rem]/pdf:has-[>svg]:px-2";

  return <>
    {/* Viền trên đi cùng thanh ghim. Nền che trang PDF sau hai góc và khe dưới header ERP. */}
    <div ref={toolbar} data-pdf-toolbar className="@container/pdf sticky top-[var(--reader-top)] z-20 shrink-0 bg-background before:absolute before:inset-x-0 before:bottom-full before:h-2 before:bg-background">
      <div role="group" aria-label="Công cụ hợp đồng" className="flex items-center rounded-t-xl border-x border-t bg-card">
        <div className={cn("flex h-12 w-full items-center gap-1 border-b px-1 @min-[52rem]/pdf:gap-2 @min-[52rem]/pdf:px-2",
          props.draftTools && "@max-[44rem]/pdf:h-auto @max-[44rem]/pdf:flex-wrap @max-[44rem]/pdf:py-1")}>
          {props.fileSelector}
          {props.draftTools && <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-1 @max-[44rem]/pdf:order-last @max-[44rem]/pdf:w-full">
            {props.draftTools}
          </div>}
          {doc && <>
            <div className="hidden shrink-0 border-l @min-[24rem]/pdf:block">{pages}</div>
            <span aria-live="polite" className="shrink-0 text-sm tabular-nums @min-[24rem]/pdf:hidden">{page} / {doc.pdf.numPages}</span>
            <div className="hidden shrink-0 border-x @min-[36rem]/pdf:block">{zoomTools}</div>
            {(canComment || canSuggest) && (editing ?
              <Button tone="info" variant="outline" className={toolStyle} ref={backToEdit} title="Về chỉnh sửa đang viết" aria-label="Về chỉnh sửa đang viết"
                onClick={() => {setPreview(undefined); jump(editing.page, editing.rects.at(-1));}}>
                <PencilLine aria-hidden /><span className="hidden @min-[45rem]/pdf:inline">Về chỉnh sửa đang viết</span>
              </Button> : <div className="flex shrink-0 gap-1">
                {canComment && <><Button className={toolStyle} variant={areaMode ? "secondary" : "ghost"} tone="info"
                  aria-label={areaLabel} title={areaLabel} aria-pressed={areaMode} onClick={() => {
                    close();
                    clearSelection();
                    setAreaMode(!areaMode);
                  }}>
                  {areaMode ? <X aria-hidden /> : <Scan aria-hidden />}<span className="hidden @min-[52rem]/pdf:inline">{areaLabel}</span>
                </Button>
                <Button className={toolStyle} aria-label="Ghi ý kiến" title="Ghi ý kiến"
                  variant={highlight && (!canSuggest || !highlight.quote) ? "default" : "outline"} tone="info" disabled={!highlight || areaMode || props.busy}
                  onPointerDown={event => { if (highlight) event.preventDefault(); }} onClick={() => add(false)}>
                  <Highlighter aria-hidden /><span className="hidden @min-[45rem]/pdf:inline">Ghi ý kiến</span>
                </Button></>}
                {canSuggest && <Button className={toolStyle} tone="info" aria-label={editLabel} title={editLabel}
                  disabled={!highlight?.quote || areaMode || props.busy} onPointerDown={event => event.preventDefault()} onClick={() => add(true)}>
                  <PencilLine aria-hidden /><span className="hidden @min-[45rem]/pdf:inline">{editLabel}</span>
                </Button>}
              </div>)}
          </>}
          {!compactToolbar && cancel}
          {(files || (compactToolbar && doc)) && <Popover>
            <PopoverTrigger asChild>
              <Button variant={files ? "default" : "ghost"} tone="info" aria-label={menuLabel}
                className="min-h-10 min-w-10 gap-1 has-[>svg]:px-2 @min-[36rem]/pdf:has-[>svg]:px-3">
                {files ? <>Tệp<ChevronDown className="size-3 @min-[36rem]/pdf:size-4" aria-hidden /></> : <Ellipsis aria-hidden />}
              </Button>
            </PopoverTrigger>
            <PopoverContent ref={moreTools} align="end" aria-label={menuLabel}
              className="flex max-h-[var(--radix-popover-content-available-height)] w-72 max-w-[calc(100vw-2rem)] flex-col overflow-y-auto p-1">
              {files && <>
                <p className="px-3 py-1 text-xs font-semibold text-muted-foreground">Hợp đồng</p>
                {props.wordDownload}
                {props.fileActions}
              </>}
              {compactToolbar && doc && <>
                <div className={cn("flex flex-wrap justify-between", files && "mt-1 border-t pt-1")}>{pages}{zoomTools}</div>
                {cancel && <Button variant="ghost" className="min-h-10 justify-start" onClick={clearSelection}><X aria-hidden />Bỏ chọn</Button>}
              </>}
            </PopoverContent>
          </Popover>}
          {doc && (canComment || canSuggest) && <span className="sr-only" role="status">{hint}</span>}
        </div>
      </div>
    </div>
    <div className="min-w-0 rounded-b-xl border-x border-b">
      {children}
      {doc?.qrWarning && <p role="status" className="border-b px-4 py-2 text-sm text-warning-ink">{doc.qrWarning}</p>}
      {paused ? props.placeholder : failed ? <p role="alert" className="p-5 text-sm">
        Chưa mở được bản xem trước. Bạn có thể tải tệp gốc hoặc
        <Button variant="link" tone="info" className="min-h-10" onClick={() => {setFailed(false); setAttempt(v => v+1);}}>Thử lại</Button>
      </p> : !doc ? <p role="status" className="flex min-h-64 items-center justify-center gap-2 bg-muted/50 text-sm">
        <Loader2 className="size-4 animate-spin" aria-hidden />Đang mở văn bản…
      </p> : <div role="region" aria-label="Bản xem trước hợp đồng" tabIndex={0} ref={viewport}
        className="@container overflow-x-auto bg-muted/70 p-2 outline-offset-[-2px] [overflow-anchor:none] focus-visible:outline-ring sm:p-4">
        <div ref={sheets} style={{width: zoom + "%"}} className="space-y-3 sm:space-y-5">
          {doc.ratios.map((ratio, index) => {
            const number = index + 1;
            const anchor = inline?.page === number ? inline : undefined;
            const visible = near.has(number);
            const marks = visible ? comments.filter(c => c.anchor?.page === number) : [];
            const current = editing ? (original ? undefined : editing)
              : highlight ?? (!props.change && focus?.target === "document" && focus.changeId ? focus.anchor : undefined);
            const inserts: Insert[] = required.filter(c => c.anchor?.page === number && c.id !== selected?.id)
              .map(c => ({key: c.id, y: afterAnchor(c.anchor!), area: !c.anchor?.quote,
                panel: <RequiredChange comment={c} wordSource={props.wordSource} onOpen={() => see(c.id)} />}));
            if (comparison && comparisonAnchor?.page === number) inserts.push({
              key:"change-" + comparison.id, y: afterAnchor(comparisonAnchor), area:false,
              panel: <InlineNegotiationChange title={props.changeTitle} edit={comparison} onClose={close} />,
            });
            if (anchor) inserts.push({
              key: selected?.id ?? "edit",
              y: afterAnchor(anchor), area: !anchor.quote,
              panel: <ContractInlineSuggestion {...props} canComment={canComment && !props.readingChanges} comment={selected} original={original} negotiationEdit={props.writing?.negotiationEdit} anchor={anchor} onClose={close}
                loadingQuote={loadingQuote}
                related={matches} onInspect={hit => {
                  setPreview(hit);
                  jump(hit.page, hit.rects[0]);
                  backToEdit.current?.focus({preventScroll:true});
                }} />,
            });
            return <PdfPage key={number} pdf={doc.pdf} page={number} visible={visible} ratio={ratio} inserts={inserts}
              commentRoleCode={props.commentRoleCode} comments={marks} focus={focus}
              inspection={inspecting?.page === number ? inspecting : undefined}
              changeMarks={visible ? changeMarks.get(number) : undefined}
              activeChangeId={!focus?.id && !current && !editing ? props.change?.id : undefined}
              active={original?.id ?? selectedId} expanded={selected?.id} selection={current?.page === number ? current : undefined}
              onRead={see} areaMode={areaMode} onNoText={noTextOn}
              onMark={region => {setAreaMode(false); setHighlight(region);}} />;
          })}
        </div>
      </div>}
    </div>
  </>;
}

type Insert = {key: string | number; y: number; area: boolean; panel: ReactNode};

// PDF.js chỉ dựng một ảnh và một lớp chữ cho trang đang đọc. Mỗi dải sau
// khoảng chèn chỉ cần số điểm ảnh và các dòng chữ nằm trong dải đó.
type TextRow = {element: Element; y: number};
function drawStrips(sheet: Element, source: HTMLCanvasElement, layer: HTMLDivElement, rows?: TextRow[]) {
  const strips = Array.from(sheet.querySelectorAll<HTMLElement>("[data-strip-from]"), strip => {
    const from = Number(strip.dataset.stripFrom);
    const to = Number(strip.dataset.stripTo);
    const canvas = strip.querySelector("canvas")!;
    const top = Math.round(source.height * from);
    const height = Math.round(source.height * to) - top;
    canvas.width = source.width;
    canvas.height = Math.max(1, height);
    if (height) canvas.getContext("2d")?.drawImage(source, 0, top, source.width, height, 0, 0, source.width, height);
    const text = strip.querySelector<HTMLElement>("[data-strip-text]")!;
    text.style.cssText = layer.style.cssText;
    text.dataset.mainRotation = layer.dataset.mainRotation;
    return {from, to, text, content: document.createDocumentFragment()};
  });
  if (!strips.length && !rows) return;
  const box = source.getBoundingClientRect();
  let y = 0;
  const lines = rows ?? Array.from(layer.children, element => {
    if (element.tagName !== "BR") {
      const rect = element.getBoundingClientRect();
      y = (rect.top + rect.height / 2 - box.top) / box.height;
    }
    return {element, y};
  });
  // Di chuyển chính các nút do PDF.js tạo, tránh lặp chữ khi sao chép hoặc chọn qua dải.
  const head = document.createDocumentFragment();
  for (const line of lines) {
    const target = strips.find(strip => line.y >= strip.from && line.y < strip.to);
    (target?.content ?? head).append(line.element);
  }
  layer.replaceChildren(head);
  for (const strip of strips) strip.text.replaceChildren(strip.content);
  return lines;
}

type PageProps = Pick<Props, "comments" | "onRead" | "onMark" | "focus" | "commentRoleCode"> & {
  pdf: PDFDocumentProxy;
  page: number;
  ratio: number;
  visible: boolean;
  inserts: Insert[];
  areaMode: boolean;
  active?: number;
  expanded?: number;
  inspection?: QuoteHit;
  selection?: ContractAnchor;
  changeMarks?: ChangeMark[];
  activeChangeId?: string;
  onNoText: (page: number) => void;
};

function PdfPage({pdf, page, ratio, visible, inserts: panels, commentRoleCode, comments: marks, onRead, onMark, focus, active, expanded, selection, changeMarks, activeChangeId, inspection, areaMode, onNoText}: PageProps) {
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  // Chỉ tách lớp chữ sau khi PDF.js đã ghi xong toàn bộ trang, kể cả lúc đổi zoom.
  const rows = useRef<TextRow[] | undefined | null>(null);
  const start = useRef<Point | null>(null);
  const [box, setBox] = useState<Rect>();
  const [ready, setReady] = useState(0);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [boundaries, setBoundaries] = useState(new Map<number, number>());
  const areas = panels.filter(item => item.area).map(item => item.y).join(",");
  const inserts = panels.map(item => item.area ? {...item,y:boundaries.get(item.y) ?? item.y} : item)
    .sort((a,b) => a.y - b.y);
  const cuts = inserts.map(item => item.key + "/" + item.y).join(",");

  // Trang ở xa chỉ có lớp đánh dấu sau khi PDF.js dựng đến vị trí vừa chọn.
  useEffect(() => {
    if (!ready || !visible || !active || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const sheet = surface.current?.closest("[data-pdf-page]");
    const marks = sheet?.querySelectorAll<HTMLElement>(`[data-comment-id="${active}"]`);
    const flashes = Array.from(marks ?? [], mark => mark.animate([
      {boxShadow:"0 0 0 3px " + getComputedStyle(mark).borderBottomColor},
      {boxShadow:"0 0 0 0 transparent"},
    ], {duration:1000, easing:"ease-out"}));
    return () => flashes.forEach(flash => flash.cancel());
  }, [active, focus, ready, visible]);

  useLayoutEffect(() => {
    const sheet = surface.current?.closest("[data-pdf-page]");
    if ((cuts || rows.current) && rows.current !== null && ready && sheet && canvas.current?.width && text.current) {
      rows.current = drawStrips(sheet, canvas.current, text.current, rows.current);
    }
  }, [ready, cuts]);

  useLayoutEffect(() => {
    // Nhiều vùng trên cùng trang có thể được đồng ý trong một lần.
    const image = canvas.current;
    if (!ready || !areas || !image) return;
    setBoundaries(new Map(areas.split(",").map(Number).map(y => [y,belowLine(image,y)])));
  }, [areas, ready]);

  useEffect(() => {
    const wrapper = surface.current;
    const element = canvas.current;
    const layer = text.current;
    if (!wrapper || !element || !layer) return;
    let render: RenderTask | undefined;
    let selectionLayer: TextLayer | undefined;
    let sequence = 0;
    let lastWidth = 0;
    const observer = new ResizeObserver(async () => {
      const width = wrapper.clientWidth;
      if (width <= 0 || width === lastWidth) return;
      lastWidth = width;
      const current = ++sequence;
      render?.cancel();
      selectionLayer?.cancel();
      rows.current = null;
      layer.replaceChildren();
      try {
        const [source, lib] = await Promise.all([pdf.getPage(page), import("pdfjs-dist")]);
        if (current !== sequence) return;
        const base = source.getViewport({scale: 1});
        const scale = width / base.width;
        const viewport = source.getViewport({scale});
        const pixels = source.getViewport({scale: Math.min(3000 / Math.max(base.width, base.height), scale * Math.max(1.5, devicePixelRatio))});
        element.width = Math.max(1, Math.floor(pixels.width));
        element.height = Math.max(1, Math.floor(pixels.height));
        render = source.render({canvas: element, viewport: pixels});
        await render.promise;
        if (current !== sequence) return;
        // TextLayer định vị chữ bằng % theo trang gốc và biến riêng của PDF.js 6.
        layer.style.setProperty("--total-scale-factor", String(scale * source.userUnit));
        selectionLayer = new lib.TextLayer({textContentSource: source.streamTextContent(), container: layer, viewport});
        await selectionLayer.render().then(() => {
          if (current === sequence && !selectionLayer?.textContentItemsStr.some(item => item.trim())) onNoText(page);
        }, () => { if (current === sequence) onNoText(page); });
        if (current === sequence) {
          rows.current = undefined;
          setError(false);
          setReady(n => n + 1);
        }
      } catch {
        if (current === sequence) setError(true);
      }
    });
    observer.observe(wrapper);
    return () => {
      ++sequence;
      observer.disconnect();
      render?.cancel();
      selectionLayer?.cancel();
      rows.current = null;
      element.width = element.height = 0;
    };
  }, [pdf, page, attempt, onNoText, visible]);

  function pointer(event: PointerEvent<HTMLDivElement>) {
    if (areaMode && cuts) {
      const {box, fraction} = geometry(event.currentTarget.closest("[data-pdf-page]")!);
      return {x: clamp((event.clientX - box.left) / box.width), y: clamp(fraction(event.clientY - box.top))};
    }
    return position(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (!areaMode || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = pointer(event);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (start.current && event.isPrimary) setBox(rectangle(start.current, pointer(event)));
  }
  function cancel() {
    start.current = null;
    setBox(undefined);
  }
  function up(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const end = pointer(event);
    if (start.current) {
      const rect = rectangle(start.current, end);
      cancel();
      if (rect.width * event.currentTarget.clientWidth < 5 || rect.height * event.currentTarget.clientHeight < 5) {
        toast.error("Hãy kéo để khoanh vùng trên văn bản.");
        return;
      }
      onMark({page, rects: [rect]});
      return;
    }
    if (areaMode || !window.getSelection()?.isCollapsed) return;
    const item = marks.find(c => c.anchor?.rects.some(r =>
      end.x >= r.x && end.x <= r.x + r.width && end.y >= r.y && end.y <= r.y + r.height));
    if (item) onRead(item.id);
  }

  const textClass = cn(layerStyle, areaMode && "pointer-events-none invisible");
  function strip(from: number, to: number) {
    if (to <= from) return null;
    const first = from === 0;
    return <div style={{aspectRatio: ratio / (to - from)}} className="relative overflow-clip">
      <div data-pdf-surface={page} style={{aspectRatio: ratio, top: -100 * from / (to - from) + "%"}} className="absolute inset-x-0">
        {visible && <div ref={first ? surface : undefined} onPointerDown={down}
          onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={cancel}
          className={cn("absolute inset-0", areaMode && "touch-none cursor-crosshair select-none")}>
          {first ? <>
            {!ready && <p role="status" className="absolute inset-x-0 top-0 grid min-h-24 place-content-center bg-background/90 text-sm">Đang mở trang {page}…</p>}
            <canvas ref={canvas} className="block size-full" aria-label={"Trang " + page} />
            <div ref={text} data-strip-text className={textClass} />
          </> : <div data-strip-from={from} data-strip-to={to}>
            <canvas aria-hidden className="absolute w-full" style={{top: from * 100 + "%", height: (to - from) * 100 + "%"}} />
            <div data-strip-text className={textClass} />
          </div>}
          {changeMarks?.map((mark, index) => mark.rects.map((rect, i) => rect.y < to && rect.y + rect.height > from &&
            <Mark key={`change-${index}-${i}`} rect={rect} change active={mark.id === activeChangeId} suggestion removed={mark.removed} />))}
          {marks.map(c => c.anchor?.rects.map((r, i) => r.y < to && r.y + r.height > from &&
            <Mark key={c.id+"-"+i} rect={r} commentId={c.id} roleCode={c.roleCode} suggestion={!!c.suggestion && !!c.anchor?.quote}
              active={active === c.id} />))}
          {selection?.rects.map((rect, i) => <Mark key={i} rect={rect} roleCode={commentRoleCode} active suggestion={!!selection.quote} />)}
          {inspection?.rects.map((rect, i) => <Mark key={"inspect-"+i} rect={rect} inspect active />)}
          {box && <Mark rect={box} roleCode={commentRoleCode} active />}
        </div>}
      </div>
    </div>;
  }
  return <div data-pdf-page={page} className="relative w-full bg-white shadow-sm">
    {strip(0, inserts[0]?.y ?? 1)}
    {inserts.map(({key, y, panel}, i) => <Fragment key={key}>
      <div data-pdf-gap={y}>{panel}</div>
      {strip(y, inserts[i+1]?.y ?? 1)}
    </Fragment>)}
    {marks.some(c => c.suggestion) && <Pins comments={marks} selected={expanded} onRead={onRead} />}
    {error && <p role="alert" className="absolute inset-x-0 top-0 bg-background p-4 text-sm">Không đọc được trang {page}.
      <Button variant="link" tone="info" className="min-h-10" onClick={() => { setError(false); setReady(0); setAttempt(n => n+1); }}>Thử lại</Button>
    </p>}
  </div>;
}

function Pins({comments, selected, onRead}: Pick<Props, "comments" | "onRead"> & {selected?: number}) {
  const ref = useRef<HTMLDivElement>(null);
  const pins = comments.filter(item => item.suggestion && item.anchor)
    .sort((a, b) => a.anchor!.rects[0].y - b.anchor!.rects[0].y);
  useLayoutEffect(() => {
    const container = ref.current;
    const sheet = container?.parentElement;
    if (!container || !sheet) return;
    const layout = () => {
      const {offset} = geometry(sheet);
      let bottom = 0;
      // Tách các nút lề cho những đề xuất nằm cùng một dòng.
      for (const pin of container.querySelectorAll("button")) {
        const top = Math.max(bottom, offset(Number(pin.dataset.y)) - pin.offsetHeight / 2);
        pin.style.top = top + "px";
        bottom = top + pin.offsetHeight + 2;
      }
    };
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [comments, selected]);
  return <div ref={ref} className="pointer-events-none absolute inset-0">
    {pins.map(item => {
      const anchor = item.anchor!;
      const active = selected === item.id;
      const label = ["Chỉnh sửa của " + item.author, item.role || item.suggestion?.role, "Trang " + anchor.page].filter(Boolean).join(" · ");
      return <Button key={item.id} type="button" tone={commentTone(item)} size="icon-sm" variant={active ? "default" : "outline"}
        data-y={anchor.rects[0].y} title={label} aria-label={label} aria-expanded={active}
        className={cn("pointer-events-auto absolute right-0.5 rounded-full shadow-xs max-md:size-10 md:right-1", !active && "bg-card hover:bg-card")}
        onClick={() => onRead(item.id)}>
        <MessageSquareText aria-hidden />
      </Button>;
    })}
  </div>;
}

function Mark({rect, commentId, roleCode, active, suggestion, inspect, change, removed}: {
  rect: Rect; commentId?: number; roleCode?: string; active: boolean; suggestion?: boolean; inspect?: boolean; change?:boolean; removed?:boolean;
}) {
  const tone = inspect || change ? "info" : commentTone({roleCode});
  // PDF dùng giấy trắng ở cả hai giao diện. Dùng màu nền đậm để giữ nét gạch dưới.
  return <span aria-hidden data-comment-id={commentId} data-pdf-inspect={inspect} data-pdf-change={change}
    data-pdf-change-active={change ? active : undefined}
    className={cn("pointer-events-none absolute", suggestion ? "border-b-2" : active && "outline-2",
      tone === "info" ? "border-transfer bg-transfer/15 outline-transfer"
        : tone === "neutral" ? "border-muted-foreground bg-muted-foreground/15 outline-muted-foreground"
        : "border-warning bg-warning/15 outline-warning",
      active && (tone === "info" ? "bg-transfer/25" : tone === "neutral" ? "bg-muted-foreground/25" : "bg-warning/25"),
      change && !active && "border-b border-transfer/60 bg-transfer/10",
      removed && (active ? "min-w-1 border-0 bg-negative" : "min-w-0.5 border-0 bg-negative/75"))}
    style={{left: rect.x*100+"%", top: rect.y*100+"%", width: rect.width*100+"%", height: rect.height*100+"%"}} />;
}
