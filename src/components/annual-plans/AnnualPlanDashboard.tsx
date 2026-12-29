"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronRight, CircleAlert, ClipboardCheck, Layers, ListTree } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { AnnualPlanDetail } from "@/lib/annual-plan";
import { annualDashboard } from "@/lib/annual-plan-dashboard";
import { WorkStatus } from "./AnnualPlanDisplay";

export function AnnualPlanDashboard({ plan, onOpen }: { plan: AnnualPlanDetail; onOpen: (id: number) => void }) {
  const { jobs, groups, months, scheduled, results, notes, parents, readable } = useMemo(() => annualDashboard(plan.items), [plan.items]);
  const [groupId, setGroupId] = useState<number | null | undefined>();
  const [month, setMonth] = useState<number>();
  const group = groups.find(row => (row.group?.id ?? null) === groupId);
  const peak = Math.max(...months.map(row => row.jobs.length));
  const effective = plan.status === "CO_HIEU_LUC";
  const reported = effective && plan.progress.unreported < plan.total;
  const metrics = [
    { label: "Đầu việc chính", value: plan.total, icon: Layers, color: "text-transfer-ink" },
    { label: "Việc con", value: jobs.length - plan.total, icon: ListTree, color: "text-status-pending-ink" },
    { label: "Có lịch theo tháng", value: scheduled, total: readable, icon: CalendarDays, color: "text-warning-ink" },
    { label: "Có kết quả thực tế", value: results, total: readable, icon: ClipboardCheck, color: "text-positive-ink" },
  ];
  const selected = month ? months[month - 1].jobs : group?.jobs ?? jobs;
  const label = month ? `Tháng ${month}/${plan.year}` : group ? group.group?.title ?? "Việc ngoài nhóm" : "Tất cả công việc";
  return <section aria-label="Tổng quan kế hoạch phòng ban" className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <h2 className="text-lg font-semibold text-foreground">Tổng quan kế hoạch</h2>
      {plan.sourceLabel && <span className="min-w-0 break-words">Nguồn · {plan.sourceLabel}</span>}
      {plan.status === "CHO_DUYET" && plan.submitter && <span>Người trình · {plan.submitter}</span>}
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {metrics.map(({ label, value, total, icon: Icon, color }) =>
        <Card key={label} className="gap-2 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-medium"><Icon aria-hidden className={cn("size-4 shrink-0", color)} />{label}</div>
          <p className="text-3xl font-semibold tabular-nums">{total === 0 ? "—" : value}{!!total && <span className="text-base font-normal text-muted-foreground"> / {total}</span>}</p>
        </Card>)}
    </div>
    <div className="rounded-lg border bg-muted/30 px-4 py-3 text-sm" id="plan-edit-notice">
      {reported ? <p><strong>Tiến độ {plan.year}</strong> · {plan.done} hoàn thành · {plan.progress.active} đang thực hiện · {plan.progress.notStarted} chưa bắt đầu · {plan.progress.unreported} chưa cập nhật, tính theo đầu việc chính.</p>
        : <p><strong>Chưa có cập nhật trạng thái năm {plan.year} trong phạm vi xem.</strong> Chưa đủ dữ liệu để tính tỷ lệ hoàn thành.</p>}
      {readable < jobs.length && <p>Lịch và kết quả thực tế chỉ tính trên {readable} việc được xem chi tiết.</p>}
    </div>
    {notes.length > 0 && <details className="rounded-lg border border-warning-ink/30 bg-warning-ink/5 px-4 text-sm">
      <summary className="cursor-pointer py-3 font-medium text-warning-ink"><CircleAlert aria-hidden className="mx-1 inline size-4" />{notes.length} mục cần đối chiếu với tài liệu nguồn</summary>
      <ul className="divide-y">{notes.map(item => <li key={item.id} className="py-2">
        <Button variant="link" className="h-auto min-h-10 max-w-full whitespace-normal px-0 text-left" onClick={() => onOpen(item.id)}>{item.title}<ChevronRight /></Button>
        <p className="break-words text-muted-foreground">{item.sourceNote}</p>
      </li>)}</ul>
    </details>}
    {!jobs.length ? <p className="text-sm text-muted-foreground">Chưa có việc trong phạm vi xem.</p> :
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0 space-y-4">
        <Card className="gap-3 p-4 shadow-xs">
          <h3 className="font-semibold">Số việc theo tháng kế hoạch</h3>
          {peak > 0 ? <>
            <div className="grid grid-cols-6 gap-y-2 sm:grid-cols-12">
              {months.map(({ month: number, jobs: { length: count } }) =>
                <Button key={number} variant="ghost" aria-pressed={month === number} disabled={!count}
                  aria-label={`Tháng ${number}, ${count} việc`} className="h-auto w-full min-w-0 flex-col justify-end gap-1 px-0 py-1 text-xs tabular-nums aria-pressed:bg-status-progress-soft"
                  onClick={() => { setGroupId(undefined); setMonth(month === number ? undefined : number); }}>
                  {count}<span className="w-1/2 rounded-t bg-transfer-ink" style={{ height: 76 * count / peak }} />
                  <span className="text-muted-foreground">T{number}</span>
                </Button>)}
            </div>
            <p className="text-xs text-muted-foreground">Tính cả việc con. Một việc có thể xuất hiện ở nhiều tháng.</p>
          </> : <p className="text-sm text-muted-foreground">Chưa có lịch theo tháng.</p>}
        </Card>
        <Card className="gap-1 p-3 shadow-xs">
          <h3 className="px-1 pb-2 font-semibold">Phân bổ theo nhóm</h3>
          {groups.map(({ group: row, jobs: list }) => <Button key={row?.id ?? "none"} variant="ghost"
            aria-pressed={group?.jobs === list} className="h-auto min-h-11 w-full justify-between whitespace-normal px-2 py-2 text-left aria-pressed:bg-status-progress-soft"
            onClick={() => { setMonth(undefined); setGroupId(group?.jobs === list ? undefined : row?.id ?? null); }}>
            <span className="min-w-0 flex-1 break-words">{row?.title ?? "Việc ngoài nhóm"}</span>
            <span className="hidden h-2 w-1/4 rounded-full bg-muted sm:block"><span className="block h-full rounded-full bg-status-pending-mark" style={{ width: list.length / jobs.length * 100 + "%" }} /></span>
            <span className="w-7 text-right tabular-nums">{list.length}</span><ChevronRight aria-hidden />
          </Button>)}
        </Card>
      </div>
      <Card className="min-w-0 gap-0 overflow-hidden py-0 shadow-xs">
        <div className="flex min-h-16 items-center justify-between gap-3 border-b px-4 py-2">
          <h3 className="min-w-0 break-words font-semibold" aria-live="polite">{label} · {selected.length}</h3>
          {(month || group) && <Button variant="outline" onClick={() => { setMonth(undefined); setGroupId(undefined); }}>Bỏ lọc</Button>}
        </div>
        <ul key={label} className="max-h-[35rem] divide-y overflow-y-auto">
          {selected.map(item => <li key={item.id}>
            <Button variant="ghost" onClick={() => onOpen(item.id)}
              className="h-auto w-full justify-between whitespace-normal rounded-none px-4 py-3 text-left">
              <span className="grid min-w-0 flex-1 gap-1 break-words">
                <span>{item.title}</span>
                <span className="text-xs font-normal text-muted-foreground">{[
                  parents.get(item.id)?.title, item.schedule, item.assignee,
                  item.sourceNote && "Cần đối chiếu nguồn",
                ].filter(Boolean).join(" · ")}</span>
                {item.target && <span className="line-clamp-2 font-normal text-muted-foreground">Dự kiến · {item.target}</span>}
                {item.outcome && <span className="line-clamp-2 font-normal text-positive-ink">Thực tế · {item.outcome}</span>}
                {effective && <WorkStatus status={item.status} />}
              </span>
              <ChevronRight aria-hidden className="text-muted-foreground" />
            </Button>
          </li>)}
        </ul>
      </Card>
    </div>}
  </section>;
}
