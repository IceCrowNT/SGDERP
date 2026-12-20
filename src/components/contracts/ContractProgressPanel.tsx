"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Clock3, History, Layers, Maximize2, Minimize2, Undo2, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { versionLabel, type ContractDetailData } from "@/lib/contract";
import { cn } from "@/lib/utils";
import { ContractProgressDiagram } from "./ContractProgressDiagram";
import { ReviewTurns } from "./ContractNegotiation";
import { getContractProgress, type ContractProgress } from "./contract-progress";

type Props = {
  data: ContractDetailData;
  viewingVersion: number;
  children: ReactNode;
};

function ProgressHeader({ data, viewingVersion, progress, expanded }: Omit<Props, "children"> & {
  progress: ContractProgress;
  expanded: boolean;
}) {
  const { current, returnedBy, reason } = progress;
  const returned = data.status === "BO_SUNG";
  const Icon = returned ? Undo2 : Clock3;
  const version = data.version ? versionLabel(data.version) + " · Đợt " + data.round
    : data.workingFile ? versionLabel(0) + " · Bản nháp" : "Bản nháp";
  return <div className="space-y-2.5 px-3 py-3 @min-[25rem]:px-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold tabular-nums">
        <Layers aria-hidden className="size-4 text-muted-foreground" />
        {expanded && <span>{data.code} ·</span>} {version}
      </h3>
      <ul aria-label="Chú thích sơ đồ" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-positive-mark" />Đã xong</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-status-progress-ink ring-2 ring-status-progress-ink/15" />Đang xử lý</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full border border-dashed border-current" />Dự kiến</li>
      </ul>
    </div>
    {viewingVersion > 0 && viewingVersion !== data.version && <p className="text-xs text-muted-foreground">
      Đang đọc {versionLabel(viewingVersion)}. Sơ đồ hiển thị tiến độ hiện tại của hồ sơ trên {versionLabel(data.version)}.
    </p>}
    {data.phase4 && (data.status === "THAM_DINH_LAI" || (!expanded && data.status !== "THUONG_THAO"))
      ? <div className="space-y-2 rounded-lg border p-2.5">
        <ReviewTurns phase={data.phase4} />
        {data.status === "THAM_DINH_LAI" && data.phase4.turns.some(t => t.role === "KE_TOAN_TRUONG" && t.state === "pending") &&
          <p className="border-t pt-2 text-xs text-muted-foreground">Trưởng phòng Kế toán duyệt sau Kế toán trưởng.</p>}
      </div>
      : data.status !== "THUONG_THAO" && <div className={cn("flex gap-2 rounded-lg p-2.5 text-sm",
      returned ? "bg-warning/10 text-warning-ink" : "bg-status-progress-soft text-transfer-ink")}>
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

function ProgressViews({ data, viewingVersion, children, expanded, action }: Props & {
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
    <TabsContent value="diagram" className="min-h-0 min-w-0 overflow-y-auto">
      <ProgressHeader data={data} viewingVersion={viewingVersion} progress={progress} expanded={expanded} />
      <ContractProgressDiagram progress={progress} expanded={expanded} />
    </TabsContent>
    <TabsContent value="timeline" className="min-h-0 min-w-0 overflow-y-auto p-4">{children}</TabsContent>
  </Tabs>;
}

export function ContractProgressPanel(props: Props) {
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
