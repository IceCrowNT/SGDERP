"use client";

import { lazy, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CircleAlert, X } from "lucide-react";
import { getContractPreview } from "@/actions/contract-preview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { panel } from "./DeskList";
import { actions, type DeskItem, type DeskView } from "./personal-desk";
import { NavigationIcon, workIcons } from "./NavigationIcon";

const Attachments = lazy(() => import("@/components/contracts/ContractAttachments").then(m => ({ default: m.AttachmentList })));
const tones = {
  approve: "bg-status-pending-soft text-status-pending-ink",
  execute: "bg-status-progress-soft text-status-progress-ink",
  accept: "bg-status-complete-soft text-status-complete-ink",
  supplement: "bg-warning/10 text-warning-ink",
  receive: "bg-muted text-muted-foreground",
  other: "bg-status-progress-soft text-status-progress-ink",
};

export function ActionTag({ row }: { row: DeskItem }) {
  return <span className={cn("inline-flex w-fit rounded-md px-2 py-1 text-xs font-medium", tones[row.action])}>{actions[row.action]}</span>;
}

function ContractInfo({ id }: { id: number }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof getContractPreview>>>();
  useEffect(() => {
    let active = true;
    getContractPreview(id).then(data => { if (active) setResult(data); })
      .catch(() => { if (active) setResult(null); });
    return () => { active = false; };
  }, [id]);
  if (result === undefined) return <Skeleton className="h-20" />;
  if (!result) return <p role="status" className="text-sm text-muted-foreground">Chưa tải được thông tin hợp đồng.</p>;
  return <div>
    <dl className="grid grid-cols-[7rem_1fr] gap-y-3 text-sm">
      <dt className="text-muted-foreground">Người lập</dt><dd>{result.author}</dd>
      <dt className="text-muted-foreground">Phòng ban</dt><dd>{result.department}</dd>
    </dl>
    {!!result.attachments?.length && <Suspense fallback={<Skeleton className="h-16" />}>
      <Attachments id={id} files={result.attachments} />
    </Suspense>}
  </div>;
}

export function DeskPreview({ row, view, wide, close }: {
  row: DeskItem; view: DeskView; wide: boolean; close: () => void;
}) {
  useEffect(() => {
    if (!wide) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[role="dialog"]')) close();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [wide, close]);

  const mine = view === "actionable" || view === "approve";
  const source = <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
    <NavigationIcon {...workIcons[row.kind]} className="size-4" />{row.source}
  </span>;
  const content = <>
    <div className="flex flex-wrap gap-2">
      {mine && <ActionTag row={row} />}
      {row.late && <span className="flex items-center gap-1 rounded-md bg-negative/10 px-2 py-1 text-xs text-negative-ink">
        <CircleAlert className="size-3.5" />Quá hạn
      </span>}
    </div>
    <dl className="grid grid-cols-[minmax(5rem,32%)_1fr] gap-3 rounded-lg bg-muted/50 p-4 text-sm">
      <dt className="text-muted-foreground">{view === "ended" ? "Kết quả" : "Bước xử lý"}</dt>
      <dd className="space-y-1">{row.steps.length ? row.steps.map((text, i) => <p key={i}>{text}</p>) : "Chờ xác định"}</dd>
      <dt className="text-muted-foreground">{view === "ended" || view === "draft" ? "Cập nhật" : "Thời hạn"}</dt>
      <dd>{row.when || "Chưa có hạn"}</dd>
    </dl>
    {row.kind === "contract" && <ContractInfo key={row.id} id={row.id} />}
    <Button asChild className="mt-auto w-full"><Link href={row.href} prefetch={false}>
      {mine && row.approval ? "Mở hồ sơ để duyệt" : "Mở chi tiết"}<ArrowUpRight />
    </Link></Button>
  </>;
  return wide ? <aside aria-label="Xem trước" className={cn(panel, "sticky top-0 flex max-h-[calc(100dvh-10rem)] flex-col gap-4 overflow-y-auto p-5")}>
    <div className="flex items-center justify-between gap-2 border-b pb-3">{source}
      <Button variant="ghost" size="icon-sm" aria-label="Đóng xem trước" onClick={close}><X /></Button>
    </div>
    <h3 className="text-xl font-semibold tracking-tight">{row.title}</h3>{content}
  </aside> : <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[85dvh] overflow-y-auto [overflow-wrap:anywhere]" onCloseAutoFocus={e => { e.preventDefault(); }}>
      <DialogTitle className="pr-6">{row.title}</DialogTitle><DialogDescription asChild>{source}</DialogDescription>
      {content}
    </DialogContent>
  </Dialog>;
}
