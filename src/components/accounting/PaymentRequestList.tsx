"use client";

import Link from "next/link";
import { useState } from "react";
import { FileText, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { matchesSearchText } from "@/lib/search-text";
import { paymentPriorities, paymentStatusLabels, type PaymentRequestStatus, type PaymentRequestSummary } from "@/lib/payment-request";
import { formatRequestDate, formatRequestMoney, paymentListPaths, PaymentRequestHeading, paymentRequestsPath, PaymentStatus } from "./PaymentRequestLayout";

const scopes = {
  mine: { label: "Hồ sơ của tôi", empty: "Bạn chưa có đề nghị thanh toán" },
  received: { label: "Chờ tôi xử lý", empty: "Chưa có hồ sơ chờ xử lý" },
  submitted: { label: "Toàn bộ đã trình", empty: "Chưa có đề nghị thanh toán nào được trình" },
};

export function PaymentRequestList({ rows, view, canCreate, canViewAll }: {
  rows: PaymentRequestSummary[];
  view: keyof typeof paymentListPaths;
  canCreate: boolean;
  canViewAll: boolean;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<PaymentRequestStatus | "ALL">("ALL");
  const showAuthor = view !== "mine";
  const scope = scopes[view];
  const detailSuffix = view === "submitted" ? "?returnTo=" + encodeURIComponent(paymentListPaths.submitted) : "";
  const statuses = Object.entries(paymentStatusLabels).filter(([value]) => view !== "submitted" || value !== "NHAP");
  const visible = rows.filter(row => (status === "ALL" || row.status === status) && matchesSearchText([row.code, row.description, row.beneficiary, row.authorName].join(" "), query));

  return <div className="space-y-2.5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <PaymentRequestHeading>Đề nghị thanh toán</PaymentRequestHeading>
      {canCreate && <Button asChild className="min-h-10"><Link href={paymentRequestsPath + "/new"}><Plus aria-hidden />Tạo ĐNTT</Link></Button>}
    </div>
    <nav aria-label="Phạm vi hồ sơ" className="flex flex-wrap gap-x-3 border-b">
      {(["mine", "received", "submitted"] as const).map(id => {
        if (id === "submitted" && !canViewAll) return null;
        const active = id === view;
        return <Link key={id} href={paymentListPaths[id]}
          className={"inline-flex min-h-10 items-center border-b-2 text-sm font-medium " + (active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}
          aria-current={active ? "page" : undefined}>{scopes[id].label}</Link>;
      })}
    </nav>
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full @min-[38rem]:max-w-md @min-[38rem]:flex-1"><Search className="absolute top-3 left-3 size-4 text-muted-foreground" aria-hidden />
        <Input aria-label="Tìm hồ sơ" className="h-10 pl-9" placeholder={showAuthor ? "Tìm mã, nội dung, người lập…" : "Mã, nội dung, bên thụ hưởng…"} value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      {view !== "received" && <Select value={status} onValueChange={value => setStatus(value as PaymentRequestStatus | "ALL")}>
        <SelectTrigger aria-label="Lọc trạng thái" className="min-h-10 w-44"><SelectValue>{status === "ALL" ? "Tất cả trạng thái" : paymentStatusLabels[status]}</SelectValue></SelectTrigger>
        <SelectContent><SelectItem value="ALL">Tất cả trạng thái</SelectItem>{statuses.map(([value,label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
      </Select>}
      <p aria-live="polite" className="text-sm whitespace-nowrap text-muted-foreground">{visible.length} hồ sơ</p>
    </div>
    {visible.length ? <div className="overflow-hidden rounded-lg border bg-card">
      <table aria-label={view === "received" ? "Hồ sơ chờ xử lý" : scope.label} className="w-full text-left text-sm @min-[46rem]:table-fixed">
        <colgroup className="hidden @min-[46rem]:table-column-group">
          <col className="w-24"/><col/><col className="w-[17%]"/><col className="w-36 @min-[64rem]:w-[16%]"/><col className="w-24"/><col className="w-48"/>
        </colgroup>
        <thead className="hidden border-b bg-muted/50 text-muted-foreground @min-[46rem]:table-header-group"><tr>
          {["Mã hồ sơ", "Nội dung đề nghị", showAuthor ? "Người lập" : "Bên thụ hưởng", "Số tiền", "Ngày lập", "Trạng thái"].map((label, i) =>
            <th key={label} scope="col" className={"px-2.5 py-2 font-medium " + (i === 3 ? "text-right" : "")}>{label}</th>)}
        </tr></thead>
        <tbody className="block divide-y @min-[46rem]:table-row-group">{visible.map(row => <tr key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 px-3 py-2 hover:bg-muted/30 @min-[46rem]:table-row">
          <td className="@min-[46rem]:px-2.5"><Link className="inline-flex min-h-10 items-center font-semibold text-primary hover:underline @min-[46rem]:break-all" href={paymentRequestsPath + "/" + row.id + detailSuffix}>{row.code}</Link></td>
          <td className="col-span-2 row-start-2 min-w-0 [overflow-wrap:anywhere] @min-[46rem]:px-2.5 @min-[46rem]:py-1.5">{row.description || "—"}<span className="block text-xs text-muted-foreground">{paymentPriorities[row.priority].label}{row.dueDate && " · Hạn " + formatRequestDate(row.dueDate)}</span></td>
          <td className="col-span-2 row-start-3 text-muted-foreground [overflow-wrap:anywhere] @min-[46rem]:px-2.5 @min-[46rem]:py-1.5">{(showAuthor ? row.authorName : row.beneficiary) || "—"}</td>
          <td className="col-start-2 row-start-1 text-right font-medium tabular-nums [overflow-wrap:anywhere] @min-[46rem]:px-2.5">{formatRequestMoney(row.total)}</td>
          <td className="row-start-4 text-xs whitespace-nowrap text-muted-foreground @min-[46rem]:px-2.5 @min-[46rem]:text-sm">{formatRequestDate(row.createdAt)}</td>
          <td className="row-start-4 text-right @min-[46rem]:px-2 @min-[46rem]:text-left"><PaymentStatus status={row.status}/></td>
        </tr>)}</tbody>
      </table>
    </div> : <div className="grid place-items-center gap-2 rounded-lg border bg-card px-4 py-8 text-center">
      <FileText aria-hidden className="size-8 text-muted-foreground"/>
      <p className="font-medium">{rows.length ? "Không có hồ sơ phù hợp" : scope.empty}</p>
      {rows.length > 0 && <Button variant="link" onClick={() => {setQuery(""); setStatus("ALL");}}>Xóa bộ lọc</Button>}
    </div>}
  </div>;
}
