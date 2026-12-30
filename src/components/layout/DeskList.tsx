"use client";

import { useState, type ComponentProps } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { statusColors } from "@/components/ui/badge";
import { ChevronRight, CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { NavigationIcon, workIcons } from "./NavigationIcon";
import { actions, actionTones, type DeskItem } from "./personal-desk";

export const panel = "min-w-0 rounded-xl border bg-card text-card-foreground shadow-xs";
export const heading = "flex items-center gap-2 text-base font-semibold tracking-tight";

export function ActionTag({ action }: { action: DeskItem["action"] }) {
  const tone = actionTones[action];
  return <span className={cn("inline-flex w-fit rounded-md px-2 py-1 text-xs font-medium", statusColors[tone.role])}>{actions[action]}</span>;
}

export function Count({ value }: { value: number }) {
  return <span className="inline-flex min-w-5 items-center justify-center rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">{value}</span>;
}

export function DeskPages({ rows, ...props }: ComponentProps<typeof DeskList>) {
  const [page, setPage] = useState(1);
  const pages = Math.ceil(rows.length / 10);
  if (pages <= 1) return <DeskList {...props} rows={rows} />;
  const current = Math.min(page, pages);
  return <>
    <DeskList {...props} rows={rows.slice((current - 1) * 10, current * 10)} />
    <DeskPagination page={current} pages={pages} total={rows.length} setPage={setPage} />
  </>;
}

export function DeskPagination({ page, pages, total, setPage }: {
  page: number; pages: number; total: number; setPage: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
      <span className="text-xs text-muted-foreground">Trang {page}/{pages} · {total} mục</span>
      <div className="flex gap-1">
        <Button className="h-10 sm:h-8" size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Trước</Button>
        <Button className="h-10 sm:h-8" size="sm" variant="outline" disabled={page === pages} onClick={() => setPage(page + 1)}>Sau</Button>
      </div>
  </div>;
}

function Deadline({ row }: { row: DeskItem }) {
  return <span className={cn("flex items-center gap-1 text-xs tabular-nums text-muted-foreground",
    row.late && "font-medium text-status-danger-ink", !row.when && "hidden md:block")}>
    {row.late && <CircleAlert aria-hidden className="size-3.5 shrink-0" />}{row.when || "—"}
  </span>;
}

export function DeskList({ rows, table = false, grouped = false }: {
  rows: DeskItem[]; table?: boolean; grouped?: boolean;
}) {
  const columns = "md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_8.5rem] md:items-center md:gap-3";
  return <>
    {table && <div className={cn("hidden bg-muted/60 px-4 py-2.5 text-xs font-medium text-muted-foreground md:grid", columns)}>
      <span>Công việc / Hồ sơ</span><span>Bước xử lý</span><span>Thời hạn</span>
    </div>}
    <ul className="divide-y divide-border/80">
      {rows.map(row => <li key={row.key}>
        <Link href={row.href} prefetch={false} className={cn("grid min-w-0 gap-1.5 px-4 py-3 text-sm [overflow-wrap:anywhere] hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          table ? columns : "grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2")}>
          <div className="min-w-0">
            <p className="flex items-start gap-2 font-medium">
              {!table && !grouped && <NavigationIcon {...workIcons[row.kind]} className="mt-0.5 size-4" />}
              {row.title}
            </p>
            {table && <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <NavigationIcon {...workIcons[row.kind]} className="size-4" />{row.source}
            </p>}
          </div>
          <div className={cn("space-y-1 text-[13px] leading-5", !table && "col-start-1 text-muted-foreground")}>
            {row.steps.length ? row.steps.map((step, i) => <p key={i}>{step}</p>) : "Chờ xác định bước xử lý"}
            {!table && row.when && <Deadline row={row} />}
          </div>
          {table ? <Deadline row={row} /> : <ChevronRight aria-hidden className="col-start-2 row-span-2 row-start-1 size-4 text-muted-foreground" />}
        </Link>
      </li>)}
    </ul>
  </>;
}
