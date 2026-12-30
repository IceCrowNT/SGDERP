"use client";

import { formatCalendarDate } from "@/lib/shared/date";
import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Building2, ChevronLeft, ChevronRight, ClockAlert, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createRequestId } from "@/lib/request-id";
import { matchesSearchText } from "@/lib/search-text";
import type { AnnualPlanCommand, AnnualPlanIndex, AnnualPlanSummary } from "@/lib/annual-plan";
import { PlanStatus, updateTime } from "./AnnualPlanDisplay";
import { AnnualPlanEditor } from "./AnnualPlanEditor";
import { annualOverviewFilter, annualOverviewHref, type AnnualOverviewFilter } from "@/lib/annual-plan-navigation";

const planColumns = "lg:grid-cols-[minmax(10rem,1.3fr)_6.5rem_minmax(12rem,1fr)_8rem_6.75rem]";

function PlanProgress({ plan }: { plan: AnnualPlanSummary }) {
  if (plan.status === "NHAP") return <span>Đang lập kế hoạch · {plan.total} đầu việc</span>;
  if (plan.status === "CHO_DUYET") return <span>{plan.total} đầu việc đã trình</span>;
  if (!plan.total) return <span>Chưa có đầu việc trong phạm vi đang xem</span>;

  const { active, notStarted, unreported } = plan.progress;
  const segments = [
    { count: plan.done, label: "hoàn thành", color: "bg-chart-complete" },
    { count: active, label: "đang làm", color: "bg-chart-progress" },
    { count: notStarted, label: "chưa bắt đầu", color: "bg-chart-receive" },
    { count: unreported, label: "chưa cập nhật", color: "bg-chart-neutral/40" },
  ].filter(segment => segment.count > 0);
  return <div className="max-w-72 space-y-1.5">
    <div aria-hidden="true" className="flex h-2 gap-px overflow-hidden rounded-full bg-card">
      {segments.map(segment => <span key={segment.label} className={segment.color} style={{ flexGrow: segment.count }} />)}
    </div>
    <p className="text-xs leading-5 text-muted-foreground">{unreported === plan.total
      ? `Chưa có cập nhật thực hiện · ${plan.total} đầu việc`
      : segments.map((segment, index) => <Fragment key={segment.label}>
        {index > 0 && " · "}<span className="whitespace-nowrap">{segment.count} {segment.label}</span>
      </Fragment>)}</p>
  </div>;
}

export function AnnualPlanOverview({ data, year }: { data: AnnualPlanIndex; year: number }) {
  const [command, setCommand] = useState<AnnualPlanCommand | null>(null);
  const router = useRouter();
  const params = useSearchParams();
  const search = params.get("q")?.slice(0, 255) ?? "";
  const requested = annualOverviewFilter(params.get("view"));
  const canSeePending = data.canReview || data.departments.length > 0;
  const view = data.attentionItems === null || (requested === "pending" && !canSeePending) ? "all" : requested;
  const available = data.departments.filter(dept => !data.plans.some(plan => plan.departmentId === dept.id));
  const matchingPlans = data.plans.filter(p => matchesSearchText(p.department + " " + p.title, search));
  const byId = new Map(matchingPlans.map(plan => [plan.id, plan]));
  const pending = matchingPlans.filter(plan => plan.status === "CHO_DUYET");
  const plans = view === "pending" ? pending : matchingPlans;
  const items = (data.attentionItems ?? []).flatMap(item => {
    const plan = byId.get(item.planId);
    return plan ? [{ ...item, plan }] : [];
  });
  const overdue = items.filter(item => item.overdue);
  const blocked = items.filter(item => item.blocker);
  const overdueIdsByPlan = new Map<number, number[]>();
  for (const item of overdue) {
    const ids = overdueIdsByPlan.get(item.planId);
    if (ids) ids.push(item.id);
    else overdueIdsByPlan.set(item.planId, [item.id]);
  }
  const requestedPlanId = Number(params.get("planId"));
  const scopedId = view === "overdue" && Number.isSafeInteger(requestedPlanId) && requestedPlanId > 0 ? requestedPlanId : undefined;
  const scopedPlan = scopedId ? data.plans.find(plan => plan.id === scopedId) : undefined;
  const showItems = view === "overdue" || view === "blocked";
  const selectedItems = view === "blocked" ? blocked : scopedId ? overdue.filter(item => item.planId === scopedId) : overdue;
  const overviewHref = (targetYear = year) => annualOverviewHref(targetYear, view, search, targetYear === year ? scopedId : undefined);
  function detailHref(planId: number, itemId?: number) {
    const query = new URLSearchParams({ returnTo: overviewHref() });
    if (itemId !== undefined) query.set("item", String(itemId));
    return `/plans/${planId}?${query}`;
  }
  function filterButton(value: AnnualOverviewFilter, label: string, count: number) {
    return <Button type="button" variant={view === value ? "secondary" : "outline"} aria-pressed={view === value}
      className="h-10" onClick={() => window.history.pushState(null, "", annualOverviewHref(year, value, search))}>
      {label} <span className="tabular-nums">({count})</span>
    </Button>;
  }
  return <section className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">Kế hoạch năm</h1>
      {available.length > 0 && <Button onClick={() => setCommand({ kind: "createPlan", departmentId: available.length === 1 ? available[0].id : 0, year, title: "", requestId: createRequestId() })}>
        <Plus aria-hidden="true" />Lập kế hoạch</Button>}
    </header>
    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1">
        <Label htmlFor="annual-year">Năm kế hoạch</Label>
        <div className="flex items-center gap-1">
          {year > 1900 && <Button asChild variant="outline" size="icon-lg"><Link aria-label="Năm trước" href={overviewHref(year - 1)}><ChevronLeft /></Link></Button>}
          <form onSubmit={e => { e.preventDefault(); const v = Number(new FormData(e.currentTarget).get("year")); if (Number.isInteger(v) && v >= 1900 && v <= 2200) router.push(overviewHref(v)); }} className="flex gap-1">
            <Input id="annual-year" name="year" aria-label="Năm kế hoạch" className="h-10 w-24" type="number" required min={1900} max={2200} defaultValue={year} />
            <Button type="submit" variant="outline" className="h-10">Xem</Button>
          </form>
          {year < 2200 && <Button asChild variant="outline" size="icon-lg"><Link aria-label="Năm sau" href={overviewHref(year + 1)}><ChevronRight /></Link></Button>}
        </div>
      </div>
      <div className="relative min-w-44 max-w-md flex-1">
        <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden="true" />
        <Input type="search" className="h-10 pl-9" aria-label="Tìm phòng ban hoặc kế hoạch" placeholder="Tìm phòng ban hoặc kế hoạch" value={search} maxLength={255}
          onChange={e => window.history.replaceState(null, "", annualOverviewHref(year, view, e.target.value))} />
      </div>
    </div>
    {data.attentionItems !== null && <div role="group" aria-label="Tổng quan kế hoạch" className="flex flex-wrap gap-2">
      {filterButton("all", "Tất cả kế hoạch", matchingPlans.length)}
      {canSeePending && filterButton("pending", "Kế hoạch chờ duyệt", pending.length)}
      {filterButton("overdue", "Việc quá hạn", overdue.length)}
      {filterButton("blocked", "Việc có vướng mắc", blocked.length)}
    </div>}
    {scopedId && <div className="flex flex-wrap items-center gap-2 text-sm">
      <span>{scopedPlan ? `${scopedPlan.department} · ${scopedPlan.title}` : "Kế hoạch đã chọn"}</span>
      <Link href={annualOverviewHref(year, "overdue", search)} className="text-muted-foreground underline underline-offset-4">Bỏ lọc kế hoạch</Link>
    </div>}
    {showItems && (selectedItems.length > 0 ? <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {selectedItems.map(item =>
        <li key={item.id}><Link href={detailHref(item.planId, item.id)}
          className="flex items-center justify-between gap-3 p-4 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-primary">
          <div className="min-w-0 space-y-1">
            <span className="block break-words font-semibold">{item.title}</span>
            <span className="block text-sm text-muted-foreground">{item.plan.department} · {item.plan.title} · {item.assignee ?? "Chưa giao"}</span>
            {view === "blocked" && <span className="line-clamp-2 break-words text-sm">{item.blocker}</span>}
            {item.due && <span className="block text-sm text-muted-foreground">Hạn {formatCalendarDate(item.due)}</span>}
          </div><ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </Link></li>)}
    </ul> : <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
      {view === "blocked" ? "Chưa ghi nhận vướng mắc ở các việc đang mở" : "Không có việc quá hạn"} trong phạm vi đang xem.
    </p>)}
    {!showItems && (!plans.length ? <div className="space-y-2 rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
      {search || view === "pending" ? <p>{view === "pending" ? "Không có kế hoạch chờ duyệt trong phạm vi đang xem." : "Không có kế hoạch phù hợp với bộ lọc."}</p> : <>
        <p className="font-medium text-foreground">Chưa có kế hoạch nào trong phạm vi của bạn cho năm {year}.</p>
        {available.length > 0
          ? <p>Chọn “Lập kế hoạch” để tạo bản nháp cho phòng bạn phụ trách.</p>
          : <p>Chỉ người phụ trách phòng có quyền quản lý kế hoạch mới xem được bản nháp của phòng.</p>}
        {data.canReview && <p>Khi trưởng phòng trình duyệt, kế hoạch sẽ xuất hiện ở đây để bạn xem xét.</p>}
        {data.canViewAllEffective && <p>Bạn có thể xem kế hoạch của mọi phòng sau khi kế hoạch có hiệu lực.</p>}
        {!data.canReview && !data.canViewAllEffective && !available.length && <p>Kế hoạch có việc giao cho bạn sẽ xuất hiện sau khi được duyệt.</p>}
      </>}
    </div> :
      <div className="divide-y overflow-hidden rounded-xl border bg-card">
        <div className={`hidden gap-4 bg-muted/50 px-4 py-3 text-xs font-semibold text-muted-foreground lg:grid ${planColumns}`}>
          <span>Phòng / kế hoạch</span><span>Trạng thái</span><span>Tiến trình</span><span>Cập nhật kết quả</span><span />
        </div>
        {plans.map(plan => {
          const lateIds = overdueIdsByPlan.get(plan.id);
          return <div key={plan.id} className={`relative grid gap-2 p-4 hover:bg-muted/40 lg:items-center lg:gap-4 ${planColumns}`}>
            <div className="flex min-w-0 items-start gap-3"><Building2 className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <Link href={detailHref(plan.id)} className="min-w-0 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary">
                <span className="block break-words font-semibold">{plan.department}</span>
                <span className="block break-words text-sm text-muted-foreground">{plan.title}</span>
                {plan.canApprove && <span className="sr-only">Mở để duyệt</span>}
              </Link>
            </div>
            <PlanStatus status={plan.status} />
            <div className="min-w-0 space-y-1 text-sm tabular-nums">
              <span className="sr-only">Tiến trình</span><PlanProgress plan={plan} />
              {lateIds && <Link href={lateIds.length === 1 ? detailHref(plan.id, lateIds[0]) : annualOverviewHref(year, "overdue", search, plan.id)}
                aria-label={`${lateIds.length} việc quá hạn · ${plan.department} · ${plan.title}`}
                className="relative z-10 inline-flex min-h-6 items-center gap-1 rounded-sm text-xs font-medium text-negative-ink underline-offset-4 hover:underline focus-visible:outline-2">
                <ClockAlert className="size-3.5" aria-hidden="true" />{lateIds.length} việc quá hạn
              </Link>}
            </div>
            <span className="text-sm text-muted-foreground"><span className="sr-only">Cập nhật kết quả · </span>{updateTime(plan.latestUpdate)}</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" className="relative z-10 min-h-10">
                <Link href={detailHref(plan.id) + "&view=overview"} aria-label={`Tổng quan · ${plan.department}`}>Tổng quan</Link>
              </Button>
              {plan.canApprove && <span aria-hidden="true" className="text-xs font-medium text-primary">Mở để duyệt</span>}
            </div>
          </div>;
        })}
      </div>)}
    {command && <AnnualPlanEditor initial={command} departments={available} onClose={() => setCommand(null)}
      onSaved={r => { setCommand(null); router.push(`/plans/${r.planId}`); }} />}
  </section>;
}
