import { useEffect, useId, useRef, useState } from "react";
import { Check, CheckCheck, CircleDot, CirclePause, CircleStop, CircleX, createLucideIcon, Crosshair, Ellipsis, GripVertical, ListChecks, Plus, Scan, ZoomIn } from "lucide-react";
import { WorkflowCanvasMenu, type CanvasMenu } from "./WorkflowCanvasMenu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { statusColors } from "@/components/ui/badge";
import { diagramKindLabels, type DiagramKind, type DiagramNode, type WorkflowDiagram } from "@/lib/workflow-diagram";
import { diagramWirePaths, isDiagramSymbol, DIAGRAM_NODE_WIDTH as WIDTH, DIAGRAM_NODE_HEIGHT as HEIGHT, DIAGRAM_SYMBOL_SIZE } from "@/lib/workflow-diagram-layout";

const StartEvent = createLucideIcon("StartEvent", [["circle", { key: "event", cx: 12, cy: 12, r: 11, strokeWidth: 1 }]]);
const EndEvent = createLucideIcon("EndEvent", [["circle", { key: "event", cx: 12, cy: 12, r: 10, strokeWidth: 3 }]]);
const diamond = "M12 1 23 12 12 23 1 12Z";
const ExclusiveGateway = createLucideIcon("ExclusiveGateway", [
  ["path", { key: "gateway", d: diamond, strokeWidth: 1 }],
  ["path", { key: "exclusive", d: "m9 9 6 6m0-6-6 6", fill: "none" }],
]);
const ParallelGateway = createLucideIcon("ParallelGateway", [
  ["path", { key: "gateway", d: diamond, strokeWidth: 1 }],
  ["path", { key: "parallel", d: "M8 12h8m-4-4v8", fill: "none" }],
]);
export const diagramIcons = {
  START: StartEvent, END: EndEvent, TASK: ListChecks, APPROVAL: CheckCheck,
  CONDITION: ExclusiveGateway, PARALLEL_SPLIT: ParallelGateway, PARALLEL_JOIN: ParallelGateway,
};
export const paletteMime = "application/x-workflow-node-kind";
type StepState = "done" | "current" | "blocked" | "rejected" | "cancelled" | "unvisited";
export type DiagramProgress = {
  nodes: ReadonlyMap<string, { state: StepState; label: string }>;
  followedEdgeIds: ReadonlySet<string>;
};

type Point = { x: number; y: number };
const clamp = (n: number) => Math.max(0, Math.min(24000, Math.round(n)));

const progressIcons = {
  done: Check, current: CircleDot, blocked: CirclePause, rejected: CircleX, cancelled: CircleStop,
};

export function WorkflowDiagramCanvas({ diagram, selectedId, runningId, progress, connectFrom, disabled, fitToWidth = false, stepSubtitle, onSelect, onMove, onDropKind, onSelectEdge, selectedEdgeId, onEditNode, onRemoveNode, onAppend, onInsert, onRemoveEdge,
  workspace = false, onDismissEditor, onStartConnection, onConnect, onRename }: {
  diagram: WorkflowDiagram;
  selectedId: string | null;
  runningId?: string;
  progress?: DiagramProgress;
  connectFrom: string | null;
  disabled: boolean;
  fitToWidth?: boolean;
  stepSubtitle: (node: DiagramNode) => string;
  onSelect?: (node: DiagramNode) => void;
  onMove?: (id: string, point: Point) => void;
  onDropKind?: (kind: DiagramKind, point: Point) => void;
  selectedEdgeId?: string | null;
  onSelectEdge?: (id: string) => void;
  onEditNode?: (id: string) => void;
  onAppend?: (id: string) => void;
  onInsert?: (id: string) => void;
  onRemoveNode?: (id: string) => void;
  onRemoveEdge?: (id: string) => void;
  workspace?: boolean;
  onRename?: (id: string, name: string) => void;
  onDismissEditor?: () => void;
  onStartConnection?: (fromId: string) => void;
  onConnect?: (fromId: string, toId: string) => void;
}) {
  const marker = useId().replace(/:/g, "");
  const surface = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const fitPreview = disabled && fitToWidth;
  const [sizePreference, setSizePreference] = useState<"actual" | "fit" | null>(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const [menu, setMenu] = useState<CanvasMenu | null>(null);
  const [availableHeight, setAvailableHeight] = useState(0);
  const editorFit = !disabled && sizePreference === "fit";
  const framing = fitPreview || editorFit;
  const [availableWidth, setAvailableWidth] = useState(0);
  const [initialFrame, setInitialFrame] = useState<{ left: number; right: number } | null>(null);
  useEffect(() => {
    const box = viewport.current;
    if (!box) return;
    // A new template remounts the editor. Measure its actual labels once so the camera
    // can adapt to resizing without following the pointer or the open property panel.
    let measureDesign = !fitToWidth;
    const observer = new ResizeObserver(() => {
      const width = box.clientWidth;
      const drawing = surface.current;
      if (measureDesign && width > 0 && drawing) {
        measureDesign = false;
        const cards = [...drawing.querySelectorAll<HTMLElement>("[data-workflow-node]")];
        const links = drawing.querySelector<SVGSVGElement>(":scope > svg")?.getBBox();
        const left = cards.map(card => card.offsetLeft);
        const right = cards.map(card => card.offsetLeft + card.offsetWidth);
        if (links && (links.width || links.height)) {
          left.push(links.x);
          right.push(links.x + links.width);
        }
        setInitialFrame({ left: left.length ? Math.min(...left) : 0, right: right.length ? Math.max(...right) : WIDTH });
      }
      setFrameWidth(box.closest<HTMLElement>("[data-workflow-drawing-area]")?.clientWidth ?? width);
      setAvailableWidth(width);
      setAvailableHeight(box.clientHeight);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [fitToWidth]);

  const gesture = useRef<{ mode: "move" | "connect"; id: string; pointerId: number; start: Point; offset: Point; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const panning = useRef<{ id: number; startX: number; startY: number; left: number; top: number } | null>(null);
  const [moving, setMoving] = useState<(Point & { id: string }) | null>(null);
  const [wire, setWire] = useState<{ from: string; to: Point; over?: string } | null>(null);
  // Imported designs can start far from (0, 0). Frame their contents in the preview.
  const leftmost = diagram.nodes.length ? Math.min(...diagram.nodes.map(node => node.x)) : 0;
  const editorOrigin = initialFrame ? Math.min(leftmost, initialFrame.left - 20,
    Math.round((initialFrame.left + initialFrame.right - frameWidth) / 2)) : 0;
  const offsetX = framing ? leftmost - 20 : editorOrigin;
  const offsetY = framing && diagram.nodes.length ? Math.min(...diagram.nodes.map(node => node.y)) - 20 : 0;
  const nodes = diagram.nodes.map(node => {
    const position = moving?.id === node.id ? moving : node;
    return { ...node, x: position.x - offsetX, y: position.y - offsetY };
  });
  const wires = diagramWirePaths(nodes, diagram.edges, diagram.returnRouting);
  const wireBounds = Array.from(wires.values());
  const width = Math.max(WIDTH + 40, ...nodes.map(node => node.x + WIDTH + (framing ? 20 : 96)),
    ...wireBounds.map(line => line.right + 20));
  const height = Math.max(framing ? HEIGHT + 40 : 284, ...nodes.map(node => node.y + HEIGHT + (framing ? (isDiagramSymbol(node.kind) ? 76 : 20) : 100)),
    ...wireBounds.map(line => line.bottom + 20));
  const canZoom = fitPreview && availableWidth > 0 && availableWidth < width;
  const fittedScale = canZoom ? availableWidth / width : 1;
  // A narrower card can't fit a readable two-line label. Start at full size in that case.
  const actualSize = sizePreference ? sizePreference === "actual" : fittedScale < 0.72;
  const scale = editorFit && availableWidth > 0 && availableHeight > 0 ? Math.min(1, availableWidth / width, availableHeight / height) : actualSize ? 1 : fittedScale;
  const fittedName = scale < 1 ? { fontSize: Math.min(20, 12 / scale), lineHeight: 1.1 } : undefined;
  const fittedSubtitle = scale < 1 ? { fontSize: Math.min(14, 10 / scale), lineHeight: 1.1 } : undefined;
  const wireFrom = wire && nodes.find(node => node.id === wire.from);
  const fromSymbol = wireFrom && isDiagramSymbol(wireFrom.kind);
  const wireStart = wireFrom && {
    x: wireFrom.x + WIDTH / 2 + (fromSymbol ? DIAGRAM_SYMBOL_SIZE / 2 : 0),
    y: wireFrom.y + (fromSymbol ? HEIGHT / 2 : HEIGHT),
  };
  const highlighted = diagram.nodes.find(node => node.id === (runningId ?? selectedId));
  const highlightX = highlighted && (highlighted.x - offsetX) * scale;
  const highlightY = highlighted && (highlighted.y - offsetY) * scale;
  useEffect(() => {
    const box = viewport.current;
    if (!box || highlightX === undefined || highlightY === undefined) return;
    const activeWidth = WIDTH * scale;
    if (highlightX < box.scrollLeft || highlightX + activeWidth > box.scrollLeft + box.clientWidth) {
      box.scrollLeft = Math.max(0, highlightX - 8);
    }
    const visibleHeight = HEIGHT * scale;
    if (highlightY < box.scrollTop || highlightY + visibleHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, highlightY - 8);
    }
  }, [highlightX, highlightY, scale, availableWidth]);

  function designX(canvasX: number, movingId?: string) {
    const others = diagram.nodes.filter(node => node.id !== movingId).map(node => node.x);
    // Stay inside the visible canvas and the maximum span supported by a saved design.
    const min = Math.max(offsetX, Math.max(0, ...others) - 24000);
    const max = Math.min(0, ...others) + 24000;
    return Math.max(min, Math.min(max, Math.round(canvasX + offsetX)));
  }

  function begin(event: React.PointerEvent<HTMLButtonElement>, mode: "move" | "connect", node: DiagramNode) {
    if (disabled || event.button !== 0 || !event.isPrimary || !surface.current || (mode === "move" && connectFrom)) return;
    const bounds = surface.current.getBoundingClientRect();
    suppressClick.current = false;
    gesture.current = { mode, id: node.id, pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY },
      offset: { x: (event.clientX - bounds.left) / scale - node.x, y: (event.clientY - bounds.top) / scale - node.y }, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function track(event: React.PointerEvent<HTMLElement>, finish = false) {
    const active = gesture.current;
    const pan = panning.current;
    if (pan && viewport.current && pan.id === event.pointerId) {
      viewport.current.scrollLeft = pan.left + pan.startX - event.clientX;
      viewport.current.scrollTop = pan.top + pan.startY - event.clientY;
      if (finish) panning.current = null;
      return;
    }
    if (!active || active.pointerId !== event.pointerId || !surface.current) return;
    const distance = Math.hypot(event.clientX - active.start.x, event.clientY - active.start.y);
    if (!active.moved && distance < 4) {
      if (finish) gesture.current = null;
      return;
    }
    active.moved = true;
    const bounds = surface.current.getBoundingClientRect();
    const point = { x: (event.clientX - bounds.left) / scale, y: (event.clientY - bounds.top) / scale };
    if (active.mode === "move") {
      const next = { x: designX(point.x - active.offset.x, active.id), y: clamp(point.y - active.offset.y + offsetY) };
      if (finish) onMove?.(active.id, next);
      else setMoving({ id: active.id, ...next });
    } else {
      const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-workflow-node]");
      const target = hit && surface.current.contains(hit) ? hit.dataset.workflowNode : undefined;
      if (!finish) setWire({ from: active.id, to: point, over: target });
      else if (target) onConnect?.(active.id, target);
    }
    if (finish) {
      suppressClick.current = true;
      clearGesture();
    }
  }

  function clearGesture() {
    gesture.current = null;
    panning.current = null;
    setMoving(null);
    setWire(null);
  }

  function click(event: React.MouseEvent<HTMLButtonElement>, action: () => void) {
    if (event.detail === 0 || !suppressClick.current) action();
    suppressClick.current = false;
  }

  function arrowMove(event: React.KeyboardEvent<HTMLButtonElement>, node: DiagramNode) {
    if (disabled || connectFrom) return;
    const offsets: Record<string, [number, number]> = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
    const step = offsets[event.key];
    if (!step) return;
    event.preventDefault();
    onMove?.(node.id, { x: designX(node.x + step[0], node.id), y: clamp(node.y + step[1] + offsetY) });
  }

  function pointAt(clientX: number, clientY: number) {
    const bounds = surface.current!.getBoundingClientRect();
    return {
      x: designX((clientX - bounds.left) / scale - WIDTH / 2),
      y: clamp((clientY - bounds.top) / scale + offsetY - HEIGHT / 2),
    };
  }

  function showMenu(target: Element, left: number, top: number, returnTo = target, addAt?: Point) {
    if (disabled || !surface.current || !viewport.current) return;
    const nodeId = target.closest("[data-workflow-node]")?.getAttribute("data-workflow-node");
    const edgeId = target.closest("[data-workflow-edge]")?.getAttribute("data-workflow-edge")
      ?? target.closest("[data-edge-menu-for]")?.getAttribute("data-edge-menu-for");
    const node = diagram.nodes.find(item => item.id === nodeId);
    const edge = diagram.edges.find(item => item.id === edgeId);
    const full = diagram.nodes.length >= 64;
    let items: CanvasMenu["items"];
    let title: string;
    if (node) {
      title = node.name || diagramKindLabels[node.kind];
      const cannotConnect = node.kind === "END" || (node.kind === "START" && diagram.edges.some(item => item.from === node.id));
      items = [
        { label: "Sửa thuộc tính", run: () => onEditNode?.(node.id) },
        { label: "Đổi tên", run: () => { onEditNode?.(node.id); setRenaming({ id: node.id, name: node.name }); } },
        { label: "Thêm bước kế tiếp", disabled: full || node.kind === "END", run: () => onAppend?.(node.id) },
        { label: "Nối tới bước có sẵn", disabled: cannotConnect, run: () => onStartConnection?.(node.id) },
        { label: "Xóa khối", destructive: true, run: () => onRemoveNode?.(node.id) },
      ];
    } else if (edge) {
      title = "Đường nối";
      items = [
        { label: "Sửa đường nối", run: () => onSelectEdge?.(edge.id) },
        { label: "Chèn bước vào giữa", disabled: full, run: () => onInsert?.(edge.id) },
        { label: "Bỏ đường nối", destructive: true, run: () => onRemoveEdge?.(edge.id) },
      ];
    } else {
      title = "Sơ đồ quy trình";
      const point = addAt ?? pointAt(left, top);
      items = (Object.keys(diagramKindLabels) as DiagramKind[]).map(kind => ({
        label: `Thêm khối ${diagramKindLabels[kind]}`, run: () => onDropKind?.(kind, point),
        disabled: full || (kind === "START" && diagram.nodes.some(item => item.kind === "START")),
      }));
      items.push({ label: editorFit ? "Xem ở 100%" : "Xem vừa toàn sơ đồ", run: () => {
        setSizePreference(editorFit ? "actual" : "fit");
        viewport.current?.scrollTo(0, 0);
      } });
    }
    clearGesture();
    setMenu({ left, top, title, items, returnTo });
  }

  function menuFromButton(event: React.MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    const bounds = button.getBoundingClientRect();
    showMenu(button, bounds.left, bounds.bottom);
  }

  function focusCurrentStep() {
    const box = viewport.current;
    const step = box?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!box || !step) return;
    const node = step.getBoundingClientRect();
    const bounds = box.getBoundingClientRect();
    box.scrollBy({ top: node.top - bounds.top - (box.clientHeight - node.height) / 2,
      left: node.left - bounds.left - (box.clientWidth - node.width) / 2 });
    step.focus({ preventScroll: true });
  }

  return (<>
    {(canZoom || (progress && runningId)) && <div className="mb-2 flex flex-wrap justify-end gap-2">
      {progress && runningId && <Button type="button" variant="outline" size="sm" className="min-h-10 sm:min-h-8" onClick={focusCurrentStep}>
        <Crosshair aria-hidden="true" />Đến bước hiện tại
      </Button>}
      {canZoom && <Button type="button" variant="outline" size="sm" className="min-h-10 sm:min-h-8"
        onClick={() => setSizePreference(actualSize ? "fit" : "actual")}>
        {actualSize ? <Scan aria-hidden="true" /> : <ZoomIn aria-hidden="true" />}
        {actualSize ? "Vừa chiều rộng" : "Xem ở 100%"}
      </Button>}
    </div>}
    <div ref={viewport} aria-label="Vùng vẽ sơ đồ" role="region" tabIndex={0} data-workflow-orientation="vertical"
      onContextMenu={event => {
        const target = event.target;
        if (disabled || !(target instanceof Element) || target.closest("input, textarea, [role=menu]")) return;
        event.preventDefault();
        const origin = target.closest("button, [role=button]") ?? event.currentTarget;
        showMenu(target, event.clientX, event.clientY, origin);
      }}
      onKeyDown={event => {
        if (disabled || !(event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))) return;
        if (!(event.target instanceof Element) || event.target.closest("input, textarea, [role=menu]")) return;
        event.preventDefault();
        const bounds = event.target.getBoundingClientRect();
        showMenu(event.target, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
      }}
      className={cn("min-w-0 overflow-auto overscroll-contain bg-muted/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        workspace ? "min-h-0 flex-1" : "max-h-[60dvh] rounded-lg border")}>
      {!disabled && <div className="sticky left-0 top-2 z-20 h-0">
        <Button type="button" size="icon" variant="outline" className="absolute top-0 right-2 size-9 bg-background" aria-label="Thao tác với vùng vẽ" aria-haspopup="menu"
          onClick={event => {
            const button = event.currentTarget;
            const bounds = button.getBoundingClientRect();
            const box = viewport.current!.getBoundingClientRect();
            showMenu(button, bounds.right, bounds.bottom, button, pointAt(box.left + box.width / 2, box.top + box.height / 2));
          }}><Ellipsis /></Button>
      </div>}
      <div ref={surface} className={cn("relative min-h-full", framing ? "mx-auto" : "min-w-full")} style={{ width, height, zoom: scale }}
        onPointerDown={event => {
          if (event.target !== event.currentTarget || !viewport.current || event.button !== 0) return;
          onDismissEditor?.();
          if (event.pointerType !== "mouse") return;
          panning.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY,
            left: viewport.current.scrollLeft, top: viewport.current.scrollTop };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => track(event)}
        onPointerUp={event => track(event, true)}
        onPointerCancel={clearGesture}
        onLostPointerCapture={clearGesture}
        onDragOver={event => {
          if (!disabled && event.dataTransfer.types.includes(paletteMime)) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }
        }}
        onDrop={event => {
          const kind = event.dataTransfer.getData(paletteMime);
          if (disabled || !Object.hasOwn(diagramIcons, kind)) return;
          event.preventDefault();
          onDropKind?.(kind as DiagramKind, pointAt(event.clientX, event.clientY));
        }}>
        <svg width="100%" height="100%" className="pointer-events-none absolute inset-0 text-muted-foreground" aria-hidden={disabled || undefined}>
          <defs>
            {[marker, marker + "-taken"].map(id => <marker key={id} id={id} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
              <path d="M0,0 L7,3.5 L0,7 Z" className={id === marker ? "fill-muted-foreground" : progress ? "fill-transfer-ink" : "fill-primary"} />
            </marker>)}
          </defs>
          {diagram.edges.map(edge => {
            const line = wires.get(edge.id);
            if (!line) return null;
            const followed = progress?.followedEdgeIds.has(edge.id);
            const active = !disabled && edge.id === selectedEdgeId;
            const source = diagram.nodes.find(node => node.id === edge.from);
            const destination = diagram.nodes.find(node => node.id === edge.to);
            return <g tabIndex={disabled ? undefined : 0} role={disabled ? undefined : "button"}
              aria-label={disabled ? undefined : `Đường nối ${source?.name} → ${destination?.name}`} aria-pressed={disabled ? undefined : active}
              onClick={disabled ? undefined : () => onSelectEdge?.(edge.id)}
              onKeyDown={event => {
                if (!disabled && (event.key === " " || event.key === "Enter")) { event.preventDefault(); onSelectEdge?.(edge.id); }
              }} key={edge.id} data-workflow-edge={edge.id} data-followed={followed} className={followed ? "text-transfer-ink" : active ? "text-primary" : undefined}>
              <path d={line.path} fill="none" stroke="currentColor" strokeWidth={active || followed ? 2.75 : 1.75}
                strokeDasharray={followed === false ? "4 4" : undefined} markerEnd={`url(#${active || followed ? marker + "-taken" : marker})`}/>
              {!disabled && <path d={line.path} fill="none" stroke="transparent" strokeWidth="18" className="cursor-pointer pointer-events-auto" />}
              {edge.label && <text x={line.x} y={line.y} textAnchor="middle" className={cn("stroke-background text-[11px] font-medium", !disabled && "pointer-events-auto cursor-pointer",
                followed === false ? "fill-muted-foreground" : "fill-foreground")}
                style={scale < 1 ? { fontSize: Math.min(15, 10 / scale) } : undefined} strokeWidth="4" paintOrder="stroke" strokeLinejoin="round">
                {edge.label.length > 22 ? edge.label.slice(0, 21) + "…" : edge.label}
              </text>}
            </g>;
          })}
          {wire && wireStart && <path d={`M ${wireStart.x} ${wireStart.y} L ${wire.to.x} ${wire.to.y}`}
            fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="5 4" className="text-primary" />}
        </svg>
        {!disabled && selectedEdgeId && wires.has(selectedEdgeId) && <Button type="button" size="icon" variant="outline"
          aria-label="Thao tác với đường nối" aria-haspopup="menu" data-edge-menu-for={selectedEdgeId}
          className="absolute z-10 size-8 bg-background" style={{ left: wires.get(selectedEdgeId)!.x + 12, top: wires.get(selectedEdgeId)!.y }}
          onClick={menuFromButton}><Ellipsis /></Button>}
        {nodes.map((node, index) => {
          const symbol = isDiagramSymbol(node.kind);
          const parallel = node.kind === "PARALLEL_SPLIT" || node.kind === "PARALLEL_JOIN";
          const mark = progress?.nodes.get(node.id);
          const unused = mark?.state === "unvisited";
          const outcome = node.kind === "END" && (mark?.state === "done" || mark?.state === "rejected" || mark?.state === "cancelled");
          const Icon = diagramIcons[node.kind];
          const StatusIcon = mark && mark.state !== "unvisited" ? progressIcons[mark.state] : undefined;
          const subtitle = stepSubtitle(node);
          const descriptionId = `${marker}-description-${index}`;
          const description = [diagramKindLabels[node.kind], subtitle, mark?.label].filter(Boolean).join(" · ");
          const selected = node.id === selectedId;
          const connecting = wire?.from ?? connectFrom;
          const target = Boolean(connecting && connecting !== node.id && node.kind !== "START");
          const highlighted = selected || runningId === node.id || (target && wire?.over === node.id);
          const glyph = <Icon data-workflow-symbol={node.kind} className={cn(
              symbol ? "absolute left-1/2 top-1/2 size-12 -translate-x-1/2 -translate-y-1/2 fill-card text-foreground" : "size-4 shrink-0 text-primary",
              unused && "text-muted-foreground", symbol && (unused || target) && "[&>:first-child]:[stroke-dasharray:2_1]",
              (highlighted || target) && "text-primary",
              mark?.state === "current" && "text-status-pending-ink",
              outcome && mark.state === "done" && "text-positive-ink",
              mark?.state === "cancelled" && "text-muted-foreground",
              symbol && highlighted && "fill-secondary drop-shadow-sm",
              mark?.state === "blocked" && "text-warning-ink",
              mark?.state === "rejected" && "text-negative-ink"
            )} style={symbol ? { width: DIAGRAM_SYMBOL_SIZE, height: DIAGRAM_SYMBOL_SIZE } : undefined} aria-hidden="true"/>;
          const showGrip = !disabled && !connectFrom;
          const contents = <>
            {(symbol || !showGrip) && glyph}
            <span className={cn("min-w-0", symbol && "absolute inset-x-0 mx-auto w-fit max-w-full rounded bg-background px-1 text-center")}
              style={symbol ? { top: (HEIGHT + DIAGRAM_SYMBOL_SIZE) / 2 + 3 } : undefined}>
              <span className="line-clamp-2 whitespace-normal text-sm font-semibold leading-tight" style={fittedName}>{node.name || diagramKindLabels[node.kind]}</span>
              {parallel && node.name && node.name !== diagramKindLabels[node.kind] && <span className="block text-xs text-muted-foreground">{diagramKindLabels[node.kind]}</span>}
              {mark && <span className={cn("flex items-center gap-1 text-xs leading-tight", symbol && "justify-center", outcome && "font-semibold",
                (mark.state === "current" || (outcome && mark.state === "done")) && "w-fit rounded px-1",
                mark.state === "current" && statusColors.pending, outcome && mark.state === "done" && statusColors.complete)} style={fittedSubtitle}>
                {StatusIcon && <StatusIcon className="size-3 shrink-0" aria-hidden="true"/>}<span className="truncate">{mark.label}</span>
              </span>}
              {subtitle && !parallel && subtitle !== node.name && (!symbol || !mark) && <span className={cn("block truncate text-xs font-normal leading-tight text-muted-foreground", !mark && !symbol && "mt-1")} style={fittedSubtitle}>{subtitle}</span>}
            </span>
          </>;
          const canStart = Boolean(onStartConnection && onConnect) && node.kind !== "END"
            && !(node.kind === "START" && diagram.edges.some(edge => edge.from === node.id));
          return <div key={node.id} data-workflow-node={node.id} data-step-state={mark?.state} className={cn(
            "absolute flex items-stretch rounded-lg text-card-foreground",
            !symbol && "border bg-card shadow-sm",
            unused && "text-muted-foreground", unused && !symbol && "border-dashed bg-muted shadow-none",
            !symbol && highlighted && "border-primary ring-2 ring-primary/35",
            !symbol && mark?.state === "current" && "border-status-pending-ink ring-2 ring-status-pending-mark/35",
            !symbol && mark?.state === "blocked" && "ring-2 ring-warning-ink",
            !symbol && target && "border-dashed border-primary",
            moving?.id === node.id && "z-20"
          )} style={{ left: node.x, top: node.y, width: WIDTH, height: HEIGHT }}>
            <span id={descriptionId} className="sr-only">{description}</span>
            {showGrip && <Button type="button" variant="ghost"
              className={cn("h-full w-8 touch-none cursor-grab rounded-l-[inherit] rounded-r-none px-0 text-muted-foreground active:cursor-grabbing max-sm:w-10",
                symbol && "relative left-7 z-10")}
              aria-label={`Di chuyển ${node.name} bằng phím mũi tên`}
              title="Kéo hoặc dùng phím mũi tên để di chuyển"
              onPointerDown={event => begin(event, "move", node)} onClick={event => click(event, () => onSelect?.(node))}
              onKeyDown={event => arrowMove(event, node)}>
              {symbol ? <GripVertical className="size-4" aria-hidden="true"/> : glyph}
            </Button>}
            {disabled ? <div role="group" tabIndex={0} aria-label={node.name || diagramKindLabels[node.kind]} aria-describedby={descriptionId}
              title={[node.name || diagramKindLabels[node.kind], mark?.label, subtitle].filter(Boolean).join(" · ")}
              aria-current={runningId === node.id ? "step" : undefined}
              className="flex h-full w-full items-center gap-2 rounded-[inherit] px-3 focus-visible:ring-2 focus-visible:ring-ring">
              {contents}
              <span className="sr-only">{diagram.edges.filter(edge => edge.from === node.id)
                .map(edge => [progress?.followedEdgeIds.has(edge.id) && "Đã đi qua", edge.label, diagram.nodes.find(target => target.id === edge.to)?.name].filter(Boolean).join(" → ")).join(". ")}</span>
            </div> : renaming?.id === node.id && selected && onRename ? <Input
              data-workflow-inline-name autoFocus aria-label="Sửa tên ngay trên khối" className="my-auto mr-2 min-w-0 flex-1 px-1 text-base"
              maxLength={255} value={renaming.name} onFocus={event => event.currentTarget.select()}
              onChange={event => setRenaming({ id: node.id, name: event.currentTarget.value })}
              onBlur={event => { const name = event.currentTarget.value; setRenaming(null); if (name !== node.name) onRename(node.id, name); }}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
                if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setRenaming(null); }
              }}
            /> : <Button type="button" variant="ghost" aria-pressed={selected} aria-current={runningId === node.id ? "step" : undefined} disabled={disabled}
              aria-label={`Chọn bước ${node.name || diagramKindLabels[node.kind]}`} aria-describedby={descriptionId}
              title={`${node.name || diagramKindLabels[node.kind]} · ${stepSubtitle(node)}`}
              className={cn("h-full min-w-0 flex-1 justify-start gap-1.5 rounded-[inherit] px-2 text-left",
                !disabled && !connectFrom && "touch-none cursor-grab pl-0 active:cursor-grabbing",
                symbol && "hover:bg-transparent dark:hover:bg-transparent")}
              onPointerDown={event => begin(event, "move", node)} onClick={event => click(event, () => onSelect?.(node))}
              onDoubleClick={() => { if (!disabled && !connectFrom && onRename) setRenaming({ id: node.id, name: node.name }); }}
              onKeyDown={event => {
                if (event.key === "F2" && !disabled && !connectFrom && onRename) {
                  event.preventDefault(); onSelect?.(node); setRenaming({ id: node.id, name: node.name });
                } else arrowMove(event, node);
              }}>
              {contents}
            </Button>}
            {!disabled && selected && !connectFrom && <Button type="button" size="icon" variant="outline"
              aria-label={`Thao tác với bước ${node.name}`} aria-haspopup="menu"
              className="absolute -right-2 -top-3 z-10 size-7 rounded-full bg-background max-sm:size-9"
              onClick={menuFromButton}><Ellipsis /></Button>}
            {!disabled && canStart && <Button type="button" variant="ghost"
              aria-label={`Nối từ bước ${node.name}`} title="Kéo đến bước đích hoặc bấm để chọn đích"
              className={cn("absolute z-10 h-8 w-10 -translate-x-1/2 -translate-y-1/2 touch-none cursor-crosshair rounded-full p-0 hover:bg-transparent max-sm:h-10",
                symbol ? "top-1/2" : "top-full left-1/2")}
              style={symbol ? { left: (WIDTH + DIAGRAM_SYMBOL_SIZE) / 2 + 20 } : undefined}
              onPointerDown={event => begin(event, "connect", node)} onClick={event => click(event, () => onStartConnection?.(node.id))}>
              <span className="grid size-4 place-items-center rounded-full border border-primary bg-card text-primary"><Plus className="size-3" /></span>
            </Button>}
          </div>;
        })}
      </div>
    </div>
    {!disabled && menu && <WorkflowCanvasMenu menu={menu} close={() => setMenu(null)}/>}
  </>);
}
