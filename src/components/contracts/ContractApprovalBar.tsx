import type { ReactNode } from "react";
import { Check, ChevronDown, Clock3, RotateCcw, TriangleAlert, Undo2, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CONTRACT_STATUS, type ContractDetailData } from "@/lib/contract";
import { cn } from "@/lib/utils";
import type { ContractAction } from "./ContractActionDialog";
import { assessmentStep } from "./ContractAssessment";
import { approved } from "./contract-progress";

type Props = {
  data: ContractDetailData;
  busy: boolean;
  blocked?: string | null;
  onAction: (action: ContractAction) => void;
  children: ReactNode;
};

export function ContractApprovalBar({data, busy, blocked, onAction, children}: Props) {
  const parallel = data.status === "DUYET_DONG_THOI";
  const checking = data.status === "THAM_DINH_LAI";
  const turns = data.phase4?.turns ?? [];
  const mine = turns.filter(t => t.mine && t.state === "pending");
  const multiple = mine.length > 1;
  const review = data.canReview && (!(parallel || checking) || mine.length > 0);
  const delegate = data.canAssign || data.canRecall;
  const noCandidate = delegate && !data.legalCandidates.length;
  const assessment = assessmentStep(data);
  const label = blocked ? "Chưa thể duyệt" : assessment?.role ?? CONTRACT_STATUS[data.status].replace(/^Chờ /, "");
  const activeRole = checking && !blocked ? (mine[0] ?? turns.find(turn => turn.state === "pending"))?.label : undefined;
  const progress = parallel ? turns.filter(approved).length + "/4" : null;
  const details = [label, progress, ...(activeRole ? [activeRole] : mine.map(t => t.label))].filter(Boolean).join(" · ");
  const warning = blocked || noCandidate;
  const assignLabel = data.canRecall ? "Giao lại" : "Giao";
  const recallAndReview = data.canRecall && review;
  const actionClass = cn("h-10 gap-1 has-[>svg]:px-2",
    recallAndReview ? "@max-[23rem]/approval:text-xs @max-[23rem]/approval:has-[>svg]:px-1"
      : delegate && review && "@max-[20rem]/approval:text-xs @max-[20rem]/approval:has-[>svg]:px-1.5");
  const iconClass = recallAndReview ? "hidden" : "hidden @min-[26rem]/approval:block";

  return <section aria-label="Bước hiện tại" className={cn(
    "@container/approval order-first flex h-[calc(3rem+1px)] min-w-0 shrink-0 items-center gap-1 rounded-xl border px-1",
    warning ? "border-warning/30 bg-warning/5" : "border-transfer/20 bg-status-progress-soft/65")}>
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" tone={warning ? "warning" : "info"} title={details} aria-label={"Chi tiết bước duyệt · " + details}
          className={cn("h-10 min-w-10 flex-1 shrink justify-start gap-1 font-semibold has-[>svg]:px-1",
            recallAndReview && "@max-[27rem]/approval:justify-center",
            !delegate && "@min-[26rem]/approval:gap-2 @min-[26rem]/approval:has-[>svg]:px-2")}>
          {warning ? <TriangleAlert aria-hidden /> : <Clock3 aria-hidden className={recallAndReview
            ? "@min-[27rem]/approval:hidden" : delegate && review ? "hidden @min-[30rem]/approval:block" : iconClass} />}
          <span className={cn(activeRole ? "text-left leading-tight whitespace-normal" : "truncate",
            recallAndReview && "@max-[27rem]/approval:hidden",
            progress && (multiple ? "hidden @min-[25rem]/approval:block" : "hidden @min-[22rem]/approval:block"))}>{activeRole ?? label}</span>
          {progress && <span className="shrink-0 rounded-full bg-transfer/10 px-1.5 py-0.5 text-xs tabular-nums">{progress}</span>}
          <ChevronDown aria-hidden className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Chi tiết bước duyệt" className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-3 [overflow-wrap:anywhere]">
        {children}
      </PopoverContent>
    </Popover>
    {delegate && <Button variant="outline" tone="info" className={actionClass} disabled={busy || noCandidate}
      title={noCandidate ? "Chưa có người nhận thẩm định" : assignLabel + " thẩm định Pháp chế"}
      onClick={() => onAction({type:"assign"})}>
      <UserRoundPlus aria-hidden className={iconClass} />{assignLabel}
    </Button>}
    {data.canRecall && <Button variant="outline" tone="warning" className={actionClass} disabled={busy}
      title="Thu hồi việc thẩm định Pháp chế" onClick={() => onAction({type:"recall"})}>
      <RotateCcw aria-hidden className={iconClass} />Thu hồi
    </Button>}
    {review && <div role="group" aria-label="Xử lý bản đang đọc" className="flex shrink-0 gap-1">
      {(["return", "approve"] as const).map(type => {
        const returning = type === "return";
        const text = returning ? (parallel ? "Từ chối" : checking ? "Yêu cầu sửa" : "Trả bổ sung")
          : checking ? "Đồng ý" : assessment?.action ?? "Duyệt";
        const shortText = !returning && data.status === "THAM_DINH_PHAP_CHE" ? "Hoàn tất" : null;
        const Icon = returning ? Undo2 : Check;
        const button = <Button key={type} variant={returning ? "outline" : "default"} tone={returning ? "warning" : "positive"}
          className={cn(actionClass, !delegate && "@min-[26rem]/approval:gap-2")} aria-label={text} title={text}
          disabled={busy || (!returning && !!blocked)}
          onClick={multiple ? undefined : () => onAction({type, turn:mine[0]})}>
          <Icon aria-hidden className={iconClass} />
          {shortText ? <>
            <span className={delegate ? "hidden @min-[29rem]/approval:inline" : "hidden @min-[28rem]/approval:inline"}>{text}</span>
            <span className={delegate ? "@min-[29rem]/approval:hidden" : "@min-[28rem]/approval:hidden"}>{shortText}</span>
          </> : text}
          {multiple && <ChevronDown aria-hidden className="size-3.5" />}
        </Button>;
        if (!multiple) return button;
        return <DropdownMenu key={type}>
          <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
          <DropdownMenuContent align="end" aria-label={text + " theo vai trò"}>
            {mine.map(turn => <DropdownMenuItem key={turn.id} onSelect={() => onAction({type, turn})}>
              {turn.label}
            </DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>;
      })}
    </div>}
  </section>;
}
