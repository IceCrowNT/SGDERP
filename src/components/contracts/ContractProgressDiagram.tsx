"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Archive, Ban, Check, ChevronDown, Circle, Clock3, FileCheck2, FilePenLine,
  Handshake, LockKeyhole, PenLine, Repeat2, Undo2, Users, type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ContractProgress, ProgressNode, ProgressState } from "./contract-progress";

const marks = {
  done: { label: "Đã xong", icon: Check, tone: "bg-status-complete-soft text-status-complete-ink", box: "border-positive-mark/50 shadow-xs" },
  active: { label: "Đang xử lý", icon: Clock3, tone: "bg-status-progress-soft text-status-progress-ink", box: "border-status-progress-ink bg-status-progress-soft/65 text-status-progress-ink ring-3 ring-status-progress-ink/10" },
  pending: { label: "Dự kiến", icon: Circle, tone: "text-current", box: "border-dashed border-muted-foreground/60 text-muted-foreground" },
  returned: { label: "Trả bổ sung", icon: Undo2, tone: "bg-status-warning-soft text-status-warning-ink", box: "border-warning-ink/65 bg-warning/5 text-warning-ink" },
  cancelled: { label: "Đã hủy", icon: Ban, tone: "bg-status-neutral-soft text-status-neutral-ink", box: "border-chart-neutral/50 bg-status-neutral-soft text-status-neutral-ink" },
} as const;
const nodeClass = "flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border bg-card px-1 py-2.5 text-center font-semibold text-balance [overflow-wrap:anywhere]";
const labelClass = "w-fit self-center justify-self-center px-1 py-0.5 text-center text-xs font-medium text-muted-foreground";
type Props = { progress: ContractProgress; expanded: boolean };

function Mark({ state, icon }: { state: ProgressState; icon?: LucideIcon }) {
  const mark = marks[state];
  const Icon = state === "pending" && icon ? icon : mark.icon;
  return <span className={cn("grid size-5 shrink-0 place-items-center rounded-full", mark.tone)}>
    <span className="sr-only">{mark.label} </span>
    <Icon className={state === "pending" && icon ? "size-[19px]" : "size-3.5 stroke-[2.5]"} aria-hidden />
  </span>;
}

function Step({ id, node, details, icon, className }: {
  id: string; node: ProgressNode; details?: boolean; icon?: LucideIcon; className?: string;
}) {
  return <div data-step={id} aria-current={node.state === "active" ? "step" : undefined}
    className={cn(nodeClass, marks[node.state].box, className)}>
    <Mark state={node.state} icon={icon} />
    <span>{node.label}</span>
    {details && node.detail && <span className={cn("text-xs font-normal text-pretty", node.state === "done" && "text-muted-foreground")}>
      {node.detail}
    </span>}
  </div>;
}

function ReviewSummary({ progress, open, toggle }: {
  progress: ContractProgress; open: boolean; toggle: () => void;
}) {
  const id = useId();
  const { assessment, reviews, approvedCount } = progress;
  return <>
    <Button type="button" variant="outline" data-step="assessment" aria-controls={id} aria-expanded={open}
      aria-label={assessment.label + " " + approvedCount + "/" + reviews.length + " · " + marks[assessment.state].label}
      aria-current={assessment.state === "active" && !open ? "step" : undefined}
      className={cn(nodeClass, marks[assessment.state].box,
        "h-auto gap-1.5 px-0.5 text-xs whitespace-normal focus-visible:border-transfer-ink focus-visible:ring-transfer-ink/60 @min-[25rem]:text-[13px]",
        assessment.state === "done" && "hover:bg-status-complete-soft aria-expanded:bg-status-complete-soft")}
      onClick={toggle}>
      <span className="inline-flex items-center gap-1">
        <Mark state={assessment.state} />
        <span className={cn("inline-flex items-center gap-0.5 text-xs tabular-nums", assessment.state === "done" && "text-status-complete-ink")}>
          {approvedCount}/{reviews.length}
          <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", open && "rotate-180")} />
        </span>
      </span>
      <span>{assessment.label}</span>
    </Button>
    <ol id={id} data-step="list" aria-label="Chi tiết thẩm định" hidden={!open}
      className={cn("col-span-full space-y-2.5 rounded-xl border bg-card p-3", marks[assessment.state].box)}>
      {reviews.map(item => <li key={item.label} aria-current={open && item.state === "active" ? "step" : undefined}
        className={cn("flex min-w-0 items-start gap-2", item.state === "active" ? "text-status-progress-ink" : "text-foreground")}>
        <Mark state={item.state} />
        <div className="flex min-w-0 flex-1 flex-col gap-x-2 gap-y-0.5 [overflow-wrap:anywhere] @min-[24rem]:flex-row @min-[24rem]:justify-between">
          <span className="shrink-0 font-semibold">{item.label}</span>
          <span className={cn("text-xs @min-[24rem]:text-right",
            item.state === "returned" ? "text-warning-ink" : item.state !== "active" && "text-muted-foreground")}>
            {item.detail || marks[item.state].label}
          </span>
        </div>
      </li>)}
    </ol>
  </>;
}

function Negotiation({ node, expanded }: { node: ProgressNode; expanded: boolean }) {
  const active = node.state === "active";
  return <div data-step="negotiation" aria-current={active ? "step" : undefined}
    className={cn(nodeClass, marks[node.state].box, "flex-row gap-2 px-2 py-3 @min-[25rem]:gap-3",
      active && "border-2 border-status-progress-ink shadow-sm",
      expanded ? "col-start-1 row-start-1 w-full @min-[42rem]:col-start-2 @min-[42rem]:max-w-76"
        : "col-span-full w-[92%] max-w-72")}>
    {active ? <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-status-progress-ink text-on-action dark:text-card @min-[25rem]:size-10",
      expanded && "@max-[42rem]:hidden")}>
      <Handshake className="size-6" aria-hidden />
    </span> : <Mark state={node.state} icon={Handshake} />}
    <div className={cn("min-w-0 space-y-0.5 text-left", expanded && "@max-[42rem]:text-center")}>
      <p className={cn("font-semibold", active && "text-sm @min-[26rem]:text-base")}>{node.label}</p>
      {node.detail && <p className={cn("text-sm font-medium", active && "text-foreground")}>{node.detail}</p>}
      {node.time && <p className="text-xs font-normal text-muted-foreground">{node.time}</p>}
    </div>
  </div>;
}

function Branch({ progress: p, expanded }: Props) {
  return <>
    <div className={cn("mx-auto grid justify-items-center",
      expanded ? "grid-cols-[55%_41%] items-center gap-x-[4%] @min-[42rem]:grid-cols-[28%_36%_28%]"
        : "w-[96%] grid-cols-2 gap-x-[6%] gap-y-5")}>
      <Negotiation node={p.negotiation} expanded={expanded} />
      <div data-step="no" className={cn(labelClass, expanded ? "col-start-1 row-start-2 my-4 @min-[42rem]:col-start-2" : "mt-2")}>
        {p.mustReassess ? "Chưa thể duyệt" : "Không thay đổi"}
      </div>
      <div data-step="yes" className={cn(labelClass, "text-warning-ink",
        expanded ? "col-start-2 row-start-1 -mt-4 self-start @min-[42rem]:col-start-3" : "mt-2")}>
        {p.mustReassess ? "Cần kiểm tra" : "Có thay đổi"}
      </div>
      <Step id="repeat" node={p.repeat} icon={Repeat2} details className={cn("gap-1",
        p.repeat.state === "pending" && "border-warning-ink/70 bg-warning/5 text-warning-ink",
        expanded ? "col-start-2 row-start-1 mt-5 w-full max-w-48 @min-[42rem]:col-start-3 @min-[42rem]:w-[87%]"
          : "col-start-2 row-start-3 w-[93%]")} />
      <Step id="approval" node={p.approval} icon={Users} details={!expanded || p.approval.state !== "pending"}
        className={cn("col-start-1 row-start-3 gap-1", expanded
          ? "w-fit px-2 py-2 @min-[42rem]:col-start-2 @min-[42rem]:px-4 @min-[58rem]:flex-row"
          : "w-[93%]")} />
      {expanded && <div data-step="edits" className={cn(labelClass, "col-start-2 row-start-2 text-warning-ink @min-[42rem]:col-start-1 @min-[42rem]:row-start-1 @min-[42rem]:mt-16")}>
        Trả về thương thảo
      </div>}
    </div>
    {expanded && <ul aria-label="Bốn vai trò duyệt đồng thời" className="mx-auto mt-8 grid grid-cols-4 gap-1 @min-[42rem]:w-[84%] @min-[42rem]:gap-x-[2.4%]">
      {p.finalRoles.map((role, i) => <li key={role.label} data-step={"role" + i}
        className={cn(nodeClass, marks[role.state].box, "min-h-12 px-0.5 py-1.5 font-medium")}>
        {role.state !== "pending" && <Mark state={role.state} />}
        {role.label}
        {role.detail && <span className="text-xs font-normal">{role.detail}</span>}
      </li>)}
    </ul>}
    <div data-step="all" className={cn(labelClass, expanded ? "mx-auto mt-6 mb-5" : "mt-4 mb-8 w-[49.12%] justify-self-start")}>
      Khi đủ 4/4
    </div>
  </>;
}

export function ContractProgressDiagram({ progress: p, expanded }: Props) {
  const [open, setOpen] = useState(false);
  const paired = expanded ? "gap-1 @min-[42rem]:flex-row" : p.digital.state === "done" ? "gap-1 py-1" : undefined;
  return <div className="@container min-w-0">
    <div role="group" aria-label="Sơ đồ tiến độ hợp đồng"
      className="relative isolate border-t bg-muted/30 bg-[radial-gradient(var(--color-border)_0.8px,transparent_0.9px)] bg-size-[16px_16px] px-[3%] py-5 text-xs @min-[25rem]:px-[4.2%] @min-[25rem]:text-[13px]">
      <Connectors expanded={expanded} progress={p} open={open} />
      <div className={cn("grid", expanded
        ? "grid-cols-2 gap-x-[9%] gap-y-6 @min-[42rem]:grid-cols-5 @min-[42rem]:gap-x-[3.4%]"
        : "grid-cols-3 gap-x-[6.5%] gap-y-4")}>
        <Step id="start" node={p.start} details={expanded} />
        {p.khdt ? <ol data-step="internal" aria-label="Duyệt nội bộ KHĐT" className="grid min-w-0 gap-3">
          {p.khdt.map((step, i) => <li key={step.label} className="grid">
            <Step id={"internal" + i} node={step} details={expanded} className="gap-1 py-1.5" />
          </li>)}
        </ol> : <Step id="internal" node={p.internal} details={expanded} />}
        {expanded ? p.reviews.map((item, i) => <Step key={item.label} id={"review" + i} node={item} details
          className={cn(i === 0 && "@max-[42rem]:col-start-2 @max-[42rem]:row-start-2",
            i === 1 && "@max-[42rem]:col-start-1 @max-[42rem]:row-start-2",
            i === 2 && "@max-[42rem]:col-span-full @max-[42rem]:w-2/3 @max-[42rem]:justify-self-center")} />)
          : <ReviewSummary progress={p} open={open} toggle={() => setOpen(!open)} />}
      </div>
      <div data-step="lock" className={cn("mx-auto mt-8 mb-6 flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
        p.locked ? "border-positive-mark/50 bg-status-complete-soft text-status-complete-ink" : cn("bg-card", marks.pending.box))}>
        <LockKeyhole aria-hidden className="size-3.5" />
        {p.locked ? "Đã duyệt thẩm định" : "Duyệt thẩm định"}
      </div>
      <Branch progress={p} expanded={expanded} />
      <div className={cn("grid", expanded
        ? "grid-cols-[24%_34%_24%] items-center gap-x-[9%] @min-[42rem]:mx-auto @min-[42rem]:w-[84%] @min-[42rem]:grid-cols-[25%_30%_25%] @min-[42rem]:gap-x-[10%]"
        : cn("grid-cols-3 gap-x-[6.5%]", p.digital.state === "done" && "items-center"))}>
        <Step id="sign" node={p.sign} icon={PenLine} details={expanded} />
        <div className="grid gap-y-3">
          <Step id="paper" node={p.paper} icon={FilePenLine} details={expanded} className={paired} />
          {(expanded || p.digital.state === "done") && <Step id="digital" node={p.digital} icon={FileCheck2} className={paired} />}
        </div>
        <Step id="archive" node={expanded && p.archive.state === "pending" ? {...p.archive, label: "Đối chiếu và lưu trữ"} : p.archive}
          icon={Archive} details={expanded} />
      </div>
    </div>
  </div>;
}

const lineTones = {
  done: "text-positive-mark",
  pending: "text-muted-foreground/75",
  loop: "text-warning-ink/80",
};
type Tone = keyof typeof lineTones;
type Edge = { d: string; tone: Tone; arrow: boolean };
type Point = [number, number];
type Box = { x: number; y: number; top: number; bottom: number; left: number; right: number };

// Bo góc theo đoạn ngắn hơn để đường nối không vượt qua nút ở khổ hẹp.
function route(points: Point[]) {
  const toward = ([x,y]: Point, [endX,endY]: Point) => [
    x + Math.sign(endX - x) * Math.min(8, Math.abs(endX - x) / 2),
    y + Math.sign(endY - y) * Math.min(8, Math.abs(endY - y) / 2),
  ];
  let path = "M" + points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const at = points[i];
    path += " L" + toward(at, points[i-1]) + " Q" + at + " " + toward(at, points[i+1]);
  }
  return path + " L" + points[points.length - 1];
}

function connections(boxes: Record<string, Box>, width: number, p: ContractProgress, expanded: boolean, open: boolean) {
  const { start, internal, assessment, list, review0, review1, review2, lock, negotiation, no, yes, repeat,
    approval, edits, role0, role1, role2, role3, all, sign, paper, digital, archive } = boxes;
  const edges: Edge[] = [];
  const link = (points: Point[], tone: Tone = "pending", arrow = true) => {
    edges.push({ d: route(points), tone, arrow });
  };
  const passed = (step: ProgressNode) => step.state === "done" ? "done" : "pending";
  const across = (a: Box, b: Box, tone?: Tone) => link([[a.right, a.y], [b.left-1, a.y]], tone);
  function down(a: Box, b: Box, tone?: Tone, mid = (a.bottom + b.top) / 2) {
    if (Math.abs(a.x - b.x) < 1) link([[a.x, a.bottom], [a.x, b.top-1]], tone);
    else link([[a.x, a.bottom], [a.x, mid], [b.x, mid], [b.x, b.top-1]], tone);
  }

  const locked = p.locked ? "done" : "pending";
  const narrow = expanded && review0.top > internal.bottom;
  const lastInternal = p.khdt ? boxes.internal1 : internal;
  if (p.khdt) {
    link([[start.right, boxes.internal0.y], [boxes.internal0.left - 1, boxes.internal0.y]], passed(p.start));
    down(boxes.internal0, lastInternal, passed(p.khdt[0]));
  } else across(start, internal, passed(p.start));
  if (!expanded) {
    across(lastInternal, assessment, passed(p.internal));
    if (open) link([[assessment.x, assessment.bottom], [assessment.x, list.top]], passed(p.assessment), false);
    down(open ? list : assessment, lock, locked);
  } else {
    if (narrow) {
      down(lastInternal, review0, passed(p.internal));
      link([[review0.left, review0.y], [review1.right+1, review0.y]], passed(p.reviews[0]));
      down(review1, review2, passed(p.reviews[1]));
    } else {
      across(lastInternal, review0, passed(p.internal));
      across(review0, review1, passed(p.reviews[0]));
      across(review1, review2, passed(p.reviews[1]));
    }
    down(review2, lock, locked);
  }
  down(lock, negotiation, locked);

  const confirmed = p.approval.state === "active" || p.approval.state === "done" ? "done" : "pending";
  const allApproved = passed(p.approval);
  if (!expanded) {
    const y = (negotiation.bottom + no.top) / 2;
    link([[negotiation.x, negotiation.bottom], [negotiation.x, y], [no.x, y], [no.x, no.top]], confirmed, false);
    link([[negotiation.x, y], [yes.x, y], [yes.x, yes.top]], "loop", false);
    down(no, approval, confirmed);
    down(yes, repeat, "loop");
    const right = width * 0.967;
    link([[repeat.right, repeat.y], [right, repeat.y], [right, negotiation.y], [negotiation.right+1, negotiation.y]], "loop");
    link([[approval.x, approval.bottom], [approval.x, all.top]], allApproved, false);
    down(all, sign, allApproved);
  } else {
    const x = negotiation.right - 20;
    link([[x, negotiation.top], [x, yes.y], [yes.left, yes.y]], "loop", false);
    down(yes, repeat, "loop");
    link([[repeat.left, negotiation.y], [negotiation.right+1, negotiation.y]], "loop");
    link([[negotiation.x, negotiation.bottom], [negotiation.x, no.top]], confirmed, false);
    down(no, approval, confirmed);
    if (narrow) {
      link([[approval.right, approval.y], [edits.x, approval.y], [edits.x, edits.bottom]], "loop", false);
      link([[edits.x, edits.top], [edits.x, edits.top-8], [x, edits.top-8], [x, negotiation.bottom+1]], "loop");
    } else {
      link([[approval.left, approval.y], [edits.x, approval.y], [edits.x, edits.bottom]], "loop", false);
      link([[edits.x, edits.top], [edits.x, negotiation.y], [negotiation.left-1, negotiation.y]], "loop");
    }
    // Tách rồi nhập bốn vai trò, không gán phiếu cho những bước dự kiến.
    const split = approval.bottom + 13;
    const join = role0.bottom + 12;
    link([[approval.x, approval.bottom], [approval.x, split]], allApproved, false);
    link([[role1.x, split], [role2.x, split]], allApproved, false);
    link([[role1.x, join], [role2.x, join]], allApproved, false);
    for (const [outer, inner] of [[role0, role1], [role3, role2]]) {
      link([[inner.x, split], [outer.x, split], [outer.x, outer.top-1]], allApproved);
      link([[inner.x, split], [inner.x, inner.top-1]], allApproved);
      link([[outer.x, outer.bottom], [outer.x, join], [inner.x, join]], allApproved, false);
      link([[inner.x, inner.bottom], [inner.x, join]], allApproved, false);
    }
    link([[all.x, join], [all.x, all.top]], allApproved, false);
    down(all, sign, allApproved, all.bottom + 9);
  }
  if (digital) {
    const fork = (sign.right + paper.left) / 2;
    const merge = (archive.left + paper.right) / 2;
    for (const channel of [paper, digital]) {
      link([[sign.right, sign.y], [fork, sign.y], [fork, channel.y], [channel.left-1, channel.y]], passed(p.sign));
      link([[channel.right, channel.y], [merge, channel.y], [merge, archive.y], [archive.left-1, archive.y]], passed(p.archive));
    }
  } else {
    across(sign, paper, passed(p.sign));
    across(paper, archive);
  }
  return edges;
}

function Connectors({ progress, expanded, open }: Props & { open: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const prefix = useId();
  const [edges, setEdges] = useState<Edge[]>([]);
  useEffect(() => {
    const area = svg.current?.parentElement;
    if (!area) return;
    const nodes = area.querySelectorAll<HTMLElement>("[data-step]");
    // Đo theo bố cục trước hiệu ứng phóng của hộp thoại, kể cả khi tên xuống dòng.
    const observer = new ResizeObserver(() => {
      if (!area.clientWidth) return;
      const boxes: Record<string, Box> = {};
      for (const node of nodes) {
        const { offsetLeft: left, offsetTop: top, offsetWidth: w, offsetHeight: h } = node;
        boxes[node.dataset.step!] = { left, top, right: left+w, bottom: top+h, x: left+w/2, y: top+h/2 };
      }
      setEdges(connections(boxes, area.clientWidth, progress, expanded, open));
    });
    observer.observe(area);
    nodes.forEach(node => observer.observe(node));
    return () => observer.disconnect();
  }, [progress, expanded, open]);
  return <svg ref={svg} aria-hidden className="pointer-events-none absolute inset-0 -z-10 size-full">
    <defs>{Object.entries(lineTones).map(([tone, color]) => <marker key={tone} id={prefix + tone}
      markerUnits="userSpaceOnUse" markerWidth={7} markerHeight={8} refX={7} refY={4} orient="auto">
      <path d="M0 0 L7 4 L0 8Z" fill="currentColor" className={color} />
    </marker>)}</defs>
    {edges.map(({ d, tone, arrow }, i) => <path key={i} d={d} className={lineTones[tone]}
      fill="none" stroke="currentColor" strokeWidth={1.5} strokeDasharray={tone === "done" ? undefined : "4 4"}
      strokeLinecap="round" markerEnd={arrow ? "url(#" + prefix + tone + ")" : undefined} />)}
  </svg>;
}
