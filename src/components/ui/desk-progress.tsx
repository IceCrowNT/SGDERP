import { cn } from "@/lib/utils";

export function DeskProgress({ progress }: {
  progress?: { done: number; total: number; percent: number } | null;
}) {
  // Khi chưa biết có bao nhiêu bước, giữ nguyên mô tả bước đang xử lý.
  if (!progress || progress.total <= 0) return null;
  const { done, total, percent } = progress;
  const complete = done === total;
  return <span className="mt-1 flex max-w-56 flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums">
    <span className="h-1 grow basis-10 overflow-hidden rounded-full bg-border" aria-hidden>
      <span className={cn("block h-full rounded-full", complete ? "bg-positive-mark" : "bg-status-progress-ink")}
        style={{ width: percent + "%" }} />
    </span>
    <span className="min-w-24 text-muted-foreground">
      <span className="sr-only">Đã hoàn thành </span>{done}/{total} bước ·{" "}
      <span className={cn("font-medium", complete ? "text-status-complete-ink" : "text-status-progress-ink")}>{percent}%</span>
    </span>
  </span>;
}
