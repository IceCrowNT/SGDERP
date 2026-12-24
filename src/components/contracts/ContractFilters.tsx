"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CONTRACT_STATUS, registerHref, type ContractQuery } from "@/lib/contract";

function isDay(value: string) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}

export function ContractFilters({ query }: { query: ContractQuery }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filters, setFilters] = useState(query);
  const { q, status, partner, from, to } = filters;
  const extra = [partner, from, to].filter(Boolean).length;
  const [open, setOpen] = useState(!!extra);
  const [submitted, setSubmitted] = useState(!!(query.from || query.to));
  const fromRef = useRef<HTMLInputElement>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const invalidFrom = !isDay(from);
  const dateError = invalidFrom || !isDay(to) ? "Nhập ngày hợp lệ theo dạng ngày/tháng/năm."
    : from && to && from > to ? "Ngày kết thúc phải bằng hoặc sau ngày bắt đầu." : "";
  const error = submitted && dateError;

  function apply(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    if (dateError) {
      setOpen(true);
      requestAnimationFrame(() => (invalidFrom ? fromRef : toRef).current?.focus());
      return;
    }
    const next = registerHref({ ...filters, partner: partner.trim(), q: q.trim(), page: 1 });
    startTransition(() => router.push(next, { scroll: false }));
  }

  function clear() {
    const reset: ContractQuery = { view: query.view, q: "", status: "", partner: "", from: "", to: "", page: 1 };
    setFilters(reset);
    setSubmitted(false);
    setOpen(false);
    startTransition(() => router.push(registerHref(reset), { scroll: false }));
  }

  return (
    <form role="search" aria-label="Lọc hợp đồng" onSubmit={apply} className="space-y-3 p-3 sm:p-4">
      {/* Nếu gửi ngay trước khi React sẵn sàng, trình duyệt vẫn giữ đúng phạm vi đang xem. */}
      <Input type="hidden" name="view" value={query.view} />
      <Input type="hidden" name="status" value={status} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full @min-[46rem]:min-w-52 @min-[46rem]:flex-1">
          <Search aria-hidden className="absolute top-3 left-3 size-4 text-muted-foreground" />
          <Input type="search" name="q" value={q} maxLength={255} onChange={e => setFilters({ ...filters, q: e.target.value })}
            aria-label="Tìm theo mã hồ sơ, số hợp đồng, tên, đối tác hoặc mã số thuế" placeholder="Tìm mã, tên hợp đồng, đối tác…"
            className="h-10 pl-9" />
        </div>
        <Select value={status || "all"} onValueChange={value =>
          setFilters({ ...filters, status: value === "all" ? "" : value as ContractQuery["status"] })}>
          <SelectTrigger aria-label="Trạng thái" className="min-h-10 w-full @min-[28rem]:w-auto @min-[28rem]:min-w-44">
            <SelectValue>{status ? CONTRACT_STATUS[status] : "Trạng thái mặc định"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem className="min-h-10" value="all">Trạng thái mặc định</SelectItem>
            <SelectItem className="min-h-10" value="DA_CAT">{CONTRACT_STATUS.DA_CAT}</SelectItem>
            <SelectItem className="min-h-10" value="DA_DUNG">{CONTRACT_STATUS.DA_DUNG}</SelectItem>
            <SelectSeparator />
            {Object.entries(CONTRACT_STATUS).filter(([key]) => key !== "DA_CAT" && key !== "DA_DUNG").map(([key, label]) =>
              <SelectItem key={key} className="min-h-10" value={key}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" aria-expanded={open} aria-controls="contract-filters"
          onClick={() => setOpen(!open)} className="min-h-10">
          <SlidersHorizontal aria-hidden />Bộ lọc{extra > 0 && ` (${extra})`}
          <ChevronDown aria-hidden className={open ? "rotate-180" : undefined} />
        </Button>
        <Button type="submit" variant="secondary" tone="info" disabled={pending} className="min-h-10">
          {pending && <Loader2 className="animate-spin" aria-hidden />}Tìm kiếm
        </Button>
        {(q || status || extra > 0 || query.q || query.status || query.partner || query.from || query.to) &&
          <Button type="button" variant="ghost" onClick={clear} disabled={pending} className="min-h-10">
            <X aria-hidden />Xóa lọc
          </Button>}
      </div>
      <div id="contract-filters" hidden={!open} className="space-y-2">
        <div className="grid gap-3 @min-[38rem]:grid-cols-3">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="contract-partner">Đối tác</Label>
            <Input id="contract-partner" name="partner" maxLength={255} placeholder="Tên đối tác" className="h-10"
              value={partner} onChange={e => setFilters({ ...filters, partner: e.target.value })} />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="contract-from">Ngày lập từ</Label>
            <DatePicker id="contract-from" label="Ngày lập từ" name="from" className="sm:h-10" ref={fromRef}
              aria-invalid={!!error && invalidFrom} aria-describedby={error ? "contract-date-error" : undefined}
              value={from} onValueChange={value => setFilters({ ...filters, from: value })} />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="contract-to">Ngày lập đến</Label>
            <DatePicker id="contract-to" label="Ngày lập đến" name="to" className="sm:h-10" ref={toRef}
              aria-invalid={!!error && !invalidFrom} aria-describedby={error ? "contract-date-error" : undefined}
              value={to} onValueChange={value => setFilters({ ...filters, to: value })} />
          </div>
        </div>
        {error && <p role="alert" id="contract-date-error" className="text-sm text-negative-ink">{error}</p>}
      </div>
    </form>
  );
}
