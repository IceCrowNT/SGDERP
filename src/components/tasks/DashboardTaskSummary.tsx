"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarDays, ChevronRight, CircleCheck, ClipboardList, FileText, GitPullRequest, Inbox } from "lucide-react";
import { DashboardWorkflowLink } from "@/components/layout/DashboardWorkspace";
import { Button } from "@/components/ui/button";
import type { DeskInbox } from "./desk-inbox";
import { formatCalendarDate } from "@/lib/shared/date";
import { annualListHref } from "@/lib/annual-plan-navigation";
import { dashboardReturnHref, workflowDetailHref } from "@/lib/return-navigation";
import { taskDetailHref } from "@/lib/task-navigation";
import { TaskCreate } from "./TaskCreate";

const date = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short" });
const time = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
function deadlineLabel(value: number, now: number) {
  if (value < now) return `Quá hạn · ${date.format(value)}`;
  if (date.format(value) === date.format(now)) return `Hôm nay · ${time.format(value)}`;
  if (value - now <= 72 * 3_600_000) return `Sắp đến · ${date.format(value)}`;
  return date.format(value);
}
function describeRow(row: DeskInbox["rows"][number], returnHref: string, now: number, showUpdated: boolean) {
  if (row.kind === "plan") {
    const item = row.item;
    const late = !!item.due && Date.parse(item.due + "T23:59:59.999+07:00") < now;
    return {
      key: `plan-${item.id}`, title: item.title, icon: CalendarDays, source: `Kế hoạch năm · ${item.plan}`,
      href: `/plans/${item.planId}?item=${item.id}&returnTo=${encodeURIComponent(returnHref)}`,
      steps: [item.status === "DANG_THUC_HIEN" ? "Tôi đang thực hiện" : "Tôi cần thực hiện"],
      late, when: item.due && `${late ? "Quá hạn · " : ""}${formatCalendarDate(item.due)}`,
    };
  }
  if (row.kind === "contract") {
    return {
      key: `contract-${row.id}`, title: row.title, icon: FileText, source: `Hợp đồng · ${row.code}`,
      href: `/contracts/${row.id}`, steps: row.steps, late: false, when: null,
    };
  }
  if (row.kind === "payment") {
    return {
      key: `payment-${row.id}`, title: row.title, icon: FileText, source: `Đề nghị thanh toán · ${row.code}`,
      href: `/accounting/requests/${row.id}?returnTo=${encodeURIComponent(returnHref)}`, steps: row.steps, late: false, when: null,
    };
  }
  const ticket = row.kind === "task";
  return {
    key: `${row.kind}-${row.id}`, title: row.title, icon: ticket ? ClipboardList : GitPullRequest,
    source: ticket ? "Phiếu giao việc" : `Quy trình · ${row.code}`,
    href: ticket ? taskDetailHref(row.id, returnHref) : workflowDetailHref(row.id, returnHref),
    steps: row.steps, late: !showUpdated && row.deadline !== null && row.deadline < now,
    when: showUpdated ? date.format(row.updated) : row.deadline === null ? null : deadlineLabel(row.deadline, now),
  };
}
const empty = {
  actionable: "Hiện chưa có việc đến lượt bạn.",
  approve: "Hiện chưa có hồ sơ đến lượt bạn duyệt.",
  following: "Chưa có phiếu hoặc hồ sơ bạn đã gửi đang chờ xử lý.",
  ended: "Chưa có kết quả liên quan đến bạn trong 30 ngày qua.",
  coordination: "Chưa có việc chờ phân công hoặc hồ sơ cần điều phối.",
  draft: "Bạn chưa có hồ sơ nháp.",
};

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
          const { key, title, icon: Icon, source, href, steps, late, when } =
            describeRow(row, returnHref, inbox.now, view === "ended" || view === "draft");
          return <li key={key}><Link href={href}
            className="grid gap-2 px-4 py-3 hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_8.5rem_1rem] md:items-center">
            <div className="min-w-0"><p className="break-words text-sm font-semibold">{title}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" aria-hidden />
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
