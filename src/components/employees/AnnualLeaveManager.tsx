"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  Building2, CalendarCheck2, CalendarDays, CalendarHeart, ChevronLeft, ChevronRight,
  FileSpreadsheet, Info, LoaderCircle, Pencil, Search, TriangleAlert, Users, X,
} from "lucide-react";
import { updateAnnualLeave } from "@/actions/annual-leave";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { filterAnnualLeaveRows, updateAnnualLeaveSchema, type AnnualLeaveData, type AnnualLeaveRow } from "@/lib/annual-leave";
import { cn } from "@/lib/utils";

const months = Array.from({ length: 12 }, (_, index) => index + 1);
const pageSize = 8;
const numberFormat = new Intl.NumberFormat("vi-VN");
const display = (value: number | null) => value === null ? "–" : numberFormat.format(value);

type EditorProps = {
  row: AnnualLeaveRow;
  year: number;
  onSaved: (updated: AnnualLeaveRow) => void;
} & ({ field: "startDate"; month?: never } | { field: "month"; month: number });

function LeaveEditor({ row, year, field, month, onSaved, initial, label, onClose }: EditorProps & {
  initial: string | null;
  label: string;
  onClose: () => void;
}) {
  const form = useForm({
    resolver: zodResolver(updateAnnualLeaveSchema),
    defaultValues: { employeeId: row.id, year, version: row.version, field, month, value: initial },
  });
  const { isSubmitting, isDirty } = form.formState;

  function showError(message: string) {
    form.setError("value", { message }, { shouldFocus: true });
    toast.error(message);
  }

  const submit = form.handleSubmit(async input => {
    try {
      const result = await updateAnnualLeave(input);
      if (!result.ok) return showError(result.error);
      onSaved(result.row);
      toast.success("Đã cập nhật " + label.toLocaleLowerCase("vi") + " của " + row.name);
      onClose();
    } catch {
      showError("Không thể lưu thay đổi. Kiểm tra kết nối và thử lại.");
    }
  }, errors => toast.error(errors.value?.message ?? "Vui lòng kiểm tra lại dữ liệu."));

  return <PopoverContent align="center" aria-label={label + " · " + row.name}
    onInteractOutside={event => { if (isSubmitting || isDirty) event.preventDefault(); }}
    onEscapeKeyDown={event => { if (isSubmitting) event.preventDefault(); }}
    className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-2rem)] overflow-auto p-4">
    <Form {...form}>
      <form noValidate onSubmit={submit} className="space-y-3">
        <p className="text-sm font-semibold">{row.name} <span className="text-xs font-normal text-muted-foreground">{row.code}</span></p>
        <FormField control={form.control} name="value" render={({ field: control }) => <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            {field === "startDate"
              ? <DatePicker {...control} label={label} value={control.value ?? ""} disabled={isSubmitting}
                  onValueChange={value => control.onChange(value || null)} />
              : <Input {...control} inputMode="decimal" autoComplete="off" disabled={isSubmitting}
                  value={control.value ?? ""} onFocus={event => event.target.select()}
                  onChange={event => control.onChange(event.target.value.replace(",", ".") || null)}
                  className="h-10 tabular-nums" placeholder="Số ngày" />}
          </FormControl>
          <FormDescription className="text-xs">
            {field === "startDate" ? "Ngày này cũng được cập nhật trong hồ sơ nhân sự." : "Nhập theo bước 0,5 ngày. Để trống nếu chưa có dữ liệu."}
          </FormDescription>
          <FormMessage />
        </FormItem>} />
        <div className="flex items-center justify-end gap-2">
          {initial !== null && <Button type="button" variant="ghost" tone="danger" disabled={isSubmitting}
            className="mr-auto h-10 px-2" onClick={() => {
              form.setValue("value", null, { shouldDirty: true, shouldValidate: true });
              form.setFocus("value");
            }}>Xóa</Button>}
          <Button type="button" variant="outline" className="h-10" disabled={isSubmitting} onClick={onClose}>Hủy</Button>
          <Button type="submit" tone="positive" className="h-10" disabled={isSubmitting}>
            {isSubmitting && <LoaderCircle aria-hidden className="animate-spin" />} Lưu
          </Button>
        </div>
      </form>
    </Form>
  </PopoverContent>;
}

function EditableValue(props: EditorProps) {
  const [open, setOpen] = useState(false);
  const { row, field, year, month } = props;
  const date = field === "startDate";
  const value = date ? row.startDate : row.months[month - 1];
  const label = date ? "Ngày vào làm" : "Phép tháng " + month + "/" + year;
  const text = typeof value === "string" ? value.split("-").reverse().join("/") : display(value);

  return <Popover modal open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button variant="ghost" aria-label={label + " · " + row.name + " · " + (value === null ? "Chưa nhập" : text)}
        className={cn("h-10 w-full min-w-10 gap-1.5 px-0 text-[13px] text-transfer-ink has-[>svg]:px-0 hover:bg-transfer-ink/10 hover:underline focus-visible:ring-inset",
          value === null && "text-muted-foreground", date && "w-auto px-1 font-normal text-foreground has-[>svg]:px-1",
          date && !value && "font-medium text-warning-ink")}>
        {date && !value ? "Bổ sung" : text}
        {date && <Pencil className="size-3.5 text-muted-foreground" aria-hidden />}
      </Button>
    </PopoverTrigger>
    {open && <LeaveEditor {...props} initial={value === null ? null : String(value)} label={label} onClose={() => setOpen(false)} />}
  </Popover>;
}

function sum(rows: AnnualLeaveRow[], key: "used" | "remaining") {
  return rows.reduce<number | null>((amount, row) => row[key] === null ? amount : (amount ?? 0) + row[key], null);
}

function LeaveSummary({ rows, missing, toggleMissing }: {
  rows: AnnualLeaveRow[];
  missing: boolean;
  toggleMissing: () => void;
}) {
  const stats = [
    { icon: Users, title: "Nhân sự", value: rows.length, unit: "người", tone: "bg-status-pending-soft text-nav-violet" },
    { icon: CalendarCheck2, title: "Phép đã dùng", value: sum(rows, "used"), unit: "ngày", tone: "bg-status-progress-soft text-transfer-ink" },
    { icon: CalendarHeart, title: "Phép còn lại", value: sum(rows, "remaining"), unit: "ngày", tone: "bg-status-complete-soft text-positive-ink" },
    { icon: TriangleAlert, title: "Thiếu ngày vào làm", value: rows.filter(row => !row.startDate).length, unit: "hồ sơ", tone: "bg-warning-ink/10 text-warning-ink" },
  ];
  return <section aria-label="Tổng hợp nghỉ phép" className="grid grid-cols-2 overflow-hidden rounded-xl border bg-card shadow-xs xl:grid-cols-4 xl:py-4">
    {stats.map(({ icon: Icon, title, value, unit, tone }, index) => {
      const content = <>
        <span className={cn("hidden size-10 shrink-0 items-center justify-center rounded-xl sm:flex", tone)}><Icon className="size-[22px]" aria-hidden /></span>
        <span>
          <span className="block text-left text-[13px] font-medium text-muted-foreground sm:text-sm">{title}</span>
          <span className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight" aria-label={value === null ? "Chưa có dữ liệu" : undefined}>{display(value)}</span>
            <span className="text-[13px] font-normal text-muted-foreground">{unit}</span>
          </span>
        </span>
      </>;
      const classes = cn("flex items-center gap-3 p-3 sm:px-5 xl:py-0", index % 2 && "border-l",
        index > 1 && "border-t xl:border-t-0", index === 2 && "xl:border-l");
      return index === 3
        ? <Button key={title} variant="ghost" aria-pressed={missing} onClick={toggleMissing}
            className={cn(classes, "h-auto justify-start gap-2 rounded-none whitespace-normal has-[>svg]:px-3 sm:has-[>svg]:px-5 focus-visible:ring-inset",
              missing && "bg-warning-ink/10")}>
            {content}
            {missing ? <X className="ml-auto text-warning-ink" aria-hidden /> : <ChevronRight className="ml-auto text-muted-foreground" aria-hidden />}
          </Button>
        : <div key={title} className={classes}>{content}</div>;
    })}
  </section>;
}

const avatarTones = [
  "bg-status-pending-soft text-nav-violet",
  "bg-status-progress-soft text-transfer-ink",
  "bg-status-complete-soft text-positive-ink",
  "bg-warning-ink/10 text-warning-ink",
];
const mobileLabel = "block text-xs font-medium text-muted-foreground md:hidden";
const remainingTone = "bg-status-complete-soft/60 font-bold text-positive-ink";

function EmployeeLeaveRow({ row, year, reportMonth, onSaved }: Omit<EditorProps, "field" | "month"> & { reportMonth: number }) {
  const initials = row.name.trim().split(/\s+/).slice(-2).map(word => word[0]).join("");
  const edit = { row, year, onSaved };
  const warning = !row.startDate ? "Thiếu ngày vào làm" : row.allowance === null ? "Cần đối chiếu" : null;

  return <tr className="grid grid-cols-12 items-center gap-y-1 border-b px-3 py-4 last:border-0 md:table-row md:h-[58px] md:hover:bg-muted/25">
    <th scope="row" className="col-span-full bg-card text-left font-normal md:sticky md:left-0 md:z-10 md:px-3">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold", avatarTones[row.id % avatarTones.length])}>
          {initials}
        </span>
        <span className="min-w-0">
          <span className="block text-sm leading-snug font-semibold wrap-anywhere">{row.name}</span>
          <span className="block text-xs text-muted-foreground">{row.code}</span>
        </span>
      </div>
    </th>
    <td className="col-span-full text-left text-muted-foreground md:pr-2">
      {row.department || "Chưa gán phòng ban"}
    </td>
    <td className="col-span-full flex items-center justify-between md:table-cell">
      <span className={mobileLabel}>Ngày vào làm</span>
      <EditableValue {...edit} field="startDate" />
    </td>
    {warning ? <td colSpan={3} className="col-span-full py-1 md:border-r">
      <span className="inline-flex items-center gap-1.5 rounded-md bg-warning-ink/10 px-2 py-1.5 text-xs font-medium text-warning-ink">
        <TriangleAlert aria-hidden className="size-4" />{warning}
      </span>
      {row.used !== null && <span className="block text-xs text-muted-foreground">Đã dùng {display(row.used)} ngày</span>}
    </td> : <>
      <td className="col-span-4 py-1.5 font-medium"><span className={mobileLabel}>Phép năm</span>{display(row.allowance)}</td>
      <td className="col-span-4 py-1.5"><span className={mobileLabel}>Đã dùng</span>{display(row.used)}</td>
      <td className={cn("col-span-4 py-1.5 text-[15px] md:border-r", remainingTone,
        row.remaining === null && "text-muted-foreground")}>
        <span className={mobileLabel}>Còn lại</span>{display(row.remaining)}
      </td>
    </>}
    {months.map(month => <td key={month} className={cn("col-span-3 border-t px-0 pt-1.5 min-[400px]:col-span-2 md:border-t-0 md:pt-0",
      month === reportMonth && "bg-status-progress-soft/70", month > reportMonth && "bg-muted/30")}>
      <span className={mobileLabel}>T{month}</span>
      <EditableValue {...edit} field="month" month={month} />
    </td>)}
    <td className={cn("col-span-full flex items-center justify-between border-t py-2 md:table-cell md:border-t-0 md:border-l",
      row.unpaid === null && "text-muted-foreground",
      row.unpaid !== null && row.unpaid > 0 && "bg-warning-ink/10 font-bold text-warning-ink")}>
      <span className={mobileLabel}>Không lương (năm)</span>
      <span className="w-16 md:contents">{display(row.unpaid)}</span>
    </td>
  </tr>;
}

function Pagination({ page, count, onChange }: { page: number; count: number; onChange: (page: number) => void }) {
  const total = Math.ceil(count / pageSize);
  const pages = Array.from({ length: total }, (_, i) => i + 1)
    .filter(number => number === 1 || number === total || Math.abs(number - page) <= 1);
  return <footer className="flex flex-wrap items-center justify-between gap-1 border-t px-3 py-2 text-[13px] text-muted-foreground sm:px-5">
    <span aria-live="polite">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, count)} trong {count} nhân sự</span>
    {total > 1 && <nav aria-label="Phân trang nhân sự" className="flex items-center gap-1">
      <Button variant="ghost" size="icon-lg" aria-label="Trang trước" disabled={page === 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft aria-hidden />
      </Button>
      <span className="sm:hidden">{page}/{total}</span>
      {pages.map((number, i) => <span key={number} className="hidden items-center gap-1 sm:flex">
        {number - pages[i-1] > 1 && <span aria-hidden className="px-2">…</span>}
        <Button variant={number === page ? "default" : "ghost"} tone={number === page ? "info" : undefined}
          aria-current={number === page ? "page" : undefined} aria-label={"Trang " + number} size="icon"
          onClick={() => onChange(number)}>{number}</Button>
      </span>)}
      <Button variant="ghost" size="icon-lg" aria-label="Trang sau" disabled={page === total} onClick={() => onChange(page + 1)}>
        <ChevronRight aria-hidden />
      </Button>
    </nav>}
  </footer>;
}

export function AnnualLeaveManager({ data }: { data: AnnualLeaveData }) {
  const router = useRouter();
  const [changingYear, startTransition] = useTransition();
  const { year, currentYear, currentMonth, departments } = data;
  const [rows, setRows] = useState(data.rows);
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("all");
  const [missing, setMissing] = useState(false);
  const [reportMonth, setReportMonth] = useState(year === currentYear ? currentMonth : 12);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const years = Array.from({ length: currentYear + 2 - 2025 }, (_, index) => currentYear + 1 - index);
  const filters = { departmentId: department === "all" ? undefined : Number(department), q: query.trim(), missing };
  const filtered = filterAnnualLeaveRows({ ...data, rows }, filters);
  const currentPage = Math.max(1, Math.min(page, Math.ceil(filtered.length / pageSize)));
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const hasFilters = !!(filters.q || filters.departmentId || missing);

  function resetFilters() {
    setQuery("");
    setDepartment("all");
    setMissing(false);
    setPage(1);
  }

  function updateRow(updated: AnnualLeaveRow) {
    setRows(current => current.map(row => row.id === updated.id ? updated : row));
  }

  async function exportReport() {
    setExporting(true);
    try {
      const params = new URLSearchParams({ year: String(year), month: String(reportMonth) });
      if (filters.q) params.set("q", filters.q);
      if (filters.departmentId) params.set("departmentId", department);
      if (missing) params.set("missing", "1");
      const response = await fetch("/api/hr/leave?" + params.toString(), { cache: "no-store" });
      if (!response.ok || response.redirected) {
        toast.error(response.status === 403 ? "Bạn cần quyền quản lý nghỉ phép để xuất Excel." : "Không thể xuất báo cáo. Vui lòng thử lại.");
        return;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = "Nghi-phep-" + year + "-T" + reportMonth + ".xlsx";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      toast.error("Không thể tải báo cáo. Kiểm tra kết nối và thử lại.");
    } finally {
      setExporting(false);
    }
  }

  return <div className="min-w-0 space-y-4 tabular-nums sm:space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Quản lý nghỉ phép</h1>
      <Select value={String(year)} disabled={changingYear}
        onValueChange={next => startTransition(() => router.push("/hr/leave?year=" + next))}>
        <SelectTrigger aria-label="Năm nghỉ phép" className="border-control-border bg-card data-[size=default]:h-10">
          {changingYear ? <LoaderCircle aria-hidden className="animate-spin" /> : <CalendarDays aria-hidden />}
          <SelectValue />
        </SelectTrigger>
        <SelectContent>{years.map(item => <SelectItem key={item} value={String(item)}>Năm {item}</SelectItem>)}</SelectContent>
      </Select>
    </header>

    <LeaveSummary rows={filtered} missing={missing} toggleMissing={() => { setMissing(!missing); setPage(1); }} />

    <section aria-label="Bảng nghỉ phép năm" className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
      <div className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
        <div className="relative w-full sm:min-w-60 sm:flex-1 xl:max-w-[336px]">
          <Search aria-hidden className="absolute top-3 left-3 size-4 text-muted-foreground" />
          <Input type="search" className="h-10 pl-9" value={query} placeholder="Tìm theo tên hoặc mã nhân sự"
            aria-label="Tìm theo tên hoặc mã nhân sự" onChange={event => { setQuery(event.target.value); setPage(1); }} />
        </div>
        <SearchableSelect label="Phòng ban" value={department} className="sm:w-60"
          searchPlaceholder="Tìm phòng ban hoặc bộ phận"
          onValueChange={value => { setDepartment(value); setPage(1); }}
          options={[
            { value: "all", label: "Tất cả phòng ban", icon: <Building2 /> },
            ...departments.map(item => ({ value: String(item.id), label: item.name, icon: <Building2 /> })),
          ]} />
        <div className="ml-auto flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:gap-3">
          <span className="w-full text-[13px] font-medium text-muted-foreground sm:w-auto">Báo cáo đến</span>
          <Select value={String(reportMonth)} onValueChange={value => setReportMonth(Number(value))}>
            <SelectTrigger aria-label="Báo cáo đến tháng" className="min-w-28 border-control-border data-[size=default]:h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>{months.map(item => <SelectItem key={item} value={String(item)}>Tháng {item}</SelectItem>)}</SelectContent>
          </Select>
          <Button variant="outline" tone="positive" className="h-10" onClick={exportReport} disabled={exporting || !filtered.length}>
            {exporting ? <LoaderCircle aria-hidden className="animate-spin" /> : <FileSpreadsheet aria-hidden />}Xuất Excel
          </Button>
        </div>
      </div>

      {missing && <Button variant="secondary" tone="warning" className="mb-3 ml-3 h-10 sm:ml-4"
        onClick={() => { setMissing(false); setPage(1); }} aria-label="Bỏ lọc thiếu ngày vào làm">
        Thiếu ngày vào làm <X aria-hidden />
      </Button>}

      {filtered.length ? <>
        <div className="overflow-x-auto border-t" role="region" aria-label="Số ngày nghỉ theo nhân sự" tabIndex={0}>
          <table className="block w-full table-fixed text-center text-[13px] md:table md:min-w-[1296px]">
            <colgroup className="hidden md:table-column-group">
              <col width={215} /><col width={150} /><col width={126} />
              <col width={76} /><col width={74} /><col width={72} />
              {months.map(month => <col key={month} />)}
              <col width={96} />
            </colgroup>
            <thead className="hidden bg-muted/70 text-muted-foreground md:table-header-group">
              <tr className="h-[52px] border-b leading-4 [&_th]:font-semibold">
                <th scope="col" className="sticky left-0 z-10 bg-muted pl-4 text-left">Nhân sự</th>
                <th scope="col" className="text-left">Phòng ban</th>
                <th scope="col">Ngày vào làm</th>
                <th scope="col">Phép năm</th>
                <th scope="col">Đã dùng</th>
                <th scope="col" className={cn("border-r", remainingTone)}>Còn lại</th>
                {months.map(month => <th scope="col" key={month}
                  className={month === reportMonth ? "bg-status-progress-soft text-transfer-ink" : undefined}>T{month}</th>)}
                <th scope="col" className="border-l">Không lương<br />(năm)</th>
              </tr>
            </thead>
            <tbody className="block md:table-row-group">
              {visible.map(row => <EmployeeLeaveRow key={row.id} row={row} year={year} reportMonth={reportMonth} onSaved={updateRow} />)}
            </tbody>
          </table>
        </div>
        <Pagination page={currentPage} count={filtered.length} onChange={setPage} />
      </> : <div className="space-y-3 border-t px-4 py-12 text-center text-sm text-muted-foreground">
        <p>{hasFilters ? "Không có nhân sự phù hợp với bộ lọc." : "Chưa có nhân sự trong danh sách."}</p>
        {hasFilters && <Button variant="outline" className="h-10" onClick={resetFilters}>Xóa bộ lọc</Button>}
      </div>}
    </section>
    <div className="flex items-start gap-2 text-[13px] leading-5 text-muted-foreground">
      <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div>
        <p>Chọn ngày vào làm hoặc ô tháng để sửa. Dấu “–” là chưa có dữ liệu.</p>
        <p>Phép dự kiến đến hết năm {year} theo mức 12 ngày/năm, cộng 1 ngày mỗi 5 năm. Tháng đầu không trọn cần đối chiếu.</p>
        <p>Đã dùng là tổng số ngày nghỉ đã nhập trong năm. Chỉ phần vượt phép năm mới tính là nghỉ không lương.</p>
        {!!filtered.length && <p>Tổng còn lại tính trên {filtered.filter(row => row.remaining !== null).length}/{filtered.length} nhân sự có số liệu.</p>}
      </div>
    </div>
  </div>;
}
