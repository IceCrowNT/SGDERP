"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Ban, Check, Clock3, History, Layers, Maximize2, Minimize2, Undo2, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { contractVersionName, type ContractDetailData } from "@/lib/contract";
import { cn } from "@/lib/utils";
import { ContractProgressDiagram } from "./ContractProgressDiagram";
import { ReviewTurns } from "./ContractNegotiation";
import { getContractProgress, inactiveContractStep, type ContractProgress } from "./contract-progress";

type Props = {
  data: ContractDetailData;
  viewingVersion: number;
  viewingLabel?: string;
  children: ReactNode;
};

function ExpandedProgressHeader({ data, progress }: { data: ContractDetailData; progress: ContractProgress }) {
  const { current, returnedBy, reason } = progress;
  const returned = data.status === "BO_SUNG";
  const Icon = returned ? Undo2 : current.state === "done" ? Check : current.state === "cancelled" ? Ban : Clock3;
  const version = data.version ? contractVersionName(data) + " · Đợt " + data.round
    : data.workingFile ? "Bản soạn thảo · Chưa trình" : "Bản nháp";
  return <div className="space-y-2.5 px-3 py-3 @min-[25rem]:px-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold tabular-nums">
        <Layers aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span>{data.code} · {version}</span>
      </h3>
      <ul aria-label="Chú thích sơ đồ" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-positive-mark" />Đã xong</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-chart-progress ring-2 ring-status-progress-ink/15" />Đang xử lý</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full border border-dashed border-current" />Dự kiến</li>
      </ul>
    </div>
    {data.phase4 && data.status === "THAM_DINH_LAI"
      ? <div className="rounded-lg border p-2.5">
        <ReviewTurns phase={data.phase4} />
      </div>
      : data.status !== "THUONG_THAO" && <div className={cn("flex gap-2 rounded-lg p-2.5 text-sm",
      current.state === "done" ? "bg-status-complete-soft text-positive-ink" : current.state === "cancelled" ? "bg-status-neutral-soft text-status-neutral-ink"
      : returned || data.status === "CHO_XAC_NHAN_LAI" ? "bg-status-warning-soft text-status-warning-ink" : "bg-status-progress-soft text-status-progress-ink")}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{[current.label, current.detail].filter(Boolean).join(" · ")}</p>
        {current.time && <p className="text-xs tabular-nums">{current.time}</p>}
        {returned && <>
          {returnedBy && <p className="text-foreground">{returnedBy} trả bổ sung.</p>}
          {reason && <p className="whitespace-pre-line text-foreground">{reason}</p>}
          <p className="text-xs">Khi trình lại, hồ sơ sẽ qua duyệt nội bộ từ đầu.</p>
        </>}
      </div>
    </div>}
  </div>;
}

const tabStyle = "h-10 px-2 text-xs data-[state=active]:text-transfer-ink @min-[22rem]:px-3.5 @min-[22rem]:text-sm md:h-8";
const sizeStyle = "min-h-10 gap-1.5 text-xs has-[>svg]:px-1.5 @min-[22rem]:text-sm md:min-h-8";

function ProgressViews({ data, viewingVersion, viewingLabel, children, expanded, action }: Props & {
  expanded: boolean;
  action: ReactNode;
}) {
  const [view, setView] = useState("diagram");
  const progress = useMemo(() => getContractProgress(data), [data]);
  return <Tabs value={view} onValueChange={setView} className="@container min-h-0 min-w-0 gap-0 [overflow-wrap:anywhere]">
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-1 px-2 pt-3 @min-[25rem]:px-4">
      <TabsList aria-label="Cách xem tiến độ" className="group-data-[orientation=horizontal]/tabs:h-auto">
        <TabsTrigger value="diagram" className={tabStyle}><Workflow aria-hidden />Sơ đồ</TabsTrigger>
        <TabsTrigger value="timeline" className={tabStyle}><History aria-hidden />Lịch sử</TabsTrigger>
      </TabsList>
      {(expanded || view === "diagram") && action}
    </div>
    <TabsContent value="diagram" className={cn("min-h-0 min-w-0 overflow-y-auto", !expanded && "pt-3")}>
      {expanded && <ExpandedProgressHeader data={data} progress={progress} />}
      {viewingVersion !== data.version && <p className="px-3 pb-3 text-xs text-muted-foreground @min-[25rem]:px-4">
        Đang xem {viewingVersion ? (viewingLabel ?? contractVersionName(data, viewingVersion)).toLowerCase()
          : data.phase4?.stage === "external" ? "bản sau thương thảo chưa trình" : "bản bổ sung chưa trình"}.
        Sơ đồ hiển thị tiến độ của bản đã trình gần nhất.
      </p>}
      <ContractProgressDiagram progress={progress} expanded={expanded} />
    </TabsContent>
    <TabsContent value="timeline" className="min-h-0 min-w-0 overflow-y-auto p-4">{children}</TabsContent>
  </Tabs>;
}

export function ContractProgressPanel(props: Props) {
  if (inactiveContractStep(props.data)) return <div className="min-h-0 overflow-y-auto p-4">{props.children}</div>;
  return <Dialog>
    <ProgressViews {...props} expanded={false} action={
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" tone="info" className={sizeStyle}>
          <Maximize2 aria-hidden />Mở rộng
        </Button>
      </DialogTrigger>
    } />
    <DialogContent showCloseButton={false}
      className="flex max-h-[90dvh] w-[95vw] max-w-6xl flex-col gap-0 overflow-hidden rounded-xl p-0 sm:max-w-6xl">
      <DialogTitle className="sr-only">Tiến độ hợp đồng {props.data.code}</DialogTitle>
      <DialogDescription className="sr-only">{props.data.title}</DialogDescription>
      <ProgressViews {...props} expanded action={
        <DialogClose asChild>
          <Button type="button" variant="ghost" size="sm" tone="info" className={sizeStyle}>
            <Minimize2 aria-hidden />Thu gọn
          </Button>
        </DialogClose>
      } />
    </DialogContent>
  </Dialog>;
}
