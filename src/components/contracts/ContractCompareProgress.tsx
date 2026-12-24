"use client";

import { useEffect, useState } from "react";
import { Check, Clock3, Loader2, Minus } from "lucide-react";
import type { CompareProgress } from "@/lib/contract-compare-progress";
import { cn } from "@/lib/utils";

const steps = ["Đọc tệp", "Ghép trang", "AI đối chiếu", "Lưu báo cáo"];
const stageIndex = { read: 0, match: 1, ai: 2, save: 3, done: 4 };
const sections = {
  party: "Thông tin các bên",
  identity: "Thông tin nhận diện",
  clauses: "Điều khoản",
  signature: "Khu vực ký tên",
};

function pageRanges(pages: number[]) {
  const labels = [];
  for (let i = 0; i < pages.length; i++) {
    const first = pages[i];
    while (pages[i + 1] === pages[i] + 1) i++;
    labels.push(first === pages[i] ? String(first) : first + "–" + pages[i]);
  }
  return labels.join(", ");
}

function describe(progress?: CompareProgress) {
  switch (progress?.stage) {
    case "read": {
      const source = progress.source === "scan" ? "bản quét"
        : progress.file > 1 ? `tệp đính kèm ${progress.file - 1}` : "bản ký nháy";
      return `Đang đọc ${source} · Trang ${progress.page}/${progress.total}`;
    }
    case "match":
      return `Đang ghép ${progress.prints} trang bản ký nháy với ${progress.scans} trang bản quét`;
    case "ai": {
      if (progress.completed === progress.total) return "Đang tổng hợp kết quả đối chiếu";
      const pages = [...new Set(progress.pages)].sort((a, b) => a - b);
      const kinds = [...new Set(progress.kinds)];
      return [
        "AI đang đối chiếu" + (pages.length ? ` trang ${pageRanges(pages)} của bản quét` : ""),
        kinds.length === 1 && sections[kinds[0]],
      ].filter(Boolean).join(" · ");
    }
    case "save": return "Đang lưu báo cáo đối chiếu";
    case "done": return "Đã lưu báo cáo đối chiếu";
    default: return "Đang chuẩn bị tài liệu";
  }
}

export function ContractCompareProgress({ progress, startedAt }: { progress?: CompareProgress; startedAt: number }) {
  const [now, setNow] = useState(startedAt);
  const done = progress?.stage === "done";
  useEffect(() => {
    if (done) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [done, startedAt]);

  const elapsed = (done && progress.elapsedMs != null) ? progress.elapsedMs : now - startedAt;
  const index = stageIndex[progress?.stage ?? "read"];
  const skipAI = progress && "ai" in progress && !progress.ai;
  const ai = progress?.stage === "ai" && progress.total > 0 ? progress : undefined;
  const percent = done ? 100 : ai && ai.completed < ai.total
    ? Math.min(99, Math.round(ai.completed * 100 / ai.total)) : undefined;

  return <div className="@container w-full min-w-0 space-y-2 text-sm">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <div role="status" aria-atomic="true" className="flex min-w-0 flex-1 basis-48 flex-wrap items-baseline gap-x-3">
        <h2 className={cn("font-semibold @lg:text-base", done ? "text-positive-ink" : "text-transfer-ink")}>
          {describe(progress)}
        </h2>
        {ai && <span className="tabular-nums">Đã xong {ai.completed}/{ai.total} nhóm nội dung</span>}
        {percent != null && <strong className={cn("tabular-nums", done ? "text-positive-ink" : "text-transfer-ink")}>
          {percent}%
        </strong>}
      </div>
      <span role="timer" className="flex items-center gap-1.5 text-muted-foreground tabular-nums">
        <Clock3 aria-hidden className="size-4" />{Math.max(0, Math.floor(elapsed / 1000))} giây
      </span>
    </div>
    <div role="progressbar" aria-label={ai ? "Tiến độ đối chiếu các nhóm nội dung" : "Tiến độ xử lý bản quét"}
      aria-valuenow={percent} className="h-1.5 overflow-hidden rounded-full bg-transfer/15">
      {percent == null
        ? <div className="h-full bg-linear-to-r from-transparent via-transfer/60 to-transparent motion-safe:animate-pulse" />
        : <div className={cn("h-full rounded-full motion-safe:transition-[width]", done ? "bg-positive" : "bg-transfer")}
            style={{ width: `${percent}%` }} />}
    </div>
    <ol className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs @lg:flex @lg:items-center @lg:justify-between @2xl:text-sm">
      {steps.map((label, i) => {
        const skipped = skipAI && i === 2;
        const current = index === i;
        const completed = i < index && !skipped;
        return <li key={label} aria-current={current ? "step" : undefined}
          className={cn("flex items-center gap-1.5", current ? "font-semibold text-transfer-ink"
            : completed ? "text-positive-ink" : "text-muted-foreground")}>
          {skipped ? <Minus aria-hidden className="size-4" />
            : completed ? <><Check aria-hidden className="size-4" /><span className="sr-only">Đã xong </span></>
              : current ? <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
                : <span aria-hidden className="grid size-4 place-items-center rounded-full border border-current text-xs">{i + 1}</span>}
          {skipped ? "Bỏ qua AI" : label}
        </li>;
      })}
    </ol>
  </div>;
}
