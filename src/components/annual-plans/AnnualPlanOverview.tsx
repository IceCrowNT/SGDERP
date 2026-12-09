"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Building2, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createRequestId } from "@/lib/request-id";
import { matchesSearchText } from "@/lib/search-text";
import type { AnnualPlanCommand, AnnualPlanIndex } from "@/lib/annual-plan";
import { dueLabel, PlanStatus, updateTime } from "./AnnualPlanDisplay";
import { AnnualPlanEditor } from "./AnnualPlanEditor";
import { annualOverviewFilter, annualOverviewHref, type AnnualOverviewFilter } from "./work-list-navigation";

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
  const showItems = view === "overdue" || view === "blocked";
  const selectedItems = view === "blocked" ? blocked : overdue;
  const overviewHref = (targetYear = year) => annualOverviewHref(targetYear, view, search);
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
    {showItems && (selectedItems.length > 0 ? <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {selectedItems.map(item =>
        <li key={item.id}><Link href={detailHref(item.planId, item.id)}
          className="flex items-center justify-between gap-3 p-4 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-primary">
          <div className="min-w-0 space-y-1">
            <span className="block break-words font-semibold">{item.title}</span>
            <span className="block text-sm text-muted-foreground">{item.plan.department} · {item.plan.title} · {item.assignee ?? "Chưa giao"}</span>
            {view === "blocked" && <span className="line-clamp-2 break-words text-sm">{item.blocker}</span>}
            {item.due && <span className="block text-sm text-muted-foreground">Hạn {dueLabel(item.due)}</span>}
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
        <div className="hidden grid-cols-[minmax(0,1fr)_8rem_8rem_9rem_7rem] gap-4 bg-muted/50 px-4 py-3 text-xs font-semibold text-muted-foreground lg:grid">
          <span>Phòng / kế hoạch</span><span>Trạng thái</span><span>Đầu việc đã xong</span><span>Cập nhật kết quả</span><span />
        </div>
        {plans.map(plan => <Link key={plan.id} href={detailHref(plan.id)} className="grid gap-2 p-4 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-primary lg:grid-cols-[minmax(0,1fr)_8rem_8rem_9rem_7rem] lg:items-center lg:gap-4">
          <div className="flex min-w-0 items-start gap-3"><Building2 className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0"><span className="block font-semibold">{plan.department}</span><span className="block break-words text-sm text-muted-foreground">{plan.title}</span></div>
          </div>
          <PlanStatus status={plan.status} />
          <span className="text-sm tabular-nums"><span className="lg:hidden">Đầu việc đã xong: </span>{plan.done}/{plan.total}</span>
          <span className="text-sm text-muted-foreground">{updateTime(plan.latestUpdate)}</span>
          {plan.canApprove
            ? <span className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-primary">Mở để duyệt <ArrowRight aria-hidden="true" className="size-4" /></span>
            : <ArrowRight aria-hidden="true" className="hidden size-4 lg:block" />}
        </Link>)}
      </div>)}
    {command && <AnnualPlanEditor initial={command} departments={available} onClose={() => setCommand(null)}
      onSaved={r => { setCommand(null); router.push(`/plans/${r.planId}`); }} />}
  </section>;
}
