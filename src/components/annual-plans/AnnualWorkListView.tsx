"use client";

import { formatCalendarDate } from "@/lib/shared/date";
import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { annualListHref } from "@/lib/annual-plan-navigation";
import type { AnnualWorkFilters, AnnualWorkList } from "@/lib/annual-plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WorkStatus } from "./AnnualPlanDisplay";

export function AnnualWorkListView({ mode, data, filters, listHref }: {
  mode: "mine" | "department"; data: AnnualWorkList; filters: AnnualWorkFilters; listHref: string;
}) {
  const [search, setSearch] = useState(filters.search ?? "");
  const [year, setYear] = useState(filters.year ? String(filters.year) : "");
  const [state, setState] = useState<NonNullable<AnnualWorkFilters["state"]>>(filters.state ?? "open");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  function load(next: AnnualWorkFilters) {
    startTransition(() => router.replace(annualListHref(listHref, next), {scroll:false}));
  }
  return <section aria-label="Việc từ kế hoạch" className="space-y-3 rounded-xl border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-lg font-semibold">Việc từ kế hoạch
      <span className="rounded-md bg-muted px-2 py-0.5 text-sm font-medium tabular-nums">{data.total.toLocaleString("vi-VN")} việc</span></h2>
      <Link href="/plans" className="text-sm font-medium text-primary hover:underline">Mở kế hoạch các phòng</Link></div>
    <form onSubmit={e => { e.preventDefault(); void load({ state, search, year: year ? Number(year) : undefined, page: 1 }); }} className="flex flex-wrap gap-2">
      <Input aria-label="Tìm việc từ kế hoạch" type="search" placeholder="Tìm đầu việc" className="h-10 min-w-36 max-w-sm flex-1" value={search} maxLength={255} onChange={e => setSearch(e.target.value)} />
      <Input aria-label="Năm kế hoạch" type="number" placeholder="Năm" className="h-10 w-24" min={1900} max={2200} value={year} onChange={e => setYear(e.target.value)} />
      <Select value={state} onValueChange={value => setState(value as typeof state)}><SelectTrigger className="min-h-10" aria-label="Phạm vi việc kế hoạch"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="open">{mode === "mine" ? "Chưa hoàn thành" : "Cần phân công"}</SelectItem><SelectItem value="done">Hoàn thành</SelectItem><SelectItem value="all">Tất cả</SelectItem></SelectContent></Select>
      <Button variant="outline" type="submit" disabled={pending} className="h-10">{pending ? "Đang tải…" : "Lọc"}</Button>
    </form>
    <div aria-busy={pending} className="divide-y">
      {data.rows.map(row => <Link key={row.id} href={`/plans/${row.planId}?item=${row.id}&returnTo=${encodeURIComponent(listHref)}`}
        className="flex flex-wrap items-center justify-between gap-2 rounded-sm py-3 text-sm hover:bg-muted/40 focus-visible:outline-primary">
        <div className="min-w-0 flex-1"><span className="block break-words font-semibold">{row.title}</span>
          <span className="text-xs text-muted-foreground">{row.plan}{row.parent && ` / ${row.parent}`}</span></div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {mode === "department" && (row.needsReassignment ? "Cần giao lại" : row.assignee || "Chờ phân công")}
          {row.due && <span>Hạn {formatCalendarDate(row.due)}</span>}
          <WorkStatus status={row.status} /><ArrowUpRight aria-hidden="true" className="size-4" /></div>
      </Link>)}
      {!data.rows.length && <p className="py-3 text-sm text-muted-foreground">{mode === "department" && filters.state === "open" ? "Chưa có việc kế hoạch cần phân công." : "Chưa có việc kế hoạch phù hợp."}</p>}
    </div>
    {data.total > data.pageSize && <div className="flex items-center justify-end gap-3">
      <Button variant="outline" disabled={data.page <= 1 || pending} onClick={() => void load({ ...filters, page: data.page - 1 })}>Trang trước</Button>
      <span className="text-sm">{data.page}/{Math.ceil(data.total / data.pageSize)}</span>
      <Button variant="outline" disabled={data.page * data.pageSize >= data.total || pending} onClick={() => void load({ ...filters, page: data.page + 1 })}>Trang sau</Button>
    </div>}
  </section>;
}
