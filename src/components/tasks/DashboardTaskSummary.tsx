"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronRight, CircleCheck, Inbox } from "lucide-react";
import { DashboardWorkflowLink } from "@/components/layout/DashboardWorkspace";
import { NavigationIcon, workIcons } from "@/components/layout/NavigationIcon";
import { Button } from "@/components/ui/button";
import type { DeskInbox } from "./desk-inbox";
import { annualListHref } from "@/lib/annual-plan-navigation";
import { dashboardReturnHref } from "@/lib/return-navigation";
import { TaskCreate } from "./TaskCreate";
import { describeRow, empty } from "./desk-row";

export function DashboardTaskSummary({ inbox }: { inbox: DeskInbox }) {
  const returnHref = dashboardReturnHref("work", useSearchParams());
  const { view, rows, current, pages } = inbox;
  return <section aria-label="Hộp việc cá nhân" className="min-w-0 overflow-hidden rounded-xl border bg-card">
    <header className="flex flex-wrap items-center justify-between gap-2 p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Inbox aria-hidden className="size-5 text-primary" />Hộp việc của tôi</h2>
      <div className="flex flex-wrap items-center gap-2">
        {inbox.annualTotal > 0 && <Button asChild variant="ghost" size="sm"><Link href={annualListHref("/tasks")}>Việc kế hoạch ({inbox.annualTotal})</Link></Button>}
        {inbox.workflow && <Button asChild variant="ghost" size="sm"><Link href="/workflows">Mở quy trình</Link></Button>}
        {inbox.canCreate && <TaskCreate returnHref={returnHref} />}
      </div>
    </header>
    {inbox.available ? <>
      <nav aria-label="Góc nhìn hộp việc" className="flex flex-wrap gap-1 border-b px-3 pb-3">
        {inbox.filters.map(f => <Button key={f.key} asChild size="sm" variant={view === f.key ? "secondary" : "ghost"}>
          <DashboardWorkflowLink view={f.key} aria-current={view === f.key ? "page" : undefined} aria-label={inbox.annualError && f.key === "actionable" ? f.title : `${f.title} ${f.count}`}>
            {f.title}{!(inbox.annualError && f.key === "actionable") && <span className="text-xs tabular-nums text-muted-foreground">{f.count}</span>}
          </DashboardWorkflowLink>
        </Button>)}
      </nav>
      {inbox.annualError && <p role="alert" className="px-4 py-3 text-sm">Việc kế hoạch · {inbox.annualError}</p>}
      {rows.length ? <>
        <div aria-hidden className="hidden grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_8.5rem_1rem] gap-3 bg-muted/40 px-4 py-2 text-xs text-muted-foreground md:grid">
          <span>Công việc / hồ sơ</span><span>{view === "ended" ? "Kết quả" : "Đến lượt ai"}</span><span>{view === "ended" || view === "draft" ? "Cập nhật" : "Thời hạn"}</span>
        </div>
        <ul className="divide-y">{rows.map(row => {
          const { key, title, source, href, steps, late, when } =
            describeRow(row, returnHref, inbox.now, view === "ended" || view === "draft");
          return <li key={key}><Link href={href}
            className="grid gap-2 px-4 py-3 hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_8.5rem_1rem] md:items-center">
            <div className="min-w-0"><p className="break-words text-sm font-semibold">{title}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><NavigationIcon {...workIcons[row.kind]} className="size-4" />
                {source}</p></div>
            <div className="space-y-1 break-words text-sm">{steps.length ? steps.map((step, i) => <p key={i}>{step}</p>) : "Chờ xác định bước xử lý"}</div>
            <span className={late ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>
              {when || <span className="hidden md:inline">—</span>}
            </span><ChevronRight aria-hidden className="hidden size-4 text-muted-foreground md:block" />
          </Link></li>;
        })}</ul>
      </> : !(inbox.annualError && view === "actionable") && <p role="status" className="flex items-center gap-3 p-5 text-sm text-muted-foreground"><CircleCheck aria-hidden className="size-5" />{empty[view]}</p>}
      {pages > 1 && <nav aria-label="Phân trang hộp việc" className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
        <span className="text-xs text-muted-foreground">Trang {current}/{pages} · {inbox.total} mục</span>
        <div className="flex gap-1">{current > 1 && <Button asChild size="sm" variant="outline"><DashboardWorkflowLink view={view} page={current - 1}>Trang trước</DashboardWorkflowLink></Button>}
          {current < pages && <Button asChild size="sm" variant="outline"><DashboardWorkflowLink view={view} page={current + 1}>Trang sau</DashboardWorkflowLink></Button>}</div>
      </nav>}
    </> : <p className="p-4 pt-0 text-sm text-muted-foreground">Chưa có nhóm công việc phù hợp với tài khoản của bạn.</p>}
  </section>;
}
